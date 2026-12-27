import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { prefersReducedMotion } from '../../lib/motion';
import {
  interpolateBlochVector,
  normalizeBlochVector,
  projectBlochPoint,
  type BlochVector3,
  type QuantumStateSpec,
} from './blochMath';

interface BlochSphereDiagramProps {
  targetState: QuantumStateSpec;
}

const SPHERE_RADIUS = 104;
const TRANSITION_MS = 420;

function sampleCirclePath(
  getPoint: (angle: number) => BlochVector3,
  steps = 72,
): { front: string; back: string } {
  const frontSegments: string[] = [];
  const backSegments: string[] = [];
  let prevFront = false;
  let prevPoint: { sx: number; sy: number } | null = null;

  for (let i = 0; i <= steps; i += 1) {
    const t = (i / steps) * Math.PI * 2;
    const p = projectBlochPoint(getPoint(t), SPHERE_RADIUS);
    const isFront = p.depth >= 0;

    if (prevPoint === null || isFront !== prevFront) {
      const cmd = `M ${p.sx.toFixed(1)} ${p.sy.toFixed(1)}`;
      if (isFront) {
        frontSegments.push(cmd);
      } else {
        backSegments.push(cmd);
      }
    } else {
      const cmd = `L ${p.sx.toFixed(1)} ${p.sy.toFixed(1)}`;
      if (isFront) {
        frontSegments.push(cmd);
      } else {
        backSegments.push(cmd);
      }
    }

    prevFront = isFront;
    prevPoint = { sx: p.sx, sy: p.sy };
  }

  return {
    front: frontSegments.join(' '),
    back: backSegments.join(' '),
  };
}

