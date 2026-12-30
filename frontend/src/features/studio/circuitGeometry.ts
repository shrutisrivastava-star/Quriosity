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
  measureLaneIndex: number;
  measureLaneCount: number;
  measureRouteX: number;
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
  columnLeftsX: number[];
  columnWidths: number[];
  columnCentersX: number[];
  scheduled: ScheduledOperation[];
}

export const STUDIO_CANVAS_METRICS = {
  labelWidth: 92,
  leftPad: 24,
  rightPad: 44,
  topPad: 42,
  bottomPad: 36,
  colWidth: 72,
  wireSpacing: 54,
  classicalBandGap: 38,
  classicalSpacing: 36,
  minColumns: 7,
} as const;

const MEASURE_LANE_STEP = 22;
const MEASURE_LANE_START_OFFSET = 66;

export function buildCircuitGeometry(circuit: CanonicalCircuitIR): CircuitCanvasGeometry {
  const m = STUDIO_CANVAS_METRICS;
  const cols = computeOperationColumns(circuit.operations);
  const maxUsedCol = cols.length > 0 ? Math.max(...cols) + 1 : 0;
  // Always provide at least one trailing empty drop column after the deepest scheduled gate.
  const totalColumns = Math.max(m.minColumns, maxUsedCol + 1);

  const opsByCol = new Map<number, Array<{ op: CircuitOperation; index: number }>>();
  for (let i = 0; i < circuit.operations.length; i += 1) {
    const col = cols[i];
    const list = opsByCol.get(col) ?? [];
    list.push({ op: circuit.operations[i], index: i });
    opsByCol.set(col, list);
  }

  // Assign deterministic measurement drop lanes per column so parallel/crossed wires never collide.
  const measureLaneByOpIndex = new Map<
    number,
    { laneIndex: number; laneCount: number; needsSideLane: boolean }
  >();
  const columnWidths: number[] = [];

  for (let col = 0; col < totalColumns; col += 1) {
    const items = opsByCol.get(col) ?? [];
    const measures = items
      .filter((it) => it.op.gate === 'MEASURE')
      .sort((a, b) => a.op.qubits[0] - b.op.qubits[0] || a.index - b.index);

    if (measures.length === 0) {
      columnWidths.push(m.colWidth);
      continue;
    }

    const minMeasureQ = measures[0].op.qubits[0];
    const hasSiblingGateBelowMeasure = items.some(
      (it) => it.op.gate !== 'MEASURE' && Math.max(...it.op.qubits) > minMeasureQ,
    );
    const needsSideLane = measures.length > 1 || hasSiblingGateBelowMeasure;

    measures.forEach((it, laneIndex) => {
      measureLaneByOpIndex.set(it.index, {
        laneIndex,
        laneCount: measures.length,
        needsSideLane,
      });
    });

    if (!needsSideLane) {
      columnWidths.push(m.colWidth);
    } else {
      const neededWidth = Math.max(
        96,
        MEASURE_LANE_START_OFFSET + measures.length * MEASURE_LANE_STEP,
      );
      columnWidths.push(neededWidth);
    }
  }

  const columnLeftsX: number[] = [];
  const columnCentersX: number[] = [];
  let cursorX = m.labelWidth + m.leftPad;
  for (let col = 0; col < totalColumns; col += 1) {
    columnLeftsX.push(cursorX);
    columnCentersX.push(cursorX + m.colWidth / 2);
    cursorX += columnWidths[col];
  }

  const scheduled: ScheduledOperation[] = circuit.operations.map((op, index) => {
    const column = cols[index];
    const cx = columnCentersX[column];
    const colLeft = columnLeftsX[column];
    const laneInfo = measureLaneByOpIndex.get(index);
    const measureRouteX =
      laneInfo && laneInfo.needsSideLane
        ? colLeft + MEASURE_LANE_START_OFFSET + laneInfo.laneIndex * MEASURE_LANE_STEP
        : cx;

    return {
      op,
      index,
      column,
      minQubit: Math.min(...op.qubits),
      maxQubit: Math.max(...op.qubits),
      measureLaneIndex: laneInfo?.laneIndex ?? 0,
      measureLaneCount: laneInfo?.laneCount ?? 0,
      measureRouteX,
    };
  });

  const quantumWireY: number[] = [];
  for (let q = 0; q < circuit.num_qubits; q += 1) {
    quantumWireY.push(m.topPad + q * m.wireSpacing);
  }

  const lastQubitY = quantumWireY[quantumWireY.length - 1] ?? m.topPad;
  const classicalWireY: number[] = [];
  for (let c = 0; c < circuit.num_clbits; c += 1) {
    classicalWireY.push(lastQubitY + m.classicalBandGap + c * m.classicalSpacing);
  }

  const bottomY =
    classicalWireY.length > 0
      ? classicalWireY[classicalWireY.length - 1] + m.bottomPad
      : lastQubitY + m.bottomPad;

  const width = cursorX + m.rightPad;
  const height = Math.max(196, bottomY);

  return {
    ...m,
    totalColumns,
    width,
    height,
    quantumWireY,
    classicalWireY,
    columnLeftsX,
    columnWidths,
    columnCentersX,
    scheduled,
  };
}

export function hitTestQuantumSlot(
  geom: CircuitCanvasGeometry,
  svgX: number,
  svgY: number,
): { qubit: number; column: number } | null {
  let matchedCol = -1;
  for (let col = 0; col < geom.totalColumns; col += 1) {
    const left = geom.columnLeftsX[col];
    const right = left + geom.columnWidths[col];
    if (svgX >= left && svgX < right) {
      matchedCol = col;
      break;
    }
  }
  if (matchedCol < 0) {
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
  return { qubit: bestQ, column: matchedCol };
}
