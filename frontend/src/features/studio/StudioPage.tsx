import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { SlidersHorizontal, Wrench } from 'lucide-react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Button,
  ConfirmDialog,
  Dialog,
  ErrorState,
  LoadingState,
  PageHeading,
  useToast,
} from '../../components/ui';
import { ApiClientError } from '../../lib/api/client';
import { defaultStudioApi } from '../../lib/api/studio';
import { useAuth } from '../../lib/auth/useAuth';
import {
  addClbit,
  addOperation,
  addQubit,
  clearCircuitOperations,
  computeCircuitSummary,
  createEmptyCircuit,
  createOperationId,
  moveOperation,
  removeClbit,
  removeOperation,
  removeQubit,
  renameCircuit,
  reorderOperationStep,
  serializeCircuit,
  updateOperation,
  type CanonicalCircuitIR,
  type CircuitCodegenResult,
  type CircuitValidationResult,
  type GateId,
  GATE_BY_ID,
} from './circuitIr';
import { validateCircuitLocally } from './circuitValidator';
import { CircuitCanvas, type MultiStepPlacementState } from './components/CircuitCanvas';
import { GateInspector } from './components/GateInspector';
import { GatePalette } from './components/GatePalette';
import { StudioToolbar } from './components/StudioToolbar';
import { ValidationCodePanel } from './components/ValidationCodePanel';
import { clearGuestStudioDraft, loadGuestStudioDraft, saveGuestStudioDraft } from './draftStorage';
import { getStarterExampleById } from './starterExamples';
import { createInitialStudioState, isStudioDirty, studioReducer } from './studioReducer';

type PendingDiscardAction =
  | { type: 'clear' }
  | { type: 'reset' }
  | { type: 'starter'; exampleId: string }
  | { type: 'navigate'; href: string };

type PendingWireCascade =
  | { kind: 'qubit'; index: number; opCount: number }
  | { kind: 'clbit'; index: number; opCount: number };

