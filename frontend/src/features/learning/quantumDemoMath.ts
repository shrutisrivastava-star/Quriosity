/**
 * Pure, deterministic mathematical utilities for Learning Academy illustrative
 * quantum demonstrations (single-qubit superposition, single-qubit gates, and
 * two-qubit Bell-state entanglement correlations).
 *
 * NOTE: These helpers power self-contained educational visualizations only and
 * do NOT represent backend Qiskit Aer simulation results.
 */

export interface Complex {
  re: number;
  im: number;
}

export interface QubitState {
  alpha: Complex;
  beta: Complex;
}

export interface ProbPair {
  p0: number;
  p1: number;
}

export interface BlochCoords {
  x: number;
  y: number;
  z: number;
}

export type SingleQubitGateId = 'H' | 'X' | 'Y' | 'Z' | 'S' | 'T';
export type InitialPresetId = 'zero' | 'one' | 'plus' | 'minus' | 'plus_i';
export type BellStateId =
  'phi_plus' | 'phi_minus' | 'psi_plus' | 'psi_minus' | 'separable_plus_plus';
export type MeasurementBasis = 'Z' | 'X';

const EPS = 1e-12;
const INV_SQRT2 = 1 / Math.SQRT2;

export function cleanZero(n: number): number {
  return Math.abs(n) < EPS ? 0 : n;
}

export function cAdd(a: Complex, b: Complex): Complex {
  return { re: cleanZero(a.re + b.re), im: cleanZero(a.im + b.im) };
}

export function cSub(a: Complex, b: Complex): Complex {
  return { re: cleanZero(a.re - b.re), im: cleanZero(a.im - b.im) };
}

export function cMul(a: Complex, b: Complex): Complex {
  return {
    re: cleanZero(a.re * b.re - a.im * b.im),
    im: cleanZero(a.re * b.im + a.im * b.re),
  };
}

export function cConj(a: Complex): Complex {
  return { re: cleanZero(a.re), im: cleanZero(-a.im) };
}

export function cAbsSq(a: Complex): number {
  return cleanZero(a.re * a.re + a.im * a.im);
}

export function cScale(a: Complex, s: number): Complex {
  return { re: cleanZero(a.re * s), im: cleanZero(a.im * s) };
}

export function stateNormSq(state: QubitState): number {
  return cleanZero(cAbsSq(state.alpha) + cAbsSq(state.beta));
}

export function normalizeState(state: QubitState): QubitState {
  const norm = Math.sqrt(stateNormSq(state));
  if (norm < EPS) {
    return { alpha: { re: 1, im: 0 }, beta: { re: 0, im: 0 } };
  }
  return {
    alpha: cScale(state.alpha, 1 / norm),
    beta: cScale(state.beta, 1 / norm),
  };
}

/**
 * Construct normalized single-qubit state from Bloch polar angles (theta, phi):
 * |psi> = cos(theta/2)|0> + e^(i*phi)*sin(theta/2)|1>
 */
export function stateFromBlochAngles(theta: number, phi: number): QubitState {
  const alpha: Complex = { re: cleanZero(Math.cos(theta / 2)), im: 0 };
  const s = Math.sin(theta / 2);
  const beta: Complex = {
    re: cleanZero(s * Math.cos(phi)),
    im: cleanZero(s * Math.sin(phi)),
  };
  return { alpha, beta };
}

export function blochCoordsFromState(state: QubitState): BlochCoords {
  const n = normalizeState(state);
  const prod = cMul(cConj(n.alpha), n.beta);
  return {
    x: cleanZero(2 * prod.re),
    y: cleanZero(2 * prod.im),
    z: cleanZero(cAbsSq(n.alpha) - cAbsSq(n.beta)),
  };
}

export function zBasisProbabilities(state: QubitState): ProbPair {
  const n = normalizeState(state);
  return {
    p0: cAbsSq(n.alpha),
    p1: cAbsSq(n.beta),
  };
}

/**
 * Probabilities in the X basis {|+>, |->}, equivalently Z-basis probabilities after H.
 */
export function xBasisProbabilities(state: QubitState): ProbPair {
  const n = normalizeState(state);
  const ampPlus = cScale(cAdd(n.alpha, n.beta), INV_SQRT2);
  const ampMinus = cScale(cSub(n.alpha, n.beta), INV_SQRT2);
  return {
    p0: cAbsSq(ampPlus),
    p1: cAbsSq(ampMinus),
  };
}

