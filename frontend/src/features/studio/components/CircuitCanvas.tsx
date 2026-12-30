import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '../../../components/ui';
import { formatAngleRadians } from '../angleParser';
import {
  buildCircuitGeometry,
  hitTestQuantumSlot,
  type ScheduledOperation,
} from '../circuitGeometry';
import {
  CIRCUIT_LIMITS,
  GATE_BY_ID,
  type CanonicalCircuitIR,
  type CircuitDiagnostic,
  type GateId,
} from '../circuitIr';

export interface MultiStepPlacementState {
  gate: GateId;
  targetColumn: number;
  pickedQubits: number[];
}

interface CircuitCanvasProps {
  circuit: CanonicalCircuitIR;
  selectedOperationId: string | null;
  activePlacementGate: GateId | null;
  draggingGate: GateId | null;
  draggingOperationId: string | null;
  multiStepPlacement: MultiStepPlacementState | null;
  diagnostics: readonly CircuitDiagnostic[];
  onSelectOperation: (opId: string | null) => void;
  onPlaceSingleOrStartMulti: (gate: GateId, qubit: number, column: number) => void;
  onPickMultiStepQubit: (qubit: number) => void;
  onPickMeasureClbit: (clbit: number) => void;
  onCancelPlacement: () => void;
  onMoveOperation: (opId: string, newQubit: number, targetColumn: number) => void;
  onStartMoveDrag: (opId: string) => void;
  onEndMoveDrag: () => void;
  onAddQubit: () => void;
  onRemoveQubit: (qubitIndex: number) => void;
  onAddClbit: () => void;
  onRemoveClbit: (clbitIndex: number) => void;
}

const ACCENT_HEX: Record<string, string> = {
  coral: '#FA805B',
  'sea-green': '#2DD4BF',
  amber: '#FBBF24',
  cream: '#E2E8F0',
};

function renderOperationLabel(op: ScheduledOperation['op']): string {
  const def = GATE_BY_ID[op.gate];
  if (op.gate === 'MEASURE') {
    return `Measure q${op.qubits[0]} to c${op.clbits?.[0] ?? 0}`;
  }
  if (op.gate === 'CX' || op.gate === 'CZ') {
    return `${def.name} control q${op.qubits[0]} target q${op.qubits[1]}`;
  }
  if (op.gate === 'CCX') {
    return `Toffoli controls q${op.qubits[0]}, q${op.qubits[1]} target q${op.qubits[2]}`;
  }
  if (op.gate === 'SWAP') {
    return `SWAP q${op.qubits[0]} and q${op.qubits[1]}`;
  }
  if (op.params.length === 1) {
    return `${op.gate} (${formatAngleRadians(op.params[0])} rad) on q${op.qubits[0]}`;
  }
  return `${def.name} on q${op.qubits[0]}`;
}

