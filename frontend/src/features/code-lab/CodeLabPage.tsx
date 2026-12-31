import {
  AlertCircle,
  BookOpen,
  Code2,
  Cpu,
  FlaskConical,
  LogIn,
  Play,
  RefreshCw,
  Save,
  Sparkles,
} from 'lucide-react';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import {
  Link,
  UNSAFE_DataRouterContext,
  useBlocker,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
} from 'react-router-dom';
import { Stack } from '../../components/layout';
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  Input,
  PageHeading,
  Surface,
  Tabs,
  useToast,
} from '../../components/ui';
import {
  defaultSimulationApi,
  type CodeLabExampleItem,
  type ExecutionMode,
  type FromQiskitSubsetData,
} from '../../lib/api/simulation';
import { defaultStudioApi } from '../../lib/api/studio';
import { useAuth } from '../../lib/auth/useAuth';
import {
  canonicalJsonForFingerprint,
  clearCodeLabReturnSnapshot,
  consumeStudioToCodeLabHandoff,
  peekCodeLabReturnSnapshot,
  storeCodeLabReturnSnapshot,
  storeCodeLabToStudioHandoff,
} from '../simulation/handoff';
import { SimulationResultsPanel } from '../simulation/SimulationResultsPanel';
import { useSimulationRunner } from '../simulation/useSimulationRunner';
import { CircuitPreviewSvg } from '../studio/components/CircuitPreviewSvg';
import type { CanonicalCircuitIR } from '../studio/circuitIr';
import { CodeEditorSurface } from './CodeEditorSurface';

const CODE_DRAFT_STORAGE_KEY = 'quriosity.codeLab.guestDraft.v1';

const FALLBACK_STARTER_SOURCE = `# Bell State Entanglement (Qiskit Subset)
from qiskit import QuantumCircuit

qc = QuantumCircuit(2, 2, name="Bell State")
qc.h(0)
qc.cx(0, 1)
qc.measure(0, 0)
qc.measure(1, 1)
`;

function CodeLabDataRouterBlocker({
  when,
  bypassRef,
  onBlocked,
}: {
  when: boolean;
  bypassRef: MutableRefObject<boolean>;
  onBlocked: (controls: { proceed: () => void; reset: () => void } | null) => void;
}) {
  const whenRef = useRef(when);
  whenRef.current = when;

  const shouldBlock = useCallback(
    ({
      currentLocation,
      nextLocation,
    }: {
      currentLocation: { pathname: string };
      nextLocation: { pathname: string };
    }) => {
      if (!whenRef.current || bypassRef.current) return false;
      if (nextLocation.pathname.startsWith('/auth/')) return false;
      return currentLocation.pathname !== nextLocation.pathname;
    },
    [bypassRef],
  );

  const blocker = useBlocker(shouldBlock);

  useEffect(() => {
    if (blocker.state === 'blocked') {
      onBlocked({
        proceed: () => blocker.proceed(),
        reset: () => blocker.reset(),
      });
    } else {
      onBlocked(null);
    }
  }, [blocker, onBlocked]);

  return null;
}

