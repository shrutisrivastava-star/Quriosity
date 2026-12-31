import type {
  ComplexAmplitudeItem,
  NormalizedSimulationResult,
  SimulationRunDetail,
} from '../../lib/api/simulation';
import type { CanonicalCircuitIR, CircuitOperation } from '../studio/circuitIr';

export const COMPLEX_ZERO_EPS = 1e-9;
export const NORMALIZATION_TOLERANCE = 1e-6;
export const EVOLUTION_MAX_QUBITS = 8;
export const EVOLUTION_MAX_OPERATIONS = 64;

export interface AnalyzedAmplitude {
  index: number;
  basisState: string;
  real: number;
  imag: number;
  magnitude: number;
  probability: number;
  phaseRadians: number | null;
  phaseDegrees: number | null;
}

export interface NormalizationValidationResult {
  valid: boolean;
  normSquared: number;
  deviation: number;
  tolerance: number;
  reason: string | null;
}

export interface PureBlochStateMetrics {
  x: number;
  y: number;
  z: number;
  radius: number;
  thetaRadians: number;
  phiRadians: number | null;
  p0: number;
  p1: number;
  alpha: { real: number; imag: number };
  beta: { real: number; imag: number };
}

export interface ReducedQubitMetrics {
  qubit: number;
  blochVector: { x: number; y: number; z: number };
  blochRadius: number;
  purity: number;
  p0: number;
  p1: number;
  isMaximallyMixed: boolean;
  isApproximatelyPure: boolean;
}

export interface HistogramBinItem {
  bitstring: string;
  count: number;
  observedProbability: number;
}

export interface ComparisonCompatibilityResult {
  compatible: boolean;
  reasons: string[];
}

export interface ProbabilityComparisonRow {
  basisState: string;
  exactProbability: number;
  observedProbability: number | null;
  observedCount: number | null;
  deltaProbability: number | null;
}

export interface AmplitudeDeltaItem {
  basisState: string;
  beforeProb: number;
  afterProb: number;
  deltaProb: number;
  beforeAmp: { real: number; imag: number };
  afterAmp: { real: number; imag: number };
  beforePhaseRad: number | null;
  afterPhaseRad: number | null;
}

export interface EvolutionStepFrame {
  stepIndex: number;
  kind: 'initial' | 'gate' | 'measurement_boundary';
  operation: CircuitOperation | null;
  label: string;
  explanation: string;
  amplitudes: AnalyzedAmplitude[];
  normSquared: number;
  bloch: PureBlochStateMetrics | null;
  reducedQubits: ReducedQubitMetrics[];
  deltas: AmplitudeDeltaItem[];
}

export interface CircuitEvolutionResult {
  supported: boolean;
  partialDueToMeasurement: boolean;
  reason: string | null;
  numQubits: number;
  steps: EvolutionStepFrame[];
  limits: {
    maxQubits: number;
    maxOperations: number;
  };
}

export function cleanNearZero(value: number, eps = 1e-12): number {
  if (!Number.isFinite(value)) return value;
  return Math.abs(value) < eps ? 0 : value;
}

export function formatComplexNumber(real: number, imag: number, digits = 4): string {
  const r = cleanNearZero(real, 1e-12);
  const im = cleanNearZero(imag, 1e-12);
  const sign = im >= 0 ? '+' : '−';
  return `${r.toFixed(digits)} ${sign} ${Math.abs(im).toFixed(digits)}i`;
}

export function analyzeAmplitude(item: {
  index: number;
  basis_state: string;
  real: number;
  imag: number;
}): AnalyzedAmplitude {
  const real = item.real;
  const imag = item.imag;
  const probability = real * real + imag * imag;
  const magnitude = Math.hypot(real, imag);
  const negligible = magnitude < COMPLEX_ZERO_EPS;
  const phaseRadians = negligible
    ? null
    : Math.atan2(cleanNearZero(imag, 1e-12), cleanNearZero(real, 1e-12));
  const phaseDegrees = phaseRadians === null ? null : (phaseRadians * 180) / Math.PI;
  return {
    index: item.index,
    basisState: item.basis_state,
    real,
    imag,
    magnitude,
    probability,
    phaseRadians,
    phaseDegrees,
  };
}

