import { describe, expect, it } from 'vitest';
import {
  applyGateSequence,
  blochCoordsFromState,
  computeTwoQubitDistribution,
  getInitialPresetState,
  sampleShots,
  stateFromBlochAngles,
  stateNormSq,
  xBasisProbabilities,
  zBasisProbabilities,
} from '../features/learning/quantumDemoMath';

describe('Learning Academy interactive quantum demonstration math', () => {
  it('maintains unit normalization across polar angles and gate sequences', () => {
    for (const theta of [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI]) {
      for (const phi of [0, Math.PI / 3, Math.PI, (3 * Math.PI) / 2]) {
        const state = stateFromBlochAngles(theta, phi);
        expect(stateNormSq(state)).toBeCloseTo(1, 10);
        const z = zBasisProbabilities(state);
        const x = xBasisProbabilities(state);
        expect(z.p0 + z.p1).toBeCloseTo(1, 10);
        expect(x.p0 + x.p1).toBeCloseTo(1, 10);
      }
    }
  });

  it('produces exact axial Bloch coordinates and probabilities', () => {
    expect(blochCoordsFromState(getInitialPresetState('zero'))).toEqual({ x: 0, y: 0, z: 1 });
    expect(blochCoordsFromState(getInitialPresetState('one'))).toEqual({ x: 0, y: 0, z: -1 });
    expect(blochCoordsFromState(getInitialPresetState('plus')).x).toBeCloseTo(1, 10);
    expect(blochCoordsFromState(getInitialPresetState('minus')).x).toBeCloseTo(-1, 10);
    expect(blochCoordsFromState(getInitialPresetState('plus_i')).y).toBeCloseTo(1, 10);
  });

  it('demonstrates HZH = X showing relative phase alters measurement after basis change', () => {
    const zero = getInitialPresetState('zero');
    const afterH = applyGateSequence(zero, ['H']);
    const afterHZ = applyGateSequence(zero, ['H', 'Z']);
    const afterHZH = applyGateSequence(zero, ['H', 'Z', 'H']);

    // Z alone does not alter Z-basis probabilities of |+>.
    expect(zBasisProbabilities(afterH).p0).toBeCloseTo(0.5, 10);
    expect(zBasisProbabilities(afterHZ).p0).toBeCloseTo(0.5, 10);
    // Yet X-basis flips completely from 100% |+> to 100% |->.
    expect(xBasisProbabilities(afterH).p0).toBeCloseTo(1, 10);
    expect(xBasisProbabilities(afterHZ).p1).toBeCloseTo(1, 10);
    // And after the second H, Z-basis becomes deterministically |1>.
    expect(zBasisProbabilities(afterHZH).p1).toBeCloseTo(1, 10);
    expect(zBasisProbabilities(afterHZH).p0).toBeCloseTo(0, 10);

    // Check gate identities: S^2 = Z, H^2 = I.
    expect(blochCoordsFromState(applyGateSequence(afterH, ['S', 'S']))).toEqual(
      blochCoordsFromState(afterHZ),
    );
    expect(blochCoordsFromState(applyGateSequence(zero, ['H', 'H']))).toEqual({ x: 0, y: 0, z: 1 });
  });

  it('computes exact joint and marginal probabilities for Bell states and separable |++>', () => {
    const phiPlusZ = computeTwoQubitDistribution('phi_plus', 'Z');
    expect(phiPlusZ.isEntangled).toBe(true);
    expect(phiPlusZ.joint['00']).toBeCloseTo(0.5, 10);
    expect(phiPlusZ.joint['11']).toBeCloseTo(0.5, 10);
    expect(phiPlusZ.joint['01']).toBeCloseTo(0, 10);
    expect(phiPlusZ.joint['10']).toBeCloseTo(0, 10);
    expect(phiPlusZ.marginalAlice.p0).toBeCloseTo(0.5, 10);
    expect(phiPlusZ.marginalAlice.p1).toBeCloseTo(0.5, 10);
    expect(phiPlusZ.marginalBob.p0).toBeCloseTo(0.5, 10);
    expect(phiPlusZ.marginalBob.p1).toBeCloseTo(0.5, 10);

    // Phi- stays correlated in Z, anti-correlated in X.
    const phiMinusX = computeTwoQubitDistribution('phi_minus', 'X');
    expect(phiMinusX.joint['01']).toBeCloseTo(0.5, 10);
    expect(phiMinusX.joint['10']).toBeCloseTo(0.5, 10);
    expect(phiMinusX.marginalAlice.p0).toBeCloseTo(0.5, 10);
    expect(phiMinusX.marginalAlice.p1).toBeCloseTo(0.5, 10);

    // Singlet Psi- is anti-correlated in both Z and X.
    const psiMinusZ = computeTwoQubitDistribution('psi_minus', 'Z');
    const psiMinusX = computeTwoQubitDistribution('psi_minus', 'X');
    expect(psiMinusZ.joint['01']).toBeCloseTo(0.5, 10);
    expect(psiMinusX.joint['10']).toBeCloseTo(0.5, 10);

    // Separable |++> is deterministic ++ in X.
    const sepX = computeTwoQubitDistribution('separable_plus_plus', 'X');
    expect(sepX.isEntangled).toBe(false);
    expect(sepX.joint['00']).toBeCloseTo(1, 10);
    expect(sepX.marginalAlice).toEqual({ p0: 1, p1: 0 });
  });

  it('samples finite shots deterministically with supplied RNG', () => {
    let i = 0;
    const seq = [0.1, 0.9, 0.2, 0.8];
    const res = sampleShots(0.5, 4, () => seq[i++ % seq.length]);
    expect(res).toEqual({ count0: 2, count1: 2 });
  });
});
