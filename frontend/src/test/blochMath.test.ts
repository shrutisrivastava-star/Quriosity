import { describe, expect, it } from 'vitest';
import {
  computeBasisProbabilities,
  computeBlochVector,
  getPresetState,
  interpolateBlochVector,
  normalizeBlochVector,
  PRESET_STATES,
  projectBlochPoint,
  vectorMagnitude,
} from '../features/landing/blochMath';

describe('Single-qubit Bloch sphere mathematics', () => {
  it('computes exact Bloch vectors and probabilities for |0>, |1>, |+>, and |->', () => {
    const zero = getPresetState('zero');
    expect(zero.blochVector).toEqual({ x: 0, y: 0, z: 1 });
    expect(zero.probabilities).toEqual({ p0: 1, p1: 0 });

    const one = getPresetState('one');
    expect(one.blochVector).toEqual({ x: 0, y: 0, z: -1 });
    expect(one.probabilities).toEqual({ p0: 0, p1: 1 });

    const plus = getPresetState('plus');
    expect(plus.blochVector).toEqual({ x: 1, y: 0, z: 0 });
    expect(plus.probabilities).toEqual({ p0: 0.5, p1: 0.5 });

    const minus = getPresetState('minus');
    expect(minus.blochVector).toEqual({ x: -1, y: 0, z: 0 });
    expect(minus.probabilities).toEqual({ p0: 0.5, p1: 0.5 });
  });

  it('maintains unit vector norm and probability sum equal to 1 across all states', () => {
    for (const preset of PRESET_STATES) {
      expect(vectorMagnitude(preset.blochVector)).toBeCloseTo(1, 10);
      expect(preset.probabilities.p0 + preset.probabilities.p1).toBeCloseTo(1, 10);
    }

    const arbitrary = computeBlochVector(Math.PI / 3, (2 * Math.PI) / 3);
    const probs = computeBasisProbabilities(arbitrary);
    expect(vectorMagnitude(arbitrary)).toBeCloseTo(1, 10);
    expect(probs.p0 + probs.p1).toBeCloseTo(1, 10);
    expect(probs.p0).toBeCloseTo(0.75, 10);
    expect(probs.p1).toBeCloseTo(0.25, 10);
  });

  it('never passes through zero-length intermediate vectors when animating opposite states', () => {
    const pairs: Array<[ReturnType<typeof getPresetState>, ReturnType<typeof getPresetState>]> = [
      [getPresetState('zero'), getPresetState('one')],
      [getPresetState('plus'), getPresetState('minus')],
    ];

    for (const [from, to] of pairs) {
      for (let i = 0; i <= 20; i += 1) {
        const t = i / 20;
        const mid = interpolateBlochVector(from.blochVector, to.blochVector, t);
        expect(vectorMagnitude(mid)).toBeCloseTo(1, 8);
      }
      expect(interpolateBlochVector(from.blochVector, to.blochVector, 0)).toEqual(from.blochVector);
      const end = interpolateBlochVector(from.blochVector, to.blochVector, 1);
      expect(end.x).toBeCloseTo(to.blochVector.x, 8);
      expect(end.y).toBeCloseTo(to.blochVector.y, 8);
      expect(end.z).toBeCloseTo(to.blochVector.z, 8);
    }
  });

  it('keeps physical state coordinates separate from 3D camera projection', () => {
    const plus = getPresetState('plus');
    const viewA = projectBlochPoint(plus.blochVector, 100, -0.58, 0.34);
    const viewB = projectBlochPoint(plus.blochVector, 100, -0.58, 0.72);

    expect(viewA.sy).not.toBeCloseTo(viewB.sy, 4);
    expect(plus.blochVector).toEqual({ x: 1, y: 0, z: 0 });
  });

  it('reproduces and fixes interrupted near-antipodal transitions without endpoint snap', () => {
    const zero = getPresetState('zero').blochVector;
    const plus = getPresetState('plus').blochVector;
    const one = getPresetState('one').blochVector;

    // Exact reviewer reproduction: |0> -> |+> interrupted at t = 0.015, then routed to |1>.
    const interrupted = interpolateBlochVector(zero, plus, 0.015);
    expect(vectorMagnitude(interrupted)).toBeCloseTo(1, 10);

    const end = interpolateBlochVector(interrupted, one, 1);
    expect(end.x).toBe(0);
    expect(end.y).toBe(0);
    expect(end.z).toBe(-1);

    // Smooth monotonic approach near t -> 1 along the exact geodesic (no snap from -interrupted).
    const nearEnd95 = interpolateBlochVector(interrupted, one, 0.95);
    const nearEnd99 = interpolateBlochVector(interrupted, one, 0.99);
    const dist = (v: typeof one) => Math.hypot(v.x - one.x, v.y - one.y, v.z - one.z);
    expect(vectorMagnitude(nearEnd95)).toBeCloseTo(1, 10);
    expect(vectorMagnitude(nearEnd99)).toBeCloseTo(1, 10);
    expect(dist(nearEnd99)).toBeLessThan(dist(nearEnd95));
    expect(dist(nearEnd99)).toBeLessThan(0.05);
  });

  it('handles identical, nearly identical, arbitrary, and unnormalized endpoints cleanly', () => {
    const zero = getPresetState('zero').blochVector;
    const almostZero = normalizeBlochVector({ x: 1e-6, y: -1e-6, z: 1 });

    expect(interpolateBlochVector(zero, zero, 0.5)).toEqual(zero);

    for (let i = 0; i <= 10; i += 1) {
      const t = i / 10;
      const v = interpolateBlochVector(zero, almostZero, t);
      expect(vectorMagnitude(v)).toBeCloseTo(1, 10);
    }
    expect(interpolateBlochVector(zero, almostZero, 0)).toEqual(zero);
    expect(interpolateBlochVector(zero, almostZero, 1)).toEqual(almostZero);

    // Unnormalized endpoints must normalize at t = 0 and t = 1 across all presets.
    const unnormalizedA = { x: 0, y: 3, z: 4 };
    for (const preset of PRESET_STATES) {
      const start = interpolateBlochVector(unnormalizedA, preset.blochVector, 0);
      const finish = interpolateBlochVector(unnormalizedA, preset.blochVector, 1);
      expect(start.x).toBeCloseTo(0, 10);
      expect(start.y).toBeCloseTo(0.6, 10);
      expect(start.z).toBeCloseTo(0.8, 10);
      expect(finish.x).toBeCloseTo(preset.blochVector.x, 10);
      expect(finish.y).toBeCloseTo(preset.blochVector.y, 10);
      expect(finish.z).toBeCloseTo(preset.blochVector.z, 10);
    }
  });
});