export function StudioPage() {
  const { circuitId } = useParams<{ circuitId?: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, isInitializing, user, withAccessToken } = useAuth();
  const { pushToast } = useToast();

  const [state, dispatch] = useReducer(studioReducer, undefined, () => {
    if (!circuitId) {
      const exampleParam = searchParams.get('example');
      const starter = exampleParam ? getStarterExampleById(exampleParam) : undefined;
      if (starter) {
        return createInitialStudioState(starter.circuit);
      }
      const restored = loadGuestStudioDraft();
      if (restored) {
        const s = createInitialStudioState(restored);
        return studioReducer(s, { type: 'LOAD_NEW_CIRCUIT', circuit: restored, markDirty: true });
      }
    }
    return createInitialStudioState();
  });

  const [loadingArtifact, setLoadingArtifact] = useState(Boolean(circuitId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadNotFound, setLoadNotFound] = useState(false);

  const [activePlacementGate, setActivePlacementGate] = useState<GateId | null>(null);
  const [draggingGate, setDraggingGate] = useState<GateId | null>(null);
  const [draggingOpId, setDraggingOpId] = useState<string | null>(null);
  const [multiStepPlacement, setMultiStepPlacement] = useState<MultiStepPlacementState | null>(
    null,
  );

  const [panelTab, setPanelTab] = useState<'validation' | 'code'>('validation');
  const [remoteValidation, setRemoteValidation] = useState<CircuitValidationResult | null>(null);
  const [remoteValidating, setRemoteValidating] = useState(false);
  const [remoteValidationError, setRemoteValidationError] = useState<string | null>(null);

  const [codeResult, setCodeResult] = useState<CircuitCodegenResult | null>(null);
  const [codeLoading, setCodeLoading] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [pendingDiscard, setPendingDiscard] = useState<PendingDiscardAction | null>(null);
  const [pendingWireCascade, setPendingWireCascade] = useState<PendingWireCascade | null>(null);

  const bypassNavBlockRef = useRef(false);
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);

  const dirty = isStudioDirty(state);
  const localValidation = useMemo(() => validateCircuitLocally(state.present), [state.present]);
  const activeValidation = remoteValidation ?? localValidation;
  const summary = useMemo(
    () => activeValidation.summary ?? computeCircuitSummary(state.present),
    [activeValidation.summary, state.present],
  );

  const selectedOpIndex = useMemo(
    () => state.present.operations.findIndex((op) => op.id === state.selectedOperationId),
    [state.present.operations, state.selectedOperationId],
  );
  const selectedOp = selectedOpIndex >= 0 ? state.present.operations[selectedOpIndex] : null;

  // Isolate user-owned state on logout or account switch.
  useEffect(() => {
    const nextUid = isAuthenticated && user ? user.id : null;
    if (prevUserIdRef.current !== null && prevUserIdRef.current !== nextUid) {
      clearGuestStudioDraft();
      dispatch({ type: 'LOAD_NEW_CIRCUIT', circuit: createEmptyCircuit() });
    }
    prevUserIdRef.current = nextUid;
  }, [isAuthenticated, user]);

  // Load saved circuit artifact when visiting /studio/circuits/:circuitId.
  const loadSavedCircuit = useCallback(
    async (targetId: string, signal?: AbortSignal) => {
      if (!isAuthenticated) {
        return;
      }
      setLoadingArtifact(true);
      setLoadError(null);
      setLoadNotFound(false);
      try {
        const detail = await withAccessToken((token) =>
          defaultStudioApi.getCircuitArtifact(token, targetId, signal),
        );
        if (signal?.aborted) return;
        dispatch({
          type: 'LOAD_SAVED_ARTIFACT',
          artifactId: detail.id,
          revision: detail.revision,
          circuit: detail.payload,
        });
      } catch (err) {
        if (signal?.aborted) return;
        if (err instanceof ApiClientError && err.status === 404) {
          setLoadNotFound(true);
        } else {
          setLoadError(err instanceof Error ? err.message : 'Could not load saved circuit.');
        }
      } finally {
        if (!signal?.aborted) {
          setLoadingArtifact(false);
        }
      }
    },
    [isAuthenticated, withAccessToken],
  );

  useEffect(() => {
    if (!circuitId) {
      setLoadingArtifact(false);
      setLoadError(null);
      setLoadNotFound(false);
      return;
    }
    if (isInitializing) {
      return;
    }
    if (!isAuthenticated) {
      bypassNavBlockRef.current = true;
      navigate(`/auth/login?next=${encodeURIComponent(location.pathname)}`, { replace: true });
      return;
    }
    const controller = new AbortController();
    void loadSavedCircuit(circuitId, controller.signal);
    return () => controller.abort();
  }, [circuitId, isInitializing, isAuthenticated, location.pathname, navigate, loadSavedCircuit]);

  // Keep guest draft synced for seamless sign-in continuity while unauthenticated.
  useEffect(() => {
    if (!isAuthenticated && !circuitId && dirty) {
      saveGuestStudioDraft(state.present);
    }
  }, [isAuthenticated, circuitId, dirty, state.present]);

  const runServerValidation = useCallback(
    async (circuit: CanonicalCircuitIR, signal?: AbortSignal) => {
      setRemoteValidating(true);
      setRemoteValidationError(null);
      try {
        const res = await defaultStudioApi.validateCircuit(circuit, signal);
        if (!signal?.aborted) {
          setRemoteValidation(res);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setRemoteValidationError(
            err instanceof Error ? err.message : 'Backend validation request failed.',
          );
        }
      } finally {
        if (!signal?.aborted) {
          setRemoteValidating(false);
        }
      }
    },
    [],
  );

  const runCodeGeneration = useCallback(
    async (circuit: CanonicalCircuitIR, signal?: AbortSignal) => {
      setCodeLoading(true);
      setCodeError(null);
      try {
        const res = await defaultStudioApi.toQiskit(circuit, signal);
        if (!signal?.aborted) {
          setCodeResult(res);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setCodeResult(null);
          setCodeError(err instanceof Error ? err.message : 'Failed to generate Qiskit code.');
        }
      } finally {
        if (!signal?.aborted) {
          setCodeLoading(false);
        }
      }
    },
    [],
  );

  // Debounced background server validation when circuit edits settle.
  useEffect(() => {
    setRemoteValidation(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void runServerValidation(state.present, controller.signal);
    }, 280);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [state.present, runServerValidation]);

  // Refresh generated Qiskit code whenever code tab is open.
  useEffect(() => {
    if (panelTab !== 'code') return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void runCodeGeneration(state.present, controller.signal);
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [panelTab, state.present, runCodeGeneration]);

  // Protect against closing browser tab with unsaved work.
  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  // Intercept internal in-app anchor navigation while unsaved work exists.
  useEffect(() => {
    if (!dirty) return;
    const handleLinkClickCapture = (e: MouseEvent) => {
      if (bypassNavBlockRef.current) return;
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }
      const target = e.target as Element | null;
      const anchor = target?.closest('a[href]');
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('http')) return;
      if (href === location.pathname || href.startsWith('/auth/')) return;
      e.preventDefault();
      e.stopPropagation();
      setPendingDiscard({ type: 'navigate', href });
    };
    document.addEventListener('click', handleLinkClickCapture, true);
    return () => document.removeEventListener('click', handleLinkClickCapture, true);
  }, [dirty, location.pathname]);

  // Keyboard shortcuts (Ctrl+Z, Ctrl+Y, Esc, Delete) without intercepting text inputs.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape') {
        setActivePlacementGate(null);
        setMultiStepPlacement(null);
        setDraggingGate(null);
        setDraggingOpId(null);
        return;
      }
      if (inEditable) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        dispatch({ type: 'UNDO' });
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault();
        dispatch({ type: 'REDO' });
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedOperationId) {
        e.preventDefault();
        dispatch({
          type: 'APPLY_CIRCUIT',
          circuit: removeOperation(state.present, state.selectedOperationId),
          selectOpId: null,
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.present, state.selectedOperationId]);

  function placeSingleOrStartMulti(gate: GateId, qubit: number, column: number) {
    const def = GATE_BY_ID[gate];
    if (gate === 'MEASURE') {
      if (state.present.num_clbits === 0) {
        setMultiStepPlacement({ gate: 'MEASURE', targetColumn: column, pickedQubits: [qubit] });
        setActivePlacementGate(null);
        return;
      }
      if (state.present.num_clbits === 1) {
        const newId = createOperationId(state.present.operations);
        const next = addOperation(
          state.present,
          { id: newId, gate: 'MEASURE', qubits: [qubit], clbits: [0], params: [] },
          column,
        );
        dispatch({ type: 'APPLY_CIRCUIT', circuit: next, selectOpId: newId });
        setActivePlacementGate(null);
        setMultiStepPlacement(null);
        return;
      }
      setMultiStepPlacement({ gate: 'MEASURE', targetColumn: column, pickedQubits: [qubit] });
      setActivePlacementGate(null);
      return;
    }

    if (def.num_qubits === 1) {
      const newId = createOperationId(state.present.operations);
      const params = def.num_params === 1 ? [Math.PI / 2] : [];
      const next = addOperation(
        state.present,
        { id: newId, gate, qubits: [qubit], params },
        column,
      );
      dispatch({ type: 'APPLY_CIRCUIT', circuit: next, selectOpId: newId });
      setActivePlacementGate(null);
      setMultiStepPlacement(null);
      return;
    }

    setMultiStepPlacement({ gate, targetColumn: column, pickedQubits: [qubit] });
    setActivePlacementGate(null);
  }

  function handlePickMultiStepQubit(qubit: number) {
    if (!multiStepPlacement || multiStepPlacement.gate === 'MEASURE') return;
    if (multiStepPlacement.pickedQubits.includes(qubit)) {
      pushToast({
        title: 'Duplicate qubit blocked',
        description: `q[${qubit}] is already selected for this ${multiStepPlacement.gate} operation. Choose a different qubit.`,
        tone: 'warning',
      });
      return;
    }
    const def = GATE_BY_ID[multiStepPlacement.gate];
    const nextPicked = [...multiStepPlacement.pickedQubits, qubit];
    if (nextPicked.length < def.num_qubits) {
      setMultiStepPlacement({ ...multiStepPlacement, pickedQubits: nextPicked });
      return;
    }

    const newId = createOperationId(state.present.operations);
    const next = addOperation(
      state.present,
      { id: newId, gate: multiStepPlacement.gate, qubits: nextPicked, params: [] },
      multiStepPlacement.targetColumn,
    );
    dispatch({ type: 'APPLY_CIRCUIT', circuit: next, selectOpId: newId });
    setMultiStepPlacement(null);
  }

  function handlePickMeasureClbit(clbit: number) {
    if (!multiStepPlacement || multiStepPlacement.gate !== 'MEASURE') return;
    const qubit = multiStepPlacement.pickedQubits[0];
    const newId = createOperationId(state.present.operations);
    const next = addOperation(
      state.present,
      { id: newId, gate: 'MEASURE', qubits: [qubit], clbits: [clbit], params: [] },
      multiStepPlacement.targetColumn,
    );
    dispatch({ type: 'APPLY_CIRCUIT', circuit: next, selectOpId: newId });
    setMultiStepPlacement(null);
  }

  function handleMoveOp(opId: string, newQubit: number, targetColumn: number) {
    const existing = state.present.operations.find((op) => op.id === opId);
    if (!existing) return;
    const def = GATE_BY_ID[existing.gate];
    if (def.num_qubits === 1) {
      dispatch({
        type: 'APPLY_CIRCUIT',
        circuit: moveOperation(state.present, opId, { qubits: [newQubit], targetColumn }),
        selectOpId: opId,
      });
      return;
    }
    // Preserve relative wire offsets and operand roles when dragging a multi-qubit gate.
    const delta = newQubit - existing.qubits[0];
    const shifted = existing.qubits.map((q) => q + delta);
    const allInRange = shifted.every((q) => q >= 0 && q < state.present.num_qubits);
    if (!allInRange) {
      dispatch({
        type: 'APPLY_CIRCUIT',
        circuit: moveOperation(state.present, opId, { targetColumn }),
        selectOpId: opId,
      });
      return;
    }
    dispatch({
      type: 'APPLY_CIRCUIT',
      circuit: moveOperation(state.present, opId, { qubits: shifted, targetColumn }),
      selectOpId: opId,
    });
  }

  function handleRemoveQubitRequest(qubitIndex: number) {
    const res = removeQubit(state.present, qubitIndex);
    if (res.blockedByOpIds.length > 0) {
      setPendingWireCascade({
        kind: 'qubit',
        index: qubitIndex,
        opCount: res.blockedByOpIds.length,
      });
      return;
    }
    dispatch({ type: 'APPLY_CIRCUIT', circuit: res.circuit });
  }

  function handleRemoveClbitRequest(clbitIndex: number) {
    const res = removeClbit(state.present, clbitIndex);
    if (res.blockedByOpIds.length > 0) {
      setPendingWireCascade({
        kind: 'clbit',
        index: clbitIndex,
        opCount: res.blockedByOpIds.length,
      });
      return;
    }
    dispatch({ type: 'APPLY_CIRCUIT', circuit: res.circuit });
  }

  async function handleSave(options?: { forceNewCopy?: boolean }) {
    if (!isAuthenticated) return;
    if (!localValidation.valid || !localValidation.normalized_circuit) {
      pushToast({
        title: 'Cannot save invalid circuit',
        description: 'Resolve blocking validation errors before saving.',
        tone: 'danger',
      });
      setPanelTab('validation');
      return;
    }

    const normalizedPayload = localValidation.normalized_circuit;
    dispatch({ type: 'SAVE_START' });
    try {
      const saved =
        state.artifactId && state.revision !== null && !options?.forceNewCopy
          ? await withAccessToken((token) =>
              defaultStudioApi.updateCircuitArtifact(token, state.artifactId!, {
                expected_revision: state.revision!,
                name: normalizedPayload.name,
                circuit: normalizedPayload,
              }),
            )
          : await withAccessToken((token) =>
              defaultStudioApi.createCircuitArtifact(token, normalizedPayload),
            );

      clearGuestStudioDraft();
      dispatch({
        type: 'SAVE_SUCCEEDED',
        artifactId: saved.id,
        revision: saved.revision,
        circuit: saved.payload,
      });
      pushToast({
        title: 'Circuit saved',
        description: `"${saved.name}" saved at revision ${saved.revision}.`,
        tone: 'success',
      });
      if (circuitId !== saved.id) {
        bypassNavBlockRef.current = true;
        navigate(`/studio/circuits/${saved.id}`, { replace: true });
        window.setTimeout(() => {
          bypassNavBlockRef.current = false;
        }, 0);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        const revDetail = err.envelope?.error?.details?.[0]?.current_revision;
        dispatch({
          type: 'SAVE_CONFLICT',
          message: err.message,
          serverRevision: typeof revDetail === 'number' ? revDetail : null,
        });
        pushToast({
          title: 'Concurrent edit conflict',
          description: err.message,
          tone: 'danger',
        });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to save circuit.';
      dispatch({ type: 'SAVE_FAILED', message: msg });
      pushToast({
        title: 'Save failed',
        description: `${msg} Your draft remains intact in the editor.`,
        tone: 'danger',
      });
    }
  }

  function applyDiscardAction(action: PendingDiscardAction) {
    setActivePlacementGate(null);
    setMultiStepPlacement(null);
    if (action.type === 'clear') {
      dispatch({
        type: 'APPLY_CIRCUIT',
        circuit: clearCircuitOperations(state.present),
        selectOpId: null,
      });
      return;
    }
    if (action.type === 'reset') {
      const target = state.savedCircuit ?? createEmptyCircuit();
      dispatch({ type: 'APPLY_CIRCUIT', circuit: target, selectOpId: null });
      return;
    }
    if (action.type === 'starter') {
      const starter = getStarterExampleById(action.exampleId);
      if (starter) {
        clearGuestStudioDraft();
        dispatch({ type: 'LOAD_NEW_CIRCUIT', circuit: starter.circuit });
        if (circuitId) {
          bypassNavBlockRef.current = true;
          navigate('/studio');
          window.setTimeout(() => {
            bypassNavBlockRef.current = false;
          }, 0);
        }
      }
      return;
    }
    if (action.type === 'navigate') {
      bypassNavBlockRef.current = true;
      navigate(action.href);
      window.setTimeout(() => {
        bypassNavBlockRef.current = false;
      }, 0);
    }
  }

  if (loadingArtifact) {
    return <LoadingState label="Loading saved quantum circuit…" />;
  }

  if (loadNotFound) {
    return (
      <ErrorState
        title="Saved circuit not found"
        message="This circuit does not exist or is not accessible from your current account."
        onRetry={() => {
          bypassNavBlockRef.current = true;
          navigate('/studio');
        }}
        retryLabel="Open blank Circuit Studio"
      />
    );
  }

  if (loadError) {
    return (
      <ErrorState
        title="Could not load saved circuit"
        message={loadError}
        onRetry={() => {
          if (circuitId) void loadSavedCircuit(circuitId);
        }}
        retryLabel="Retry"
      />
    );
  }

  const loginReturnHref = `/auth/login?next=${encodeURIComponent(location.pathname)}`;

  return (
    <section aria-labelledby="studio-page-title" className="q-fade-in space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeading
          id="studio-page-title"
          eyebrow="Quantum Circuit Studio"
          title={state.present.name || 'Untitled Circuit'}
          lead="Construct quantum circuits against Canonical IR v1.0, validate deterministically, generate Qiskit code, and save to My Workspace."
        />
        <div className="flex flex-wrap items-center gap-2 lg:hidden">
          <Button
            variant="secondary"
            size="compact"
            onClick={() => setMobilePaletteOpen(true)}
            leadingIcon={<Wrench aria-hidden="true" className="h-3.5 w-3.5" />}
          >
            Gate Library
          </Button>
          <Button
            variant="secondary"
            size="compact"
            onClick={() => setMobileInspectorOpen(true)}
            leadingIcon={<SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5" />}
          >
            Inspector
          </Button>
        </div>
      </div>

      {state.saveStatus === 'conflict' && state.saveError && (
        <Alert tone="danger" title="Revision conflict detected">
          <p className="m-0">{state.saveError}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {circuitId && (
              <Button
                variant="secondary"
                size="compact"
                onClick={() => void loadSavedCircuit(circuitId)}
              >
                Reload latest server circuit
              </Button>
            )}
            <Button
              variant="primary"
              size="compact"
              onClick={() => void handleSave({ forceNewCopy: true })}
            >
              Save my changes as a copy
            </Button>
          </div>
        </Alert>
      )}

      {state.saveStatus === 'save_failed' && state.saveError && (
        <Alert tone="danger" title="Save failed — draft preserved">
          <p className="m-0">{state.saveError}</p>
          <div className="mt-2">
            <Button variant="secondary" size="compact" onClick={() => void handleSave()}>
              Retry save
            </Button>
          </div>
        </Alert>
      )}

      <StudioToolbar
        circuitName={state.present.name}
        onNameChange={(name) =>
          dispatch({ type: 'APPLY_CIRCUIT', circuit: renameCircuit(state.present, name) })
        }
        saveStatus={state.saveStatus}
        revision={state.revision}
        canUndo={state.past.length > 0}
        canRedo={state.future.length > 0}
        hasOperations={state.present.operations.length > 0}
        isAuthenticated={isAuthenticated}
        codePanelOpen={panelTab === 'code'}
        loginReturnHref={loginReturnHref}
        onUndo={() => dispatch({ type: 'UNDO' })}
        onRedo={() => dispatch({ type: 'REDO' })}
        onRequestClear={() => {
          if (state.present.operations.length > 0) {
            setPendingDiscard({ type: 'clear' });
          }
        }}
        onRequestReset={() => {
          if (dirty) {
            setPendingDiscard({ type: 'reset' });
          } else {
            applyDiscardAction({ type: 'reset' });
          }
        }}
        onValidate={() => {
          setPanelTab('validation');
          void runServerValidation(state.present);
        }}
        onToggleCodePanel={() => setPanelTab((t) => (t === 'code' ? 'validation' : 'code'))}
        onSave={() => void handleSave()}
        onBeforeAuthRedirect={() => {
          bypassNavBlockRef.current = true;
          saveGuestStudioDraft(state.present);
        }}
        onSelectStarter={(exampleId) => {
          if (dirty) {
            setPendingDiscard({ type: 'starter', exampleId });
          } else {
            applyDiscardAction({ type: 'starter', exampleId });
          }
        }}
      />

      {/* Primary desktop instrument grid: Palette (220px) | Canvas (1fr) | Inspector (280px) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[224px_minmax(0,1fr)_288px] lg:items-start">
        <div className="hidden lg:block">
          <GatePalette
            activePlacementGate={activePlacementGate}
            onSelectGateForPlacement={(gate) => {
              setMultiStepPlacement(null);
              setActivePlacementGate(gate);
            }}
            onDragGateStart={(gate) => {
              setMultiStepPlacement(null);
              setDraggingGate(gate);
            }}
            onDragGateEnd={() => setDraggingGate(null)}
          />
        </div>

        <CircuitCanvas
          circuit={state.present}
          selectedOperationId={state.selectedOperationId}
          activePlacementGate={activePlacementGate}
          draggingGate={draggingGate}
          draggingOperationId={draggingOpId}
          multiStepPlacement={multiStepPlacement}
          diagnostics={activeValidation.diagnostics}
          onSelectOperation={(opId) => dispatch({ type: 'SELECT_OPERATION', operationId: opId })}
          onPlaceSingleOrStartMulti={placeSingleOrStartMulti}
          onPickMultiStepQubit={handlePickMultiStepQubit}
          onPickMeasureClbit={handlePickMeasureClbit}
          onCancelPlacement={() => {
            setActivePlacementGate(null);
            setMultiStepPlacement(null);
          }}
          onMoveOperation={handleMoveOp}
          onStartMoveDrag={(opId) => setDraggingOpId(opId)}
          onEndMoveDrag={() => setDraggingOpId(null)}
          onAddQubit={() => dispatch({ type: 'APPLY_CIRCUIT', circuit: addQubit(state.present) })}
          onRemoveQubit={handleRemoveQubitRequest}
          onAddClbit={() => dispatch({ type: 'APPLY_CIRCUIT', circuit: addClbit(state.present) })}
          onRemoveClbit={handleRemoveClbitRequest}
        />

        <div className="hidden lg:block">
          <GateInspector
            circuit={state.present}
            selectedOp={selectedOp}
            selectedOpIndex={selectedOpIndex}
            summary={summary}
            diagnostics={activeValidation.diagnostics}
            onUpdateOperation={(opId, patch) =>
              dispatch({
                type: 'APPLY_CIRCUIT',
                circuit: updateOperation(state.present, opId, patch),
                selectOpId: opId,
              })
            }
            onMoveStep={(opId, dir) =>
              dispatch({
                type: 'APPLY_CIRCUIT',
                circuit: reorderOperationStep(state.present, opId, dir),
                selectOpId: opId,
              })
            }
            onRemoveOperation={(opId) =>
              dispatch({
                type: 'APPLY_CIRCUIT',
                circuit: removeOperation(state.present, opId),
                selectOpId: null,
              })
            }
          />
        </div>
      </div>

      <ValidationCodePanel
        activeTab={panelTab}
        onTabChange={setPanelTab}
        valid={activeValidation.valid}
        summary={summary}
        diagnostics={activeValidation.diagnostics}
        remoteValidating={remoteValidating}
        remoteValidationError={remoteValidationError}
        codeResult={codeResult}
        codeLoading={codeLoading}
        codeError={codeError}
        serializedIr={serializeCircuit(state.present)}
        irFilename={`${
          (state.present.name || 'untitled-circuit')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'circuit'
        }.qir.json`}
        onRefreshCode={() => void runCodeGeneration(state.present)}
        onInspectOperation={(opId) => {
          dispatch({ type: 'SELECT_OPERATION', operationId: opId });
        }}
      />

      {/* Mobile/tablet accessible Gate Library drawer */}
      <Dialog
        open={mobilePaletteOpen}
        onOpenChange={setMobilePaletteOpen}
        title="Gate Library"
        description="Choose a quantum gate to place on the circuit canvas."
      >
        <GatePalette
          embedded
          activePlacementGate={activePlacementGate}
          onSelectGateForPlacement={(gate) => {
            setMultiStepPlacement(null);
            setActivePlacementGate(gate);
            if (gate !== null) {
              setMobilePaletteOpen(false);
            }
          }}
          onDragGateStart={(gate) => setDraggingGate(gate)}
          onDragGateEnd={() => setDraggingGate(null)}
        />
      </Dialog>

      {/* Mobile/tablet accessible Inspector drawer */}
      <Dialog
        open={mobileInspectorOpen}
        onOpenChange={setMobileInspectorOpen}
        title={selectedOp ? `${selectedOp.gate} Inspector` : 'Circuit Summary'}
        description="Inspect and edit operands, rotation angles, or measurement destinations."
      >
        <GateInspector
          circuit={state.present}
          selectedOp={selectedOp}
          selectedOpIndex={selectedOpIndex}
          summary={summary}
          diagnostics={activeValidation.diagnostics}
          onUpdateOperation={(opId, patch) =>
            dispatch({
              type: 'APPLY_CIRCUIT',
              circuit: updateOperation(state.present, opId, patch),
              selectOpId: opId,
            })
          }
          onMoveStep={(opId, dir) =>
            dispatch({
              type: 'APPLY_CIRCUIT',
              circuit: reorderOperationStep(state.present, opId, dir),
              selectOpId: opId,
            })
          }
          onRemoveOperation={(opId) => {
            dispatch({
              type: 'APPLY_CIRCUIT',
              circuit: removeOperation(state.present, opId),
              selectOpId: null,
            });
            setMobileInspectorOpen(false);
          }}
        />
      </Dialog>

      {/* Unsaved-change / destructive action confirmation */}
      <ConfirmDialog
        open={pendingDiscard !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDiscard(null);
        }}
        title={
          pendingDiscard?.type === 'clear'
            ? 'Clear all operations?'
            : pendingDiscard?.type === 'reset'
              ? 'Reset circuit?'
              : 'Leave with unsaved changes?'
        }
        description={
          pendingDiscard?.type === 'clear'
            ? 'All placed gates and measurements will be cleared. You can undo this immediately.'
            : 'Unsaved edits to this circuit will be replaced if you continue.'
        }
        confirmLabel={
          pendingDiscard?.type === 'clear'
            ? 'Clear circuit'
            : pendingDiscard?.type === 'reset'
              ? 'Reset circuit'
              : 'Discard & continue'
        }
        confirmVariant="destructive"
        onConfirm={() => {
          const action = pendingDiscard;
          setPendingDiscard(null);
          if (action) applyDiscardAction(action);
        }}
      />

      {/* Safe cascade confirmation when deleting a referenced wire */}
      <ConfirmDialog
        open={pendingWireCascade !== null}
        onOpenChange={(open) => {
          if (!open) setPendingWireCascade(null);
        }}
        title={
          pendingWireCascade?.kind === 'qubit'
            ? `Remove referenced qubit q[${pendingWireCascade.index}]?`
            : `Remove referenced classical bit c[${pendingWireCascade?.index ?? 0}]?`
        }
        description={
          pendingWireCascade
            ? `${pendingWireCascade.opCount} operation(s) reference this wire. Confirming removes the wire and those dependent operations cleanly in one undoable step.`
            : ''
        }
        confirmLabel="Remove wire & dependent gates"
        confirmVariant="destructive"
        onConfirm={() => {
          const target = pendingWireCascade;
          setPendingWireCascade(null);
          if (!target) return;
          if (target.kind === 'qubit') {
            const res = removeQubit(state.present, target.index, { cascade: true });
            dispatch({ type: 'APPLY_CIRCUIT', circuit: res.circuit });
          } else {
            const res = removeClbit(state.present, target.index, { cascade: true });
            dispatch({ type: 'APPLY_CIRCUIT', circuit: res.circuit });
          }
        }}
      />
    </section>
  );
}
