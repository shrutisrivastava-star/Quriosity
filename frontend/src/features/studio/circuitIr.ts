import gateRegistryJson from '../../../../shared/circuit-ir/gate-registry.v1.json';

export type GateId =
  'X' | 'Y' | 'Z' | 'H' | 'S' | 'T' | 'RX' | 'RY' | 'RZ' | 'CX' | 'CZ' | 'SWAP' | 'CCX' | 'MEASURE';

export type GateCategory =
  'single_qubit' | 'phase' | 'rotation' | 'controlled' | 'multi_qubit' | 'measurement';

export type GateRenderKind = 'box' | 'rotation' | 'cnot' | 'cz' | 'swap' | 'toffoli' | 'measure';

export type GateAccent = 'coral' | 'sea-green' | 'amber' | 'cream';

export interface GateDefinition {
  id: GateId;
  symbol: string;
  name: string;
  category: GateCategory;
  description: string;
  num_qubits: number;
  control_count: number;
  target_count: number;
  num_clbits: number;
  num_params: number;
  param_names: string[];
  param_units: string | null;
  qiskit_method: string;
  render_kind: GateRenderKind;
  palette_group: string;
  accent: GateAccent;
}

export interface CircuitOperation {
  id: string;
  gate: GateId;
  qubits: number[];
  clbits?: number[];
  params: number[];
}

export interface CanonicalCircuitIR {
  schema_version: '1.0';
  name: string;
  num_qubits: number;
  num_clbits: number;
  operations: CircuitOperation[];
}

export type CircuitDiagnosticSeverity = 'error' | 'warning' | 'info';

export interface CircuitDiagnostic {
  code: string;
  severity: CircuitDiagnosticSeverity;
  operation_id: string | null;
  operation_index: number | null;
  field_path: string;
  message: string;
  suggested_action: string;
}

export interface CircuitSummary {
  num_qubits: number;
  num_clbits: number;
  operation_count: number;
  gate_count: number;
  measurement_count: number;
  depth: number;
  gate_breakdown: Record<string, number>;
}

export interface CircuitValidationResult {
  valid: boolean;
  schema_version: string | null;
  normalized_circuit: CanonicalCircuitIR | null;
  summary: CircuitSummary | null;
  diagnostics: CircuitDiagnostic[];
  error_count: number;
  warning_count: number;
}

export interface CircuitCodegenResult {
  schema_version: '1.0';
  circuit_name: string;
  code: string;
  filename: string;
  summary: CircuitSummary;
  diagnostics: CircuitDiagnostic[];
  qiskit_target: string;
}

export const CIRCUIT_SCHEMA_VERSION = gateRegistryJson.schema_version as '1.0';
export const CIRCUIT_LIMITS = gateRegistryJson.limits;
export const GATE_ALIASES: Record<string, GateId> = gateRegistryJson.aliases as Record<
  string,
  GateId
>;
export const GATE_REGISTRY: readonly GateDefinition[] =
  gateRegistryJson.gates as readonly GateDefinition[];

export const GATE_BY_ID: Readonly<Record<GateId, GateDefinition>> = Object.fromEntries(
  GATE_REGISTRY.map((g) => [g.id, g]),
) as Record<GateId, GateDefinition>;

export const PALETTE_GROUP_ORDER: readonly string[] = [
  'Pauli & Hadamard',
  'Phase',
  'Rotations',
  'Controlled',
  'Multi-Qubit',
  'Measurement',
];

function normalizeFloat(value: number): number {
  return value === 0 ? 0 : Number(value);
}

export function createEmptyCircuit(options?: {
  name?: string;
  num_qubits?: number;
  num_clbits?: number;
}): CanonicalCircuitIR {
  return {
    schema_version: '1.0',
    name: options?.name?.trim() || 'Untitled Circuit',
    num_qubits: options?.num_qubits ?? 2,
    num_clbits: options?.num_clbits ?? 2,
    operations: [],
  };
}

