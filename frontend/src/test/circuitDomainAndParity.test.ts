import { describe, expect, it } from 'vitest';
import {
  formatAngleForInput,
  formatAngleRadians,
  parseRadianExpression,
} from '../features/studio/angleParser';
import { buildCircuitGeometry, hitTestQuantumSlot } from '../features/studio/circuitGeometry';
import {
  GATE_BY_ID,
  GATE_REGISTRY,
  addClbit,
  addOperation,
  addQubit,
  clearCircuitOperations,
  computeCircuitSummary,
  createEmptyCircuit,
  moveOperation,
  removeClbit,
  removeOperation,
  removeQubit,
  reorderOperationStep,
  serializeCircuit,
  updateOperation,
} from '../features/studio/circuitIr';
import { validateCircuitLocally } from '../features/studio/circuitValidator';
import {
  clearGuestStudioDraft,
  loadGuestStudioDraft,
  saveGuestStudioDraft,
} from '../features/studio/draftStorage';
import {
  MAX_STUDIO_HISTORY,
  createInitialStudioState,
  isStudioDirty,
  studioReducer,
} from '../features/studio/studioReducer';

const FIXTURE_MODULES = import.meta.glob('../../../shared/circuit-ir/fixtures/**/*.json', {
  eager: true,
  import: 'default',
});

interface FixtureManifest {
  valid: Record<string, string>;
  invalid: Record<string, { path: string; expected_code: string }>;
}

function readFixtureJson<T>(relativePath: string): T {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\.\//, '');
  const key = `../../../shared/circuit-ir/fixtures/${normalized}`;
  const mod = FIXTURE_MODULES[key];
  if (!mod) {
    throw new Error(`Missing fixture module: ${key}`);
  }
  return mod as T;
}