export function CircuitCanvas({
  circuit,
  selectedOperationId,
  activePlacementGate,
  draggingGate,
  draggingOperationId,
  multiStepPlacement,
  diagnostics,
  onSelectOperation,
  onPlaceSingleOrStartMulti,
  onPickMultiStepQubit,
  onPickMeasureClbit,
  onCancelPlacement,
  onMoveOperation,
  onStartMoveDrag,
  onEndMoveDrag,
  onAddQubit,
  onRemoveQubit,
  onAddClbit,
  onRemoveClbit,
}: CircuitCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [hoverSlot, setHoverSlot] = useState<{ qubit: number; column: number } | null>(null);
  const [pendingPointerDrag, setPendingPointerDrag] = useState<{
    opId: string;
    startX: number;
    startY: number;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const geom = useMemo(() => buildCircuitGeometry(circuit), [circuit]);

  const opIssueSeverity = useMemo(() => {
    const map = new Map<string, 'error' | 'warning'>();
    for (const d of diagnostics) {
      if (!d.operation_id) continue;
      if (d.severity === 'error') {
        map.set(d.operation_id, 'error');
      } else if (d.severity === 'warning' && map.get(d.operation_id) !== 'error') {
        map.set(d.operation_id, 'warning');
      }
    }
    return map;
  }, [diagnostics]);

  const activeGateForSlot = multiStepPlacement?.gate ?? activePlacementGate ?? draggingGate;
  const awaitingMeasureClbit =
    multiStepPlacement !== null &&
    multiStepPlacement.gate === 'MEASURE' &&
    multiStepPlacement.pickedQubits.length === 1;

  function toSvgPoint(clientX: number, clientY: number): { x: number; y: number } | null {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * geom.width,
      y: ((clientY - rect.top) / rect.height) * geom.height,
    };
  }

  const dragCallbacksRef = useRef({
    geom,
    onStartMoveDrag,
    onMoveOperation,
    onEndMoveDrag,
  });

  useEffect(() => {
    dragCallbacksRef.current = {
      geom,
      onStartMoveDrag,
      onMoveOperation,
      onEndMoveDrag,
    };
  });

  useEffect(() => {
    if (!pendingPointerDrag) return;
    let moved = false;
    const current = pendingPointerDrag;

    function handlePointerMove(ev: PointerEvent) {
      const { geom: liveGeom, onStartMoveDrag: startDrag } = dragCallbacksRef.current;
      if (!moved && Math.hypot(ev.clientX - current.startX, ev.clientY - current.startY) >= 6) {
        moved = true;
        startDrag(current.opId);
      }
      if (moved) {
        const svg = svgRef.current;
        const rect = svg?.getBoundingClientRect();
        const pt =
          rect && rect.width > 0 && rect.height > 0
            ? {
                x: ((ev.clientX - rect.left) / rect.width) * liveGeom.width,
                y: ((ev.clientY - rect.top) / rect.height) * liveGeom.height,
              }
            : null;
        setHoverSlot(pt ? hitTestQuantumSlot(liveGeom, pt.x, pt.y) : null);
      }
    }

    function handlePointerUp(ev: PointerEvent) {
      const {
        geom: liveGeom,
        onMoveOperation: moveOp,
        onEndMoveDrag: endDrag,
      } = dragCallbacksRef.current;
      if (moved) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 50);
        const svg = svgRef.current;
        const rect = svg?.getBoundingClientRect();
        const pt =
          rect && rect.width > 0 && rect.height > 0
            ? {
                x: ((ev.clientX - rect.left) / rect.width) * liveGeom.width,
                y: ((ev.clientY - rect.top) / rect.height) * liveGeom.height,
              }
            : null;
        const slot = pt ? hitTestQuantumSlot(liveGeom, pt.x, pt.y) : null;
        if (slot) {
          moveOp(current.opId, slot.qubit, slot.column);
        }
        endDrag();
        setHoverSlot(null);
      }
      setPendingPointerDrag(null);
    }

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [pendingPointerDrag]);

  function handleSlotActivate(qubit: number, column: number) {
    if (awaitingMeasureClbit) {
      return;
    }
    if (multiStepPlacement) {
      onPickMultiStepQubit(qubit);
      return;
    }
    if (activePlacementGate) {
      onPlaceSingleOrStartMulti(activePlacementGate, qubit, column);
    }
  }

  const stepPrompt = useMemo(() => {
    if (!multiStepPlacement) {
      if (activePlacementGate) {
        const g = GATE_BY_ID[activePlacementGate];
        return `Armed ${g.name} (${g.id}): click or press Enter on any qubit slot to place (Esc to cancel).`;
      }
      return null;
    }
    const g = GATE_BY_ID[multiStepPlacement.gate];
    if (multiStepPlacement.gate === 'MEASURE') {
      if (circuit.num_clbits === 0) {
        return `Measuring q${multiStepPlacement.pickedQubits[0]}: add at least 1 classical bit below to complete measurement.`;
      }
      return `Measuring q${multiStepPlacement.pickedQubits[0]}: click a classical wire (c0..c${circuit.num_clbits - 1}) below to map destination bit.`;
    }
    const stepNum = multiStepPlacement.pickedQubits.length + 1;
    const totalSteps = g.num_qubits;
    let roleLabel = 'target qubit';
    if (multiStepPlacement.gate === 'SWAP') {
      roleLabel = stepNum === 1 ? 'first qubit' : 'second qubit';
    } else if (stepNum <= g.control_count) {
      roleLabel = g.control_count > 1 ? `control qubit ${stepNum}` : 'control qubit';
    }
    const pickedStr = multiStepPlacement.pickedQubits.map((q) => `q${q}`).join(', ');
    return `Step ${stepNum} of ${totalSteps} (${g.id}): select ${roleLabel} (picked: ${pickedStr}; duplicate wires blocked, Esc to cancel).`;
  }, [multiStepPlacement, activePlacementGate, circuit.num_clbits]);

  const zoomScale = zoomPercent / 100;

  return (
    <section
      aria-label="Quantum circuit canvas"
      className="flex min-w-0 flex-col gap-3 rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] p-3 sm:p-4"
    >
      {/* Wire controls + Zoom toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--q-border-subtle)] pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="compact"
            onClick={onAddQubit}
            disabled={circuit.num_qubits >= CIRCUIT_LIMITS.default_max_qubits}
            leadingIcon={<Plus aria-hidden="true" className="h-3.5 w-3.5" />}
          >
            Add qubit
          </Button>
          <Button
            variant="secondary"
            size="compact"
            onClick={onAddClbit}
            disabled={circuit.num_clbits >= CIRCUIT_LIMITS.default_max_clbits}
            leadingIcon={<Plus aria-hidden="true" className="h-3.5 w-3.5" />}
          >
            Add classical bit
          </Button>
          <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
            {circuit.num_qubits}q · {circuit.num_clbits}c · {circuit.operations.length} ops
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="compact"
            aria-label="Zoom out canvas"
            disabled={zoomPercent <= 75}
            onClick={() => setZoomPercent((z) => Math.max(75, z - 15))}
            leadingIcon={<ZoomOut aria-hidden="true" className="h-3.5 w-3.5" />}
          >
            −
          </Button>
          <button
            type="button"
            onClick={() => setZoomPercent(100)}
            aria-label="Reset zoom to 100%"
            className="cursor-pointer rounded-[var(--q-radius-small)] px-2 py-1 font-mono text-xs text-[var(--q-text-secondary)] hover:bg-[var(--q-surface-interactive)]"
          >
            {zoomPercent}%
          </button>
          <Button
            variant="ghost"
            size="compact"
            aria-label="Zoom in canvas"
            disabled={zoomPercent >= 145}
            onClick={() => setZoomPercent((z) => Math.min(145, z + 15))}
            leadingIcon={<ZoomIn aria-hidden="true" className="h-3.5 w-3.5" />}
          >
            +
          </Button>
        </div>
      </div>

      {/* Contextual guided placement prompt */}
      {stepPrompt && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--q-radius-small)] border border-[rgba(45,212,191,0.4)] bg-[rgba(45,212,191,0.08)] px-3 py-2 text-xs text-[var(--q-text-primary)]"
        >
          <span className="font-medium">{stepPrompt}</span>
          <Button variant="ghost" size="compact" onClick={onCancelPlacement}>
            Cancel (Esc)
          </Button>
        </div>
      )}

      {/* Scrollable instrument viewport */}
      <div className="relative overflow-x-auto overflow-y-auto rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[#041116]">
        <div
          className="relative"
          style={{
            width: `${Math.round(geom.width * zoomScale)}px`,
            height: `${Math.round(geom.height * zoomScale)}px`,
          }}
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${geom.width} ${geom.height}`}
            className="block h-full w-full select-none"
            onDragOver={(e) => {
              if (!draggingGate && !draggingOperationId) return;
              e.preventDefault();
              const pt = toSvgPoint(e.clientX, e.clientY);
              if (pt) {
                setHoverSlot(hitTestQuantumSlot(geom, pt.x, pt.y));
              }
            }}
            onDragLeave={() => setHoverSlot(null)}
            onDrop={(e) => {
              e.preventDefault();
              const pt = toSvgPoint(e.clientX, e.clientY);
              const slot = pt ? hitTestQuantumSlot(geom, pt.x, pt.y) : null;
              setHoverSlot(null);
              if (!slot) {
                onEndMoveDrag();
                return;
              }
              const droppedGate = e.dataTransfer.getData('application/x-quriosity-gate') as GateId;
              const movedOpId = e.dataTransfer.getData('application/x-quriosity-op-id');
              if (movedOpId || draggingOperationId) {
                onMoveOperation(movedOpId || draggingOperationId!, slot.qubit, slot.column);
                onEndMoveDrag();
                return;
              }
              if (droppedGate || draggingGate) {
                onPlaceSingleOrStartMulti(droppedGate || draggingGate!, slot.qubit, slot.column);
              }
            }}
          >
            <defs>
              <pattern
                id="q-studio-grid"
                width={geom.colWidth}
                height={geom.wireSpacing}
                patternUnits="userSpaceOnUse"
                x={geom.labelWidth + geom.leftPad}
                y={geom.topPad - geom.wireSpacing / 2}
              >
                <path
                  d={`M ${geom.colWidth} 0 L 0 0 0 ${geom.wireSpacing}`}
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.08)"
                  strokeWidth="1"
                />
              </pattern>
            </defs>

            <rect x="0" y="0" width={geom.width} height={geom.height} fill="url(#q-studio-grid)" />

            {/* Column headers */}
            {geom.columnCentersX.map((cx, colIdx) => (
              <text
                key={`col-h-${colIdx}`}
                x={cx}
                y={18}
                textAnchor="middle"
                fill="#64748B"
                fontSize="10"
                fontFamily="var(--q-font-mono)"
              >
                t{colIdx + 1}
              </text>
            ))}

            {/* Quantum wires */}
            {geom.quantumWireY.map((wy, qIdx) => {
              const isPicked = multiStepPlacement?.pickedQubits.includes(qIdx) ?? false;
              const isInvalidPick = multiStepPlacement !== null && isPicked;
              return (
                <g key={`qw-${qIdx}`}>
                  <line
                    x1={geom.labelWidth}
                    y1={wy}
                    x2={geom.width - 16}
                    y2={wy}
                    stroke={isPicked ? '#2DD4BF' : '#334155'}
                    strokeWidth={isPicked ? 2.2 : 1.5}
                  />
                  <text
                    x={12}
                    y={wy + 4}
                    fill="#E2E8F0"
                    fontSize="12"
                    fontFamily="var(--q-font-mono)"
                    fontWeight="600"
                  >
                    q[{qIdx}]
                  </text>
                  <text
                    x={54}
                    y={wy + 4}
                    fill="#94A3B8"
                    fontSize="11"
                    fontFamily="var(--q-font-mono)"
                  >
                    |0⟩
                  </text>
                  {isInvalidPick && (
                    <text
                      x={geom.width - 20}
                      y={wy - 6}
                      textAnchor="end"
                      fill="#FA805B"
                      fontSize="10"
                      fontFamily="var(--q-font-mono)"
                    >
                      picked
                    </text>
                  )}
                </g>
              );
            })}

            {/* Classical wires (double line) */}
            {geom.classicalWireY.map((cy, cIdx) => {
              const clickableForMeasure = awaitingMeasureClbit;
              return (
                <g
                  key={`cw-${cIdx}`}
                  role={clickableForMeasure ? 'button' : undefined}
                  tabIndex={clickableForMeasure ? 0 : undefined}
                  aria-label={
                    clickableForMeasure
                      ? `Map measurement destination to classical bit c${cIdx}`
                      : undefined
                  }
                  onClick={() => {
                    if (clickableForMeasure) onPickMeasureClbit(cIdx);
                  }}
                  onKeyDown={(e) => {
                    if (clickableForMeasure && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onPickMeasureClbit(cIdx);
                    }
                  }}
                  className={clickableForMeasure ? 'cursor-pointer' : undefined}
                >
                  <line
                    x1={geom.labelWidth}
                    y1={cy - 2}
                    x2={geom.width - 16}
                    y2={cy - 2}
                    stroke={clickableForMeasure ? '#2DD4BF' : '#475569'}
                    strokeWidth="1.2"
                  />
                  <line
                    x1={geom.labelWidth}
                    y1={cy + 2}
                    x2={geom.width - 16}
                    y2={cy + 2}
                    stroke={clickableForMeasure ? '#2DD4BF' : '#475569'}
                    strokeWidth="1.2"
                  />
                  <text
                    x={12}
                    y={cy + 4}
                    fill="#CBD5E1"
                    fontSize="12"
                    fontFamily="var(--q-font-mono)"
                    fontWeight="600"
                  >
                    c[{cIdx}]
                  </text>
                  <text
                    x={56}
                    y={cy + 4}
                    fill="#94A3B8"
                    fontSize="11"
                    fontFamily="var(--q-font-mono)"
                  >
                    0
                  </text>
                  {clickableForMeasure && (
                    <rect
                      x={geom.labelWidth + 4}
                      y={cy - 14}
                      width={geom.width - geom.labelWidth - 24}
                      height={28}
                      rx={6}
                      fill="rgba(45, 212, 191, 0.08)"
                      stroke="#2DD4BF"
                      strokeDasharray="4 3"
                    />
                  )}
                  <rect
                    x={geom.labelWidth + 4}
                    y={cy - 16}
                    width={geom.width - geom.labelWidth - 24}
                    height={32}
                    fill="transparent"
                  />
                </g>
              );
            })}

            {/* Interactive drop/keyboard slot targets when placing or hovering */}
            {(activeGateForSlot !== null || draggingOperationId !== null) &&
              geom.quantumWireY.map((wy, qIdx) =>
                geom.columnCentersX.map((cx, colIdx) => {
                  const isHovered = hoverSlot?.qubit === qIdx && hoverSlot?.column === colIdx;
                  const duplicateBlocked =
                    multiStepPlacement !== null && multiStepPlacement.pickedQubits.includes(qIdx);
                  const targetLabel = duplicateBlocked
                    ? `Unavailable duplicate qubit q${qIdx}`
                    : `Place ${activeGateForSlot ?? 'operation'} at q${qIdx} column ${colIdx + 1}`;

                  return (
                    <g
                      key={`slot-${qIdx}-${colIdx}`}
                      role="button"
                      tabIndex={activePlacementGate || multiStepPlacement ? 0 : -1}
                      aria-label={targetLabel}
                      onMouseEnter={() => setHoverSlot({ qubit: qIdx, column: colIdx })}
                      onMouseLeave={() => setHoverSlot(null)}
                      onClick={() => handleSlotActivate(qIdx, colIdx)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSlotActivate(qIdx, colIdx);
                        }
                      }}
                      className={duplicateBlocked ? 'cursor-not-allowed' : 'cursor-pointer'}
                    >
                      <rect
                        x={cx - 22}
                        y={wy - 19}
                        width={44}
                        height={38}
                        rx={6}
                        fill={
                          duplicateBlocked
                            ? 'rgba(239, 68, 68, 0.08)'
                            : isHovered
                              ? 'rgba(45, 212, 191, 0.16)'
                              : 'rgba(148, 163, 184, 0.04)'
                        }
                        stroke={
                          duplicateBlocked
                            ? '#EF4444'
                            : isHovered
                              ? '#2DD4BF'
                              : 'rgba(148, 163, 184, 0.22)'
                        }
                        strokeDasharray={isHovered ? undefined : '3 3'}
                        strokeWidth={isHovered ? 1.6 : 1}
                      />
                    </g>
                  );
                }),
              )}

            {/* Temporary preview markers for picked multi-qubit operands */}
            {multiStepPlacement &&
              multiStepPlacement.pickedQubits.map((pq, pIdx) => {
                const cx =
                  geom.columnCentersX[
                    Math.min(multiStepPlacement.targetColumn, geom.columnCentersX.length - 1)
                  ];
                const wy = geom.quantumWireY[pq];
                if (wy === undefined || cx === undefined) return null;
                return (
                  <g key={`preview-pick-${pIdx}`} pointerEvents="none">
                    <circle cx={cx} cy={wy} r={8} fill="#2DD4BF" />
                    <text
                      x={cx}
                      y={wy + 3.5}
                      textAnchor="middle"
                      fill="#041116"
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="var(--q-font-mono)"
                    >
                      {pIdx + 1}
                    </text>
                  </g>
                );
              })}

            {/* Rendered quantum operations */}
            {geom.scheduled.map((item) => {
              const { op, column } = item;
              const def = GATE_BY_ID[op.gate];
              const cx = geom.columnCentersX[column];
              const isSelected = op.id === selectedOperationId;
              const issue = opIssueSeverity.get(op.id);
              const accent = ACCENT_HEX[def.accent] ?? '#FA805B';

              // Multi-wire vertical connectors
              const qMinY = geom.quantumWireY[item.minQubit];
              const qMaxY = geom.quantumWireY[item.maxQubit];
              const cDestIdx = op.gate === 'MEASURE' ? (op.clbits?.[0] ?? 0) : null;
              const cDestY = cDestIdx !== null ? geom.classicalWireY[cDestIdx] : undefined;

              return (
                <g
                  key={op.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Operation ${item.index + 1}: ${renderOperationLabel(op)}`}
                  aria-pressed={isSelected}
                  pointerEvents={
                    activeGateForSlot !== null || draggingOperationId !== null ? 'none' : undefined
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    if (suppressClickRef.current) return;
                    onSelectOperation(op.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectOperation(op.id);
                    }
                  }}
                  onPointerDown={(e) => {
                    if (!activeGateForSlot && e.button === 0) {
                      setPendingPointerDrag({ opId: op.id, startX: e.clientX, startY: e.clientY });
                    }
                  }}
                  className="cursor-pointer focus:outline-none"
                >
                  {/* Selection ring around entire operation */}
                  {isSelected && (
                    <rect
                      pointerEvents="none"
                      x={cx - 24}
                      y={qMinY - 23}
                      width={
                        op.gate === 'MEASURE' && item.measureRouteX > cx
                          ? item.measureRouteX - cx + 44
                          : 48
                      }
                      height={(cDestY !== undefined ? cDestY : qMaxY) - qMinY + 46}
                      rx={8}
                      fill="rgba(250, 128, 91, 0.08)"
                      stroke="#FA805B"
                      strokeWidth="1.8"
                      strokeDasharray="4 2"
                    />
                  )}

                  {/* Vertical link for multi-qubit ops */}
                  {op.qubits.length > 1 && (
                    <line
                      pointerEvents="none"
                      x1={cx}
                      y1={qMinY}
                      x2={cx}
                      y2={qMaxY}
                      stroke={issue === 'error' ? '#EF4444' : accent}
                      strokeWidth="2"
                    />
                  )}

                  {/* Collision-aware routed measurement connector to classical bit */}
                  {op.gate === 'MEASURE' &&
                    cDestY !== undefined &&
                    (() => {
                      const routeX = item.measureRouteX;
                      const isStepped = Math.abs(routeX - cx) > 1;
                      const lanePalette = ['#2DD4BF', '#38BDF8', '#FBBF24', '#A78BFA'];
                      const laneColor = isSelected
                        ? '#FA805B'
                        : lanePalette[item.measureLaneIndex % lanePalette.length];
                      const pathD = isStepped
                        ? `M ${cx + 19} ${qMinY} L ${routeX} ${qMinY} L ${routeX} ${cDestY - 6}`
                        : `M ${cx} ${qMinY + 18} L ${routeX} ${cDestY - 6}`;
                      return (
                        <g pointerEvents="none" data-measure-lane={item.measureLaneIndex}>
                          <path
                            d={pathD}
                            fill="none"
                            stroke={laneColor}
                            strokeWidth={isSelected ? 2 : 1.5}
                            strokeDasharray="3 2"
                          />
                          <polygon
                            points={`${routeX},${cDestY - 4} ${routeX - 3.5},${cDestY - 10} ${routeX + 3.5},${cDestY - 10}`}
                            fill={laneColor}
                          />
                          <circle
                            cx={routeX}
                            cy={cDestY}
                            r={isSelected ? 5 : 4.2}
                            fill={laneColor}
                          />
                          <rect
                            x={routeX - 9}
                            y={cDestY + 6}
                            width={18}
                            height={14}
                            rx={4}
                            fill="#07191F"
                            stroke={laneColor}
                            strokeWidth="0.9"
                          />
                          <text
                            x={routeX}
                            y={cDestY + 16}
                            textAnchor="middle"
                            fill="#F8FAFC"
                            fontSize="9.5"
                            fontWeight="600"
                            fontFamily="var(--q-font-mono)"
                          >
                            c{cDestIdx}
                          </text>
                        </g>
                      );
                    })()}

                  {/* Gate glyphs by render kind */}
                  {def.render_kind === 'box' || def.render_kind === 'rotation' ? (
                    <g>
                      <rect
                        x={cx - 19}
                        y={qMinY - 19}
                        width={38}
                        height={38}
                        rx={6}
                        fill="#0D2229"
                        stroke={issue === 'error' ? '#EF4444' : accent}
                        strokeWidth={isSelected ? 2.2 : 1.5}
                      />
                      <text
                        x={cx}
                        y={def.num_params === 1 ? qMinY - 1 : qMinY + 4}
                        textAnchor="middle"
                        fill="#F8FAFC"
                        fontSize="12.5"
                        fontWeight="600"
                        fontFamily="var(--q-font-mono)"
                      >
                        {def.symbol}
                      </text>
                      {def.num_params === 1 && op.params.length === 1 && (
                        <text
                          x={cx}
                          y={qMinY + 12}
                          textAnchor="middle"
                          fill="#FBBF24"
                          fontSize="9"
                          fontFamily="var(--q-font-mono)"
                        >
                          {formatAngleRadians(op.params[0])}
                        </text>
                      )}
                    </g>
                  ) : null}

                  {def.render_kind === 'measure' && (
                    <g>
                      <rect
                        x={cx - 19}
                        y={qMinY - 18}
                        width={38}
                        height={36}
                        rx={6}
                        fill="#0D2229"
                        stroke={issue === 'error' ? '#EF4444' : '#E2E8F0'}
                        strokeWidth={isSelected ? 2.2 : 1.5}
                      />
                      <path
                        d={`M ${cx - 10} ${qMinY + 6} A 10 10 0 0 1 ${cx + 10} ${qMinY + 6}`}
                        fill="none"
                        stroke="#2DD4BF"
                        strokeWidth="1.5"
                      />
                      <line
                        x1={cx}
                        y1={qMinY + 7}
                        x2={cx + 7}
                        y2={qMinY - 6}
                        stroke="#FA805B"
                        strokeWidth="1.8"
                      />
                    </g>
                  )}

                  {(def.render_kind === 'cnot' || def.render_kind === 'toffoli') && (
                    <g>
                      {op.qubits.slice(0, -1).map((cq) => (
                        <circle
                          key={`ctrl-${cq}`}
                          cx={cx}
                          cy={geom.quantumWireY[cq]}
                          r={6}
                          fill={accent}
                        />
                      ))}
                      {(() => {
                        const tq = op.qubits[op.qubits.length - 1];
                        const ty = geom.quantumWireY[tq];
                        return (
                          <g>
                            <circle
                              cx={cx}
                              cy={ty}
                              r={13}
                              fill="#0D2229"
                              stroke={accent}
                              strokeWidth="1.8"
                            />
                            <line
                              x1={cx - 8}
                              y1={ty}
                              x2={cx + 8}
                              y2={ty}
                              stroke={accent}
                              strokeWidth="1.8"
                            />
                            <line
                              x1={cx}
                              y1={ty - 8}
                              x2={cx}
                              y2={ty + 8}
                              stroke={accent}
                              strokeWidth="1.8"
                            />
                          </g>
                        );
                      })()}
                    </g>
                  )}

                  {def.render_kind === 'cz' && (
                    <g>
                      <circle cx={cx} cy={geom.quantumWireY[op.qubits[0]]} r={6} fill="#2DD4BF" />
                      <g>
                        <rect
                          x={cx - 13}
                          y={geom.quantumWireY[op.qubits[1]] - 13}
                          width={26}
                          height={26}
                          rx={5}
                          fill="#0D2229"
                          stroke="#2DD4BF"
                          strokeWidth="1.6"
                        />
                        <text
                          x={cx}
                          y={geom.quantumWireY[op.qubits[1]] + 4}
                          textAnchor="middle"
                          fill="#F8FAFC"
                          fontSize="11"
                          fontWeight="600"
                          fontFamily="var(--q-font-mono)"
                        >
                          Z
                        </text>
                      </g>
                    </g>
                  )}

                  {def.render_kind === 'swap' &&
                    op.qubits.map((sq) => {
                      const sy = geom.quantumWireY[sq];
                      return (
                        <g key={`swap-${sq}`}>
                          <line
                            x1={cx - 7}
                            y1={sy - 7}
                            x2={cx + 7}
                            y2={sy + 7}
                            stroke="#2DD4BF"
                            strokeWidth="2"
                          />
                          <line
                            x1={cx + 7}
                            y1={sy - 7}
                            x2={cx - 7}
                            y2={sy + 7}
                            stroke="#2DD4BF"
                            strokeWidth="2"
                          />
                        </g>
                      );
                    })}

                  {/* Warning / error status marker */}
                  {issue && (
                    <circle
                      cx={cx + 18}
                      cy={qMinY - 18}
                      r={5}
                      fill={issue === 'error' ? '#EF4444' : '#F59E0B'}
                    />
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Accessible wire management bar (also supports single-wire removal cleanly) */}
      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--q-border-subtle)] pt-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
            Qubits:
          </span>
          {Array.from({ length: circuit.num_qubits }, (_, qIdx) => (
            <span
              key={`qchip-${qIdx}`}
              className="inline-flex items-center gap-1 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] px-2 py-0.5 font-mono text-[11px] text-[var(--q-text-secondary)]"
            >
              q{qIdx}
              {circuit.num_qubits > 1 && (
                <button
                  type="button"
                  onClick={() => onRemoveQubit(qIdx)}
                  aria-label={`Remove qubit q${qIdx}`}
                  className="cursor-pointer rounded p-0.5 text-[var(--q-text-tertiary)] hover:text-[var(--q-status-danger)]"
                >
                  <Trash2 aria-hidden="true" className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>

        {circuit.num_clbits > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
              Classical:
            </span>
            {Array.from({ length: circuit.num_clbits }, (_, cIdx) => (
              <span
                key={`cchip-${cIdx}`}
                className="inline-flex items-center gap-1 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] px-2 py-0.5 font-mono text-[11px] text-[var(--q-text-secondary)]"
              >
                c{cIdx}
                <button
                  type="button"
                  onClick={() => onRemoveClbit(cIdx)}
                  aria-label={`Remove classical bit c${cIdx}`}
                  className="cursor-pointer rounded p-0.5 text-[var(--q-text-tertiary)] hover:text-[var(--q-status-danger)]"
                >
                  <Trash2 aria-hidden="true" className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