export function createOperationId(existingOps: readonly { id: string }[] = []): string {
  const existing = new Set(existingOps.map((o) => o.id));
  let counter = existingOps.length + 1;
  while (existing.has(`op-${counter}`)) {
    counter += 1;
  }
  return `op-${counter}`;
}

export function cloneCircuit(circuit: CanonicalCircuitIR): CanonicalCircuitIR {
  return {
    schema_version: '1.0',
    name: circuit.name,
    num_qubits: circuit.num_qubits,
    num_clbits: circuit.num_clbits,
    operations: circuit.operations.map((op) => ({
      id: op.id,
      gate: op.gate,
      qubits: [...op.qubits],
      ...(op.clbits && op.clbits.length > 0 ? { clbits: [...op.clbits] } : {}),
      params: op.params.map(normalizeFloat),
    })),
  };
}

export function normalizeCircuit(circuit: CanonicalCircuitIR): CanonicalCircuitIR {
  return {
    schema_version: '1.0',
    name: circuit.name.trim(),
    num_qubits: circuit.num_qubits,
    num_clbits: circuit.num_clbits,
    operations: circuit.operations.map((op) => {
      const base: CircuitOperation = {
        id: op.id,
        gate: op.gate,
        qubits: [...op.qubits],
        params: op.params.map(normalizeFloat),
      };
      if (op.clbits && op.clbits.length > 0) {
        return {
          id: base.id,
          gate: base.gate,
          qubits: base.qubits,
          clbits: [...op.clbits],
          params: base.params,
        };
      }
      return base;
    }),
  };
}

export function serializeCircuit(circuit: CanonicalCircuitIR): string {
  return `${JSON.stringify(normalizeCircuit(circuit), null, 2)}\n`;
}

export function computeCircuitFingerprint(circuit: CanonicalCircuitIR): string {
  return JSON.stringify(normalizeCircuit(circuit));
}

export function computeOperationColumns(operations: readonly CircuitOperation[]): number[] {
  const qubitNextCol = new Map<number, number>();
  const clbitNextCol = new Map<number, number>();
  const result: number[] = [];

  for (const op of operations) {
    let startCol = 0;
    for (const q of op.qubits) {
      startCol = Math.max(startCol, qubitNextCol.get(q) ?? 0);
    }
    if (op.qubits.length > 1) {
      const lo = Math.min(...op.qubits);
      const hi = Math.max(...op.qubits);
      for (let spanQ = lo; spanQ <= hi; spanQ += 1) {
        startCol = Math.max(startCol, qubitNextCol.get(spanQ) ?? 0);
      }
    }
    for (const c of op.clbits ?? []) {
      startCol = Math.max(startCol, clbitNextCol.get(c) ?? 0);
    }

    result.push(startCol);
    const nextCol = startCol + 1;
    if (op.qubits.length > 1) {
      const lo = Math.min(...op.qubits);
      const hi = Math.max(...op.qubits);
      for (let spanQ = lo; spanQ <= hi; spanQ += 1) {
        qubitNextCol.set(spanQ, nextCol);
      }
    } else {
      for (const q of op.qubits) {
        qubitNextCol.set(q, nextCol);
      }
    }
    for (const c of op.clbits ?? []) {
      clbitNextCol.set(c, nextCol);
    }
  }
  return result;
}

export function computeCircuitSummary(circuit: CanonicalCircuitIR): CircuitSummary {
  const cols = computeOperationColumns(circuit.operations);
  const depth = cols.length > 0 ? Math.max(...cols) + 1 : 0;
  const breakdown: Record<string, number> = {};
  let gateCount = 0;
  let measurementCount = 0;
  for (const op of circuit.operations) {
    breakdown[op.gate] = (breakdown[op.gate] ?? 0) + 1;
    if (op.gate === 'MEASURE') {
      measurementCount += 1;
    } else {
      gateCount += 1;
    }
  }
  return {
    num_qubits: circuit.num_qubits,
    num_clbits: circuit.num_clbits,
    operation_count: circuit.operations.length,
    gate_count: gateCount,
    measurement_count: measurementCount,
    depth,
    gate_breakdown: breakdown,
  };
}

