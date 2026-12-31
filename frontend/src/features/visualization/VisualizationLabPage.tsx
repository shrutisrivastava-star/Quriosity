import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Compass,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Sparkles,
  Square,
} from 'lucide-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  ErrorState,
  FormField,
  LoadingState,
  Select,
  Surface,
} from '../../components/ui';
import { ApiClientError } from '../../lib/api/client';
import {
  defaultSimulationApi,
  type ComplexAmplitudeItem,
  type SimulationRunDetail,
  type SimulationRunSummary,
} from '../../lib/api/simulation';
import { useAuth } from '../../lib/auth/useAuth';
import { type CanonicalCircuitIR } from '../studio/circuitIr';
import { BlochSphereView } from './components/BlochSphereView';
import { GateEvolutionView } from './components/GateEvolutionView';
import { MeasurementHistogramView } from './components/MeasurementHistogramView';
import { ProbabilityDistributionView } from './components/ProbabilityDistributionView';
import { StatevectorExplorerView } from './components/StatevectorExplorerView';
import {
  GUIDED_VISUALIZATION_DEMOS,
  getGuidedDemoById,
  type GuidedVisualizationDemo,
} from './guidedDemos';
import {
  analyzeStatevectorList,
  cleanNearZero,
  computeCircuitEvolution,
  computePureSingleQubitBloch,
  computeReducedQubitStates,
  formatComplexNumber,
  validateStatevectorNormalization,
  type AnalyzedAmplitude,
  type CircuitEvolutionResult,
} from './quantumMath';

type VisualizationTabId = 'bloch' | 'histogram' | 'probabilities' | 'statevector' | 'evolution';

export interface VisualizationLocationState {
  fromLabel?: string;
  fromPath?: string;
  sourceStale?: boolean;
}

const DEMO_CATEGORY_LABEL: Record<GuidedVisualizationDemo['category'], string> = {
  single_qubit: 'Single-Qubit Basis & Rotations',
  phase_interference: 'Relative Phase & Interference',
  entanglement: 'Multi-Qubit & Entanglement',
};

/**
 * Deterministic teaching sampler used ONLY for interactive public guided demos
 * when a visitor clicks "Sample Shots (Demo)". Clearly labeled in UI
 * as synthetic client sampling rather than an isolated Qiskit Aer worker job.
 */
function sampleDemoCounts(
  amplitudes: readonly { real: number; imag: number }[],
  numQubits: number,
  shots: number,
  seedOffset: number,
): Record<string, number> {
  const counts: Record<string, number> = {};
  const cumulative: number[] = [];
  let acc = 0;
  for (const amp of amplitudes) {
    acc += amp.real * amp.real + amp.imag * amp.imag;
    cumulative.push(acc);
  }
  const total = acc > 0 ? acc : 1;

  let state = (0x9e3779b9 ^ ((seedOffset + 1) * 2654435761)) >>> 0;
  for (let i = 0; i < shots; i += 1) {
    state = (1664525 * state + 1013904223) >>> 0;
    const u = (state / 0x100000000) * total;
    let idx = 0;
    while (idx < cumulative.length - 1 && u > cumulative[idx]) {
      idx += 1;
    }
    const label = idx.toString(2).padStart(numQubits, '0');
    counts[label] = (counts[label] ?? 0) + 1;
  }
  return counts;
}

function defaultTabForState(params: {
  numQubits: number;
  hasStatevector: boolean;
  hasHistogram: boolean;
  hasEvolution: boolean;
  isGuidedDemo: boolean;
}): VisualizationTabId {
  if (params.isGuidedDemo) {
    return params.numQubits === 1 ? 'bloch' : 'statevector';
  }
  if (params.hasHistogram && !params.hasStatevector) {
    return 'histogram';
  }
  if (params.hasStatevector && params.numQubits === 1) {
    return 'bloch';
  }
  if (params.hasStatevector) {
    return 'statevector';
  }
  if (params.hasHistogram) {
    return 'histogram';
  }
  if (params.hasEvolution) {
    return 'evolution';
  }
  return 'probabilities';
}

function formatPhaseDisplay(rad: number | null): string {
  if (rad === null) return 'Undefined (|α| = 0)';
  const deg = (rad * 180) / Math.PI;
  return `${cleanNearZero(rad, 1e-9).toFixed(4)} rad (${cleanNearZero(deg, 1e-9).toFixed(1)}°)`;
}

function toSummaryAdapterDetail(s: SimulationRunSummary): SimulationRunDetail {
  return {
    ...s,
    result_schema_version: '1.0',
    result: null,
    circuit_snapshot: null,
    config: {},
    retention_expires_at: '',
  };
}

