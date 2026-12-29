import bellFixture from '../../../../shared/circuit-ir/fixtures/valid/bell-state.json';
import emptyFixture from '../../../../shared/circuit-ir/fixtures/valid/empty.json';
import explicitMeasureFixture from '../../../../shared/circuit-ir/fixtures/valid/explicit-measurement.json';
import ghzFixture from '../../../../shared/circuit-ir/fixtures/valid/ghz-state.json';
import rotationFixture from '../../../../shared/circuit-ir/fixtures/valid/rotation.json';
import { cloneCircuit, type CanonicalCircuitIR } from './circuitIr';

export interface StarterCircuitExample {
  id: string;
  label: string;
  description: string;
  circuit: CanonicalCircuitIR;
}

const hadamardExample: CanonicalCircuitIR = {
  schema_version: '1.0',
  name: 'Hadamard Superposition',
  num_qubits: 1,
  num_clbits: 1,
  operations: [
    { id: 'op-1', gate: 'H', qubits: [0], params: [] },
    { id: 'op-2', gate: 'MEASURE', qubits: [0], clbits: [0], params: [] },
  ],
};

export const STARTER_EXAMPLES: readonly StarterCircuitExample[] = [
  {
    id: 'bell-state',
    label: 'Bell State',
    description: '2 qubits, 2 classical bits · H + CX entanglement + measurements',
    circuit: cloneCircuit(bellFixture as CanonicalCircuitIR),
  },
  {
    id: 'hadamard',
    label: 'Hadamard Superposition',
    description: '1 qubit, 1 classical bit · Equal superposition |+⟩ and measurement',
    circuit: cloneCircuit(hadamardExample),
  },
  {
    id: 'ghz-state',
    label: 'Three-Qubit GHZ State',
    description: '3 qubits, 3 classical bits · Tripartite entanglement',
    circuit: cloneCircuit(ghzFixture as CanonicalCircuitIR),
  },
  {
    id: 'rotation',
    label: 'Parametric Rotations',
    description: '2 qubits · RX(π/2), RY(−π/4), RZ(π) rotation gates',
    circuit: cloneCircuit(rotationFixture as CanonicalCircuitIR),
  },
  {
    id: 'explicit-measurement',
    label: 'Crossed Measurement Mapping',
    description: '3 qubits, 2 classical bits · Explicit non-identity wire-to-clbit mapping',
    circuit: cloneCircuit(explicitMeasureFixture as CanonicalCircuitIR),
  },
  {
    id: 'empty',
    label: 'Empty Circuit',
    description: 'Clean 2-qubit blank workspace',
    circuit: cloneCircuit(emptyFixture as CanonicalCircuitIR),
  },
];

export function getStarterExampleById(id: string): StarterCircuitExample | undefined {
  return STARTER_EXAMPLES.find((ex) => ex.id === id);
}
