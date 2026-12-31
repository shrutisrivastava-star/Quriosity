import type { CanonicalCircuitIR } from '../studio/circuitIr';

export interface GuidedVisualizationDemo {
  id: string;
  title: string;
  category: 'single_qubit' | 'phase_interference' | 'entanglement';
  subtitle: string;
  explanation: string;
  entanglementNote?: string;
  circuit: CanonicalCircuitIR;
  /** Optional illustrative finite-shot sample (explicitly labelled synthetic teaching fixture, never presented as live Aer). */
  syntheticShotSample?: {
    shots: number;
    counts: Record<string, number>;
    note: string;
  };
}

export const GUIDED_VISUALIZATION_DEMOS: readonly GuidedVisualizationDemo[] = [
  {
    id: 'ket-zero',
    title: 'Initial |0⟩ Basis State',
    category: 'single_qubit',
    subtitle: 'North pole reference (θ = 0, P(0) = 1.0)',
    explanation:
      'Every register starts in computational ground state |0⟩. On the Bloch sphere this sits at the north pole (0, 0, 1).',
    circuit: {
      schema_version: '1.0',
      name: 'Initial |0⟩ State',
      num_qubits: 1,
      num_clbits: 0,
      operations: [],
    },
  },
  {
    id: 'pauli-x',
    title: 'Pauli-X Bit Flip (|0⟩ → |1⟩)',
    category: 'single_qubit',
    subtitle: 'π rotation around the Bloch X axis',
    explanation:
      'Pauli-X rotates the state vector by π radians around the X axis, inverting |0⟩ at (0, 0, 1) to |1⟩ at (0, 0, −1).',
    circuit: {
      schema_version: '1.0',
      name: 'Pauli-X Bit Flip',
      num_qubits: 1,
      num_clbits: 0,
      operations: [{ id: 'op-1', gate: 'X', qubits: [0], params: [] }],
    },
  },
  {
    id: 'hadamard-superposition',
    title: 'Hadamard Superposition (H|0⟩ = |+⟩)',
    category: 'single_qubit',
    subtitle: 'Equal probability superposition on +X equator',
    explanation:
      'Hadamard maps |0⟩ onto (|0⟩ + |1⟩)/√2 at (1, 0, 0). Measurement gives P(0) = 0.5 and P(1) = 0.5 with zero relative phase.',
    circuit: {
      schema_version: '1.0',
      name: 'Hadamard Superposition',
      num_qubits: 1,
      num_clbits: 0,
      operations: [{ id: 'op-1', gate: 'H', qubits: [0], params: [] }],
    },
    syntheticShotSample: {
      shots: 1024,
      counts: { '0': 501, '1': 523 },
      note: 'Illustrative 1024-shot teaching sample showing ±2% binomial sampling fluctuation around 50/50.',
    },
  },
  {
    id: 'pauli-z-phase',
    title: 'Pauli-Z Relative Phase (H → Z)',
    category: 'phase_interference',
    subtitle: 'Sign inversion |+⟩ → |−⟩ (invisible in Z counts alone)',
    explanation:
      'Pauli-Z flips the sign on |1⟩, moving (|0⟩+|1⟩)/√2 to (|0⟩−|1⟩)/√2. Z-basis probabilities stay 50/50 while the Bloch vector rotates from +X to −X.',
    circuit: {
      schema_version: '1.0',
      name: 'Pauli-Z Relative Phase',
      num_qubits: 1,
      num_clbits: 0,
      operations: [
        { id: 'op-1', gate: 'H', qubits: [0], params: [] },
        { id: 'op-2', gate: 'Z', qubits: [0], params: [] },
      ],
    },
  },
  {
    id: 'pauli-y',
    title: 'Pauli-Y Rotation (Y|0⟩ = i|1⟩)',
    category: 'single_qubit',
    subtitle: 'Bit flip with imaginary factor i',
    explanation:
      'Pauli-Y rotates |0⟩ to i|1⟩. Notice i|1⟩ differs from |1⟩ only by global phase e^{iπ/2}, so both map to (0, 0, −1) on the Bloch sphere.',
    circuit: {
      schema_version: '1.0',
      name: 'Pauli-Y Bit & Phase Flip',
      num_qubits: 1,
      num_clbits: 0,
      operations: [{ id: 'op-1', gate: 'Y', qubits: [0], params: [] }],
    },
  },
  {
    id: 's-t-phase-gates',
    title: 'S and T Quarter/Eighth Phase Gates',
    category: 'phase_interference',
    subtitle: 'Equatorial azimuthal precession around Z',
    explanation:
      'Starting from |+⟩, T advances azimuthal phase φ by π/4 (45°) and S advances φ by π/2 (90°), steering along the Bloch equator toward |+i⟩.',
    circuit: {
      schema_version: '1.0',
      name: 'S and T Phase Progression',
      num_qubits: 1,
      num_clbits: 0,
      operations: [
        { id: 'op-1', gate: 'H', qubits: [0], params: [] },
        { id: 'op-2', gate: 'T', qubits: [0], params: [] },
        { id: 'op-3', gate: 'S', qubits: [0], params: [] },
      ],
    },
  },
  {
    id: 'continuous-rotations',
    title: 'Continuous Parametric Rotations (RX, RY, RZ)',
    category: 'single_qubit',
    subtitle: 'RX(π/2), RY(π/3), RZ(π/4) trajectory',
    explanation:
      'Parametric rotation gates continuously steer probability weights (RY, RX) and relative azimuthal phase (RZ) across the Bloch sphere.',
    circuit: {
      schema_version: '1.0',
      name: 'Parametric RX · RY · RZ Sequence',
      num_qubits: 1,
      num_clbits: 0,
      operations: [
        { id: 'op-1', gate: 'RY', qubits: [0], params: [Math.PI / 3] },
        { id: 'op-2', gate: 'RZ', qubits: [0], params: [Math.PI / 4] },
        { id: 'op-3', gate: 'RX', qubits: [0], params: [Math.PI / 2] },
      ],
    },
  },
  {
    id: 'hzh-interference',
    title: 'H → Z → H Quantum Interference',
    category: 'phase_interference',
    subtitle: 'Relative phase steers constructive interference to |1⟩',
    explanation:
      'Applying H twice gives H(H|0⟩) = |0⟩. Inserting Z between the two Hadamards flips the phase of |+⟩ into |−⟩, causing H|−⟩ = |1⟩ deterministically.',
    circuit: {
      schema_version: '1.0',
      name: 'H-Z-H Phase Interference',
      num_qubits: 1,
      num_clbits: 0,
      operations: [
        { id: 'op-1', gate: 'H', qubits: [0], params: [] },
        { id: 'op-2', gate: 'Z', qubits: [0], params: [] },
        { id: 'op-3', gate: 'H', qubits: [0], params: [] },
      ],
    },
  },
  {
    id: 'h-h-identity',
    title: 'H → H Reversible Interference (|0⟩)',
    category: 'phase_interference',
    subtitle: 'Destructive interference on |1⟩ restores |0⟩',
    explanation:
      'Two consecutive Hadamards cancel via constructive interference on |0⟩ and destructive interference on |1⟩: H² = I.',
    circuit: {
      schema_version: '1.0',
      name: 'H-H Identity Interference',
      num_qubits: 1,
      num_clbits: 0,
      operations: [
        { id: 'op-1', gate: 'H', qubits: [0], params: [] },
        { id: 'op-2', gate: 'H', qubits: [0], params: [] },
      ],
    },
  },
  {
    id: 'bell-entanglement',
    title: 'Bell State Entanglement (|Φ+⟩)',
    category: 'entanglement',
    subtitle: 'Coherent superposition vs correlated outcomes (00 / 11)',
    explanation:
      'Step 1 (H on q0) produces a separable superposition where both qubits remain independent. Step 2 (CX q0→q1) creates the maximally entangled Bell state (|00⟩ + |11⟩)/√2.',
    entanglementNote:
      'Why correlated counts alone do not prove entanglement: a classical coin-flip mixture (50% 00, 50% 11) shows identical Z-basis correlations, whereas coherent (|00⟩ + |11⟩)/√2 preserves non-local off-diagonal phase coherence across bases—visible in the statevector amplitudes and reduced subsystem purity Tr(ρ_k²) = 0.5.',
    circuit: {
      schema_version: '1.0',
      name: 'Bell State |Φ+⟩',
      num_qubits: 2,
      num_clbits: 2,
      operations: [
        { id: 'op-1', gate: 'H', qubits: [0], params: [] },
        { id: 'op-2', gate: 'CX', qubits: [0, 1], params: [] },
      ],
    },
    syntheticShotSample: {
      shots: 1024,
      counts: { '00': 518, '11': 506 },
      note: 'Illustrative 1024-shot teaching sample showing correlated 00/11 outcomes; run a live Qiskit Aer simulation in Code Lab or Studio for real seeded counts.',
    },
  },
  {
    id: 'ghz-entanglement',
    title: '3-Qubit GHZ Entanglement',
    category: 'entanglement',
    subtitle: 'Multipartite entanglement (|000⟩ + |111⟩)/√2',
    explanation:
      'Hadamard on q[0] followed by CX(0, 1) and CX(1, 2) correlates all three qubits simultaneously into (|000⟩ + |111⟩)/√2; tracing out any qubit yields a maximally mixed subsystem.',
    entanglementNote:
      'All single-qubit reduced states have ||r_k|| = 0 and purity Tr(ρ_k²) = 0.5. Therefore a single pure-state Bloch sphere cannot represent this entangled register.',
    circuit: {
      schema_version: '1.0',
      name: '3-Qubit GHZ State',
      num_qubits: 3,
      num_clbits: 3,
      operations: [
        { id: 'op-1', gate: 'H', qubits: [0], params: [] },
        { id: 'op-2', gate: 'CX', qubits: [0, 1], params: [] },
        { id: 'op-3', gate: 'CX', qubits: [1, 2], params: [] },
      ],
    },
  },
];

export function getGuidedDemoById(id: string | null | undefined): GuidedVisualizationDemo {
  return GUIDED_VISUALIZATION_DEMOS.find((d) => d.id === id) ?? GUIDED_VISUALIZATION_DEMOS[2];
}