export function analyzeStatevectorList(
  amplitudes: readonly ComplexAmplitudeItem[],
): AnalyzedAmplitude[] {
  return amplitudes.map((a) => analyzeAmplitude(a));
}

export function validateStatevectorNormalization(
  amplitudes: readonly Pick<ComplexAmplitudeItem, 'real' | 'imag'>[],
  tolerance = NORMALIZATION_TOLERANCE,
): NormalizationValidationResult {
  if (amplitudes.length === 0) {
    return {
      valid: false,
      normSquared: 0,
      deviation: 1,
      tolerance,
      reason: 'Statevector contains zero computational basis amplitudes.',
    };
  }
  let normSquared = 0;
  for (const amp of amplitudes) {
    if (!Number.isFinite(amp.real) || !Number.isFinite(amp.imag)) {
      return {
        valid: false,
        normSquared: Number.NaN,
        deviation: Number.POSITIVE_INFINITY,
        tolerance,
        reason: 'Statevector contains non-finite real or imaginary components.',
      };
    }
    normSquared += amp.real * amp.real + amp.imag * amp.imag;
  }
  const deviation = Math.abs(normSquared - 1.0);
  if (deviation > tolerance) {
    return {
      valid: false,
      normSquared,
      deviation,
      tolerance,
      reason: `Statevector norm² is ${normSquared.toFixed(6)}, outside valid tolerance 1.0 ± ${tolerance.toExponential(0)}.`,
    };
  }
  return {
    valid: true,
    normSquared,
    deviation,
    tolerance,
    reason: null,
  };
}

/**
 * Compute exact single-qubit pure-state Bloch coordinates from |ψ⟩ = α|0⟩ + β|1⟩:
 *   x = 2 Re(conj(α) * β)
 *   y = 2 Im(conj(α) * β)
 *   z = |α|^2 - |β|^2
 */
export function computePureSingleQubitBloch(
  alpha: { real: number; imag: number },
  beta: { real: number; imag: number },
): PureBlochStateMetrics | null {
  const normSq =
    alpha.real * alpha.real +
    alpha.imag * alpha.imag +
    beta.real * beta.real +
    beta.imag * beta.imag;
  if (!Number.isFinite(normSq) || Math.abs(normSq - 1.0) > NORMALIZATION_TOLERANCE) {
    return null;
  }
  // conj(alpha) * beta = (ar - i*ai)(br + i*bi) = (ar*br + ai*bi) + i*(ar*bi - ai*br)
  const prodReal = alpha.real * beta.real + alpha.imag * beta.imag;
  const prodImag = alpha.real * beta.imag - alpha.imag * beta.real;
  const x = cleanNearZero(2 * prodReal, 1e-12);
  const y = cleanNearZero(2 * prodImag, 1e-12);
  const p0 = cleanNearZero(alpha.real * alpha.real + alpha.imag * alpha.imag, 1e-12);
  const p1 = cleanNearZero(beta.real * beta.real + beta.imag * beta.imag, 1e-12);
  const z = cleanNearZero(p0 - p1, 1e-12);
  const clampedZ = Math.max(-1, Math.min(1, z));
  const thetaRadians = cleanNearZero(Math.acos(clampedZ), 1e-12);
  const atPole = Math.hypot(x, y) < COMPLEX_ZERO_EPS;
  const phiRadians = atPole ? null : cleanNearZero(Math.atan2(y, x), 1e-12);
  return {
    x,
    y,
    z,
    radius: Math.hypot(x, y, z),
    thetaRadians,
    phiRadians,
    p0,
    p1,
    alpha: { real: alpha.real, imag: alpha.imag },
    beta: { real: beta.real, imag: beta.imag },
  };
}

/**
 * Compute partial-trace single-qubit reduced density matrix metrics for each qubit k:
 *   rho_k = Tr_{!=k}(|psi><psi|).
 * For entangled states, purity = Tr(rho_k^2) < 1 and ||r_k|| < 1 (interior mixed state, NOT a pure Bloch vector).
 */
