import {
  cloneCircuit,
  computeCircuitFingerprint,
  createEmptyCircuit,
  type CanonicalCircuitIR,
} from './circuitIr';

export const MAX_STUDIO_HISTORY = 100;

export type StudioSaveStatus = 'new' | 'unsaved' | 'saving' | 'saved' | 'save_failed' | 'conflict';

export interface StudioEditorState {
  present: CanonicalCircuitIR;
  past: CanonicalCircuitIR[];
  future: CanonicalCircuitIR[];
  selectedOperationId: string | null;
  artifactId: string | null;
  revision: number | null;
  savedCircuit: CanonicalCircuitIR | null;
  savedFingerprint: string | null;
  baselineFingerprint: string;
  saveStatus: StudioSaveStatus;
  saveError: string | null;
  conflictServerRevision: number | null;
}

export type StudioAction =
  | { type: 'APPLY_CIRCUIT'; circuit: CanonicalCircuitIR; selectOpId?: string | null }
  | { type: 'SELECT_OPERATION'; operationId: string | null }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'LOAD_NEW_CIRCUIT'; circuit: CanonicalCircuitIR; markDirty?: boolean }
  | {
      type: 'LOAD_SAVED_ARTIFACT';
      artifactId: string;
      revision: number;
      circuit: CanonicalCircuitIR;
    }
  | { type: 'SAVE_START' }
  | { type: 'SAVE_SUCCEEDED'; artifactId: string; revision: number; circuit: CanonicalCircuitIR }
  | { type: 'SAVE_FAILED'; message: string }
  | { type: 'SAVE_CONFLICT'; message: string; serverRevision: number | null }
  | { type: 'DETACH_AS_UNSAVED' };

function deriveStatus(
  present: CanonicalCircuitIR,
  artifactId: string | null,
  savedFingerprint: string | null,
  baselineFingerprint: string,
): StudioSaveStatus {
  const fp = computeCircuitFingerprint(present);
  if (artifactId !== null && savedFingerprint !== null) {
    return fp === savedFingerprint ? 'saved' : 'unsaved';
  }
  return fp === baselineFingerprint ? 'new' : 'unsaved';
}

function retainValidSelection(
  circuit: CanonicalCircuitIR,
  selectedId: string | null,
): string | null {
  if (!selectedId) {
    return null;
  }
  return circuit.operations.some((op) => op.id === selectedId) ? selectedId : null;
}

export function createInitialStudioState(initialCircuit?: CanonicalCircuitIR): StudioEditorState {
  const seed = cloneCircuit(initialCircuit ?? createEmptyCircuit());
  const baselineFingerprint = computeCircuitFingerprint(seed);
  return {
    present: seed,
    past: [],
    future: [],
    selectedOperationId: null,
    artifactId: null,
    revision: null,
    savedCircuit: null,
    savedFingerprint: null,
    baselineFingerprint,
    saveStatus: 'new',
    saveError: null,
    conflictServerRevision: null,
  };
}

export function isStudioDirty(state: StudioEditorState): boolean {
  const fp = computeCircuitFingerprint(state.present);
  if (state.artifactId !== null && state.savedFingerprint !== null) {
    return fp !== state.savedFingerprint;
  }
  return fp !== state.baselineFingerprint;
}

