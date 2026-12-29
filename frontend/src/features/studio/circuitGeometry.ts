import {
  computeOperationColumns,
  type CanonicalCircuitIR,
  type CircuitOperation,
} from './circuitIr';

export interface ScheduledOperation {
  op: CircuitOperation;
  index: number;
  column: number;
  minQubit: number;
  maxQubit: number;
}

export interface CircuitCanvasGeometry {
  labelWidth: number;
  leftPad: number;
  rightPad: number;
  topPad: number;
  bottomPad: number;
  colWidth: number;
  wireSpacing: number;
  classicalBandGap: number;
  classicalSpacing: number;
  totalColumns: number;
  width: number;
  height: number;
  quantumWireY: number[];
  classicalWireY: number[];
  columnCentersX: number[];
  scheduled: ScheduledOperation[];
}

export const STUDIO_CANVAS_METRICS = {
  labelWidth: 88,
  leftPad: 24,
  rightPad: 44,
  topPad: 42,
  bottomPad: 32,
  colWidth: 68,
  wireSpacing: 52,
  classicalBandGap: 36,
  classicalSpacing: 34,
  minColumns: 7,
} as const;

export function buildCircuitGeometry(circuit: CanonicalCircuitIR): CircuitCanvasGeometry {
  const m = STUDIO_CANVAS_METRICS;
  const cols = computeOperationColumns(circuit.operations);
  const scheduled: ScheduledOperation[] = circuit.operations.map((op, index) => ({
    op,
    index,
    column: cols[index],
    minQubit: Math.min(...op.qubits),
    maxQubit: Math.max(...op.qubits),
  }));

  const maxUsedCol = cols.length > 0 ? Math.max(...cols) + 1 : 0;
  // Always provide at least one trailing empty drop column after the deepest scheduled gate.
  const totalColumns = Math.max(m.minColumns, maxUsedCol + 1);

  const quantumWireY: number[] = [];
  for (let q = 0; q < circuit.num_qubits; q += 1) {
    quantumWireY.push(m.topPad + q * m.wireSpacing);
  }

  const lastQubitY = quantumWireY[quantumWireY.length - 1] ?? m.topPad;
  const classicalWireY: number[] = [];
  for (let c = 0; c < circuit.num_clbits; c += 1) {
    classicalWireY.push(lastQubitY + m.classicalBandGap + c * m.classicalSpacing);
  }

  const columnCentersX: number[] = [];
  for (let col = 0; col < totalColumns; col += 1) {
    columnCentersX.push(m.labelWidth + m.leftPad + col * m.colWidth + m.colWidth / 2);
  }

  const bottomY =
    classicalWireY.length > 0
      ? classicalWireY[classicalWireY.length - 1] + m.bottomPad
      : lastQubitY + m.bottomPad;

  const width = m.labelWidth + m.leftPad + totalColumns * m.colWidth + m.rightPad;
  const height = Math.max(190, bottomY);

  return {
    ...m,
    totalColumns,
    width,
    height,
    quantumWireY,
    classicalWireY,
    columnCentersX,
    scheduled,
  };
}

export function hitTestQuantumSlot(
  geom: CircuitCanvasGeometry,
  svgX: number,
  svgY: number,
): { qubit: number; column: number } | null {
  const startX = geom.labelWidth + geom.leftPad;
  const rawCol = Math.floor((svgX - startX) / geom.colWidth);
  if (rawCol < 0 || rawCol >= geom.totalColumns) {
    return null;
  }

  let bestQ = -1;
  let bestDist = Infinity;
  for (let q = 0; q < geom.quantumWireY.length; q += 1) {
    const dist = Math.abs(svgY - geom.quantumWireY[q]);
    if (dist < bestDist) {
      bestDist = dist;
      bestQ = q;
    }
  }
  if (bestQ < 0 || bestDist > geom.wireSpacing * 0.52) {
    return null;
  }
  return { qubit: bestQ, column: rawCol };
}
