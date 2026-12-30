import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Trash2 } from 'lucide-react';
import { Alert, Badge, Button, Input } from '../../../components/ui';
import { ANGLE_PRESETS, formatAngleForInput, parseRadianExpression } from '../angleParser';
import {
  GATE_BY_ID,
  type CanonicalCircuitIR,
  type CircuitDiagnostic,
  type CircuitOperation,
  type CircuitSummary,
} from '../circuitIr';

interface GateInspectorProps {
  circuit: CanonicalCircuitIR;
  selectedOp: CircuitOperation | null;
  selectedOpIndex: number;
  summary: CircuitSummary;
  diagnostics: readonly CircuitDiagnostic[];
  onUpdateOperation: (
    opId: string,
    patch: Partial<Pick<CircuitOperation, 'qubits' | 'clbits' | 'params'>>,
  ) => void;
  onMoveStep: (opId: string, direction: 'earlier' | 'later') => void;
  onRemoveOperation: (opId: string) => void;
}

export function GateInspector({
  circuit,
  selectedOp,
  selectedOpIndex,
  summary,
  diagnostics,
  onUpdateOperation,
  onMoveStep,
  onRemoveOperation,
}: GateInspectorProps) {
  const [angleText, setAngleText] = useState('');
  const [angleError, setAngleError] = useState<string | null>(null);
  const selectedOpId = selectedOp?.id ?? null;
  const selectedParamCount = selectedOp?.params.length ?? 0;
  const selectedParamValue = selectedOp?.params[0];
  const lastCommittedRef = useRef<{ opId: string; radians: number } | null>(null);
  const lastSyncedOpIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!selectedOpId || selectedParamCount !== 1 || typeof selectedParamValue !== 'number') {
      lastSyncedOpIdRef.current = null;
      lastCommittedRef.current = null;
      setAngleText('');
      setAngleError(null);
      return;
    }
    const isSameOp = lastSyncedOpIdRef.current === selectedOpId;
    const isOwnCommit =
      lastCommittedRef.current !== null &&
      lastCommittedRef.current.opId === selectedOpId &&
      Object.is(lastCommittedRef.current.radians, selectedParamValue);

    if (!isSameOp || !isOwnCommit) {
      setAngleText(formatAngleForInput(selectedParamValue));
      setAngleError(null);
      lastSyncedOpIdRef.current = selectedOpId;
      lastCommittedRef.current = { opId: selectedOpId, radians: selectedParamValue };
    }
  }, [selectedOpId, selectedParamCount, selectedParamValue]);

  if (!selectedOp) {
    return (
      <aside
        aria-label="Circuit inspector"
        className="flex flex-col gap-4 rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] p-3.5 lg:max-h-[calc(100dvh-13.5rem)] lg:overflow-y-auto"
      >
        <div className="border-b border-[var(--q-border-subtle)] pb-2.5">
          <h2 className="m-0 font-display text-sm font-medium text-[var(--q-text-primary)]">
            Inspector & Summary
          </h2>
          <p className="m-0 mt-0.5 text-[11px] text-[var(--q-text-tertiary)]">
            Select any gate on the canvas to configure operands or angles
          </p>
        </div>

        <dl className="m-0 grid grid-cols-2 gap-2.5 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] p-3 font-mono text-xs">
          <div>
            <dt className="text-[10px] text-[var(--q-text-tertiary)] uppercase">Qubits</dt>
            <dd className="m-0 mt-0.5 text-sm font-medium text-[var(--q-text-primary)]">
              {summary.num_qubits}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-[var(--q-text-tertiary)] uppercase">Classical</dt>
            <dd className="m-0 mt-0.5 text-sm font-medium text-[var(--q-text-primary)]">
              {summary.num_clbits}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-[var(--q-text-tertiary)] uppercase">Gates</dt>
            <dd className="m-0 mt-0.5 text-sm font-medium text-[var(--q-text-primary)]">
              {summary.gate_count}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-[var(--q-text-tertiary)] uppercase">Measurements</dt>
            <dd className="m-0 mt-0.5 text-sm font-medium text-[var(--q-text-primary)]">
              {summary.measurement_count}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-[var(--q-text-tertiary)] uppercase">Depth</dt>
            <dd className="m-0 mt-0.5 text-sm font-medium text-[var(--q-sea-green)]">
              {summary.depth}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-[var(--q-text-tertiary)] uppercase">Schema</dt>
            <dd className="m-0 mt-0.5 text-sm font-medium text-[var(--q-text-secondary)]">
              IR v{circuit.schema_version}
            </dd>
          </div>
        </dl>

        <div className="space-y-1.5 text-xs text-[var(--q-text-secondary)]">
          <div className="font-mono text-[10px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
            Keyboard Shortcuts
          </div>
          <ul className="m-0 list-disc space-y-1 pl-4 text-[11px]">
            <li>
              <kbd className="font-mono">Ctrl+Z</kbd> / <kbd className="font-mono">Ctrl+Y</kbd> —
              Undo & Redo
            </li>
            <li>
              <kbd className="font-mono">Esc</kbd> — Cancel armed or multi-qubit placement
            </li>
            <li>
              <kbd className="font-mono">Delete</kbd> — Remove selected operation
            </li>
          </ul>
        </div>
      </aside>
    );
  }

  const def = GATE_BY_ID[selectedOp.gate];
  const opDiagnostics = diagnostics.filter((d) => d.operation_id === selectedOp.id);
  const qubitRange = Array.from({ length: circuit.num_qubits }, (_, i) => i);
  const clbitRange = Array.from({ length: circuit.num_clbits }, (_, i) => i);

  function handleOperandChange(slotIdx: number, nextQubit: number) {
    if (!selectedOp) return;
    if (selectedOp.qubits.some((q, i) => i !== slotIdx && q === nextQubit)) {
      return;
    }
    const nextQubits = [...selectedOp.qubits];
    nextQubits[slotIdx] = nextQubit;
    onUpdateOperation(selectedOp.id, { qubits: nextQubits });
  }

  function handleAngleCommit(rawText: string, options?: { syncInput?: boolean }) {
    if (!selectedOp) return;
    setAngleText(rawText);
    const parsed = parseRadianExpression(rawText);
    if (!parsed.ok) {
      setAngleError(parsed.error);
      return;
    }
    setAngleError(null);
    lastCommittedRef.current = { opId: selectedOp.id, radians: parsed.radians };
    if (options?.syncInput) {
      setAngleText(rawText);
    }
    onUpdateOperation(selectedOp.id, { params: [parsed.radians] });
  }

  function operandLabel(slotIdx: number): string {
    if (selectedOp?.gate === 'SWAP') {
      return `Swap qubit ${slotIdx + 1}`;
    }
    if (def.control_count > 0) {
      if (slotIdx < def.control_count) {
        return def.control_count > 1 ? `Control qubit ${slotIdx + 1}` : 'Control qubit';
      }
      return 'Target qubit';
    }
    return 'Target qubit';
  }

  return (
    <aside
      aria-label="Selected operation inspector"
      className="flex flex-col gap-4 rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] p-3.5 lg:max-h-[calc(100dvh-13.5rem)] lg:overflow-y-auto"
    >
      <div className="flex items-start justify-between gap-2 border-b border-[var(--q-border-subtle)] pb-2.5">
        <div>
          <div className="flex items-center gap-2">
            <Badge tone="accent">{selectedOp.gate}</Badge>
            <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
              #{selectedOpIndex + 1} · {selectedOp.id}
            </span>
          </div>
          <h2 className="m-0 mt-1.5 font-display text-sm font-medium text-[var(--q-text-primary)]">
            {def.name}
          </h2>
          <p className="m-0 mt-1 text-xs leading-relaxed text-[var(--q-text-secondary)]">
            {def.description}
          </p>
        </div>
      </div>

      {/* Operand selectors */}
      <div className="space-y-3">
        {selectedOp.qubits.map((currentQ, slotIdx) => (
          <div key={`${selectedOp.id}-q-${slotIdx}`}>
            <label
              htmlFor={`inspector-q-${slotIdx}`}
              className="mb-1 block font-mono text-[10px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase"
            >
              {operandLabel(slotIdx)}
            </label>
            <select
              id={`inspector-q-${slotIdx}`}
              aria-label={operandLabel(slotIdx)}
              value={currentQ}
              onChange={(e) => handleOperandChange(slotIdx, Number(e.target.value))}
              className="h-9 w-full rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] bg-[var(--q-surface-base)] px-2.5 font-mono text-xs text-[var(--q-text-primary)]"
            >
              {qubitRange.map((q) => {
                const usedElsewhere = selectedOp.qubits.some(
                  (other, i) => i !== slotIdx && other === q,
                );
                return (
                  <option key={q} value={q} disabled={usedElsewhere}>
                    q[{q}]{usedElsewhere ? ' (already assigned)' : ''}
                  </option>
                );
              })}
            </select>
          </div>
        ))}

        {/* Measurement classical destination */}
        {selectedOp.gate === 'MEASURE' && (
          <div>
            <label
              htmlFor="inspector-clbit-dest"
              className="mb-1 block font-mono text-[10px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase"
            >
              Classical destination bit
            </label>
            {circuit.num_clbits === 0 ? (
              <Alert tone="warning" title="No classical bits available">
                Add at least one classical bit on the canvas to map this measurement.
              </Alert>
            ) : (
              <select
                id="inspector-clbit-dest"
                aria-label="Classical destination bit"
                value={selectedOp.clbits?.[0] ?? 0}
                onChange={(e) =>
                  onUpdateOperation(selectedOp.id, { clbits: [Number(e.target.value)] })
                }
                className="h-9 w-full rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] bg-[var(--q-surface-base)] px-2.5 font-mono text-xs text-[var(--q-text-primary)]"
              >
                {clbitRange.map((c) => (
                  <option key={c} value={c}>
                    c[{c}]
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Rotation parameter input + safe presets */}
        {def.num_params === 1 && (
          <div className="space-y-2">
            <label
              htmlFor="inspector-rotation-angle"
              className="block font-mono text-[10px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase"
            >
              Rotation angle (radians)
            </label>
            <Input
              id="inspector-rotation-angle"
              aria-label="Rotation angle in radians"
              value={angleText}
              onChange={(e) => handleAngleCommit(e.target.value)}
              placeholder="e.g. pi/2 or 1.5708"
            />
            {angleError ? (
              <p role="alert" className="m-0 text-xs text-[var(--q-status-danger)]">
                {angleError}
              </p>
            ) : (
              <p className="m-0 font-mono text-[11px] text-[var(--q-text-secondary)]">
                Interpreted: {selectedOp.params[0] ?? 0} rad
              </p>
            )}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {ANGLE_PRESETS.map((preset) => (
                <button
                  key={preset.expr}
                  type="button"
                  onClick={() => handleAngleCommit(preset.expr, { syncInput: true })}
                  className="cursor-pointer rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] px-2 py-1 font-mono text-[11px] text-[var(--q-text-secondary)] hover:border-[var(--q-coral)] hover:text-[var(--q-text-primary)]"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Operation-level diagnostics */}
      {opDiagnostics.length > 0 && (
        <div className="space-y-2">
          {opDiagnostics.map((d, i) => (
            <Alert
              key={`${d.code}-${i}`}
              tone={
                d.severity === 'error' ? 'danger' : d.severity === 'warning' ? 'warning' : 'info'
              }
              title={d.code}
            >
              {d.message}
            </Alert>
          ))}
        </div>
      )}

      {/* Reorder & Remove */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--q-border-subtle)] pt-3">
        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="compact"
            disabled={selectedOpIndex <= 0}
            onClick={() => onMoveStep(selectedOp.id, 'earlier')}
            leadingIcon={<ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />}
          >
            Earlier
          </Button>
          <Button
            variant="secondary"
            size="compact"
            disabled={selectedOpIndex >= circuit.operations.length - 1}
            onClick={() => onMoveStep(selectedOp.id, 'later')}
            trailingIcon={<ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />}
          >
            Later
          </Button>
        </div>
        <Button
          variant="destructive"
          size="compact"
          onClick={() => onRemoveOperation(selectedOp.id)}
          leadingIcon={<Trash2 aria-hidden="true" className="h-3.5 w-3.5" />}
        >
          Remove
        </Button>
      </div>
    </aside>
  );
}
