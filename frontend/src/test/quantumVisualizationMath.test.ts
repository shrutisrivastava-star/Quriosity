import { describe, expect, it } from 'vitest';
import parityFixtures from '../../../shared/simulation/visualization-parity.v1.json';
import {
  analyzeAmplitude,
  buildComparisonRows,
  buildShotHistogramBins,
  checkRunComparisonCompatibility,
  computeCircuitEvolution,
  computePureSingleQubitBloch,
  computeReducedQubitStates,
  EVOLUTION_MAX_OPERATIONS,
  EVOLUTION_MAX_QUBITS,
  formatComplexNumber,
  globalPhaseFidelity,
  validateStatevectorNormalization,
} from '../features/visualization/quantumMath';
import type { SimulationRunDetail } from '../lib/api/simulation';

const TOL = 1e-9;

describe('Phase 4 quantum visualization mathematical parity & limits', () => {
  it('matches all 18 Qiskit Aer parity fixtures (statevector amplitudes, probabilities, & 1q Bloch vectors)', () => {
    expect(parityFixtures.cases.length).toBeGreaterThanOrEqual(18);
    for (const fixture of parityFixtures.cases) {
      const evo = computeCircuitEvolution(
        fixture.circuit as Parameters<typeof computeCircuitEvolution>[0],
      );
      expect(evo.supported).toBe(true);
      const last = evo.steps[evo.steps.length - 1];
      expect(last.amplitudes).toHaveLength(fixture.amplitudes.length);
      expect(Math.abs(last.normSquared - 1.0)).toBeLessThan(1e-9);

      for (let i = 0; i < fixture.amplitudes.length; i += 1) {
        const act = last.amplitudes[i];
        const exp = fixture.amplitudes[i];
        expect(act.basisState).toBe(exp.basis_state);
        expect(Math.abs(act.real - exp.real)).toBeLessThan(TOL);
        expect(Math.abs(act.imag - exp.imag)).toBeLessThan(TOL);
        expect(Math.abs(act.probability - exp.probability)).toBeLessThan(TOL);
      }

      if ('expected_bloch' in fixture && Array.isArray(fixture.expected_bloch)) {
        expect(last.bloch).not.toBeNull();
        expect(Math.abs(last.bloch!.x - fixture.expected_bloch[0])).toBeLessThan(TOL);
        expect(Math.abs(last.bloch!.y - fixture.expected_bloch[1])).toBeLessThan(TOL);
        expect(Math.abs(last.bloch!.z - fixture.expected_bloch[2])).toBeLessThan(TOL);
      }
    }
  });

  it('validates Bloch orientation for |0>, |1>, |+>, |->, |+i>, |-i> and global phase equivalence', () => {
    const s2 = Math.SQRT1_2;
    const refs: Array<
      [
        string,
        { real: number; imag: number },
        { real: number; imag: number },
        [number, number, number],
      ]
    > = [
      ['|0>', { real: 1, imag: 0 }, { real: 0, imag: 0 }, [0, 0, 1]],
      ['|1>', { real: 0, imag: 0 }, { real: 1, imag: 0 }, [0, 0, -1]],
      ['|+>', { real: s2, imag: 0 }, { real: s2, imag: 0 }, [1, 0, 0]],
      ['|->', { real: s2, imag: 0 }, { real: -s2, imag: 0 }, [-1, 0, 0]],
      ['|+i>', { real: s2, imag: 0 }, { real: 0, imag: s2 }, [0, 1, 0]],
      ['|-i>', { real: s2, imag: 0 }, { real: 0, imag: -s2 }, [0, -1, 0]],
    ];
    for (const [label, a, b, exp] of refs) {
      const vec = computePureSingleQubitBloch(a, b);
      expect(vec, label).not.toBeNull();
      expect(vec!.x).toBeCloseTo(exp[0], 9);
      expect(vec!.y).toBeCloseTo(exp[1], 9);
      expect(vec!.z).toBeCloseTo(exp[2], 9);
    }

    // Global phase equivalence: |1> vs i|1> (from Y|0>) produce identical Bloch vectors & fidelity = 1
    const bloch1 = computePureSingleQubitBloch({ real: 0, imag: 0 }, { real: 1, imag: 0 })!;
    const blochI1 = computePureSingleQubitBloch({ real: 0, imag: 0 }, { real: 0, imag: 1 })!;
    expect(bloch1.x).toBeCloseTo(blochI1.x, 9);
    expect(bloch1.y).toBeCloseTo(blochI1.y, 9);
    expect(bloch1.z).toBeCloseTo(blochI1.z, 9);
    expect(
      globalPhaseFidelity(
        [
          { real: 0, imag: 0 },
          { real: 1, imag: 0 },
        ],
        [
          { real: 0, imag: 0 },
          { real: 0, imag: 1 },
        ],
      ),
    ).toBeCloseTo(1.0, 9);
  });

  it('handles zero-amplitude undefined phase, near-zero floats, and invalid normalization honestly', () => {
    const zeroAmp = analyzeAmplitude({ index: 0, basis_state: '0', real: 1e-13, imag: -1e-14 });
    expect(zeroAmp.phaseRadians).toBeNull();
    expect(zeroAmp.phaseDegrees).toBeNull();
    expect(formatComplexNumber(-0, -1e-15)).toBe('0.0000 + 0.0000i');

    const normOk = validateStatevectorNormalization([
      { real: Math.SQRT1_2, imag: 0 },
      { real: 0, imag: Math.SQRT1_2 },
    ]);
    expect(normOk.valid).toBe(true);

    const normBad = validateStatevectorNormalization([
      { real: 0.9, imag: 0 },
      { real: 0.9, imag: 0 },
    ]);
    expect(normBad.valid).toBe(false);
    expect(normBad.reason).toContain('outside valid tolerance');
    expect(computePureSingleQubitBloch({ real: 0.9, imag: 0 }, { real: 0.9, imag: 0 })).toBeNull();
  });

  it('distinguishes entangled reduced mixed subsystems from separable pure subsystems', () => {
    // Separable |+>|0> = (|00> + |01>)/sqrt(2) where q0 is rightmost bit (indices 0='00', 1='01')
    const sepRe = [Math.SQRT1_2, Math.SQRT1_2, 0, 0];
    const sepIm = [0, 0, 0, 0];
    const sepRed = computeReducedQubitStates(2, sepRe, sepIm);
    expect(sepRed[0].purity).toBeCloseTo(1.0, 9);
    expect(sepRed[0].blochVector.x).toBeCloseTo(1.0, 9);
    expect(sepRed[1].purity).toBeCloseTo(1.0, 9);
    expect(sepRed[1].blochVector.z).toBeCloseTo(1.0, 9);

    // Entangled Bell (|00> + |11>)/sqrt(2): both reduced subsystems are maximally mixed (purity=0.5, ||r||=0)
    const bellRe = [Math.SQRT1_2, 0, 0, Math.SQRT1_2];
    const bellIm = [0, 0, 0, 0];
    const bellRed = computeReducedQubitStates(2, bellRe, bellIm);
    expect(bellRed[0].isMaximallyMixed).toBe(true);
    expect(bellRed[0].purity).toBeCloseTo(0.5, 9);
    expect(bellRed[1].purity).toBeCloseTo(0.5, 9);
  });

  it('handles sparse shot histograms, reversed measurement mapping, and comparison compatibility', () => {
    // Reversed mapping q[0]->c[2] on 3-bit circuit -> '100'
    const bins = buildShotHistogramBins({ '100': 64 }, 64, {
      numClbits: 3,
      includeZeroCounts: true,
      sortBy: 'frequency',
    });
    expect(bins).toHaveLength(8);
    expect(bins[0]).toEqual({ bitstring: '100', count: 64, observedProbability: 1.0 });
    expect(bins.reduce((acc, b) => acc + b.observedProbability, 0)).toBeCloseTo(1.0, 12);

    const makeRun = (overrides: Partial<SimulationRunDetail>): SimulationRunDetail => ({
      id: 'run-1',
      status: 'succeeded',
      input_type: 'circuit_ir',
      execution_mode: 'shot_based',
      simulator_name: 'qiskit_aer',
      requested_shots: 1024,
      circuit_fingerprint: 'fp-same',
      source_artifact_id: null,
      source_artifact_revision: null,
      attempt_count: 1,
      duration_ms: 10,
      error_code: null,
      error_message: null,
      created_at: '2026-12-31T00:00:00Z',
      started_at: '2026-12-31T00:00:00Z',
      completed_at: '2026-12-31T00:00:01Z',
      cancelled_at: null,
      result_schema_version: '1.0',
      config: {},
      retention_expires_at: '2027-01-31T00:00:00Z',
      result: null,
      ...overrides,
    });

    const shotReversed = makeRun({
      result: {
        result_schema_version: '1.0',
        job_id: 'r1',
        status: 'succeeded',
        input_type: 'circuit_ir',
        source_revision: null,
        circuit_schema_version: '1.0',
        simulator_name: 'qiskit_aer',
        simulator_version: '0.18.4',
        qiskit_version: '2.6.3',
        execution_mode: 'shot_based',
        simulator_method: 'automatic',
        num_qubits: 3,
        num_clbits: 3,
        shots: 64,
        completed_shots: 64,
        counts: { '100': 64 },
        observed_probabilities: { '100': 1.0 },
        amplitudes: null,
        norm_squared: null,
        basis_order: null,
        classical_bit_order: 'c_2...c_0',
        measurement_mapping: [{ operation_id: 'op-2', qubit: 0, clbit: 2, order_index: 1 }],
        capabilities: {
          supports_statevector: true,
          supports_shots: true,
          pre_measurement_statevector: false,
          has_measurements: true,
          exact_statevector_available: false,
        },
        warnings: [],
        timing: {
          queue_wait_ms: 0,
          translation_ms: 1,
          simulation_ms: 1,
          total_ms: 2,
          started_at: 'a',
          completed_at: 'b',
        },
        errors: [],
      },
    });
    const exactMatch = makeRun({
      id: 'run-2',
      execution_mode: 'statevector',
      result: {
        ...shotReversed.result!,
        execution_mode: 'statevector',
        counts: null,
        observed_probabilities: null,
        amplitudes: Array.from({ length: 8 }, (_, idx) => ({
          index: idx,
          basis_state: idx.toString(2).padStart(3, '0'),
          real: idx === 1 ? 1 : 0,
          imag: 0,
          probability: idx === 1 ? 1 : 0,
          phase_radians: 0,
        })),
        norm_squared: 1.0,
      },
    });

    // Rejects naive overlay when measurement_mapping remaps q[0]->c[2] (q[k] != c[k])!
    const incompat = checkRunComparisonCompatibility(shotReversed, exactMatch);
    expect(incompat.compatible).toBe(false);
    expect(incompat.reasons.some((r) => r.includes('remapped'))).toBe(true);

    // Compatible 1:1 Bell runs validate cleanly and preserve exact probability mass
    const bellShot = makeRun({
      result: {
        ...shotReversed.result!,
        num_qubits: 2,
        num_clbits: 2,
        completed_shots: 100,
        counts: { '00': 48, '11': 52 },
        observed_probabilities: { '00': 0.48, '11': 0.52 },
        measurement_mapping: [
          { operation_id: 'op-3', qubit: 0, clbit: 0, order_index: 2 },
          { operation_id: 'op-4', qubit: 1, clbit: 1, order_index: 3 },
        ],
      },
    });
    const bellExact = makeRun({
      id: 'run-3',
      execution_mode: 'statevector',
      result: {
        ...exactMatch.result!,
        num_qubits: 2,
        num_clbits: 2,
        amplitudes: [
          {
            index: 0,
            basis_state: '00',
            real: Math.SQRT1_2,
            imag: 0,
            probability: 0.5,
            phase_radians: 0,
          },
          { index: 1, basis_state: '01', real: 0, imag: 0, probability: 0, phase_radians: 0 },
          { index: 2, basis_state: '10', real: 0, imag: 0, probability: 0, phase_radians: 0 },
          {
            index: 3,
            basis_state: '11',
            real: Math.SQRT1_2,
            imag: 0,
            probability: 0.5,
            phase_radians: 0,
          },
        ],
      },
    });
    expect(checkRunComparisonCompatibility(bellShot, bellExact).compatible).toBe(true);
    const rows = buildComparisonRows(
      bellExact.result!.amplitudes!.map((a) => analyzeAmplitude(a)),
      bellShot.result!,
    );
    expect(rows.reduce((s, r) => s + r.exactProbability, 0)).toBeCloseTo(1.0, 9);
    expect(rows.reduce((s, r) => s + (r.observedProbability ?? 0), 0)).toBeCloseTo(1.0, 9);
  });

  it('enforces bounded evolution limits, measurement pause, and large 10q/12q statevector handling', () => {
    // Measurement pause stops before post-measurement gates cleanly
    const midMeas = computeCircuitEvolution({
      schema_version: '1.0',
      name: 'Mid Meas',
      num_qubits: 1,
      num_clbits: 1,
      operations: [
        { id: 'op-1', gate: 'H', qubits: [0], params: [] },
        { id: 'op-2', gate: 'MEASURE', qubits: [0], clbits: [0], params: [] },
        { id: 'op-3', gate: 'X', qubits: [0], params: [] },
      ],
    });
    expect(midMeas.supported).toBe(true);
    expect(midMeas.partialDueToMeasurement).toBe(true);
    expect(midMeas.steps).toHaveLength(3); // Initial, H, Measurement boundary
    expect(midMeas.steps[2].kind).toBe('measurement_boundary');

    // Qubit limit exceeded -> unsupported evolution cleanly explained
    const tooWide = computeCircuitEvolution({
      schema_version: '1.0',
      name: 'Wide',
      num_qubits: EVOLUTION_MAX_QUBITS + 1,
      num_clbits: 0,
      operations: [{ id: 'op-1', gate: 'H', qubits: [0], params: [] }],
    });
    expect(tooWide.supported).toBe(false);
    expect(tooWide.reason).toContain('bounded');

    // Operations limit exceeded -> unsupported evolution cleanly explained
    const tooManyOps = computeCircuitEvolution({
      schema_version: '1.0',
      name: 'Deep',
      num_qubits: 1,
      num_clbits: 0,
      operations: Array.from({ length: EVOLUTION_MAX_OPERATIONS + 1 }, (_, i) => ({
        id: `op-${i + 1}`,
        gate: 'H' as const,
        qubits: [0],
        params: [],
      })),
    });
    expect(tooManyOps.supported).toBe(false);

    // 10-qubit and 12-qubit normalization & analysis stay fast and exact
    for (const q of [10, 12]) {
      const dim = 1 << q;
      const large = Array.from({ length: dim }, (_, idx) => ({
        index: idx,
        basis_state: idx.toString(2).padStart(q, '0'),
        real: idx === 0 || idx === dim - 1 ? Math.SQRT1_2 : 0,
        imag: 0,
        probability: idx === 0 || idx === dim - 1 ? 0.5 : 0,
        phase_radians: 0,
      }));
      expect(validateStatevectorNormalization(large).valid).toBe(true);
    }
  });
});