export function studioReducer(state: StudioEditorState, action: StudioAction): StudioEditorState {
  switch (action.type) {
    case 'APPLY_CIRCUIT': {
      const nextPresent = cloneCircuit(action.circuit);
      const prevFp = computeCircuitFingerprint(state.present);
      const nextFp = computeCircuitFingerprint(nextPresent);
      if (prevFp === nextFp && state.present.name === nextPresent.name) {
        if (action.selectOpId !== undefined) {
          return {
            ...state,
            selectedOperationId: retainValidSelection(nextPresent, action.selectOpId),
          };
        }
        return state;
      }
      const nextPast = [...state.past, cloneCircuit(state.present)];
      if (nextPast.length > MAX_STUDIO_HISTORY) {
        nextPast.shift();
      }
      const nextSelected =
        action.selectOpId !== undefined
          ? retainValidSelection(nextPresent, action.selectOpId)
          : retainValidSelection(nextPresent, state.selectedOperationId);
      return {
        ...state,
        present: nextPresent,
        past: nextPast,
        future: [],
        selectedOperationId: nextSelected,
        saveStatus: deriveStatus(
          nextPresent,
          state.artifactId,
          state.savedFingerprint,
          state.baselineFingerprint,
        ),
        saveError: null,
        conflictServerRevision: null,
      };
    }

    case 'SELECT_OPERATION': {
      return {
        ...state,
        selectedOperationId: retainValidSelection(state.present, action.operationId),
      };
    }

    case 'UNDO': {
      if (state.past.length === 0) {
        return state;
      }
      const previous = state.past[state.past.length - 1];
      const nextPast = state.past.slice(0, -1);
      const nextFuture = [cloneCircuit(state.present), ...state.future];
      if (nextFuture.length > MAX_STUDIO_HISTORY) {
        nextFuture.pop();
      }
      return {
        ...state,
        present: cloneCircuit(previous),
        past: nextPast,
        future: nextFuture,
        selectedOperationId: retainValidSelection(previous, state.selectedOperationId),
        saveStatus: deriveStatus(
          previous,
          state.artifactId,
          state.savedFingerprint,
          state.baselineFingerprint,
        ),
        saveError: null,
        conflictServerRevision: null,
      };
    }

    case 'REDO': {
      if (state.future.length === 0) {
        return state;
      }
      const [next, ...restFuture] = state.future;
      const nextPast = [...state.past, cloneCircuit(state.present)];
      if (nextPast.length > MAX_STUDIO_HISTORY) {
        nextPast.shift();
      }
      return {
        ...state,
        present: cloneCircuit(next),
        past: nextPast,
        future: restFuture,
        selectedOperationId: retainValidSelection(next, state.selectedOperationId),
        saveStatus: deriveStatus(
          next,
          state.artifactId,
          state.savedFingerprint,
          state.baselineFingerprint,
        ),
        saveError: null,
        conflictServerRevision: null,
      };
    }

    case 'LOAD_NEW_CIRCUIT': {
      const nextCircuit = cloneCircuit(action.circuit);
      const emptyBaseline = computeCircuitFingerprint(
        createEmptyCircuit({
          name: nextCircuit.name,
          num_qubits: nextCircuit.num_qubits,
          num_clbits: nextCircuit.num_clbits,
        }),
      );
      const nextFp = computeCircuitFingerprint(nextCircuit);
      const baseline = action.markDirty ? emptyBaseline : nextFp;
      return {
        present: nextCircuit,
        past: [],
        future: [],
        selectedOperationId: null,
        artifactId: null,
        revision: null,
        savedCircuit: null,
        savedFingerprint: null,
        baselineFingerprint: baseline,
        saveStatus: action.markDirty && nextFp !== baseline ? 'unsaved' : 'new',
        saveError: null,
        conflictServerRevision: null,
      };
    }

    case 'LOAD_SAVED_ARTIFACT': {
      const nextCircuit = cloneCircuit(action.circuit);
      const savedFp = computeCircuitFingerprint(nextCircuit);
      return {
        present: nextCircuit,
        past: [],
        future: [],
        selectedOperationId: null,
        artifactId: action.artifactId,
        revision: action.revision,
        savedCircuit: cloneCircuit(nextCircuit),
        savedFingerprint: savedFp,
        baselineFingerprint: savedFp,
        saveStatus: 'saved',
        saveError: null,
        conflictServerRevision: null,
      };
    }

    case 'SAVE_START': {
      return {
        ...state,
        saveStatus: 'saving',
        saveError: null,
        conflictServerRevision: null,
      };
    }

    case 'SAVE_SUCCEEDED': {
      const committed = cloneCircuit(action.circuit);
      const savedFp = computeCircuitFingerprint(committed);
      const currentFp = computeCircuitFingerprint(state.present);
      return {
        ...state,
        artifactId: action.artifactId,
        revision: action.revision,
        savedCircuit: committed,
        savedFingerprint: savedFp,
        saveStatus: currentFp === savedFp ? 'saved' : 'unsaved',
        saveError: null,
        conflictServerRevision: null,
      };
    }

    case 'SAVE_FAILED': {
      return {
        ...state,
        saveStatus: 'save_failed',
        saveError: action.message,
        conflictServerRevision: null,
      };
    }

    case 'SAVE_CONFLICT': {
      return {
        ...state,
        saveStatus: 'conflict',
        saveError: action.message,
        conflictServerRevision: action.serverRevision,
      };
    }

    case 'DETACH_AS_UNSAVED': {
      const emptyFp = computeCircuitFingerprint(createEmptyCircuit());
      return {
        ...state,
        artifactId: null,
        revision: null,
        savedCircuit: null,
        savedFingerprint: null,
        baselineFingerprint: emptyFp,
        saveStatus: 'unsaved',
        saveError: null,
        conflictServerRevision: null,
      };
    }
  }
}