export function renameCircuit(circuit: CanonicalCircuitIR, name: string): CanonicalCircuitIR {
  const next = cloneCircuit(circuit);
  next.name = name;
  return next;
}

function findInsertionIndexForColumn(
  operations: readonly CircuitOperation[],
  targetColumn: number,
  excludeId?: string,
): number {
  const filtered = excludeId ? operations.filter((op) => op.id !== excludeId) : [...operations];
  const cols = computeOperationColumns(filtered);
  for (let i = 0; i < cols.length; i += 1) {
    if (cols[i] >= targetColumn) {
      return i;
    }
  }
  return filtered.length;
}

export function addOperation(
  circuit: CanonicalCircuitIR,
  op: Omit<CircuitOperation, 'id'> & { id?: string },
  targetColumn?: number,
): CanonicalCircuitIR {
  const next = cloneCircuit(circuit);
  const id = op.id ?? createOperationId(next.operations);
  const entry: CircuitOperation = {
    id,
    gate: op.gate,
    qubits: [...op.qubits],
    ...(op.clbits && op.clbits.length > 0 ? { clbits: [...op.clbits] } : {}),
    params: op.params.map(normalizeFloat),
  };
  if (typeof targetColumn === 'number') {
    const insertAt = findInsertionIndexForColumn(next.operations, targetColumn);
    next.operations.splice(insertAt, 0, entry);
  } else {
    next.operations.push(entry);
  }
  return next;
}

export function moveOperation(
  circuit: CanonicalCircuitIR,
  operationId: string,
  updates: {
    qubits?: number[];
    clbits?: number[];
    targetColumn?: number;
  },
): CanonicalCircuitIR {
  const current = circuit.operations.find((op) => op.id === operationId);
  if (!current) {
    return circuit;
  }
  const next = cloneCircuit(circuit);
  const withoutCurrent = next.operations.filter((op) => op.id !== operationId);
  const updatedOp: CircuitOperation = {
    id: current.id,
    gate: current.gate,
    qubits: updates.qubits ? [...updates.qubits] : [...current.qubits],
    params: current.params.map(normalizeFloat),
  };
  const nextClbits = updates.clbits ?? current.clbits;
  if (nextClbits && nextClbits.length > 0) {
    updatedOp.clbits = [...nextClbits];
  }

  if (typeof updates.targetColumn === 'number') {
    const insertAt = findInsertionIndexForColumn(withoutCurrent, updates.targetColumn);
    withoutCurrent.splice(insertAt, 0, updatedOp);
  } else {
    const origIdx = circuit.operations.findIndex((op) => op.id === operationId);
    withoutCurrent.splice(origIdx, 0, updatedOp);
  }
  next.operations = withoutCurrent;
  return next;
}

export function reorderOperationStep(
  circuit: CanonicalCircuitIR,
  operationId: string,
  direction: 'earlier' | 'later',
): CanonicalCircuitIR {
  const idx = circuit.operations.findIndex((op) => op.id === operationId);
  if (idx < 0) {
    return circuit;
  }
  const targetIdx = direction === 'earlier' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= circuit.operations.length) {
    return circuit;
  }
  const next = cloneCircuit(circuit);
  const [moved] = next.operations.splice(idx, 1);
  next.operations.splice(targetIdx, 0, moved);
  return next;
}

export function updateOperation(
  circuit: CanonicalCircuitIR,
  operationId: string,
  patch: Partial<Pick<CircuitOperation, 'qubits' | 'clbits' | 'params'>>,
): CanonicalCircuitIR {
  const idx = circuit.operations.findIndex((op) => op.id === operationId);
  if (idx < 0) {
    return circuit;
  }
  const next = cloneCircuit(circuit);
  const prev = next.operations[idx];
  const updated: CircuitOperation = {
    id: prev.id,
    gate: prev.gate,
    qubits: patch.qubits ? [...patch.qubits] : [...prev.qubits],
    params: patch.params ? patch.params.map(normalizeFloat) : [...prev.params],
  };
  const clbits = patch.clbits !== undefined ? patch.clbits : prev.clbits;
  if (clbits && clbits.length > 0) {
    updated.clbits = [...clbits];
  }
  next.operations[idx] = updated;
  return next;
}

