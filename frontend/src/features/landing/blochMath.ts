export type PresetStateId = 'zero' | 'one' | 'plus' | 'minus';

export interface BlochVector3 {
  x: number;
  y: number;
  z: number;
}

export interface ProjectedPoint {
  sx: number;
  sy: number;
  depth: number;
}

export interface BasisProbabilities {
  p0: number;
  p1: number;
}

export interface QuantumStateSpec {
  id: PresetStateId;
  ketLabel: string;
  name: string;
  diracFormula: string;
  theta: number;
  phi: number;
  blochVector: BlochVector3;
  probabilities: BasisProbabilities;
  phaseSummary: string;
  explanation: string;
}

const EPSILON = 1e-12;

function cleanZero(value: number): number {
  return Math.abs(value) < EPSILON ? 0 : value;
}

/**
 * Compute the physical Bloch vector from spherical state angles (theta, phi)
 * for |psi> = cos(theta/2)|0> + e^(i*phi)*sin(theta/2)|1>.
 */
export function computeBlochVector(theta: number, phi: number): BlochVector3 {
  const sinTheta = Math.sin(theta);
  return {
    x: cleanZero(sinTheta * Math.cos(phi)),
    y: cleanZero(sinTheta * Math.sin(phi)),
    z: cleanZero(Math.cos(theta)),
  };
}

/**
 * Compute computational-basis measurement probabilities P(0) and P(1)
 * from the z coordinate of a Bloch vector.
 */
export function computeBasisProbabilities(vector: BlochVector3): BasisProbabilities {
  const clampedZ = Math.max(-1, Math.min(1, vector.z));
  return {
    p0: cleanZero((1 + clampedZ) / 2),
    p1: cleanZero((1 - clampedZ) / 2),
  };
}

export function vectorMagnitude(v: BlochVector3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function normalizeBlochVector(v: BlochVector3): BlochVector3 {
  const mag = vectorMagnitude(v);
  if (mag < EPSILON) {
    return { x: 0, y: 0, z: 1 };
  }
  return {
    x: cleanZero(v.x / mag),
    y: cleanZero(v.y / mag),
    z: cleanZero(v.z / mag),
  };
}

function dot(a: BlochVector3, b: BlochVector3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: BlochVector3, b: BlochVector3): BlochVector3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

/**
 * Interpolate cleanly along the unit Bloch sphere (SLERP) so transitions
 * between antipodal states such as |0> <-> |1> or |+> <-> |-> always travel
 * along a unit-radius meridian/equator and never pass through (0, 0, 0).
 *
 * Uses cross-product sine magnitude with atan2(sinOmega, cosOmega) so nearly
 * antipodal vectors (e.g., interrupted transitions) follow their unique exact
 * geodesic to normalize(to) rather than snapping onto -from.
 */
export function interpolateBlochVector(
  from: BlochVector3,
  to: BlochVector3,
  rawT: number,
): BlochVector3 {
  const t = Math.max(0, Math.min(1, rawT));
  const a = normalizeBlochVector(from);
  const b = normalizeBlochVector(to);

  if (t <= 0) {
    return a;
  }
  if (t >= 1) {
    return b;
  }

  const cosOmega = Math.max(-1, Math.min(1, dot(a, b)));
  const crossVec = cross(a, b);
  const sinMag = vectorMagnitude(crossVec);

  // Nearly identical directions: normalized linear blend avoids small-angle division noise.
  if (sinMag < 1e-8 && cosOmega >= 0) {
    return normalizeBlochVector({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
    });
  }

  // Genuinely antipodal directions (within ~1e-8 rad of pi): rotate along an orthogonal great circle.
  if (sinMag < 1e-8 && cosOmega < 0) {
    const fallbackAxis: BlochVector3 =
      Math.abs(a.x) < 0.8 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 };
    const ortho = normalizeBlochVector(cross(a, fallbackAxis));
    const angle = Math.PI * t;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    return normalizeBlochVector({
      x: a.x * cosA + ortho.x * sinA,
      y: a.y * cosA + ortho.y * sinA,
      z: a.z * cosA + ortho.z * sinA,
    });
  }

  const omega = Math.atan2(sinMag, cosOmega);
  const scaleA = Math.sin((1 - t) * omega) / sinMag;
  const scaleB = Math.sin(t * omega) / sinMag;

  return normalizeBlochVector({
    x: a.x * scaleA + b.x * scaleB,
    y: a.y * scaleA + b.y * scaleB,
    z: a.z * scaleA + b.z * scaleB,
  });
}