export function BlochSphereDiagram({ targetState }: BlochSphereDiagramProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const currentVectorRef = useRef<BlochVector3>(targetState.blochVector);
  const [displayVector, setDisplayVector] = useState<BlochVector3>(targetState.blochVector);
  const [isVisible, setIsVisible] = useState(true);
  const descId = useId();

  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry?.isIntersecting ?? true);
      },
      { threshold: 0.05 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const from = currentVectorRef.current;
    const to = normalizeBlochVector(targetState.blochVector);

    if (
      Math.abs(from.x - to.x) < 1e-6 &&
      Math.abs(from.y - to.y) < 1e-6 &&
      Math.abs(from.z - to.z) < 1e-6
    ) {
      currentVectorRef.current = to;
      return;
    }

    if (prefersReducedMotion() || !isVisible) {
      currentVectorRef.current = to;
      setDisplayVector(to);
      return;
    }

    let rafId = 0;
    const start = performance.now();

    const step = (now: number) => {
      const rawT = Math.min(1, (now - start) / TRANSITION_MS);
      if (rawT >= 1) {
        currentVectorRef.current = to;
        setDisplayVector(to);
        return;
      }

      const easedT = 1 - Math.pow(1 - rawT, 3);
      const interpolated = interpolateBlochVector(from, to, easedT);
      currentVectorRef.current = interpolated;
      setDisplayVector(interpolated);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [targetState, isVisible]);

  // Static 3D sphere wireframe geometry projected once.
  const geometry = useMemo(() => {
    const equator = sampleCirclePath((a) => ({ x: Math.cos(a), y: Math.sin(a), z: 0 }));
    const primeMeridian = sampleCirclePath((a) => ({ x: Math.cos(a), y: 0, z: Math.sin(a) }));
    const orthoMeridian = sampleCirclePath((a) => ({ x: 0, y: Math.cos(a), z: Math.sin(a) }));

    return {
      equator,
      primeMeridian,
      orthoMeridian,
      poleNorth: projectBlochPoint({ x: 0, y: 0, z: 1 }, SPHERE_RADIUS),
      poleSouth: projectBlochPoint({ x: 0, y: 0, z: -1 }, SPHERE_RADIUS),
      axisPlusX: projectBlochPoint({ x: 1, y: 0, z: 0 }, SPHERE_RADIUS),
      axisMinusX: projectBlochPoint({ x: -1, y: 0, z: 0 }, SPHERE_RADIUS),
      axisPlusY: projectBlochPoint({ x: 0, y: 1, z: 0 }, SPHERE_RADIUS),
      axisMinusY: projectBlochPoint({ x: 0, y: -1, z: 0 }, SPHERE_RADIUS),
      labelNorth: projectBlochPoint({ x: 0, y: 0, z: 1.2 }, SPHERE_RADIUS),
      labelSouth: projectBlochPoint({ x: 0, y: 0, z: -1.2 }, SPHERE_RADIUS),
      labelPlusX: projectBlochPoint({ x: 1.23, y: 0, z: 0 }, SPHERE_RADIUS),
      labelMinusX: projectBlochPoint({ x: -1.23, y: 0, z: 0 }, SPHERE_RADIUS),
      labelPlusY: projectBlochPoint({ x: 0, y: 1.2, z: 0 }, SPHERE_RADIUS),
    };
  }, []);

  const tip = projectBlochPoint(displayVector, SPHERE_RADIUS);
  const equatorialShadow = projectBlochPoint(
    { x: displayVector.x, y: displayVector.y, z: 0 },
    SPHERE_RADIUS,
  );

  // Compute shortened shaft end so arrowhead sits neatly on the surface point.
  const tipLen = Math.hypot(tip.sx, tip.sy);
  const shaftEnd =
    tipLen > 8
      ? {
          sx: tip.sx * ((tipLen - 6) / tipLen),
          sy: tip.sy * ((tipLen - 6) / tipLen),
        }
      : tip;

  const arrowAngleDeg = (Math.atan2(tip.sy, tip.sx) * 180) / Math.PI;

  return (
    <div ref={containerRef} className="relative flex flex-col items-center">
      <svg
        viewBox="-154 -154 308 308"
        role="img"
        aria-labelledby={`${descId}-title`}
        aria-describedby={descId}
        className="h-auto w-full max-w-[350px] select-none sm:max-w-[400px] lg:max-w-[436px]"
      >
        <title id={`${descId}-title`}>
          Single-qubit Bloch sphere showing state {targetState.ketLabel}
        </title>

        {/* Outer observatory scale ring & cardinal graduation ticks */}
        <circle
          cx="0"
          cy="0"
          r={SPHERE_RADIUS + 20}
          fill="none"
          stroke="var(--q-border-subtle)"
          strokeOpacity="0.7"
          strokeWidth="0.75"
          strokeDasharray="2 5"
        />
        <g stroke="var(--q-sea-green)" strokeOpacity="0.35" strokeWidth="1">
          <line x1="0" y1={-(SPHERE_RADIUS + 24)} x2="0" y2={-(SPHERE_RADIUS + 16)} />
          <line x1="0" y1={SPHERE_RADIUS + 16} x2="0" y2={SPHERE_RADIUS + 24} />
          <line x1={-(SPHERE_RADIUS + 24)} y1="0" x2={-(SPHERE_RADIUS + 16)} y2="0" />
          <line x1={SPHERE_RADIUS + 16} y1="0" x2={SPHERE_RADIUS + 24} y2="0" />
        </g>

        {/* Subtle radial instrument depth */}
        <defs>
          <radialGradient id="q-bloch-depth" cx="40%" cy="32%" r="68%">
            <stop offset="0%" stopColor="rgba(146, 180, 175, 0.18)" />
            <stop offset="65%" stopColor="rgba(8, 38, 43, 0.34)" />
            <stop offset="100%" stopColor="rgba(4, 25, 30, 0.04)" />
          </radialGradient>
        </defs>
        <circle cx="0" cy="0" r={SPHERE_RADIUS} fill="url(#q-bloch-depth)" />

        {/* Back-hemisphere wireframe arcs */}
        <path
          d={geometry.equator.back}
          fill="none"
          stroke="var(--q-sea-green)"
          strokeOpacity="0.28"
          strokeWidth="1"
          strokeDasharray="3 4"
        />
        <path
          d={geometry.primeMeridian.back}
          fill="none"
          stroke="var(--q-sea-green)"
          strokeOpacity="0.2"
          strokeWidth="0.9"
          strokeDasharray="3 4"
        />
        <path
          d={geometry.orthoMeridian.back}
          fill="none"
          stroke="var(--q-sea-green)"
          strokeOpacity="0.18"
          strokeWidth="0.9"
          strokeDasharray="3 4"
        />

        {/* Coordinate axes */}
        <line
          x1={geometry.poleSouth.sx}
          y1={geometry.poleSouth.sy}
          x2={geometry.poleNorth.sx}
          y2={geometry.poleNorth.sy}
          stroke="var(--q-muted-dim)"
          strokeOpacity="0.65"
          strokeWidth="1"
        />
        <line
          x1={geometry.axisMinusX.sx}
          y1={geometry.axisMinusX.sy}
          x2={geometry.axisPlusX.sx}
          y2={geometry.axisPlusX.sy}
          stroke="var(--q-muted-dim)"
          strokeOpacity="0.65"
          strokeWidth="1"
        />
        <line
          x1={geometry.axisMinusY.sx}
          y1={geometry.axisMinusY.sy}
          x2={geometry.axisPlusY.sx}
          y2={geometry.axisPlusY.sy}
          stroke="var(--q-muted-dim)"
          strokeOpacity="0.4"
          strokeWidth="0.9"
          strokeDasharray="2 3"
        />

        {/* Outer sphere silhouette */}
        <circle
          cx="0"
          cy="0"
          r={SPHERE_RADIUS}
          fill="none"
          stroke="var(--q-sea-green)"
          strokeOpacity="0.58"
          strokeWidth="1.25"
        />

        {/* Front-hemisphere wireframe arcs */}
        <path
          d={geometry.equator.front}
          fill="none"
          stroke="var(--q-sea-green)"
          strokeOpacity="0.72"
          strokeWidth="1.2"
        />
        <path
          d={geometry.primeMeridian.front}
          fill="none"
          stroke="var(--q-sea-green)"
          strokeOpacity="0.42"
          strokeWidth="1"
        />
        <path
          d={geometry.orthoMeridian.front}
          fill="none"
          stroke="var(--q-sea-green)"
          strokeOpacity="0.34"
          strokeWidth="0.9"
        />

        {/* Equatorial projection drop-line when vector leaves XY plane */}
        <line
          x1={equatorialShadow.sx}
          y1={equatorialShadow.sy}
          x2={tip.sx}
          y2={tip.sy}
          stroke="var(--q-coral)"
          strokeOpacity="0.36"
          strokeWidth="1"
          strokeDasharray="2 3"
        />
        <circle
          cx={equatorialShadow.sx}
          cy={equatorialShadow.sy}
          r="2.2"
          fill="var(--q-sea-green)"
          fillOpacity="0.7"
        />

        {/* Origin marker */}
        <circle cx="0" cy="0" r="2.5" fill="var(--q-cream)" fillOpacity="0.7" />

        {/* Physical quantum state vector */}
        <line
          x1="0"
          y1="0"
          x2={shaftEnd.sx}
          y2={shaftEnd.sy}
          stroke="var(--q-coral)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {tipLen > 4 && (
          <polygon
            points="0,0 -9,-3.5 -7.5,0 -9,3.5"
            transform={`translate(${tip.sx}, ${tip.sy}) rotate(${arrowAngleDeg})`}
            fill="var(--q-coral)"
          />
        )}
        <circle
          cx={tip.sx}
          cy={tip.sy}
          r="5"
          fill="var(--q-coral)"
          fillOpacity="0.24"
          stroke="var(--q-coral)"
          strokeWidth="1.2"
        />

        {/* Basis state axis labels */}
        <g className="font-mono text-[10.5px] font-medium" textAnchor="middle">
          <text
            x={geometry.labelNorth.sx}
            y={geometry.labelNorth.sy + 3}
            fill={targetState.id === 'zero' ? 'var(--q-coral)' : 'var(--q-cream)'}
          >
            |0⟩
          </text>
          <text
            x={geometry.labelSouth.sx}
            y={geometry.labelSouth.sy + 3}
            fill={targetState.id === 'one' ? 'var(--q-coral)' : 'var(--q-cream)'}
          >
            |1⟩
          </text>
          <text
            x={geometry.labelPlusX.sx}
            y={geometry.labelPlusX.sy + 3}
            fill={targetState.id === 'plus' ? 'var(--q-coral)' : 'var(--q-muted)'}
          >
            |+⟩
          </text>
          <text
            x={geometry.labelMinusX.sx}
            y={geometry.labelMinusX.sy + 3}
            fill={targetState.id === 'minus' ? 'var(--q-coral)' : 'var(--q-muted)'}
          >
            |−⟩
          </text>
          <text
            x={geometry.labelPlusY.sx}
            y={geometry.labelPlusY.sy + 3}
            fill="var(--q-text-tertiary)"
            fontSize="9.5"
          >
            |+i⟩
          </text>
        </g>
      </svg>

      <p id={descId} className="sr-only">
        Bloch vector for {targetState.ketLabel} ({targetState.name}) at coordinates (
        {targetState.blochVector.x}, {targetState.blochVector.y}, {targetState.blochVector.z}).
        Theoretical probabilities: P(0) = {targetState.probabilities.p0}, P(1) ={' '}
        {targetState.probabilities.p1}.
      </p>
    </div>
  );
}