export function VisualizationLabPage() {
  const { runId } = useParams<{ runId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated, isInitializing, withAccessToken } = useAuth();

  const navState = (location.state as VisualizationLocationState | null) ?? null;

  const requestedDemoId = searchParams.get('demo');
  const activeDemo = getGuidedDemoById(requestedDemoId);

  const [runDetail, setRunDetail] = useState<SimulationRunDetail | null>(null);
  const [loadingRun, setLoadingRun] = useState(Boolean(runId));
  const [runError, setRunError] = useState<string | null>(null);
  const [runNotFound, setRunNotFound] = useState(false);
  const [cancellingRun, setCancellingRun] = useState(false);

  const [recentRuns, setRecentRuns] = useState<SimulationRunSummary[]>([]);
  const [compareRunId, setCompareRunId] = useState<string | null>(null);
  const [compareRunDetail, setCompareRunDetail] = useState<SimulationRunDetail | null>(null);
  const [loadingCompareRun, setLoadingCompareRun] = useState(false);

  const [activeTab, setActiveTab] = useState<VisualizationTabId>(() =>
    activeDemo.circuit.num_qubits === 1 ? 'bloch' : 'statevector',
  );
  const [expandedView, setExpandedView] = useState(false);
  const [selectedBasisLabel, setSelectedBasisLabel] = useState<string | null>(null);
  const [evolutionStepIndex, setEvolutionStepIndex] = useState<number>(0);

  // Interactive demo teaching sample toggle
  const [demoShots, setDemoShots] = useState<number>(1024);
  const [demoSampleSeed, setDemoSampleSeed] = useState<number | null>(null);

  const mountedRef = useRef(true);
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);
  const activeUserIdRef = useRef<string | null>(user?.id ?? null);
  const lastInitializedSourceRef = useRef<string>('');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Clear owner-scoped simulation state immediately on logout or account switch.
  useEffect(() => {
    const nextUid = isAuthenticated && user ? user.id : null;
    activeUserIdRef.current = nextUid;
    if (prevUserIdRef.current !== null && prevUserIdRef.current !== nextUid) {
      setRunDetail(null);
      setRecentRuns([]);
      setCompareRunId(null);
      setCompareRunDetail(null);
      setRunError(null);
      setRunNotFound(false);
      if (runId) {
        navigate('/visualize', { replace: true });
      }
    }
    prevUserIdRef.current = nextUid;
  }, [isAuthenticated, user, runId, navigate]);

  const fetchRunDetail = useCallback(
    async (targetRunId: string, signal?: AbortSignal) => {
      if (!isAuthenticated || !user) return;
      const myUid = user.id;
      try {
        const detail = await withAccessToken((token) =>
          defaultSimulationApi.getSimulationRun(token, targetRunId, signal),
        );
        if (!mountedRef.current || signal?.aborted || activeUserIdRef.current !== myUid) {
          return;
        }
        setRunDetail(detail);
        setRunError(null);
        setRunNotFound(false);
      } catch (err) {
        if (!mountedRef.current || signal?.aborted || activeUserIdRef.current !== myUid) {
          return;
        }
        if (err instanceof ApiClientError && err.status === 404) {
          setRunNotFound(true);
          setRunDetail(null);
        } else {
          setRunError(err instanceof Error ? err.message : 'Unable to load simulation run.');
        }
      } finally {
        if (mountedRef.current && !signal?.aborted) {
          setLoadingRun(false);
        }
      }
    },
    [isAuthenticated, user, withAccessToken],
  );

  // Redirect unauthenticated direct access to /visualize/:runId, or load authenticated run.
  useEffect(() => {
    if (!runId) {
      setRunDetail(null);
      setLoadingRun(false);
      setRunError(null);
      setRunNotFound(false);
      return;
    }
    if (isInitializing) return;
    if (!isAuthenticated) {
      navigate(`/auth/login?next=${encodeURIComponent(location.pathname)}`, { replace: true });
      return;
    }
    setLoadingRun(true);
    setRunError(null);
    setRunNotFound(false);
    const controller = new AbortController();
    void fetchRunDetail(runId, controller.signal);
    return () => controller.abort();
  }, [runId, isInitializing, isAuthenticated, location.pathname, navigate, fetchRunDetail]);

  // Poll non-terminal runs until completion or cancellation.
  useEffect(() => {
    if (!runId || !runDetail) return;
    if (runDetail.status !== 'queued' && runDetail.status !== 'running') return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchRunDetail(runId, controller.signal);
    }, 900);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [runId, runDetail, fetchRunDetail]);

  // Load recent runs list for comparison picker and Workspace/Studio quick switching.
  useEffect(() => {
    if (!isAuthenticated || !user) {
      setRecentRuns([]);
      return;
    }
    const myUid = user.id;
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await withAccessToken((token) =>
          defaultSimulationApi.listSimulationRuns(token, { limit: 20 }, controller.signal),
        );
        if (!mountedRef.current || controller.signal.aborted || activeUserIdRef.current !== myUid) {
          return;
        }
        setRecentRuns(res.items);
      } catch {
        // Non-fatal: history picker remains empty cleanly.
      }
    })();
    return () => controller.abort();
  }, [isAuthenticated, user, withAccessToken, runDetail?.status]);

  // Load selected comparison run when user picks one.
  useEffect(() => {
    if (!compareRunId || !isAuthenticated || !user) {
      setCompareRunDetail(null);
      return;
    }
    const myUid = user.id;
    const controller = new AbortController();
    setLoadingCompareRun(true);
    void (async () => {
      try {
        const detail = await withAccessToken((token) =>
          defaultSimulationApi.getSimulationRun(token, compareRunId, controller.signal),
        );
        if (!mountedRef.current || controller.signal.aborted || activeUserIdRef.current !== myUid) {
          return;
        }
        setCompareRunDetail(detail);
      } catch {
        if (mountedRef.current && !controller.signal.aborted) {
          setCompareRunDetail(null);
        }
      } finally {
        if (mountedRef.current && !controller.signal.aborted) {
          setLoadingCompareRun(false);
        }
      }
    })();
    return () => controller.abort();
  }, [compareRunId, isAuthenticated, user, withAccessToken]);

  async function handleCancelActiveRun() {
    if (!runId || !runDetail) return;
    setCancellingRun(true);
    try {
      const updated = await withAccessToken((token) =>
        defaultSimulationApi.cancelSimulationRun(token, runId),
      );
      if (mountedRef.current) {
        setRunDetail(updated);
      }
    } catch (err) {
      if (mountedRef.current) {
        setRunError(err instanceof Error ? err.message : 'Unable to cancel simulation run.');
      }
    } finally {
      if (mountedRef.current) {
        setCancellingRun(false);
      }
    }
  }

  const isPrivateRunMode = Boolean(runId);

  const activeCircuitSnapshot: CanonicalCircuitIR | null = useMemo(() => {
    if (isPrivateRunMode) {
      return runDetail?.circuit_snapshot ?? null;
    }
    return activeDemo.circuit;
  }, [isPrivateRunMode, runDetail, activeDemo]);

  const demoEvolution: CircuitEvolutionResult | null = useMemo(() => {
    if (!activeCircuitSnapshot) return null;
    return computeCircuitEvolution(activeCircuitSnapshot);
  }, [activeCircuitSnapshot]);

  const activeResult = isPrivateRunMode ? (runDetail?.result ?? null) : null;

  const numQubits: number = useMemo(() => {
    if (isPrivateRunMode) {
      if (activeResult?.num_qubits) {
        return activeResult.num_qubits;
      }
      if (runDetail?.circuit_snapshot?.num_qubits) {
        return runDetail.circuit_snapshot.num_qubits;
      }
      return 1;
    }
    return activeDemo.circuit.num_qubits;
  }, [isPrivateRunMode, activeResult, runDetail, activeDemo]);

  const rawAmplitudes: ComplexAmplitudeItem[] | null = useMemo(() => {
    if (isPrivateRunMode) {
      return activeResult?.amplitudes ?? null;
    }
    const finalFrame = demoEvolution?.steps[demoEvolution.steps.length - 1];
    if (!finalFrame) return null;
    return finalFrame.amplitudes.map((a) => ({
      index: a.index,
      basis_state: a.basisState,
      real: a.real,
      imag: a.imag,
      probability: a.probability,
      phase_radians: a.phaseRadians ?? 0,
    }));
  }, [isPrivateRunMode, activeResult, demoEvolution]);

  const analyzedAmplitudes: AnalyzedAmplitude[] = useMemo(() => {
    if (!rawAmplitudes) return [];
    return analyzeStatevectorList(rawAmplitudes);
  }, [rawAmplitudes]);

  const normalizationCheck = useMemo(() => {
    if (!rawAmplitudes) return null;
    return validateStatevectorNormalization(rawAmplitudes);
  }, [rawAmplitudes]);

  const demoSyntheticCounts = useMemo(() => {
    if (isPrivateRunMode || demoSampleSeed === null || !rawAmplitudes) return null;
    return sampleDemoCounts(rawAmplitudes, numQubits, demoShots, demoSampleSeed);
  }, [isPrivateRunMode, demoSampleSeed, rawAmplitudes, numQubits, demoShots]);

  const activeCounts: Record<string, number> | null = useMemo(() => {
    if (isPrivateRunMode) {
      return activeResult?.counts ?? null;
    }
    return demoSyntheticCounts;
  }, [isPrivateRunMode, activeResult, demoSyntheticCounts]);

  const activeShotsTotal: number | null = useMemo(() => {
    if (isPrivateRunMode) {
      if (activeResult?.completed_shots && activeResult.completed_shots > 0) {
        return activeResult.completed_shots;
      }
      if (activeCounts) {
        const sum = Object.values(activeCounts).reduce((a, b) => a + b, 0);
        return sum > 0 ? sum : null;
      }
      return null;
    }
    return demoSyntheticCounts ? demoShots : null;
  }, [isPrivateRunMode, activeResult, activeCounts, demoSyntheticCounts, demoShots]);

  const pureBlochState = useMemo(() => {
    if (numQubits !== 1 || !rawAmplitudes || rawAmplitudes.length !== 2) return null;
    return computePureSingleQubitBloch(rawAmplitudes[0], rawAmplitudes[1]);
  }, [numQubits, rawAmplitudes]);

  const reducedQubitStates = useMemo(() => {
    if (numQubits <= 1 || !rawAmplitudes) return [];
    if (numQubits > 12) return [];
    const realArr = rawAmplitudes.map((a) => a.real);
    const imagArr = rawAmplitudes.map((a) => a.imag);
    return computeReducedQubitStates(numQubits, realArr, imagArr);
  }, [numQubits, rawAmplitudes]);

  const blochUnavailableReason: string | null = useMemo(() => {
    if (isPrivateRunMode) {
      if (!runDetail) return 'Run data unavailable.';
      if (runDetail.execution_mode === 'validation_only') {
        return 'Validation-only runs verify syntax and structure without executing a quantum statevector.';
      }
      if (runDetail.status !== 'succeeded') {
        return `Run status is "${runDetail.status}", so no quantum statevector was produced.`;
      }
      if (runDetail.execution_mode === 'shot_based' && !rawAmplitudes) {
        return 'Single-qubit Bloch coordinates require exact complex amplitudes (statevector mode). Classical shot counts alone cannot reconstruct relative phase φ.';
      }
    }
    if (numQubits > 1) {
      return `This ${numQubits}-qubit circuit may contain multi-qubit correlations or entanglement, so a single pure-state Bloch sphere cannot represent the joint register state. Inspect per-qubit reduced density diagnostics below instead.`;
    }
    if (!pureBlochState) {
      return 'Single-qubit statevector amplitudes are unavailable or failed normalization checks.';
    }
    return null;
  }, [isPrivateRunMode, runDetail, rawAmplitudes, numQubits, pureBlochState]);

  const hasHistogram = Boolean(activeCounts && Object.keys(activeCounts).length > 0);
  const hasStatevector = Boolean(rawAmplitudes && rawAmplitudes.length > 0);
  const hasEvolution = Boolean(demoEvolution);

  // Set sensible default tab & selection whenever active source changes.
  useEffect(() => {
    const sourceKey = isPrivateRunMode
      ? `${runId ?? ''}:${runDetail?.status ?? ''}:${Boolean(activeResult)}`
      : `demo:${activeDemo.id}`;
    if (lastInitializedSourceRef.current === sourceKey) return;
    lastInitializedSourceRef.current = sourceKey;

    setSelectedBasisLabel(analyzedAmplitudes[0]?.basisState ?? null);
    setEvolutionStepIndex(0);
    setCompareRunId(null);
    setCompareRunDetail(null);
    setActiveTab(
      defaultTabForState({
        numQubits,
        hasStatevector,
        hasHistogram,
        hasEvolution,
        isGuidedDemo: !isPrivateRunMode,
      }),
    );
  }, [
    isPrivateRunMode,
    runId,
    runDetail?.status,
    activeResult,
    activeDemo.id,
    numQubits,
    hasStatevector,
    hasHistogram,
    hasEvolution,
    analyzedAmplitudes,
  ]);

  const selectedAmplitude = useMemo(() => {
    if (analyzedAmplitudes.length === 0) return null;
    if (selectedBasisLabel) {
      const found = analyzedAmplitudes.find((a) => a.basisState === selectedBasisLabel);
      if (found) return found;
    }
    return analyzedAmplitudes[0];
  }, [analyzedAmplitudes, selectedBasisLabel]);

  const title = isPrivateRunMode
    ? (runDetail?.circuit_snapshot?.name ??
      (runDetail?.input_type === 'qiskit_subset'
        ? 'Code Lab Simulation Run'
        : 'Circuit Studio Simulation Run'))
    : activeDemo.title;

  const candidateCompareDetails: SimulationRunDetail[] = useMemo(() => {
    return recentRuns
      .filter((r) => r.status === 'succeeded' && r.id !== runId)
      .map(toSummaryAdapterDetail);
  }, [recentRuns, runId]);

  // Build synthetic SimulationRunDetail wrapper for guided demos so ProbabilityDistributionView handles them seamlessly.
  const syntheticDemoExactRun: SimulationRunDetail = useMemo(() => {
    const probs: Record<string, number> = {};
    if (rawAmplitudes) {
      for (const a of rawAmplitudes) {
        probs[a.basis_state] = a.probability;
      }
    }
    return {
      id: `demo-exact-${activeDemo.id}`,
      status: 'succeeded',
      input_type: 'circuit_ir',
      execution_mode: 'statevector',
      simulator_name: 'qiskit_aer',
      requested_shots: null,
      circuit_fingerprint: `demo:${activeDemo.id}`,
      source_artifact_id: null,
      source_artifact_revision: null,
      attempt_count: 1,
      duration_ms: 0,
      error_code: null,
      error_message: null,
      created_at: '',
      started_at: null,
      completed_at: null,
      cancelled_at: null,
      result_schema_version: '1.0',
      circuit_snapshot: activeDemo.circuit,
      config: { pre_measurement_statevector: true },
      retention_expires_at: '',
      result: {
        result_schema_version: '1.0',
        job_id: `demo-exact-${activeDemo.id}`,
        status: 'succeeded',
        input_type: 'circuit_ir',
        source_revision: null,
        circuit_schema_version: '1.0',
        simulator_name: 'qiskit_aer',
        simulator_version: null,
        qiskit_version: null,
        execution_mode: 'statevector',
        simulator_method: 'statevector',
        num_qubits: numQubits,
        num_clbits: activeDemo.circuit.num_clbits,
        shots: null,
        completed_shots: null,
        counts: null,
        observed_probabilities: probs,
        amplitudes: rawAmplitudes,
        norm_squared: normalizationCheck?.normSquared ?? 1,
        basis_order: 'little_endian_rightmost_q0',
        classical_bit_order: 'little_endian_rightmost_c0',
        measurement_mapping: [],
        capabilities: {
          supports_statevector: true,
          supports_shots: true,
          pre_measurement_statevector: true,
          has_measurements: false,
          exact_statevector_available: true,
        },
        warnings: [],
        timing: {
          queue_wait_ms: 0,
          translation_ms: 0,
          simulation_ms: 0,
          total_ms: 0,
          started_at: '',
          completed_at: '',
        },
        errors: [],
      },
    };
  }, [activeDemo, rawAmplitudes, numQubits, normalizationCheck]);

  const syntheticDemoShotRun: SimulationRunDetail | null = useMemo(() => {
    if (!demoSyntheticCounts) return null;
    const obs: Record<string, number> = {};
    for (const [k, v] of Object.entries(demoSyntheticCounts)) {
      obs[k] = v / demoShots;
    }
    return {
      ...syntheticDemoExactRun,
      id: `demo-shot-${activeDemo.id}`,
      execution_mode: 'shot_based',
      requested_shots: demoShots,
      result: {
        ...syntheticDemoExactRun.result!,
        job_id: `demo-shot-${activeDemo.id}`,
        execution_mode: 'shot_based',
        simulator_method: 'automatic',
        num_clbits: numQubits,
        shots: demoShots,
        completed_shots: demoShots,
        counts: demoSyntheticCounts,
        observed_probabilities: obs,
        amplitudes: null,
      },
    };
  }, [demoSyntheticCounts, demoShots, syntheticDemoExactRun, activeDemo.id, numQubits]);

  if (runId && (isInitializing || (loadingRun && !runDetail))) {
    return (
      <section aria-label="Quantum Visualization Lab" className="py-8">
        <LoadingState
          label="Loading simulation run…"
          description="Retrieving persisted quantum outputs, basis metadata, and circuit snapshot."
        />
      </section>
    );
  }

  if (runId && runNotFound) {
    return (
      <section aria-label="Quantum Visualization Lab" className="space-y-4 py-8">
        <ErrorState
          title="Simulation run unavailable"
          message="This simulation run could not be found, or belongs to a different account."
        />
        <div className="flex flex-wrap gap-2">
          <Link to="/visualize">
            <Button variant="primary">Browse Guided Demos</Button>
          </Link>
          <Link to="/workspace">
            <Button variant="secondary">Return to Workspace</Button>
          </Link>
        </div>
      </section>
    );
  }

  if (runId && runError && !runDetail) {
    return (
      <section aria-label="Quantum Visualization Lab" className="space-y-4 py-8">
        <ErrorState
          title="Unable to load simulation run"
          message={runError}
          onRetry={() => {
            if (runId) {
              setLoadingRun(true);
              void fetchRunDetail(runId);
            }
          }}
        />
        <Link to="/visualize">
          <Button variant="secondary">Browse Guided Demos</Button>
        </Link>
      </section>
    );
  }

  const workspaceTabs: { id: VisualizationTabId; label: string }[] = [
    { id: 'bloch', label: '3D Bloch Sphere' },
    { id: 'histogram', label: 'Measurement Histogram' },
    { id: 'probabilities', label: 'Probabilities & Compare' },
    { id: 'statevector', label: 'Statevector & Amplitudes' },
    { id: 'evolution', label: 'Gate Evolution' },
  ];

  const isTerminalError =
    isPrivateRunMode &&
    runDetail &&
    ['failed', 'timed_out', 'cancelled'].includes(runDetail.status);

  const isNonTerminal =
    isPrivateRunMode &&
    runDetail &&
    (runDetail.status === 'queued' || runDetail.status === 'running');

  const isValidationOnlyRun =
    isPrivateRunMode &&
    runDetail &&
    runDetail.status === 'succeeded' &&
    runDetail.execution_mode === 'validation_only';

  const isPreMeasurement = isPrivateRunMode
    ? Boolean(
        runDetail?.config?.pre_measurement_statevector ??
        activeResult?.capabilities.pre_measurement_statevector,
      )
    : true;

  return (
    <section
      aria-label="Quantum Visualization Lab"
      className={`space-y-4 ${expandedView ? 'py-2' : ''}`}
    >
      {/* Scientific Header & Provenance Bar */}
      <Surface tone="raised" padded="compact" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Compass aria-hidden="true" className="h-4 w-4 text-[var(--q-cyan)]" />
              <span className="font-mono text-[11px] tracking-[0.08em] text-[var(--q-cyan)] uppercase">
                Quantum Visualization Lab
              </span>
              {isPrivateRunMode && runDetail ? (
                <>
                  <Badge
                    tone={
                      runDetail.status === 'succeeded'
                        ? 'success'
                        : runDetail.status === 'queued' || runDetail.status === 'running'
                          ? 'info'
                          : 'danger'
                    }
                  >
                    {runDetail.status}
                  </Badge>
                  <Badge tone="neutral">{runDetail.execution_mode}</Badge>
                  <Badge tone="info">{numQubits}q</Badge>
                  {runDetail.source_artifact_revision !== null && (
                    <Badge tone="neutral">Artifact rev {runDetail.source_artifact_revision}</Badge>
                  )}
                </>
              ) : (
                <>
                  <Badge tone="info">Public Guided Demo</Badge>
                  <Badge tone="neutral">{numQubits}q</Badge>
                  <Badge tone="neutral">{DEMO_CATEGORY_LABEL[activeDemo.category]}</Badge>
                </>
              )}
            </div>

            <h1 className="m-0 font-display text-[length:var(--q-text-h1)] leading-tight font-medium text-[var(--q-text-primary)]">
              {title}
            </h1>

            <p className="m-0 max-w-3xl text-xs leading-relaxed text-[var(--q-text-secondary)]">
              {isPrivateRunMode && runDetail
                ? `Origin: ${runDetail.input_type === 'qiskit_subset' ? 'Code Lab (Qiskit subset)' : 'Circuit Studio (Canonical IR)'}${
                    activeResult
                      ? ` · ${activeResult.simulator_name} (Qiskit ${activeResult.qiskit_version ?? '2.6'}, Aer ${activeResult.simulator_version ?? '0.18'})`
                      : ''
                  }`
                : activeDemo.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {navState?.fromPath && (
              <Link to={navState.fromPath} state={{ restoreFromVisualize: true }}>
                <Button
                  variant="secondary"
                  size="compact"
                  leadingIcon={<ArrowLeft className="h-3.5 w-3.5" />}
                >
                  Back to {navState.fromLabel ?? 'Editor'}
                </Button>
              </Link>
            )}
            {isPrivateRunMode && (
              <Link to="/visualize">
                <Button variant="ghost" size="compact">
                  Public Guided Demos
                </Button>
              </Link>
            )}
            <Button
              variant="ghost"
              size="compact"
              leadingIcon={
                expandedView ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )
              }
              aria-pressed={expandedView}
              onClick={() => setExpandedView((prev) => !prev)}
            >
              {expandedView ? 'Standard layout' : 'Expand workspace'}
            </Button>
          </div>
        </div>

        {/* Source & Run Switcher */}
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-[var(--q-border-subtle)] pt-3">
          {!isPrivateRunMode ? (
            <div className="flex w-full min-w-0 flex-wrap items-end gap-2 lg:w-auto">
              <FormField label="Guided Quantum Demonstration" id="viz-demo-select">
                {(controlProps) => (
                  <Select
                    {...controlProps}
                    density="compact"
                    className="max-w-full"
                    value={activeDemo.id}
                    onChange={(e) => {
                      setDemoSampleSeed(null);
                      setSearchParams({ demo: e.target.value });
                    }}
                  >
                    {GUIDED_VISUALIZATION_DEMOS.map((demo) => (
                      <option key={demo.id} value={demo.id}>
                        {demo.title} ({demo.circuit.num_qubits}q)
                      </option>
                    ))}
                  </Select>
                )}
              </FormField>
              <div className="flex flex-wrap items-center gap-1.5">
                <Select
                  aria-label="Teaching sample shot count"
                  density="compact"
                  value={String(demoShots)}
                  onChange={(e) => setDemoShots(Number(e.target.value))}
                >
                  <option value="256">256 synthetic shots</option>
                  <option value="1024">1024 synthetic shots</option>
                  <option value="4096">4096 synthetic shots</option>
                </Select>
                <Button
                  variant="secondary"
                  size="compact"
                  leadingIcon={<Play className="h-3.5 w-3.5" />}
                  onClick={() => setDemoSampleSeed((s) => (s === null ? 1 : s + 1))}
                >
                  {demoSampleSeed === null ? 'Sample Shots (Demo)' : 'Resample Shots'}
                </Button>
                {demoSampleSeed !== null && (
                  <Button
                    variant="ghost"
                    size="compact"
                    leadingIcon={<RotateCcw className="h-3.5 w-3.5" />}
                    onClick={() => setDemoSampleSeed(null)}
                  >
                    Clear Sample
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--q-text-tertiary)]">
              <span>Run ID: {runDetail?.id ?? runId}</span>
              {runDetail?.circuit_fingerprint && (
                <span>· Fingerprint: {runDetail.circuit_fingerprint.slice(0, 12)}</span>
              )}
              {activeResult?.timing?.total_ms !== undefined && (
                <span>· Total time: {activeResult.timing.total_ms.toFixed(1)} ms</span>
              )}
            </div>
          )}

          {isAuthenticated && recentRuns.length > 0 && (
            <div className="min-w-[230px]">
              <FormField
                label={isPrivateRunMode ? 'Switch Saved Run' : 'Open My Simulation Run'}
                id="viz-run-switch"
              >
                {(controlProps) => (
                  <Select
                    {...controlProps}
                    density="compact"
                    value={runId ?? ''}
                    onChange={(e) => {
                      const target = e.target.value;
                      if (target) {
                        navigate(`/visualize/${target}`);
                      } else {
                        navigate('/visualize');
                      }
                    }}
                  >
                    <option value="">
                      {isPrivateRunMode
                        ? 'Return to Public Guided Demos'
                        : 'Select a persisted run…'}
                    </option>
                    {recentRuns.slice(0, 15).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.input_type === 'qiskit_subset' ? 'Code Lab' : 'Studio'} ·{' '}
                        {r.execution_mode} · {r.status} ({r.id.slice(0, 8)})
                      </option>
                    ))}
                  </Select>
                )}
              </FormField>
            </div>
          )}
        </div>
      </Surface>

      {/* Honest Provenance & Special State Alerts */}
      {navState?.sourceStale && (
        <Alert tone="warning" title="Displayed simulation belongs to an earlier circuit revision">
          Your editor contains newer unsaved modifications made after this simulation ran. Re-run
          the circuit from {navState.fromLabel ?? 'your editor'} when you want results for the
          updated circuit.
        </Alert>
      )}

      {!isPrivateRunMode && demoSyntheticCounts && (
        <Alert tone="info" title="Synthetic client teaching sample active">
          Sample counts ({demoShots} shots) were sampled in your browser directly from the exact
          statevector probabilities for interactive comparison. Run isolated Qiskit Aer simulations
          from Circuit Studio or Code Lab when signed in.
        </Alert>
      )}

      {normalizationCheck && !normalizationCheck.valid && (
        <Alert tone="warning" title="Statevector normalization warning">
          Total probability norm sum(|alpha_k|^2) = {normalizationCheck.normSquared.toFixed(6)}{' '}
          differs slightly from 1.000000.
        </Alert>
      )}

      {isNonTerminal && runDetail && (
        <Alert tone="info" title={`Simulation run is ${runDetail.status}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Waiting for the isolated Qiskit Aer execution worker to finish. Results will render
              automatically.
            </span>
            <Button
              variant="secondary"
              size="compact"
              loading={cancellingRun}
              leadingIcon={<Square className="h-3.5 w-3.5" />}
              onClick={() => void handleCancelActiveRun()}
            >
              Cancel Run
            </Button>
          </div>
        </Alert>
      )}

      {isTerminalError && runDetail && (
        <Alert tone="danger" title={`Simulation ${runDetail.status.replace('_', ' ')}`}>
          <p className="m-0 text-xs">
            {runDetail.error_message ??
              'This simulation did not finish cleanly, so quantum visualization outputs are unavailable.'}
            {runDetail.error_code ? ` (${runDetail.error_code})` : ''}
          </p>
        </Alert>
      )}

      {isValidationOnlyRun && (
        <Alert tone="info" title="Validation-only execution completed">
          This run verified circuit structure and gate syntax without requesting measurement
          sampling or statevector extraction. Select Gate Evolution below to inspect the validated
          circuit step by step, or run in shot-based or statevector mode for runtime outputs.
        </Alert>
      )}

      {/* Primary Asymmetric Visualization Workspace + Inspector Sidebar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div
          className={
            expandedView ? 'min-w-0 space-y-4 lg:col-span-12' : 'min-w-0 space-y-4 lg:col-span-8'
          }
        >
          <div
            role="tablist"
            aria-label="Quantum visualization modes"
            className="flex flex-wrap gap-1.5 rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] p-1.5"
          >
            {workspaceTabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-[var(--q-radius-small)] px-3 py-1.5 font-mono text-xs transition-colors ${
                    selected
                      ? 'bg-[var(--q-cyan)]/18 text-[var(--q-text-primary)] ring-1 ring-[var(--q-cyan)]/45'
                      : 'text-[var(--q-text-secondary)] hover:bg-[var(--q-surface-base)] hover:text-[var(--q-text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div>
            {activeTab === 'bloch' && (
              <div className="space-y-3">
                {!isPrivateRunMode && activeDemo.entanglementNote && (
                  <Alert tone="info" title="Coherent entanglement vs classical correlation">
                    {activeDemo.entanglementNote}
                  </Alert>
                )}
                <BlochSphereView
                  numQubits={numQubits}
                  pureBloch={pureBlochState}
                  reducedQubits={reducedQubitStates}
                  unavailableReason={blochUnavailableReason}
                  onSwitchToProbabilities={() => setActiveTab('probabilities')}
                  onSwitchToStatevector={() => setActiveTab('statevector')}
                />
              </div>
            )}

            {activeTab === 'histogram' && (
              <MeasurementHistogramView
                counts={activeCounts}
                completedShots={activeShotsTotal}
                requestedShots={
                  isPrivateRunMode
                    ? (activeResult?.shots ?? runDetail?.requested_shots ?? null)
                    : demoShots
                }
                numClbits={
                  isPrivateRunMode
                    ? (activeResult?.num_clbits ??
                      runDetail?.circuit_snapshot?.num_clbits ??
                      numQubits)
                    : activeDemo.circuit.num_clbits
                }
                classicalBitOrder={
                  activeResult?.classical_bit_order ?? 'little_endian_rightmost_c0'
                }
                measurementMapping={activeResult?.measurement_mapping ?? []}
                isSyntheticSample={!isPrivateRunMode && demoSyntheticCounts !== null}
                syntheticNote={
                  !isPrivateRunMode && demoSyntheticCounts
                    ? `Teaching Demo Synthetic Sample (${demoShots} client-sampled shots from exact |alpha|^2).`
                    : undefined
                }
                selectedBasis={selectedAmplitude?.basisState ?? selectedBasisLabel}
                onSelectBasis={setSelectedBasisLabel}
              />
            )}

            {activeTab === 'probabilities' && (
              <div className="space-y-3">
                {isPrivateRunMode && loadingCompareRun && (
                  <p className="m-0 font-mono text-xs text-[var(--q-text-tertiary)]">
                    Loading comparison run…
                  </p>
                )}
                <ProbabilityDistributionView
                  primaryRun={
                    isPrivateRunMode
                      ? (runDetail ?? syntheticDemoExactRun)
                      : (syntheticDemoShotRun ?? syntheticDemoExactRun)
                  }
                  comparisonRun={
                    isPrivateRunMode
                      ? compareRunDetail
                      : syntheticDemoShotRun
                        ? syntheticDemoExactRun
                        : null
                  }
                  availableComparisonRuns={isPrivateRunMode ? candidateCompareDetails : []}
                  onSelectComparisonRunId={(id) => setCompareRunId(id)}
                  isPreMeasurementModel={isPreMeasurement}
                  onSelectBasis={setSelectedBasisLabel}
                />
              </div>
            )}

            {activeTab === 'statevector' && (
              <StatevectorExplorerView
                amplitudes={rawAmplitudes}
                basisOrder={activeResult?.basis_order ?? 'little_endian_rightmost_q0'}
                isPreMeasurement={isPreMeasurement}
                selectedBasis={selectedAmplitude?.basisState ?? null}
                onSelectAmplitude={(amp) => setSelectedBasisLabel(amp.basisState)}
              />
            )}

            {activeTab === 'evolution' && (
              <GateEvolutionView
                evolution={demoEvolution}
                activeStepIndex={evolutionStepIndex}
                onStepChange={setEvolutionStepIndex}
                onSwitchToProbabilities={() => setActiveTab('probabilities')}
                onSwitchToStatevector={() => setActiveTab('statevector')}
              />
            )}
          </div>
        </div>

        {/* Contextual Quantum Inspector Sidebar */}
        <aside
          aria-label="Contextual quantum inspector"
          className={expandedView ? 'lg:col-span-12 space-y-4' : 'lg:col-span-4 space-y-4'}
        >
          <Surface tone="raised" padded="standard" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] text-[var(--q-cyan)] uppercase">
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Quantum Inspector</span>
              </div>
              {activeResult && <Badge tone="neutral">{activeResult.simulator_name}</Badge>}
            </div>

            {selectedAmplitude ? (
              <div className="space-y-2 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] p-3 font-mono text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[var(--q-text-tertiary)] uppercase">
                    Selected Basis State
                  </span>
                  <span className="text-sm font-semibold text-[var(--q-cyan)]">
                    |{selectedAmplitude.basisState}⟩
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--q-text-tertiary)]">Exact probability |α|²</span>
                  <span className="text-[var(--q-text-primary)] tabular-nums">
                    {(selectedAmplitude.probability * 100).toFixed(2)}% (
                    {selectedAmplitude.probability.toFixed(6)})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--q-text-tertiary)]">Amplitude α</span>
                  <span className="text-[var(--q-text-primary)] tabular-nums">
                    {formatComplexNumber(selectedAmplitude.real, selectedAmplitude.imag, 4)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--q-text-tertiary)]">Magnitude |α|</span>
                  <span className="text-[var(--q-text-primary)] tabular-nums">
                    {selectedAmplitude.magnitude.toFixed(6)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--q-text-tertiary)]">Phase arg(α)</span>
                  <span className="text-[var(--q-text-primary)] tabular-nums">
                    {formatPhaseDisplay(selectedAmplitude.phaseRadians)}
                  </span>
                </div>
              </div>
            ) : activeCounts &&
              selectedBasisLabel &&
              activeCounts[selectedBasisLabel] !== undefined ? (
              <div className="space-y-1.5 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] p-3 font-mono text-xs">
                <div className="text-[11px] text-[var(--q-text-tertiary)] uppercase">
                  Selected Shot Outcome
                </div>
                <div className="flex justify-between">
                  <span>|{selectedBasisLabel}⟩</span>
                  <span className="text-[var(--q-text-primary)]">
                    {activeCounts[selectedBasisLabel]} / {activeShotsTotal ?? '?'} shots
                  </span>
                </div>
              </div>
            ) : (
              <p className="m-0 text-xs text-[var(--q-text-secondary)]">
                Select any basis state, bar, or amplitude row to inspect exact magnitude and phase
                details.
              </p>
            )}

            {/* Educational Explanation */}
            <div className="space-y-1.5 border-t border-[var(--q-border-subtle)] pt-3">
              <div className="font-mono text-[11px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
                Physical Interpretation
              </div>
              <p className="m-0 text-xs leading-relaxed text-[var(--q-text-secondary)]">
                {!isPrivateRunMode
                  ? activeDemo.explanation
                  : numQubits === 1
                    ? 'On a single qubit, global phase leaves all measurement probabilities unchanged while relative phase changes the azimuthal position (x, y) on the Bloch equator.'
                    : 'Multi-qubit states occupy an exponential Hilbert space of dimension 2^n. Inspect reduced single-qubit purities alongside basis amplitudes to distinguish product states from entanglement.'}
              </p>
              {!isPrivateRunMode && activeDemo.entanglementNote && (
                <p className="m-0 text-xs leading-relaxed text-[var(--q-sea-green)]">
                  {activeDemo.entanglementNote}
                </p>
              )}
            </div>

            {/* Scientific Metadata */}
            <div className="space-y-1.5 border-t border-[var(--q-border-subtle)] pt-3 font-mono text-[11px] text-[var(--q-text-tertiary)]">
              <div className="text-[10px] tracking-[0.06em] uppercase">
                Representation Conventions
              </div>
              <div>
                Basis bit ordering:{' '}
                <span className="text-[var(--q-text-secondary)]">
                  {activeResult?.basis_order ?? 'little_endian_rightmost_q0'}
                </span>
              </div>
              {activeResult?.measurement_mapping && (
                <div>
                  Mapped measurements:{' '}
                  <span className="text-[var(--q-text-secondary)]">
                    {activeResult.measurement_mapping.length} operation(s) across{' '}
                    {activeResult.num_clbits} clbit(s)
                  </span>
                </div>
              )}
              {normalizationCheck && (
                <div>
                  Norm sum(|α|²):{' '}
                  <span className="text-[var(--q-text-secondary)] tabular-nums">
                    {normalizationCheck.normSquared.toFixed(6)}
                  </span>
                </div>
              )}
            </div>

            {/* Contextual Navigation Links */}
            <div className="flex flex-wrap gap-2 border-t border-[var(--q-border-subtle)] pt-3">
              <Link to="/studio">
                <Button variant="ghost" size="compact">
                  Open Circuit Studio
                </Button>
              </Link>
              <Link to="/code-lab">
                <Button variant="ghost" size="compact">
                  Open Code Lab
                </Button>
              </Link>
              {isAuthenticated && (
                <Link to="/workspace">
                  <Button variant="ghost" size="compact">
                    My Workspace
                  </Button>
                </Link>
              )}
            </div>
          </Surface>
        </aside>
      </div>
    </section>
  );
}
