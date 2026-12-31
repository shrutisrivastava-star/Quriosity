import { useMemo } from 'react';
import { formatAngleRadians } from '../angleParser';
import { buildCircuitGeometry } from '../circuitGeometry';
import { GATE_BY_ID, type CanonicalCircuitIR } from '../circuitIr';

interface CircuitPreviewSvgProps {
  circuit: CanonicalCircuitIR;
  ariaLabel?: string;
}

const ACCENT_HEX: Record<string, string> = {
  coral: '#FA805B',
  'sea-green': '#2DD4BF',
  amber: '#FBBF24',
  cream: '#E2E8F0',
};

export function CircuitPreviewSvg({
  circuit,
  ariaLabel = 'Parsed quantum circuit preview',
}: CircuitPreviewSvgProps) {
  const geometry = useMemo(() => buildCircuitGeometry(circuit), [circuit]);

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={ariaLabel}
      className="overflow-x-auto rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[#030D11] p-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--q-coral)]"
    >
      <svg
        role="img"
        aria-label={ariaLabel}
        width={geometry.width}
        height={geometry.height}
        viewBox={`0 0 ${geometry.width} ${geometry.height}`}
        className="block max-w-none font-mono"
      >
        {geometry.quantumWireY.map((y, q) => (
          <g key={`pq-${q}`}>
            <text x={14} y={y + 4} fill="#CBD5E1" fontSize={12} fontFamily="var(--q-font-mono)">
              {`q[${q}] |0⟩`}
            </text>
            <line
              x1={geometry.labelWidth}
              y1={y}
              x2={geometry.width - 16}
              y2={y}
              stroke="#1E3A44"
              strokeWidth={1.75}
            />
          </g>
        ))}

        {geometry.classicalWireY.map((y, c) => (
          <g key={`pc-${c}`}>
            <text x={14} y={y + 4} fill="#94A3B8" fontSize={11} fontFamily="var(--q-font-mono)">
              {`c[${c}]`}
            </text>
            <line
              x1={geometry.labelWidth}
              y1={y - 2}
              x2={geometry.width - 16}
              y2={y - 2}
              stroke="#2C4F5C"
              strokeWidth={1.25}
            />
            <line
              x1={geometry.labelWidth}
              y1={y + 2}
              x2={geometry.width - 16}
              y2={y + 2}
              stroke="#2C4F5C"
              strokeWidth={1.25}
            />
          </g>
        ))}

        {geometry.scheduled.map((item) => {
          const { op, column, measureRouteX } = item;
          const cx = geometry.columnCentersX[column];
          const def = GATE_BY_ID[op.gate];
          const strokeColor = ACCENT_HEX[def?.accent ?? 'cream'] ?? '#E2E8F0';

          if (op.gate === 'MEASURE') {
            const qy = geometry.quantumWireY[op.qubits[0]];
            const cy = geometry.classicalWireY[op.clbits?.[0] ?? 0];
            return (
              <g key={op.id}>
                <rect
                  x={cx - 18}
                  y={qy - 17}
                  width={36}
                  height={34}
                  rx={6}
                  fill="#0A1920"
                  stroke={strokeColor}
                  strokeWidth={1.5}
                />
                <text
                  x={cx}
                  y={qy + 4}
                  textAnchor="middle"
                  fill="#F8FAFC"
                  fontSize={11}
                  fontWeight={600}
                >
                  M
                </text>
                {cy !== undefined && (
                  <>
                    <path
                      d={`M ${cx + 18} ${qy} L ${measureRouteX} ${qy} L ${measureRouteX} ${cy}`}
                      fill="none"
                      stroke="#94A3B8"
                      strokeWidth={1.4}
                    />
                    <circle cx={measureRouteX} cy={cy} r={3.5} fill="#2DD4BF" />
                  </>
                )}
              </g>
            );
          }

          if (op.gate === 'CX' || op.gate === 'CZ' || op.gate === 'CCX') {
            const ys = op.qubits.map((q) => geometry.quantumWireY[q]);
            const topY = Math.min(...ys);
            const botY = Math.max(...ys);
            const controls = op.qubits.slice(0, -1);
            const target = op.qubits[op.qubits.length - 1];
            const ty = geometry.quantumWireY[target];
            return (
              <g key={op.id}>
                <line x1={cx} y1={topY} x2={cx} y2={botY} stroke={strokeColor} strokeWidth={1.75} />
                {controls.map((cq) => (
                  <circle
                    key={`${op.id}-c-${cq}`}
                    cx={cx}
                    cy={geometry.quantumWireY[cq]}
                    r={5}
                    fill={strokeColor}
                  />
                ))}
                {op.gate === 'CZ' ? (
                  <circle cx={cx} cy={ty} r={6} fill={strokeColor} />
                ) : (
                  <g>
                    <circle
                      cx={cx}
                      cy={ty}
                      r={11}
                      fill="#0A1920"
                      stroke={strokeColor}
                      strokeWidth={1.75}
                    />
                    <line
                      x1={cx - 6}
                      y1={ty}
                      x2={cx + 6}
                      y2={ty}
                      stroke={strokeColor}
                      strokeWidth={1.5}
                    />
                    <line
                      x1={cx}
                      y1={ty - 6}
                      x2={cx}
                      y2={ty + 6}
                      stroke={strokeColor}
                      strokeWidth={1.5}
                    />
                  </g>
                )}
              </g>
            );
          }

          if (op.gate === 'SWAP') {
            const y0 = geometry.quantumWireY[op.qubits[0]];
            const y1 = geometry.quantumWireY[op.qubits[1]];
            return (
              <g key={op.id}>
                <line x1={cx} y1={y0} x2={cx} y2={y1} stroke={strokeColor} strokeWidth={1.75} />
                {[y0, y1].map((yy, i) => (
                  <g key={`${op.id}-sw-${i}`}>
                    <line
                      x1={cx - 6}
                      y1={yy - 6}
                      x2={cx + 6}
                      y2={yy + 6}
                      stroke={strokeColor}
                      strokeWidth={1.75}
                    />
                    <line
                      x1={cx - 6}
                      y1={yy + 6}
                      x2={cx + 6}
                      y2={yy - 6}
                      stroke={strokeColor}
                      strokeWidth={1.75}
                    />
                  </g>
                ))}
              </g>
            );
          }

          const qy = geometry.quantumWireY[op.qubits[0]];
          return (
            <g key={op.id}>
              <rect
                x={cx - 20}
                y={qy - 17}
                width={40}
                height={34}
                rx={6}
                fill="#0A1920"
                stroke={strokeColor}
                strokeWidth={1.5}
              />
              <text
                x={cx}
                y={op.params.length ? qy - 1 : qy + 4}
                textAnchor="middle"
                fill="#F8FAFC"
                fontSize={11}
                fontWeight={600}
              >
                {def?.symbol ?? op.gate}
              </text>
              {op.params.length === 1 && (
                <text x={cx} y={qy + 11} textAnchor="middle" fill="#94A3B8" fontSize={9}>
                  {formatAngleRadians(op.params[0])}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