export function computeReducedQubitStates(
  numQubits: number,
  real: ArrayLike<number>,
  imag: ArrayLike<number>,
): ReducedQubitMetrics[] {
  const dim = 1 << numQubits;
  if (real.length !== dim || imag.length !== dim || numQubits < 1 || numQubits > 12) {
    return [];
  }
  const results: ReducedQubitMetrics[] = [];
  for (let q = 0; q < numQubits; q += 1) {
    const bit = 1 << q;
    let p0 = 0;
    let p1 = 0;
    let cohReal = 0;
    let cohImag = 0;
    for (let idx = 0; idx < dim; idx += 1) {
      if ((idx & bit) !== 0) continue;
      const j = idx | bit;
      const r0 = real[idx];
      const i0 = imag[idx];
      const r1 = real[j];
      const i1 = imag[j];
      p0 += r0 * r0 + i0 * i0;
      p1 += r1 * r1 + i1 * i1;
      // conj(psi_0) * psi_1
      cohReal += r0 * r1 + i0 * i1;
      cohImag += r0 * i1 - i0 * r1;
    }
    const x = cleanNearZero(2 * cohReal, 1e-12);
    const y = cleanNearZero(2 * cohImag, 1e-12);
    const z = cleanNearZero(p0 - p1, 1e-12);
    const r = Math.hypot(x, y, z);
    const purity = Math.min(1, Math.max(0.5, 0.5 * (1 + r * r)));
    results.push({
      qubit: q,
      blochVector: { x, y, z },
      blochRadius: cleanNearZero(r, 1e-12),
      purity,
      p0: cleanNearZero(p0, 1e-12),
      p1: cleanNearZero(p1, 1e-12),
      isMaximallyMixed: r < 1e-6,
      isApproximatelyPure: Math.abs(purity - 1.0) < 1e-6,
    });
  }
  return results;
}

export function globalPhaseFidelity(
  stateA: readonly { real: number; imag: number }[],
  stateB: readonly { real: number; imag: number }[],
): number {
  if (stateA.length !== stateB.length || stateA.length === 0) return 0;
  let innerReal = 0;
  let innerImag = 0;
  for (let i = 0; i < stateA.length; i += 1) {
    // conj(a_i) * b_i
    innerReal += stateA[i].real * stateB[i].real + stateA[i].imag * stateB[i].imag;
    innerImag += stateA[i].real * stateB[i].imag - stateA[i].imag * stateB[i].real;
  }
  return innerReal * innerReal + innerImag * innerImag;
}

export function buildShotHistogramBins(
  counts: Readonly<Record<string, number>>,
  completedShots: number,
  options?: { numClbits?: number; includeZeroCounts?: boolean; sortBy?: 'basis' | 'frequency' },
): HistogramBinItem[] {
  const denom = completedShots > 0 ? completedShots : 1;
  const sortBy = options?.sortBy ?? 'basis';
  const map = new Map<string, number>();

  for (const [bitstring, count] of Object.entries(counts)) {
    map.set(bitstring, count);
  }

  if (
    options?.includeZeroCounts &&
    typeof options.numClbits === 'number' &&
    options.numClbits >= 1 &&
    options.numClbits <= 4
  ) {
    const totalStates = 1 << options.numClbits;
    for (let i = 0; i < totalStates; i += 1) {
      const label = i.toString(2).padStart(options.numClbits, '0');
      if (!map.has(label)) {
        map.set(label, 0);
      }
    }
  }

  const rows: HistogramBinItem[] = Array.from(map.entries()).map(([bitstring, count]) => ({
    bitstring,
    count,
    observedProbability: completedShots > 0 ? count / denom : 0,
  }));

  rows.sort((a, b) => {
    if (sortBy === 'frequency') {
      if (b.count !== a.count) return b.count - a.count;
      return a.bitstring.localeCompare(b.bitstring);
    }
    return a.bitstring.localeCompare(b.bitstring);
  });
  return rows;
}