describe('Phase 2 Canonical Circuit IR, Shared Fixtures, Validator & History Engine', () => {
  it('enforces 100% cross-language parity across all shared valid and invalid JSON fixtures', () => {
    const manifest = readFixtureJson<FixtureManifest>('manifest.json');

    expect(GATE_REGISTRY.map((g) => g.id)).toEqual([
      'X',
      'Y',
      'Z',
      'H',
      'S',
      'T',
      'RX',
      'RY',
      'RZ',
      'CX',
      'CZ',
      'SWAP',
      'CCX',
      'MEASURE',
    ]);
    expect(GATE_BY_ID.CCX.num_qubits).toBe(3);

    for (const [slug, relPath] of Object.entries(manifest.valid)) {
      const payload = readFixtureJson<unknown>(relPath);
      const res = validateCircuitLocally(payload);
      expect(res.valid, `Valid fixture ${slug} failed`).toBe(true);
      expect(res.error_count).toBe(0);
      expect(res.normalized_circuit).not.toBeNull();
      const roundTrip = JSON.parse(serializeCircuit(res.normalized_circuit!));
      expect(validateCircuitLocally(roundTrip).normalized_circuit).toEqual(res.normalized_circuit);
    }

    for (const [slug, entry] of Object.entries(manifest.invalid)) {
      const payload = readFixtureJson<unknown>(entry.path);
      const res = validateCircuitLocally(payload);
      expect(res.valid, `Invalid fixture ${slug} passed unexpectedly`).toBe(false);
      const codes = new Set(
        res.diagnostics.filter((d) => d.severity === 'error').map((d) => d.code),
      );
      expect(codes.has(entry.expected_code), `${slug}: missing ${entry.expected_code}`).toBe(true);
    }
  });

  it('parses safe symbolic radian expressions and rejects unsafe or division-by-zero input', () => {
    const piHalf = parseRadianExpression('pi/2');
    expect(piHalf.ok).toBe(true);
    if (piHalf.ok) expect(piHalf.radians).toBeCloseTo(Math.PI / 2, 12);

    const sym = parseRadianExpression('-π/4 + (2*pi)/8');
    expect(sym.ok).toBe(true);
    if (sym.ok) expect(sym.radians).toBeCloseTo(0, 12);

    expect(parseRadianExpression('1/0').ok).toBe(false);
    expect(parseRadianExpression('alert(1)').ok).toBe(false);
    expect(parseRadianExpression('window.location').ok).toBe(false);
    expect(parseRadianExpression('').ok).toBe(false);
    expect(formatAngleRadians(Math.PI / 2)).toBe('π/2');
  });

  it('maintains immutable wire references, safe cascade removal, and deterministic geometry', () => {
    let circuit = createEmptyCircuit({ name: 'Wire Remap', num_qubits: 3, num_clbits: 2 });
    circuit = addOperation(circuit, { id: 'op-1', gate: 'H', qubits: [0], params: [] });
    circuit = addOperation(circuit, { id: 'op-2', gate: 'CX', qubits: [0, 2], params: [] });
    circuit = addOperation(circuit, {
      id: 'op-3',
      gate: 'MEASURE',
      qubits: [2],
      clbits: [1],
      params: [],
    });

    // Removing referenced q2 must block without cascade.
    const blockedQ = removeQubit(circuit, 2);
    expect(blockedQ.blockedByOpIds).toEqual(['op-2', 'op-3']);
    expect(blockedQ.circuit.num_qubits).toBe(3);

    // Removing unreferenced q1 shifts q2 -> q1 cleanly.
    const cleanQ = removeQubit(circuit, 1);
    expect(cleanQ.blockedByOpIds).toEqual([]);
    expect(cleanQ.circuit.num_qubits).toBe(2);
    expect(cleanQ.circuit.operations[1].qubits).toEqual([0, 1]);
    expect(cleanQ.circuit.operations[2].qubits).toEqual([1]);

    // Cascade removal removes referenced ops and shifts remaining indices cleanly.
    const cascadeC = removeClbit(cleanQ.circuit, 1, { cascade: true });
    expect(cascadeC.circuit.num_clbits).toBe(1);
    expect(cascadeC.circuit.operations.map((o) => o.id)).toEqual(['op-1', 'op-2']);

    // Geometry ASAP column assignment preserves gate order and computes depth accurately.
    const extended = addOperation(addClbit(cascadeC.circuit), {
      id: 'op-4',
      gate: 'RX',
      qubits: [1],
      params: [0.5],
    });
    const geom = buildCircuitGeometry(extended);
    expect(geom.scheduled.map((s) => s.column)).toEqual([0, 1, 2]);
    expect(computeCircuitSummary(extended).depth).toBe(3);

    // Reordering & moving preserve operand roles cleanly.
    const moved = moveOperation(extended, 'op-4', { targetColumn: 0, qubits: [1] });
    expect(moved.operations[0].id).toBe('op-4');
    const swappedBack = reorderOperationStep(moved, 'op-4', 'later');
    expect(swappedBack.operations[1].id).toBe('op-4');
    const paramUpdated = updateOperation(swappedBack, 'op-4', { params: [1.25] });
    expect(paramUpdated.operations[1].params).toEqual([1.25]);
    expect(removeOperation(paramUpdated, 'op-4').operations).toHaveLength(2);
  });

  it('tracks bounded undo/redo history, clears redo on divergence, and restores saved cleanliness', () => {
    const initialCircuit = createEmptyCircuit({
      name: 'History Check',
      num_qubits: 2,
      num_clbits: 1,
    });
    let state = studioReducer(createInitialStudioState(initialCircuit), {
      type: 'LOAD_SAVED_ARTIFACT',
      artifactId: 'art-1',
      revision: 3,
      circuit: initialCircuit,
    });
    expect(state.saveStatus).toBe('saved');
    expect(isStudioDirty(state)).toBe(false);

    // Edit 1: add H
    state = studioReducer(state, {
      type: 'APPLY_CIRCUIT',
      circuit: addOperation(state.present, { id: 'op-1', gate: 'H', qubits: [0], params: [] }),
    });
    expect(state.saveStatus).toBe('unsaved');
    expect(isStudioDirty(state)).toBe(true);

    // Edit 2: add CX
    state = studioReducer(state, {
      type: 'APPLY_CIRCUIT',
      circuit: addOperation(state.present, { id: 'op-2', gate: 'CX', qubits: [0, 1], params: [] }),
    });
    expect(state.past).toHaveLength(2);

    // Undo Edit 2, Undo Edit 1 -> cleanly restores 'saved'!
    state = studioReducer(state, { type: 'UNDO' });
    expect(state.future).toHaveLength(1);
    state = studioReducer(state, { type: 'UNDO' });
    expect(state.saveStatus).toBe('saved');
    expect(isStudioDirty(state)).toBe(false);
    expect(state.future).toHaveLength(2);

    // Redo Edit 1 then diverge -> redo branch must clear!
    state = studioReducer(state, { type: 'REDO' });
    expect(state.present.operations).toHaveLength(1);
    state = studioReducer(state, {
      type: 'APPLY_CIRCUIT',
      circuit: clearCircuitOperations(state.present),
    });
    expect(state.future).toHaveLength(0);

    // Bound history to MAX_STUDIO_HISTORY.
    let bounded = createInitialStudioState(initialCircuit);
    for (let i = 0; i < MAX_STUDIO_HISTORY + 15; i += 1) {
      bounded = studioReducer(bounded, {
        type: 'APPLY_CIRCUIT',
        circuit: addQubit({
          ...initialCircuit,
          name: `Step ${i}`,
        }),
      });
    }
    expect(bounded.past.length).toBeLessThanOrEqual(MAX_STUDIO_HISTORY);

    // Multi-word circuit name typing preserves spaces even though normalized fingerprints trim whitespace.
    let named = createInitialStudioState(createEmptyCircuit({ name: 'Bell' }));
    named = studioReducer(named, {
      type: 'APPLY_CIRCUIT',
      circuit: { ...named.present, name: 'Bell ' },
    });
    expect(named.present.name).toBe('Bell ');
    named = studioReducer(named, {
      type: 'APPLY_CIRCUIT',
      circuit: { ...named.present, name: 'Bell Builder' },
    });
    expect(named.present.name).toBe('Bell Builder');
  });

  it('validates and expires guest draft persistence safely without leaking bad payloads', () => {
    clearGuestStudioDraft();
    const bell = createEmptyCircuit({ name: 'Guest Draft', num_qubits: 2, num_clbits: 2 });
    const withH = addOperation(bell, { id: 'op-1', gate: 'H', qubits: [0], params: [] });
    saveGuestStudioDraft(withH);
    expect(loadGuestStudioDraft()?.name).toBe('Guest Draft');

    // Corrupted payload clears cleanly.
    window.localStorage.setItem('quriosity_studio_guest_draft_v1', '{broken');
    expect(loadGuestStudioDraft()).toBeNull();
    expect(window.localStorage.getItem('quriosity_studio_guest_draft_v1')).toBeNull();
  });

  it('preserves high-precision float rotation inputs and separates parallel/crossed measurement lanes', () => {
    expect(formatAngleForInput(Math.PI)).toBe('pi');
    expect(formatAngleForInput(-Math.PI / 2)).toBe('-pi/2');
    expect(formatAngleForInput(3.141592653590293)).toBe('3.141592653590293');
    expect(formatAngleForInput(-0)).toBe('0');
    expect(formatAngleRadians(3.141592653590293)).not.toBe('π');
    expect(formatAngleRadians(1e-7)).toBe('1.00e-7');

    // Crossed 3-qubit measurement map (q0->c2, q1->c0, q2->c1) at same logical column.
    let crossed = createEmptyCircuit({ name: 'Crossed 3Q', num_qubits: 3, num_clbits: 3 });
    crossed = addOperation(crossed, {
      id: 'm1',
      gate: 'MEASURE',
      qubits: [0],
      clbits: [2],
      params: [],
    });
    crossed = addOperation(crossed, {
      id: 'm2',
      gate: 'MEASURE',
      qubits: [1],
      clbits: [0],
      params: [],
    });
    crossed = addOperation(crossed, {
      id: 'm3',
      gate: 'MEASURE',
      qubits: [2],
      clbits: [1],
      params: [],
    });
    expect(computeCircuitSummary(crossed).depth).toBe(1);

    const geom = buildCircuitGeometry(crossed);
    expect(geom.scheduled.every((s) => s.column === 0)).toBe(true);
    const routeXs = geom.scheduled.map((s) => s.measureRouteX);
    expect(new Set(routeXs).size).toBe(3);
    expect(routeXs[0]).toBeLessThan(routeXs[1]);
    expect(routeXs[1]).toBeLessThan(routeXs[2]);
    // Hit testing matches widened measurement column and following column accurately.
    const col0Hit = hitTestQuantumSlot(geom, geom.columnLeftsX[0] + 10, geom.quantumWireY[1]);
    expect(col0Hit).toEqual({ qubit: 1, column: 0 });
    const col1Hit = hitTestQuantumSlot(geom, geom.columnLeftsX[1] + 10, geom.quantumWireY[2]);
    expect(col1Hit).toEqual({ qubit: 2, column: 1 });

    // Single measurement with non-measurement sibling on lower qubit avoids crossing gate box.
    let sibling = createEmptyCircuit({ name: 'Sibling Below', num_qubits: 2, num_clbits: 1 });
    sibling = addOperation(sibling, {
      id: 'm1',
      gate: 'MEASURE',
      qubits: [0],
      clbits: [0],
      params: [],
    });
    sibling = addOperation(sibling, { id: 'x1', gate: 'RX', qubits: [1], params: [0.5] });
    const siblingGeom = buildCircuitGeometry(sibling);
    expect(siblingGeom.scheduled[0].measureRouteX).toBeGreaterThan(siblingGeom.columnCentersX[0]);
  });
});