export const GATE_MATRICES: Record<SingleQubitGateId, [[Complex, Complex], [Complex, Complex]]> = {
  H: [
    [
      { re: INV_SQRT2, im: 0 },
      { re: INV_SQRT2, im: 0 },
    ],
    [
      { re: INV_SQRT2, im: 0 },
      { re: -INV_SQRT2, im: 0 },
    ],
  ],
  X: [
    [
      { re: 0, im: 0 },
      { re: 1, im: 0 },
    ],
    [
      { re: 1, im: 0 },
      { re: 0, im: 0 },
    ],
  ],
  Y: [
    [
      { re: 0, im: 0 },
      { re: 0, im: -1 },
    ],
    [
      { re: 0, im: 1 },
      { re: 0, im: 0 },
    ],
  ],
  Z: [
    [
      { re: 1, im: 0 },
      { re: 0, im: 0 },
    ],
    [
      { re: 0, im: 0 },
      { re: -1, im: 0 },
    ],
  ],
  S: [
    [
      { re: 1, im: 0 },
      { re: 0, im: 0 },
    ],
    [
      { re: 0, im: 0 },
      { re: 0, im: 1 },
    ],
  ],
  T: [
    [
      { re: 1, im: 0 },
      { re: 0, im: 0 },
    ],
    [
      { re: 0, im: 0 },
      { re: INV_SQRT2, im: INV_SQRT2 },
    ],
  ],
};

export function applySingleQubitGate(state: QubitState, gate: SingleQubitGateId): QubitState {
  const m = GATE_MATRICES[gate];
  return normalizeState({
    alpha: cAdd(cMul(m[0][0], state.alpha), cMul(m[0][1], state.beta)),
    beta: cAdd(cMul(m[1][0], state.alpha), cMul(m[1][1], state.beta)),
  });
}

export function getInitialPresetState(id: InitialPresetId): QubitState {
  switch (id) {
    case 'zero':
      return { alpha: { re: 1, im: 0 }, beta: { re: 0, im: 0 } };
    case 'one':
      return { alpha: { re: 0, im: 0 }, beta: { re: 1, im: 0 } };
    case 'plus':
      return { alpha: { re: INV_SQRT2, im: 0 }, beta: { re: INV_SQRT2, im: 0 } };
    case 'minus':
      return { alpha: { re: INV_SQRT2, im: 0 }, beta: { re: -INV_SQRT2, im: 0 } };
    case 'plus_i':
      return { alpha: { re: INV_SQRT2, im: 0 }, beta: { re: 0, im: INV_SQRT2 } };
  }
}

export function applyGateSequence(
  initial: QubitState,
  gates: readonly SingleQubitGateId[],
): QubitState {
  return gates.reduce((curr, gate) => applySingleQubitGate(curr, gate), normalizeState(initial));
}

export function formatComplex(c: Complex, digits = 3): string {
  const re = cleanZero(c.re);
  const im = cleanZero(c.im);
  const rAbs = Math.abs(re);
  const iAbs = Math.abs(im);
  const fmt = (n: number) => n.toFixed(digits).replace(/\.?0+$/, '') || '0';

  if (iAbs < 1e-4) {
    return rAbs < 1e-4 ? '0' : `${re < 0 ? '−' : ''}${fmt(rAbs)}`;
  }
  if (rAbs < 1e-4) {
    if (Math.abs(iAbs - 1) < 1e-4) {
      return im < 0 ? '−i' : 'i';
    }
    return `${im < 0 ? '−' : ''}${fmt(iAbs)}i`;
  }
  const imagPart = Math.abs(iAbs - 1) < 1e-4 ? 'i' : `${fmt(iAbs)}i`;
  return `${re < 0 ? '−' : ''}${fmt(rAbs)} ${im < 0 ? '−' : '+'} ${imagPart}`;
}

export interface TwoQubitDistribution {
  label: string;
  formulaLatex: string;
  isEntangled: boolean;
  basisLabels: [string, string];
  joint: {
    '00': number;
    '01': number;
    '10': number;
    '11': number;
  };
  marginalAlice: ProbPair;
  marginalBob: ProbPair;
  correlationNote: string;
}

const BELL_AMPLITUDES: Record<BellStateId, [Complex, Complex, Complex, Complex]> = {
  // Ordered [|00>, |01>, |10>, |11>]
  phi_plus: [
    { re: INV_SQRT2, im: 0 },
    { re: 0, im: 0 },
    { re: 0, im: 0 },
    { re: INV_SQRT2, im: 0 },
  ],
  phi_minus: [
    { re: INV_SQRT2, im: 0 },
    { re: 0, im: 0 },
    { re: 0, im: 0 },
    { re: -INV_SQRT2, im: 0 },
  ],
  psi_plus: [
    { re: 0, im: 0 },
    { re: INV_SQRT2, im: 0 },
    { re: INV_SQRT2, im: 0 },
    { re: 0, im: 0 },
  ],
  psi_minus: [
    { re: 0, im: 0 },
    { re: INV_SQRT2, im: 0 },
    { re: -INV_SQRT2, im: 0 },
    { re: 0, im: 0 },
  ],
  // Separable product state |+> (x) |+> = 0.5 (|00> + |01> + |10> + |11>)
  separable_plus_plus: [
    { re: 0.5, im: 0 },
    { re: 0.5, im: 0 },
    { re: 0.5, im: 0 },
    { re: 0.5, im: 0 },
  ],
};