export function checkRunComparisonCompatibility(
  shotRun: Pick<
    SimulationRunDetail,
    'circuit_fingerprint' | 'source_artifact_id' | 'source_artifact_revision' | 'result'
  >,
  exactRun: Pick<
    SimulationRunDetail,
    'circuit_fingerprint' | 'source_artifact_id' | 'source_artifact_revision' | 'result'
  >,
): ComparisonCompatibilityResult {
  const reasons: string[] = [];
  const sRes = shotRun.result;
  const eRes = exactRun.result;

  if (
    !sRes ||
    sRes.status !== 'succeeded' ||
    sRes.execution_mode !== 'shot_based' ||
    !sRes.counts
  ) {
    reasons.push('Primary run does not hold succeeded shot-based measurement counts.');
  }
  if (
    !eRes ||
    eRes.status !== 'succeeded' ||
    eRes.execution_mode !== 'statevector' ||
    !eRes.amplitudes
  ) {
    reasons.push('Comparison run does not hold a succeeded exact statevector result.');
  }
  if (shotRun.circuit_fingerprint !== exactRun.circuit_fingerprint) {
    reasons.push(
      'Runs originate from different circuit fingerprints and cannot be compared as the same experiment.',
    );
  }
  if (
    shotRun.source_artifact_id &&
    exactRun.source_artifact_id &&
    shotRun.source_artifact_id === exactRun.source_artifact_id &&
    shotRun.source_artifact_revision !== exactRun.source_artifact_revision
  ) {
    reasons.push('Saved artifact revisions differ between the two runs.');
  }
  if (sRes && eRes) {
    if (sRes.num_qubits !== eRes.num_qubits) {
      reasons.push(`Qubit counts differ (${sRes.num_qubits} vs ${eRes.num_qubits}).`);
    }
    if (sRes.num_clbits !== sRes.num_qubits) {
      reasons.push(
        `Shot-based run uses ${sRes.num_clbits} classical bits on ${sRes.num_qubits} qubits; classical bitstrings do not map 1:1 onto full computational basis states.`,
      );
    }
    if (sRes.measurement_mapping.length > 0) {
      const hasNonIdentity = sRes.measurement_mapping.some((m) => m.qubit !== m.clbit);
      const uniqueMeasured = new Set(sRes.measurement_mapping.map((m) => m.qubit));
      if (hasNonIdentity || uniqueMeasured.size !== sRes.num_qubits) {
        reasons.push(
          'Measurement mapping is partial or remapped (q[k] != c[k]), so classical bitstring labels cannot be overlaid 1:1 onto computational basis states without qubit-axis ambiguity.',
        );
      }
    }
  }

  return { compatible: reasons.length === 0, reasons };
}

export function buildComparisonRows(
  exactAmps: readonly AnalyzedAmplitude[],
  shotResult: Pick<NormalizedSimulationResult, 'counts' | 'completed_shots'>,
): ProbabilityComparisonRow[] {
  const totalShots = shotResult.completed_shots ?? 0;
  const counts = shotResult.counts ?? {};
  return exactAmps.map((amp) => {
    const c = counts[amp.basisState] ?? 0;
    const obsProb = totalShots > 0 ? c / totalShots : null;
    return {
      basisState: amp.basisState,
      exactProbability: amp.probability,
      observedProbability: obsProb,
      observedCount: totalShots > 0 ? c : null,
      deltaProbability: obsProb === null ? null : obsProb - amp.probability,
    };
  });
}

function applySingleQubitMatrix(
  numQubits: number,
  targetQubit: number,
  re: Float64Array,
  im: Float64Array,
  u00r: number,
  u00i: number,
  u01r: number,
  u01i: number,
  u10r: number,
  u10i: number,
  u11r: number,
  u11i: number,
): void {
  const dim = 1 << numQubits;
  const bit = 1 << targetQubit;
  for (let i = 0; i < dim; i += 1) {
    if ((i & bit) !== 0) continue;
    const j = i | bit;
    const ar = re[i];
    const ai = im[i];
    const br = re[j];
    const bi = im[j];

    re[i] = u00r * ar - u00i * ai + (u01r * br - u01i * bi);
    im[i] = u00r * ai + u00i * ar + (u01r * bi + u01i * br);
    re[j] = u10r * ar - u10i * ai + (u11r * br - u11i * bi);
    im[j] = u10r * ai + u10i * ar + (u11r * bi + u11i * br);
  }
}