export function CodeLabPage() {
  const { experimentId } = useParams<{ experimentId?: string }>();
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const { user, isAuthenticated, withAccessToken } = useAuth();
  const { pushToast } = useToast();

  const shouldRestoreFromVisualize =
    Boolean((location.state as { restoreFromVisualize?: boolean } | null)?.restoreFromVisualize) ||
    (navigationType === 'POP' && location.key !== 'default');

  const initialReturnSnap =
    user && isAuthenticated && shouldRestoreFromVisualize
      ? peekCodeLabReturnSnapshot(user.id, experimentId ?? null)
      : null;

  const [experimentName, setExperimentName] = useState(
    () => initialReturnSnap?.name ?? 'Bell State',
  );
  const [source, setSource] = useState<string>(
    () => initialReturnSnap?.source ?? FALLBACK_STARTER_SOURCE,
  );
  const [savedRevision, setSavedRevision] = useState<number | null>(
    () => initialReturnSnap?.revision ?? null,
  );
  const [savedArtifactId, setSavedArtifactId] = useState<string | null>(
    () => initialReturnSnap?.artifactId ?? experimentId ?? null,
  );
  const [savedBaselineKey, setSavedBaselineKey] = useState<string>(
    () => initialReturnSnap?.savedBaselineKey ?? '',
  );
  const [saving, setSaving] = useState(false);
  const [loadingArtifact, setLoadingArtifact] = useState(
    () => Boolean(experimentId) && !initialReturnSnap,
  );
  const [artifactError, setArtifactError] = useState<string | null>(null);

  const [examples, setExamples] = useState<CodeLabExampleItem[]>([]);
  const [selectedExampleId, setSelectedExampleId] = useState<string>('');
  const [executionMode, setExecutionMode] = useState<ExecutionMode>(
    () => initialReturnSnap?.executionMode ?? 'shot_based',
  );
  const [shots, setShots] = useState<number>(() => initialReturnSnap?.shots ?? 1024);
  const [preMeasOptIn, setPreMeasOptIn] = useState<boolean>(
    () => initialReturnSnap?.preMeasOptIn ?? false,
  );

  const [converting, setConverting] = useState(false);
  const [conversion, setConversion] = useState<FromQiskitSubsetData | null>(null);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'results' | 'circuit' | 'guide'>(() =>
    initialReturnSnap ? 'results' : 'circuit',
  );
  const [mobileView, setMobileView] = useState<'editor' | 'output' | 'examples'>('editor');

  const mountedRef = useRef(true);
  const bypassNavRef = useRef(false);
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);
  const activeUserIdRef = useRef<string | null>(user?.id ?? null);
  const convertTimerRef = useRef<number | null>(null);
  const convertSeqRef = useRef(0);

  const hasDataRouter = useContext(UNSAFE_DataRouterContext) !== null;

  const currentSnapshotKey = useMemo(
    () => `${experimentName}::${executionMode}::${shots}::${preMeasOptIn}::${source}`,
    [experimentName, executionMode, shots, preMeasOptIn, source],
  );
  const isDirty =
    savedArtifactId !== null && savedBaselineKey !== '' && savedBaselineKey !== currentSnapshotKey;

  const currentSignature = useMemo(() => {
    if (conversion?.valid && conversion.parsed_circuit) {
      return `${executionMode}:${shots}:${preMeasOptIn}:${canonicalJsonForFingerprint(conversion.parsed_circuit)}`;
    }
    return `${executionMode}:${shots}:${preMeasOptIn}:${source}`;
  }, [conversion, executionMode, shots, preMeasOptIn, source]);

  const {
    activeRun,
    recentRuns,
    submitting,
    cancelling,
    submitError,
    isResultStale,
    submitRun,
    cancelActiveRun,
    clearRunState,
    refreshRecentRuns,
    loadRunById,
  } = useSimulationRunner({
    currentSignature,
    sourceArtifactId: savedArtifactId,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (convertTimerRef.current !== null) {
        window.clearTimeout(convertTimerRef.current);
      }
    };
  }, []);

  // Load curated starter examples from public backend catalog.
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await defaultSimulationApi.listCodeLabExamples(controller.signal);
        if (!mountedRef.current || controller.signal.aborted) return;
        setExamples(res.examples);
      } catch {
        // Keep fallback starter functional even if examples list cannot load.
      }
    })();
    return () => controller.abort();
  }, []);

  // Consume one-time Studio -> Code Lab handoff, return snapshot cleanup, or guest draft on initial mount.
  useEffect(() => {
    if (experimentId) return;
    if (!shouldRestoreFromVisualize) {
      clearCodeLabReturnSnapshot();
    } else if (isAuthenticated && user) {
      const returnSnap = peekCodeLabReturnSnapshot(user.id, null);
      if (returnSnap) {
        setExperimentName(returnSnap.name);
        setSource(returnSnap.source);
        setExecutionMode(returnSnap.executionMode);
        setShots(returnSnap.shots);
        setPreMeasOptIn(returnSnap.preMeasOptIn);
        setRightTab('results');
        const t = window.setTimeout(() => clearCodeLabReturnSnapshot(), 250);
        return () => window.clearTimeout(t);
      }
    }
    const handoff = consumeStudioToCodeLabHandoff();
    if (handoff) {
      setExperimentName(handoff.name);
      setSource(handoff.source);
      setSavedArtifactId(null);
      setSavedRevision(null);
      setRightTab('circuit');
      pushToast({
        title: 'Loaded circuit into Code Lab',
        description: `Translated "${handoff.name}" into the supported Qiskit subset.`,
        tone: 'info',
      });
      return;
    }
    try {
      const savedGuest = sessionStorage.getItem(CODE_DRAFT_STORAGE_KEY);
      if (savedGuest) {
        const parsed = JSON.parse(savedGuest) as {
          name?: string;
          source?: string;
          mode?: ExecutionMode;
          shots?: number;
        };
        if (typeof parsed.source === 'string' && parsed.source.trim()) {
          setSource(parsed.source);
          if (parsed.name) setExperimentName(parsed.name);
          if (parsed.mode) setExecutionMode(parsed.mode);
          if (typeof parsed.shots === 'number') setShots(parsed.shots);
        }
      }
    } catch {
      // Ignore invalid session storage draft.
    }
  }, [experimentId, isAuthenticated, user, shouldRestoreFromVisualize, pushToast]);

  // Clear owner-scoped state immediately upon logout or account switch.
  useEffect(() => {
    const nextUid = isAuthenticated && user ? user.id : null;
    activeUserIdRef.current = nextUid;
    if (prevUserIdRef.current !== null && prevUserIdRef.current !== nextUid) {
      try {
        sessionStorage.removeItem(CODE_DRAFT_STORAGE_KEY);
      } catch {
        // Ignore storage error cleanly.
      }
      clearRunState();
      setSavedArtifactId(null);
      setSavedRevision(null);
      setSavedBaselineKey('');
      if (experimentId) {
        navigate('/code-lab', { replace: true });
      }
    }
    prevUserIdRef.current = nextUid;
  }, [isAuthenticated, user, experimentId, navigate, clearRunState]);

  // Load saved code experiment when visiting /code-lab/experiments/:experimentId.
  useEffect(() => {
    if (!experimentId || !isAuthenticated || !user) {
      setLoadingArtifact(false);
      return;
    }
    const returnSnap = shouldRestoreFromVisualize
      ? peekCodeLabReturnSnapshot(user.id, experimentId)
      : null;
    if (!shouldRestoreFromVisualize) {
      clearCodeLabReturnSnapshot();
    }
    if (returnSnap) {
      setSavedArtifactId(experimentId);
      setSavedRevision(returnSnap.revision);
      setSavedBaselineKey(returnSnap.savedBaselineKey);
      setExperimentName(returnSnap.name);
      setSource(returnSnap.source);
      setExecutionMode(returnSnap.executionMode);
      setShots(returnSnap.shots);
      setPreMeasOptIn(returnSnap.preMeasOptIn);
      setRightTab('results');
      setLoadingArtifact(false);
      void refreshRecentRuns();
      const t = window.setTimeout(() => clearCodeLabReturnSnapshot(), 250);
      return () => window.clearTimeout(t);
    }
    const uid = user.id;
    const controller = new AbortController();
    setLoadingArtifact(true);
    setArtifactError(null);
    void (async () => {
      try {
        const detail = await withAccessToken((token) =>
          defaultStudioApi.getCodeArtifact(token, experimentId, controller.signal),
        );
        if (!mountedRef.current || controller.signal.aborted || activeUserIdRef.current !== uid) {
          return;
        }
        const p = detail.payload;
        setSavedArtifactId(detail.id);
        setSavedRevision(detail.revision);
        setExperimentName(p.name);
        setSource(p.source);
        setExecutionMode(p.preferred_mode);
        setShots(p.preferred_shots);
        setPreMeasOptIn(p.pre_measurement_statevector);
        setSavedBaselineKey(
          `${p.name}::${p.preferred_mode}::${p.preferred_shots}::${p.pre_measurement_statevector}::${p.source}`,
        );
        void refreshRecentRuns();
      } catch (err) {
        if (!mountedRef.current || controller.signal.aborted) return;
        setArtifactError(
          err instanceof Error ? err.message : 'Unable to load saved code experiment.',
        );
      } finally {
        if (mountedRef.current) setLoadingArtifact(false);
      }
    })();
    return () => controller.abort();
  }, [
    experimentId,
    isAuthenticated,
    user,
    shouldRestoreFromVisualize,
    withAccessToken,
    refreshRecentRuns,
  ]);

  // Live debounced AST conversion & IR verification on edits.
  const runConversion = useCallback(async (srcText: string, nameHint: string) => {
    const seq = ++convertSeqRef.current;
    setConverting(true);
    setConvertError(null);
    try {
      const res = await defaultSimulationApi.convertQiskitSubset(srcText, nameHint);
      if (!mountedRef.current || seq !== convertSeqRef.current) return;
      setConversion(res);
    } catch (err) {
      if (!mountedRef.current || seq !== convertSeqRef.current) return;
      setConvertError(
        err instanceof Error ? err.message : 'Unable to validate Qiskit subset code.',
      );
    } finally {
      if (mountedRef.current && seq === convertSeqRef.current) {
        setConverting(false);
      }
    }
  }, []);

  useEffect(() => {
    if (convertTimerRef.current !== null) {
      window.clearTimeout(convertTimerRef.current);
    }
    convertTimerRef.current = window.setTimeout(() => {
      void runConversion(source, experimentName);
    }, 320);
    return () => {
      if (convertTimerRef.current !== null) {
        window.clearTimeout(convertTimerRef.current);
      }
    };
  }, [source, experimentName, runConversion]);

  // Persist edited guest draft across sign-in navigation without polluting untouched visits.
  useEffect(() => {
    if (isAuthenticated || experimentId) return;
    const isDefaultUntouched =
      experimentName === 'Bell State' &&
      source === FALLBACK_STARTER_SOURCE &&
      executionMode === 'shot_based' &&
      shots === 1024 &&
      !preMeasOptIn;
    try {
      if (isDefaultUntouched || !source.trim()) {
        sessionStorage.removeItem(CODE_DRAFT_STORAGE_KEY);
      } else {
        sessionStorage.setItem(
          CODE_DRAFT_STORAGE_KEY,
          JSON.stringify({ name: experimentName, source, mode: executionMode, shots }),
        );
      }
    } catch {
      // Ignore storage error cleanly.
    }
  }, [isAuthenticated, experimentId, experimentName, source, executionMode, shots, preMeasOptIn]);

  const [blockedControls, setBlockedControls] = useState<{
    proceed: () => void;
    reset: () => void;
  } | null>(null);
  const handleBlockedChange = useCallback(
    (controls: { proceed: () => void; reset: () => void } | null) => {
      setBlockedControls(controls);
    },
    [],
  );

  const parsedCircuit: CanonicalCircuitIR | null = conversion?.parsed_circuit ?? null;
  const activeDiagnostics = conversion?.diagnostics ?? [];

  async function handleRunSimulation() {
    if (!isAuthenticated || !user) return;
    setRightTab('results');
    setMobileView('output');
    await submitRun(
      {
        input_type: 'qiskit_subset',
        execution_mode: executionMode,
        shots: executionMode === 'shot_based' ? shots : null,
        pre_measurement_statevector: preMeasOptIn,
        source,
        fallback_name: experimentName.trim() || 'Code Experiment',
        source_artifact_id: savedArtifactId,
        source_artifact_revision: savedRevision,
      },
      currentSignature,
    );
  }

  async function handleSaveExperiment(forceCopy = false) {
    if (!isAuthenticated || !user) return;
    const cleanName = experimentName.trim() || 'Untitled Experiment';
    setSaving(true);
    try {
      const payload = {
        schema_version: '1.0' as const,
        name: cleanName,
        source,
        preferred_mode: executionMode,
        preferred_shots: shots,
        pre_measurement_statevector: preMeasOptIn,
      };
      const saved =
        savedArtifactId && savedRevision !== null && !forceCopy
          ? await withAccessToken((token) =>
              defaultStudioApi.updateCodeArtifact(token, savedArtifactId, {
                expected_revision: savedRevision,
                name: cleanName,
                code_experiment: payload,
              }),
            )
          : await withAccessToken((token) => defaultStudioApi.createCodeArtifact(token, payload));

      if (!mountedRef.current) return;
      try {
        sessionStorage.removeItem(CODE_DRAFT_STORAGE_KEY);
      } catch {
        // Ignore
      }
      setSavedArtifactId(saved.id);
      setSavedRevision(saved.revision);
      setSavedBaselineKey(`${cleanName}::${executionMode}::${shots}::${preMeasOptIn}::${source}`);
      pushToast({
        title: 'Experiment saved',
        description: `"${saved.name}" saved at revision ${saved.revision}.`,
        tone: 'success',
      });
      if (experimentId !== saved.id) {
        bypassNavRef.current = true;
        navigate(`/code-lab/experiments/${saved.id}`, { replace: true });
        window.setTimeout(() => {
          bypassNavRef.current = false;
        }, 0);
      }
    } catch (err) {
      pushToast({
        title: 'Could not save experiment',
        description: err instanceof Error ? err.message : 'Save failed.',
        tone: 'danger',
      });
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }

  function handleSelectExample(exId: string) {
    const found = examples.find((e) => e.id === exId);
    if (!found) return;
    setSelectedExampleId(exId);
    setExperimentName(found.title);
    setSource(found.source);
    setExecutionMode(found.recommended_mode);
    setShots(found.recommended_shots || 1024);
    setPreMeasOptIn(false);
    setRightTab('circuit');
  }

  function handleOpenInStudio() {
    if (!parsedCircuit) {
      pushToast({
        title: 'Resolve subset diagnostics first',
        description: 'Convert to a valid circuit before opening in Circuit Studio.',
        tone: 'warning',
      });
      return;
    }
    storeCodeLabToStudioHandoff(parsedCircuit);
    bypassNavRef.current = true;
    navigate('/studio');
  }

  const loginReturnHref = `/auth/login?next=${encodeURIComponent(location.pathname)}`;

  return (
    <section aria-labelledby="codelab-heading" className="q-fade-in">
      <Stack gap={5}>
        <div className="flex flex-col gap-3 border-b border-[var(--q-border-subtle)] pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge tone="info">Supported Qiskit Subset</Badge>
              <Badge tone="success">AST-Verified · Isolated Aer</Badge>
            </div>
            <PageHeading
              id="codelab-heading"
              eyebrow="Code Lab"
              title="Python & Qiskit Code Lab"
              lead="Author circuits using Quriosity's safe Qiskit subset, verify AST diagnostics live, convert between code and visual circuits, and execute in an isolated Qiskit Aer worker."
            />
          </div>
          {savedArtifactId && savedRevision !== null && (
            <Badge tone={isDirty ? 'warning' : 'success'}>
              {isDirty ? `Unsaved edits · rev ${savedRevision}` : `Saved · rev ${savedRevision}`}
            </Badge>
          )}
        </div>

        {artifactError && (
          <Alert tone="danger" title="Saved experiment unavailable">
            {artifactError}
          </Alert>
        )}

        {/* Controls & Action Toolbar */}
        <Surface tone="raised" padded="compact" className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-full min-w-[200px] sm:w-56">
              <label htmlFor="codelab-experiment-name" className="sr-only">
                Experiment name
              </label>
              <Input
                id="codelab-experiment-name"
                aria-label="Experiment name"
                value={experimentName}
                maxLength={120}
                onChange={(e) => setExperimentName(e.target.value)}
                placeholder="Experiment name"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="codelab-example-select" className="sr-only">
                Curated educational examples
              </label>
              <select
                id="codelab-example-select"
                aria-label="Curated examples"
                value={selectedExampleId}
                onChange={(e) => handleSelectExample(e.target.value)}
                className="h-[var(--q-control-h-compact)] rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] bg-[var(--q-surface-base)] px-2.5 font-sans text-xs text-[var(--q-text-primary)]"
              >
                <option value="" disabled>
                  Load educational example…
                </option>
                {examples.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="codelab-mode-select"
                className="font-mono text-xs text-[var(--q-text-secondary)]"
              >
                Mode:
              </label>
              <select
                id="codelab-mode-select"
                aria-label="Execution mode"
                value={executionMode}
                onChange={(e) => setExecutionMode(e.target.value as ExecutionMode)}
                className="h-[var(--q-control-h-compact)] rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] bg-[var(--q-surface-base)] px-2.5 font-mono text-xs text-[var(--q-text-primary)]"
              >
                <option value="shot_based">Shot-based (Aer sampling)</option>
                <option value="statevector">Statevector (exact α)</option>
                <option value="validation_only">Validation only</option>
              </select>

              {executionMode === 'shot_based' && (
                <>
                  <label
                    htmlFor="codelab-shots-select"
                    className="font-mono text-xs text-[var(--q-text-secondary)]"
                  >
                    Shots:
                  </label>
                  <select
                    id="codelab-shots-select"
                    aria-label="Shot count"
                    value={String(shots)}
                    onChange={(e) => setShots(Number(e.target.value))}
                    className="h-[var(--q-control-h-compact)] rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] bg-[var(--q-surface-base)] px-2.5 font-mono text-xs text-[var(--q-text-primary)]"
                  >
                    <option value="256">256</option>
                    <option value="1024">1024</option>
                    <option value="2048">2048</option>
                    <option value="4096">4096</option>
                    <option value="8192">8192</option>
                  </select>
                </>
              )}

              {executionMode === 'statevector' && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-xs text-[var(--q-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={preMeasOptIn}
                    onChange={(e) => setPreMeasOptIn(e.target.checked)}
                  />
                  Pre-measurement statevector
                </label>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--q-border-subtle)] pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="compact"
                onClick={() => void runConversion(source, experimentName)}
                loading={converting}
                loadingLabel="Parsing…"
                leadingIcon={<RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />}
              >
                Convert to Circuit
              </Button>
              <Button
                variant="secondary"
                size="compact"
                disabled={!parsedCircuit}
                onClick={handleOpenInStudio}
                leadingIcon={<Cpu aria-hidden="true" className="h-3.5 w-3.5" />}
              >
                Open in Circuit Studio
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isAuthenticated ? (
                <>
                  <Button
                    variant="secondary"
                    size="compact"
                    loading={saving}
                    loadingLabel="Saving…"
                    onClick={() => void handleSaveExperiment(false)}
                    leadingIcon={<Save aria-hidden="true" className="h-3.5 w-3.5" />}
                  >
                    Save experiment
                  </Button>
                  {savedArtifactId && (
                    <Button
                      variant="ghost"
                      size="compact"
                      disabled={saving}
                      onClick={() => void handleSaveExperiment(true)}
                    >
                      Save copy
                    </Button>
                  )}
                  <Button
                    variant="primary"
                    size="compact"
                    loading={submitting}
                    loadingLabel="Submitting…"
                    disabled={!conversion?.valid}
                    onClick={() => void handleRunSimulation()}
                    leadingIcon={<Play aria-hidden="true" className="h-3.5 w-3.5" />}
                  >
                    Run Simulation
                  </Button>
                </>
              ) : (
                <Link
                  to={loginReturnHref}
                  onClick={() => {
                    bypassNavRef.current = true;
                  }}
                  className="inline-flex min-h-[var(--q-control-h-compact)] items-center gap-1.5 rounded-[var(--q-radius-small)] bg-[var(--q-action-primary-bg)] px-3 font-sans text-xs font-medium text-[var(--q-action-primary-fg)] no-underline hover:bg-[var(--q-action-primary-hover)] hover:text-[var(--q-action-primary-fg)]"
                >
                  <LogIn aria-hidden="true" className="h-3.5 w-3.5" />
                  Sign in to simulate &amp; save
                </Link>
              )}
            </div>
          </div>
        </Surface>

        {/* Mobile view selector (<1024px) */}
        <div className="flex flex-wrap gap-2 lg:hidden">
          <Button
            variant={mobileView === 'editor' ? 'primary' : 'secondary'}
            size="compact"
            onClick={() => setMobileView('editor')}
          >
            Code Editor
          </Button>
          <Button
            variant={mobileView === 'output' ? 'primary' : 'secondary'}
            size="compact"
            onClick={() => setMobileView('output')}
          >
            Circuit &amp; Output
          </Button>
          <Button
            variant={mobileView === 'examples' ? 'primary' : 'secondary'}
            size="compact"
            onClick={() => setMobileView('examples')}
          >
            Subset Guide
          </Button>
        </div>

        {/* Main Responsive Split Workspace */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          {/* Left: Monaco Editor + Live AST Diagnostics */}
          <div
            className={`space-y-4 lg:col-span-6 ${mobileView === 'editor' ? 'block' : 'hidden lg:block'}`}
          >
            {loadingArtifact ? (
              <Surface tone="raised" padded="standard">
                <p className="m-0 font-mono text-xs text-[var(--q-text-secondary)]">
                  Loading saved code experiment…
                </p>
              </Surface>
            ) : (
              <CodeEditorSurface
                value={source}
                onChange={setSource}
                diagnostics={activeDiagnostics}
              />
            )}

            {convertError && (
              <Alert tone="danger" title="Subset conversion request failed">
                {convertError}
              </Alert>
            )}

            <Surface tone="raised" padded="standard" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
                  <Code2 aria-hidden="true" className="h-3.5 w-3.5 text-[var(--q-sea-green)]" />
                  AST Subset Diagnostics
                </span>
                <Badge tone={conversion?.valid ? 'success' : 'danger'}>
                  {conversion?.valid
                    ? 'Valid Qiskit Subset'
                    : `${activeDiagnostics.length} Diagnostic(s)`}
                </Badge>
              </div>

              {activeDiagnostics.length === 0 ? (
                <p className="m-0 text-xs text-[var(--q-text-secondary)]">
                  {conversion?.summary
                    ? `Parsed cleanly: ${conversion.summary.num_qubits} qubits, ${conversion.summary.num_clbits} clbits, ${conversion.summary.gate_count} gates, ${conversion.summary.measurement_count} measurements.`
                    : 'Write or select an example program to verify syntax and gate operations.'}
                </p>
              ) : (
                <ul className="m-0 list-none space-y-2 p-0">
                  {activeDiagnostics.map((d, idx) => (
                    <li
                      key={`${d.code}-${d.line}-${idx}`}
                      className="rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] p-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="danger">{d.code}</Badge>
                        <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
                          Line {d.line}, Col {d.column}
                        </span>
                      </div>
                      <p className="m-0 mt-1 text-[var(--q-text-primary)]">{d.message}</p>
                      {d.suggested_alternative && (
                        <p className="m-0 mt-0.5 text-[11px] text-[var(--q-text-tertiary)]">
                          Suggestion: {d.suggested_alternative}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Surface>
          </div>

          {/* Right: Live Circuit SVG Preview + Simulation Results + Documented Subset Guide */}
          <div
            className={`space-y-4 lg:col-span-6 ${mobileView === 'output' || mobileView === 'examples' ? 'block' : 'hidden lg:block'}`}
          >
            <Tabs
              ariaLabel="Code Lab circuit, output, and subset guide"
              value={mobileView === 'examples' ? 'guide' : rightTab}
              onValueChange={(val) => {
                setMobileView('output');
                setRightTab(val as 'results' | 'circuit' | 'guide');
              }}
              items={[
                {
                  value: 'results',
                  label: activeRun
                    ? `Simulation Output (${activeRun.status})`
                    : 'Simulation Output',
                  content: (
                    <div className="pt-3">
                      {!isAuthenticated ? (
                        <Alert tone="info" title="Sign in for isolated Qiskit Aer execution">
                          <div className="space-y-2">
                            <p className="m-0">
                              Public Code Lab visitors can edit programs, validate the AST subset,
                              inspect live circuit previews, and open circuits in Studio without an
                              account. Sign in to run simulations in the isolated worker and save
                              experiments.
                            </p>
                            <Link
                              to={loginReturnHref}
                              onClick={() => {
                                bypassNavRef.current = true;
                              }}
                              className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[var(--q-coral)]"
                            >
                              Sign in to Quriosity →
                            </Link>
                          </div>
                        </Alert>
                      ) : (
                        <SimulationResultsPanel
                          activeRun={activeRun}
                          recentRuns={recentRuns}
                          submitting={submitting}
                          cancelling={cancelling}
                          submitError={submitError}
                          isResultStale={isResultStale}
                          onRetry={() => void handleRunSimulation()}
                          onCancel={() => void cancelActiveRun()}
                          onVisualize={
                            activeRun && user
                              ? () => {
                                  storeCodeLabReturnSnapshot({
                                    userId: user.id,
                                    artifactId: savedArtifactId,
                                    revision: savedRevision,
                                    savedBaselineKey,
                                    name: experimentName,
                                    source,
                                    executionMode,
                                    shots,
                                    preMeasOptIn,
                                  });
                                  bypassNavRef.current = true;
                                  navigate(`/visualize/${activeRun.id}`, {
                                    state: {
                                      fromLabel: 'Code Lab',
                                      fromPath: savedArtifactId
                                        ? `/code-lab/experiments/${savedArtifactId}`
                                        : '/code-lab',
                                      sourceStale: isResultStale,
                                    },
                                  });
                                  window.setTimeout(() => {
                                    bypassNavRef.current = false;
                                  }, 0);
                                }
                              : undefined
                          }
                          onSelectRecentRun={(rid) => void loadRunById(rid)}
                        />
                      )}
                    </div>
                  ),
                },
                {
                  value: 'circuit',
                  label: parsedCircuit
                    ? `Converted Circuit (${parsedCircuit.num_qubits}q)`
                    : 'Converted Circuit',
                  content: (
                    <div className="space-y-3 pt-3">
                      {parsedCircuit ? (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-[var(--q-text-secondary)]">
                            <span>
                              {parsedCircuit.name} · {parsedCircuit.num_qubits} qubits ·{' '}
                              {parsedCircuit.num_clbits} clbits
                            </span>
                            <Button variant="ghost" size="compact" onClick={handleOpenInStudio}>
                              Edit in Studio →
                            </Button>
                          </div>
                          <CircuitPreviewSvg circuit={parsedCircuit} />
                        </>
                      ) : (
                        <Surface
                          tone="raised"
                          padded="standard"
                          className="flex items-start gap-2.5"
                        >
                          <AlertCircle
                            aria-hidden="true"
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--q-amber)]"
                          />
                          <p className="m-0 text-xs text-[var(--q-text-secondary)]">
                            Fix the highlighted subset diagnostics to preview the converted circuit
                            diagram.
                          </p>
                        </Surface>
                      )}
                    </div>
                  ),
                },
                {
                  value: 'guide',
                  label: 'Supported Subset',
                  content: (
                    <Surface tone="raised" padded="standard" className="mt-3 space-y-3 text-xs">
                      <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.06em] text-[var(--q-sea-green)] uppercase">
                        <BookOpen aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Supported V1 Qiskit Subset Specification</span>
                      </div>
                      <p className="m-0 leading-relaxed text-[var(--q-text-secondary)]">
                        Quriosity parses your Python snippet statically via AST without executing
                        arbitrary Python constructs (`eval`, `exec`, loops, user functions, or
                        custom imports are cleanly rejected with line/column diagnostics).
                      </p>
                      <ul className="m-0 list-disc space-y-1.5 pl-4 text-[var(--q-text-secondary)]">
                        <li>
                          <strong>Imports:</strong> <code>from qiskit import QuantumCircuit</code>,{' '}
                          <code>import math</code>, <code>from math import pi, tau</code>
                        </li>
                        <li>
                          <strong>Construction:</strong> Single{' '}
                          <code>
                            qc = QuantumCircuit(num_qubits[, num_clbits][, name=&quot;...&quot;])
                          </code>
                        </li>
                        <li>
                          <strong>Gates:</strong>{' '}
                          <code>x, y, z, h, s, t, rx, ry, rz, cx, cz, swap, ccx</code> with integer
                          literal wire indices and finite numeric or <code>math.pi</code>{' '}
                          expressions
                        </li>
                        <li>
                          <strong>Measurement:</strong> Explicit{' '}
                          <code>qc.measure(qubit, clbit)</code> (shot-based runs require explicit
                          measurements; Qiskit bitstrings use <code>c_&#123;n-1&#125;...c_0</code>{' '}
                          big-endian ordering).
                        </li>
                      </ul>
                      <div className="flex items-center gap-2 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] p-2.5 font-mono text-[11px] text-[var(--q-text-tertiary)]">
                        <FlaskConical
                          aria-hidden="true"
                          className="h-3.5 w-3.5 shrink-0 text-[var(--q-coral)]"
                        />
                        <span>
                          <Sparkles aria-hidden="true" className="mr-1 inline h-3 w-3" />
                          Statevector mode supports up to 12 qubits; shot-based supports up to 16
                          qubits &amp; 8,192 shots.
                        </span>
                      </div>
                    </Surface>
                  ),
                },
              ]}
            />
          </div>
        </div>
      </Stack>

      {hasDataRouter && (
        <CodeLabDataRouterBlocker
          when={isDirty}
          bypassRef={bypassNavRef}
          onBlocked={handleBlockedChange}
        />
      )}

      {blockedControls !== null && (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) blockedControls.reset();
          }}
          title="Discard unsaved Code Lab changes?"
          description="You have unsaved edits in your Code Lab experiment."
          confirmLabel="Leave Code Lab"
          confirmVariant="destructive"
          onConfirm={() => {
            bypassNavRef.current = true;
            blockedControls.proceed();
          }}
        />
      )}
    </section>
  );
}