export function removeOperation(
  circuit: CanonicalCircuitIR,
  operationId: string,
): CanonicalCircuitIR {
  const next = cloneCircuit(circuit);
  next.operations = next.operations.filter((op) => op.id !== operationId);
  return next;
}

export function addQubit(circuit: CanonicalCircuitIR): CanonicalCircuitIR {
  if (circuit.num_qubits >= CIRCUIT_LIMITS.default_max_qubits) {
    return circuit;
  }
  const next = cloneCircuit(circuit);
  next.num_qubits += 1;
  return next;
}

export function findQubitReferences(circuit: CanonicalCircuitIR, qubitIndex: number): string[] {
  return circuit.operations.filter((op) => op.qubits.includes(qubitIndex)).map((op) => op.id);
}

export function removeQubit(
  circuit: CanonicalCircuitIR,
  qubitIndex: number,
  options?: { cascade?: boolean },
): { circuit: CanonicalCircuitIR; blockedByOpIds: string[] } {
  if (circuit.num_qubits <= 1 || qubitIndex < 0 || qubitIndex >= circuit.num_qubits) {
    return { circuit, blockedByOpIds: [] };
  }
  const refs = findQubitReferences(circuit, qubitIndex);
  if (refs.length > 0 && !options?.cascade) {
    return { circuit, blockedByOpIds: refs };
  }
  const next = cloneCircuit(circuit);
  next.num_qubits -= 1;
  next.operations = next.operations
    .filter((op) => !op.qubits.includes(qubitIndex))
    .map((op) => ({
      ...op,
      qubits: op.qubits.map((q) => (q > qubitIndex ? q - 1 : q)),
    }));
  return { circuit: next, blockedByOpIds: [] };
}

export function addClbit(circuit: CanonicalCircuitIR): CanonicalCircuitIR {
  if (circuit.num_clbits >= CIRCUIT_LIMITS.default_max_clbits) {
    return circuit;
  }
  const next = cloneCircuit(circuit);
  next.num_clbits += 1;
  return next;
}

export function findClbitReferences(circuit: CanonicalCircuitIR, clbitIndex: number): string[] {
  return circuit.operations
    .filter((op) => (op.clbits ?? []).includes(clbitIndex))
    .map((op) => op.id);
}

export function removeClbit(
  circuit: CanonicalCircuitIR,
  clbitIndex: number,
  options?: { cascade?: boolean },
): { circuit: CanonicalCircuitIR; blockedByOpIds: string[] } {
  if (circuit.num_clbits <= 0 || clbitIndex < 0 || clbitIndex >= circuit.num_clbits) {
    return { circuit, blockedByOpIds: [] };
  }
  const refs = findClbitReferences(circuit, clbitIndex);
  if (refs.length > 0 && !options?.cascade) {
    return { circuit, blockedByOpIds: refs };
  }
  const next = cloneCircuit(circuit);
  next.num_clbits -= 1;
  next.operations = next.operations
    .filter((op) => !(op.clbits ?? []).includes(clbitIndex))
    .map((op) => {
      if (!op.clbits || op.clbits.length === 0) {
        return op;
      }
      return {
        ...op,
        clbits: op.clbits.map((c) => (c > clbitIndex ? c - 1 : c)),
      };
    });
  return { circuit: next, blockedByOpIds: [] };
}

export function clearCircuitOperations(circuit: CanonicalCircuitIR): CanonicalCircuitIR {
  const next = cloneCircuit(circuit);
  next.operations = [];
  return next;
}
