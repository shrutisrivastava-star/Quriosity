import { useMemo } from 'react';
import { projectBlochPoint } from '../../landing/blochMath';
import type { BlochPoint3D } from './BlochSphere3DCanvas';

interface BlochSphereSvgFallbackProps {
  vector: BlochPoint3D;
  beforeVector?: BlochPoint3D | null;
  showGuides?: boolean;
  yawOffset?: number;
  pitchOffset?: number;
  reason?: string;
}

export function BlochSphereSvgFallback({
  vector,
  beforeVector = null,
  showGuides = true,
  yawOffset = 0,
  pitchOffset = 0,
  reason,
}: BlochSphereSvgFallbackProps) {
  const cx = 160;
  const cy = 150;
  const r = 104;
  const yaw = -0.58 + yawOffset;
  const pitch = 0.34 + pitchOffset;

  const projected = useMemo(() => {
    const project = (p: BlochPoint3D) => {
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const rx = p.x * cosY - p.y * sinY;
      const ry = p.x * sinY + p.y * cosY;
      const camRight = rx * Math.cos(0.52) - ry * Math.sin(0.52);
      const camForward = rx * Math.sin(0.52) + ry * Math.cos(0.52);
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const camUp = p.z * cosP - camForward * sinP;
      return { x: cx + camRight * r, y: cy - camUp * r };
    };

    const tip = project(vector);
    const eq = project({ x: vector.x, y: vector.y, z: 0 });
    const beforeTip = beforeVector ? project(beforeVector) : null;

    // Equator ellipse path
    const eqPts: string[] = [];
    for (let i = 0; i <= 60; i += 1) {
      const a = (i / 60) * Math.PI * 2;
      const pt = project({ x: Math.cos(a), y: Math.sin(a), z: 0 });
      eqPts.push(`${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
    }

    return {
      tip,
      eq,
      beforeTip,
      equatorPath: `${eqPts.join(' ')} Z`,
      ket0: project({ x: 0, y: 0, z: 1.15 }),
      ket1: project({ x: 0, y: 0, z: -1.15 }),
      plus: project({ x: 1.15, y: 0, z: 0 }),
      minus: project({ x: -1.15, y: 0, z: 0 }),
      plusI: project({ x: 0, y: 1.15, z: 0 }),
      minusI: project({ x: 0, y: -1.15, z: 0 }),
      xEnd: project({ x: 1, y: 0, z: 0 }),
      xStart: project({ x: -1, y: 0, z: 0 }),
      yEnd: project({ x: 0, y: 1, z: 0 }),
      yStart: project({ x: 0, y: -1, z: 0 }),
      zEnd: project({ x: 0, y: 0, z: 1 }),
      zStart: project({ x: 0, y: 0, z: -1 }),
    };
  }, [vector, beforeVector, yaw, pitch]);

  void projectBlochPoint;

  return (
    <div className="space-y-2 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[#030D11] p-3">
      {reason && <p className="m-0 font-mono text-[11px] text-[var(--q-amber)]">{reason}</p>}
      <svg
        role="img"
        aria-label={`2D accessible Bloch sphere showing coordinates (${vector.x.toFixed(2)}, ${vector.y.toFixed(2)}, ${vector.z.toFixed(2)})`}
        viewBox="0 0 320 300"
        className="mx-auto block h-72 w-full max-w-[340px] font-mono"
      >
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="#071C24"
          fillOpacity="0.65"
          stroke="#1E4D5C"
          strokeWidth="1.5"
        />
        <path
          d={projected.equatorPath}
          fill="none"
          stroke="#245B6C"
          strokeWidth="1.2"
          strokeDasharray="4 4"
        />

        {/* X, Y, Z axes */}
        <line
          x1={projected.xStart.x}
          y1={projected.xStart.y}
          x2={projected.xEnd.x}
          y2={projected.xEnd.y}
          stroke="#E56B4E"
          strokeOpacity="0.6"
          strokeWidth="1.2"
        />
        <line
          x1={projected.yStart.x}
          y1={projected.yStart.y}
          x2={projected.yEnd.x}
          y2={projected.yEnd.y}
          stroke="#E8B654"
          strokeOpacity="0.6"
          strokeWidth="1.2"
        />
        <line
          x1={projected.zStart.x}
          y1={projected.zStart.y}
          x2={projected.zEnd.x}
          y2={projected.zEnd.y}
          stroke="#4CB2A0"
          strokeOpacity="0.7"
          strokeWidth="1.2"
        />

        {showGuides && (
          <>
            <line
              x1={projected.tip.x}
              y1={projected.tip.y}
              x2={projected.eq.x}
              y2={projected.eq.y}
              stroke="#7AB8C9"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <line
              x1={cx}
              y1={cy}
              x2={projected.eq.x}
              y2={projected.eq.y}
              stroke="#7AB8C9"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          </>
        )}

        {projected.beforeTip && (
          <>
            <line
              x1={cx}
              y1={cy}
              x2={projected.beforeTip.x}
              y2={projected.beforeTip.y}
              stroke="#E8B654"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
            <circle cx={projected.beforeTip.x} cy={projected.beforeTip.y} r="4.5" fill="#E8B654" />
          </>
        )}

        <line
          x1={cx}
          y1={cy}
          x2={projected.tip.x}
          y2={projected.tip.y}
          stroke="#FF8F6B"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <circle
          cx={projected.tip.x}
          cy={projected.tip.y}
          r="5.5"
          fill="#F5F0E1"
          stroke="#E56B4E"
          strokeWidth="2"
        />

        {/* Reference state labels */}
        <text
          x={projected.ket0.x}
          y={projected.ket0.y}
          textAnchor="middle"
          fontSize="11"
          fill="#4CB2A0"
        >
          |0⟩
        </text>
        <text
          x={projected.ket1.x}
          y={projected.ket1.y}
          textAnchor="middle"
          fontSize="11"
          fill="#4CB2A0"
        >
          |1⟩
        </text>
        <text
          x={projected.plus.x}
          y={projected.plus.y}
          textAnchor="middle"
          fontSize="11"
          fill="#E56B4E"
        >
          |+⟩
        </text>
        <text
          x={projected.minus.x}
          y={projected.minus.y}
          textAnchor="middle"
          fontSize="11"
          fill="#8FB3BE"
        >
          |−⟩
        </text>
        <text
          x={projected.plusI.x}
          y={projected.plusI.y}
          textAnchor="middle"
          fontSize="11"
          fill="#E8B654"
        >
          |+i⟩
        </text>
        <text
          x={projected.minusI.x}
          y={projected.minusI.y}
          textAnchor="middle"
          fontSize="11"
          fill="#8FB3BE"
        >
          |−i⟩
        </text>
      </svg>
    </div>
  );
}