/**
 * Orthographic 3D-to-2D projection keeping physical Bloch coordinates separate
 * from camera orientation. Camera defaults place |0> at top (+Z), |+> front-right,
 * |-> back-left, and |+i> front-left/right cleanly without axis overlap.
 */
export function projectBlochPoint(
  point: BlochVector3,
  radius = 100,
  yawRad = -0.58,
  pitchRad = 0.34,
): ProjectedPoint {
  // Rotate around physical Z axis by yaw so +X projects toward bottom-right
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const rx = point.x * cosY - point.y * sinY;
  const ry = point.x * sinY + point.y * cosY;
  const rz = point.z;

  // Map right-handed quantum (rx, ry, rz) to camera coordinates:
  // camX = ry (right), camY = rz (up), camDepth = rx (toward viewer)
  // Wait: pick camX = -ry or rx so |+> (+X) sits prominently to the front-right!
  const camRight = point.x * Math.cos(0.52) - point.y * Math.sin(0.52);
  const camForward = point.x * Math.sin(0.52) + point.y * Math.cos(0.52);

  // Tilt camera forward/down by pitchRad around screen X axis
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  const camUp = rz * cosP - camForward * sinP;
  const depth = camForward * cosP + rz * sinP;

  void rx;
  void ry;

  return {
    sx: cleanZero(camRight * radius),
    sy: cleanZero(-camUp * radius),
    depth: cleanZero(depth),
  };
}

function makePreset(
  id: PresetStateId,
  ketLabel: string,
  name: string,
  diracFormula: string,
  theta: number,
  phi: number,
  phaseSummary: string,
  explanation: string,
): QuantumStateSpec {
  const blochVector = computeBlochVector(theta, phi);
  const probabilities = computeBasisProbabilities(blochVector);
  return {
    id,
    ketLabel,
    name,
    diracFormula,
    theta,
    phi,
    blochVector,
    probabilities,
    phaseSummary,
    explanation,
  };
}

export const PRESET_STATES: readonly QuantumStateSpec[] = [
  makePreset(
    'zero',
    '|0⟩',
    'Ground basis state',
    '|0⟩',
    0,
    0,
    'θ = 0, φ = 0',
    'Points directly to the north pole (+Z). Computational-basis measurement always yields 0 with theoretical probability P(0) = 1.',
  ),
  makePreset(
    'one',
    '|1⟩',
    'Excited basis state',
    '|1⟩',
    Math.PI,
    0,
    'θ = π, φ = 0',
    'Points directly to the south pole (−Z). Applying an X gate flips |0⟩ to |1⟩, yielding P(1) = 1.',
  ),
  makePreset(
    'plus',
    '|+⟩',
    'Positive superposition',
    '(|0⟩ + |1⟩) / √2',
    Math.PI / 2,
    0,
    'θ = π/2, φ = 0',
    'Sits on the +X equator with relative phase φ = 0. Computational-basis measurement gives P(0) = 0.5 and P(1) = 0.5.',
  ),
  makePreset(
    'minus',
    '|−⟩',
    'Phase-flipped superposition',
    '(|0⟩ − |1⟩) / √2',
    Math.PI / 2,
    Math.PI,
    'θ = π/2, φ = π',
    '|+⟩ and |−⟩ give identical Z-basis probabilities (0.5 and 0.5) because P(0) depends only on cos(θ), yet they point to opposite sides of the equator (+X vs −X) due to relative phase φ = π.',
  ),
] as const;

export function getPresetState(id: PresetStateId): QuantumStateSpec {
  const found = PRESET_STATES.find((s) => s.id === id);
  return found ?? PRESET_STATES[0];
}