function applyOperation(
  op: CircuitOperation,
  numQubits: number,
  re: Float64Array,
  im: Float64Array,
): void {
  const dim = 1 << numQubits;
  const invSqrt2 = Math.SQRT1_2;

  switch (op.gate) {
    case 'X':
      applySingleQubitMatrix(numQubits, op.qubits[0], re, im, 0, 0, 1, 0, 1, 0, 0, 0);
      return;
    case 'Y':
      applySingleQubitMatrix(numQubits, op.qubits[0], re, im, 0, 0, 0, -1, 0, 1, 0, 0);
      return;
    case 'Z':
      applySingleQubitMatrix(numQubits, op.qubits[0], re, im, 1, 0, 0, 0, 0, 0, -1, 0);
      return;
    case 'H':
      applySingleQubitMatrix(
        numQubits,
        op.qubits[0],
        re,
        im,
        invSqrt2,
        0,
        invSqrt2,
        0,
        invSqrt2,
        0,
        -invSqrt2,
        0,
      );
      return;
    case 'S':
      applySingleQubitMatrix(numQubits, op.qubits[0], re, im, 1, 0, 0, 0, 0, 0, 0, 1);
      return;
    case 'T': {
      const cosPi4 = Math.SQRT1_2;
      const sinPi4 = Math.SQRT1_2;
      applySingleQubitMatrix(numQubits, op.qubits[0], re, im, 1, 0, 0, 0, 0, 0, cosPi4, sinPi4);
      return;
    }
    case 'RX': {
      const half = (op.params[0] ?? 0) / 2;
      const c = Math.cos(half);
      const s = Math.sin(half);
      applySingleQubitMatrix(numQubits, op.qubits[0], re, im, c, 0, 0, -s, 0, -s, c, 0);
      return;
    }
    case 'RY': {
      const half = (op.params[0] ?? 0) / 2;
      const c = Math.cos(half);
      const s = Math.sin(half);
      applySingleQubitMatrix(numQubits, op.qubits[0], re, im, c, 0, -s, 0, s, 0, c, 0);
      return;
    }
    case 'RZ': {
      const half = (op.params[0] ?? 0) / 2;
      const c = Math.cos(half);
      const s = Math.sin(half);
      applySingleQubitMatrix(numQubits, op.qubits[0], re, im, c, -s, 0, 0, 0, 0, c, s);
      return;
    }
    case 'CX': {
      const ctrlMask = 1 << op.qubits[0];
      const tgtMask = 1 << op.qubits[1];
      for (let i = 0; i < dim; i += 1) {
        if ((i & ctrlMask) !== 0 && (i & tgtMask) === 0) {
          const j = i | tgtMask;
          const tr = re[i];
          const ti = im[i];
          re[i] = re[j];
          im[i] = im[j];
          re[j] = tr;
          im[j] = ti;
        }
      }
      return;
    }
    case 'CZ': {
      const mask = (1 << op.qubits[0]) | (1 << op.qubits[1]);
      for (let i = 0; i < dim; i += 1) {
        if ((i & mask) === mask) {
          re[i] = -re[i];
          im[i] = -im[i];
        }
      }
      return;
    }
    case 'SWAP': {
      const maskA = 1 << op.qubits[0];
      const maskB = 1 << op.qubits[1];
      for (let i = 0; i < dim; i += 1) {
        const hasA = (i & maskA) !== 0;
        const hasB = (i & maskB) !== 0;
        if (hasA && !hasB) {
          const j = (i & ~maskA) | maskB;
          const tr = re[i];
          const ti = im[i];
          re[i] = re[j];
          im[i] = im[j];
          re[j] = tr;
          im[j] = ti;
        }
      }
      return;
    }
    case 'CCX': {
      const c1 = 1 << op.qubits[0];
      const c2 = 1 << op.qubits[1];
      const tgt = 1 << op.qubits[2];
      const ctrlMask = c1 | c2;
      for (let i = 0; i < dim; i += 1) {
        if ((i & ctrlMask) === ctrlMask && (i & tgt) === 0) {
          const j = i | tgt;
          const tr = re[i];
          const ti = im[i];
          re[i] = re[j];
          im[i] = im[j];
          re[j] = tr;
          im[j] = ti;
        }
      }
      return;
    }
    case 'MEASURE':
      return;
  }
}