function applyHOnBoth(
  amps: [Complex, Complex, Complex, Complex],
): [Complex, Complex, Complex, Complex] {
  // Apply H (x) H = 0.5 * [[1,1,1,1],[1,-1,1,-1],[1,1,-1,-1],[1,-1,-1,1]]
  const [a00, a01, a10, a11] = amps;
  const half = 0.5;
  return [
    cScale(cAdd(cAdd(a00, a01), cAdd(a10, a11)), half),
    cScale(cAdd(cSub(a00, a01), cSub(a10, a11)), half),
    cScale(cSub(cAdd(a00, a01), cAdd(a10, a11)), half),
    cScale(cSub(cSub(a00, a01), cSub(a10, a11)), half),
  ];
}

export function computeTwoQubitDistribution(
  stateId: BellStateId,
  basis: MeasurementBasis,
): TwoQubitDistribution {
  const baseAmps = BELL_AMPLITUDES[stateId];
  const amps = basis === 'X' ? applyHOnBoth(baseAmps) : baseAmps;
  const p00 = cAbsSq(amps[0]);
  const p01 = cAbsSq(amps[1]);
  const p10 = cAbsSq(amps[2]);
  const p11 = cAbsSq(amps[3]);

  const meta: Record<
    BellStateId,
    { label: string; formulaLatex: string; isEntangled: boolean; noteZ: string; noteX: string }
  > = {
    phi_plus: {
      label: '|Φ⁺⟩ (Bell state)',
      formulaLatex: '|\\Phi^+\\rangle = \\frac{|00\\rangle + |11\\rangle}{\\sqrt{2}}',
      isEntangled: true,
      noteZ: 'Alice and Bob always agree (00 or 11). Each local marginal remains exactly 50/50.',
      noteX:
        'In the X basis |Φ⁺⟩ stays (|++⟩+|−−⟩)/√2: Alice and Bob still agree 100% of the time.',
    },
    phi_minus: {
      label: '|Φ⁻⟩ (Bell state)',
      formulaLatex: '|\\Phi^-\\rangle = \\frac{|00\\rangle - |11\\rangle}{\\sqrt{2}}',
      isEntangled: true,
      noteZ: 'Perfect agreement in Z (00 or 11). Marginals remain 50/50.',
      noteX:
        'The relative minus sign flips X-basis correlation to anti-agreement (+− or −+), showing phase matters jointly.',
    },
    psi_plus: {
      label: '|Ψ⁺⟩ (Bell state)',
      formulaLatex: '|\\Psi^+\\rangle = \\frac{|01\\rangle + |10\\rangle}{\\sqrt{2}}',
      isEntangled: true,
      noteZ: 'Always opposite outcomes in Z (01 or 10). Local marginals remain 50/50.',
      noteX: 'In the X basis, |Ψ⁺⟩ produces perfect agreement (++ or −−).',
    },
    psi_minus: {
      label: '|Ψ⁻⟩ (Singlet state)',
      formulaLatex: '|\\Psi^-\\rangle = \\frac{|01\\rangle - |10\\rangle}{\\sqrt{2}}',
      isEntangled: true,
      noteZ: 'Always opposite outcomes in Z (01 or 10). Marginals remain 50/50.',
      noteX: 'Anti-correlated in X as well (+− or −+)—the singlet is rotationally invariant!',
    },
    separable_plus_plus: {
      label: '|++⟩ (Separable product)',
      formulaLatex:
        '|+\\rangle \\otimes |+\\rangle = \\frac{|00\\rangle + |01\\rangle + |10\\rangle + |11\\rangle}{2}',
      isEntangled: false,
      noteZ:
        'Independent coin flips in Z: all four joint outcomes have probability 0.25. Knowing Alice’s bit tells you nothing about Bob’s.',
      noteX:
        'Deterministically produces ++ in the X basis—proof that each qubit holds its own pure state.',
    },
  };

  const info = meta[stateId];
  return {
    label: info.label,
    formulaLatex: info.formulaLatex,
    isEntangled: info.isEntangled,
    basisLabels: basis === 'Z' ? ['0', '1'] : ['+', '−'],
    joint: { '00': p00, '01': p01, '10': p10, '11': p11 },
    marginalAlice: { p0: cleanZero(p00 + p01), p1: cleanZero(p10 + p11) },
    marginalBob: { p0: cleanZero(p00 + p10), p1: cleanZero(p01 + p11) },
    correlationNote: basis === 'Z' ? info.noteZ : info.noteX,
  };
}

/**
 * Sample finite shots from a Bernoulli probability p0 (illustrative teaching helper).
 */
export function sampleShots(
  p0: number,
  shots: number,
  rng: () => number = Math.random,
): { count0: number; count1: number } {
  const safeShots = Math.max(1, Math.min(4096, Math.round(shots)));
  const clamped = Math.max(0, Math.min(1, p0));
  let count0 = 0;
  for (let i = 0; i < safeShots; i++) {
    if (rng() < clamped) {
      count0 += 1;
    }
  }
  return { count0, count1: safeShots - count0 };
}