function snapshotAmplitudes(
  numQubits: number,
  re: Float64Array,
  im: Float64Array,
): {
  amplitudes: AnalyzedAmplitude[];
  normSquared: number;
  bloch: PureBlochStateMetrics | null;
  reduced: ReducedQubitMetrics[];
} {
  const dim = 1 << numQubits;
  const amplitudes: AnalyzedAmplitude[] = new Array(dim);
  let normSquared = 0;
  for (let idx = 0; idx < dim; idx += 1) {
    const analyzed = analyzeAmplitude({
      index: idx,
      basis_state: idx.toString(2).padStart(numQubits, '0'),
      real: re[idx],
      imag: im[idx],
    });
    normSquared += analyzed.probability;
    amplitudes[idx] = analyzed;
  }
  const bloch =
    numQubits === 1
      ? computePureSingleQubitBloch({ real: re[0], imag: im[0] }, { real: re[1], imag: im[1] })
      : null;
  const reduced = computeReducedQubitStates(numQubits, re, im);
  return { amplitudes, normSquared, bloch, reduced };
}

function explainGateOperation(op: CircuitOperation): string {
  switch (op.gate) {
    case 'H':
      return `Hadamard on q[${op.qubits[0]}] maps |0⟩→(|0⟩+|1⟩)/√2 and |1⟩→(|0⟩−|1⟩)/√2, creating coherent superposition.`;
    case 'X':
      return `Pauli-X on q[${op.qubits[0]}] flips |0⟩↔|1⟩ (π rotation about the X axis).`;
    case 'Y':
      return `Pauli-Y on q[${op.qubits[0]}] flips |0⟩→i|1⟩ and |1⟩→−i|0⟩ (π rotation about the Y axis).`;
    case 'Z':
      return `Pauli-Z on q[${op.qubits[0]}] keeps |0⟩ unchanged and negates |1⟩→−|1⟩, inverting relative phase.`;
    case 'S':
      return `S phase gate on q[${op.qubits[0]}] applies a +π/2 phase factor (i) to |1⟩.`;
    case 'T':
      return `T phase gate on q[${op.qubits[0]}] applies a +π/4 phase factor (e^{iπ/4}) to |1⟩.`;
    case 'RX':
      return `RX(${(op.params[0] ?? 0).toFixed(3)}) rotates q[${op.qubits[0]}] around the Bloch X axis.`;
    case 'RY':
      return `RY(${(op.params[0] ?? 0).toFixed(3)}) rotates q[${op.qubits[0]}] around the Bloch Y axis, shifting |0⟩/|1⟩ probabilities.`;
    case 'RZ':
      return `RZ(${(op.params[0] ?? 0).toFixed(3)}) shifts relative phase between |0⟩ and |1⟩ on q[${op.qubits[0]}] around Z.`;
    case 'CX':
      return `Controlled-NOT (CX) flips target q[${op.qubits[1]}] conditioned on control q[${op.qubits[0]}] = |1⟩, correlating or entangling qubits.`;
    case 'CZ':
      return `Controlled-Z (CZ) flips the sign on computational basis states where both q[${op.qubits[0]}] and q[${op.qubits[1]}] are |1⟩.`;
    case 'SWAP':
      return `SWAP exchanges the quantum states of q[${op.qubits[0]}] and q[${op.qubits[1]}].`;
    case 'CCX':
      return `Toffoli (CCX) flips target q[${op.qubits[2]}] when both controls q[${op.qubits[0]}] and q[${op.qubits[1]}] equal |1⟩.`;
    case 'MEASURE':
      return `Measurement boundary on q[${op.qubits[0]}]→c[${op.clbits?.[0] ?? 0}]. Finite-shot sampling branches probabilistically across basis outcomes; deterministic unitary evolution pauses here.`;
  }
}

export function computeCircuitEvolution(circuit: CanonicalCircuitIR): CircuitEvolutionResult {
  const numQubits = circuit.num_qubits;
  const ops = circuit.operations;

  if (numQubits < 1 || numQubits > EVOLUTION_MAX_QUBITS) {
    return {
      supported: false,
      partialDueToMeasurement: false,
      reason: `Stepwise gate evolution is bounded to ${EVOLUTION_MAX_QUBITS} qubits (${1 << EVOLUTION_MAX_QUBITS} basis states per step) to avoid exponential memory growth; this circuit uses ${numQubits} qubits. Final simulator outputs remain available in Probability and Statevector views.`,
      numQubits,
      steps: [],
      limits: { maxQubits: EVOLUTION_MAX_QUBITS, maxOperations: EVOLUTION_MAX_OPERATIONS },
    };
  }

  if (ops.length > EVOLUTION_MAX_OPERATIONS) {
    return {
      supported: false,
      partialDueToMeasurement: false,
      reason: `Stepwise gate evolution is bounded to ${EVOLUTION_MAX_OPERATIONS} operations per replay; this circuit has ${ops.length} operations.`,
      numQubits,
      steps: [],
      limits: { maxQubits: EVOLUTION_MAX_QUBITS, maxOperations: EVOLUTION_MAX_OPERATIONS },
    };
  }

  const dim = 1 << numQubits;
  const re = new Float64Array(dim);
  const im = new Float64Array(dim);
  re[0] = 1.0;

  const initialSnap = snapshotAmplitudes(numQubits, re, im);
  const steps: EvolutionStepFrame[] = [
    {
      stepIndex: 0,
      kind: 'initial',
      operation: null,
      label: `Initial |${'0'.repeat(numQubits)}⟩`,
      explanation: `Register initialized in computational ground state |${'0'.repeat(numQubits)}⟩ with 100% probability on index 0.`,
      amplitudes: initialSnap.amplitudes,
      normSquared: initialSnap.normSquared,
      bloch: initialSnap.bloch,
      reducedQubits: initialSnap.reduced,
      deltas: [],
    },
  ];

  let prevAmps = initialSnap.amplitudes;
  let partialDueToMeasurement = false;
  let reason: string | null = null;

  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i];
    if (op.gate === 'MEASURE') {
      const hasLaterGates = ops.slice(i + 1).some((later) => later.gate !== 'MEASURE');
      partialDueToMeasurement = true;
      reason = hasLaterGates
        ? 'Circuit contains unitary gates after a measurement (mid-circuit measurement). Unitary evolution pauses at the first measurement boundary rather than fabricating post-measurement trajectories.'
        : 'Unitary evolution pauses at terminal measurements, showing the exact pre-measurement state prior to projective readout.';
      steps.push({
        stepIndex: steps.length,
        kind: 'measurement_boundary',
        operation: op,
        label: `Measure q[${op.qubits[0]}] → c[${op.clbits?.[0] ?? 0}]`,
        explanation: reason,
        amplitudes: prevAmps,
        normSquared: steps[steps.length - 1].normSquared,
        bloch: steps[steps.length - 1].bloch,
        reducedQubits: steps[steps.length - 1].reducedQubits,
        deltas: [],
      });
      break;
    }

    applyOperation(op, numQubits, re, im);
    const snap = snapshotAmplitudes(numQubits, re, im);
    const deltas: AmplitudeDeltaItem[] = snap.amplitudes.map((after, idx) => {
      const before = prevAmps[idx];
      return {
        basisState: after.basisState,
        beforeProb: before.probability,
        afterProb: after.probability,
        deltaProb: after.probability - before.probability,
        beforeAmp: { real: before.real, imag: before.imag },
        afterAmp: { real: after.real, imag: after.imag },
        beforePhaseRad: before.phaseRadians,
        afterPhaseRad: after.phaseRadians,
      };
    });

    const paramLabel =
      op.params.length > 0 ? `(${op.params.map((p) => p.toFixed(3)).join(', ')})` : '';
    steps.push({
      stepIndex: steps.length,
      kind: 'gate',
      operation: op,
      label: `${op.gate}${paramLabel} q[${op.qubits.join(', ')}]`,
      explanation: explainGateOperation(op),
      amplitudes: snap.amplitudes,
      normSquared: snap.normSquared,
      bloch: snap.bloch,
      reducedQubits: snap.reduced,
      deltas,
    });
    prevAmps = snap.amplitudes;
  }

  return {
    supported: true,
    partialDueToMeasurement,
    reason,
    numQubits,
    steps,
    limits: { maxQubits: EVOLUTION_MAX_QUBITS, maxOperations: EVOLUTION_MAX_OPERATIONS },
  };
}
