import { useMemo, useState } from 'react';
import { RotateCcw, Undo2 } from 'lucide-react';
import { Button, InstrumentPanel } from '../../../../components/ui';
import {
  applyGateSequence,
  blochCoordsFromState,
  formatComplex,
  getInitialPresetState,
  xBasisProbabilities,
  zBasisProbabilities,
  type InitialPresetId,
  type SingleQubitGateId,
} from '../../quantumDemoMath';
import { MathFormula } from '../MathText';

export interface SingleQubitGateExplorerDemoProps {
  title: string;
  description: string;
}

const GATES: ReadonlyArray<{ id: SingleQubitGateId; description: string }> = [
  { id: 'H', description: 'Hadamard (basis swap)' },
  { id: 'X', description: 'Pauli-X (bit flip)' },
  { id: 'Y', description: 'Pauli-Y (bit + phase)' },
  { id: 'Z', description: 'Pauli-Z (π phase flip)' },
  { id: 'S', description: 'S gate (π/2 phase)' },
  { id: 'T', description: 'T gate (π/4 phase)' },
];

const INITIALS: ReadonlyArray<{ id: InitialPresetId; label: string }> = [
  { id: 'zero', label: '|0⟩' },
  { id: 'one', label: '|1⟩' },
  { id: 'plus', label: '|+⟩' },
  { id: 'minus', label: '|−⟩' },
];

export function SingleQubitGateExplorerDemo({
  title,
  description,
}: SingleQubitGateExplorerDemoProps) {
  const [initialId, setInitialId] = useState<InitialPresetId>('zero');
  const [gates, setGates] = useState<SingleQubitGateId[]>([]);

  const { state, zProbs, xProbs, bloch } = useMemo(() => {
    const start = getInitialPresetState(initialId);
    const out = applyGateSequence(start, gates);
    return {
      state: out,
      zProbs: zBasisProbabilities(out),
      xProbs: xBasisProbabilities(out),
      bloch: blochCoordsFromState(out),
    };
  }, [initialId, gates]);

  const appliedSummary = useMemo(() => {
    if (gates.length === 0) {
      return 'No gates applied yet. Try the sequence H → Z → H to turn a relative phase flip into a deterministic bit flip.';
    }
    const last = gates[gates.length - 1];
    if (gates.length >= 3 && gates.slice(-3).join(',') === 'H,Z,H') {
      return 'H → Z → H turned the invisible Z phase flip into a measurable X bit flip! Relative phase matters whenever interference occurs.';
    }
    if (last === 'Z' || last === 'S' || last === 'T') {
      return `Applied ${last}: Z-basis probabilities stay unchanged, while X-basis probabilities or Bloch phase shift. Apply H to observe the phase!`;
    }
    return `Applied ${last}: the state rotated unitarily on the Bloch sphere while keeping |α|² + |β|² = 1.`;
  }, [gates]);

  return (
    <InstrumentPanel
      title={title}
      meta="ILLUSTRATIVE DEMO · UNITARY EVOLUTION"
      actions={
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="compact"
            disabled={gates.length === 0}
            leadingIcon={<Undo2 aria-hidden="true" className="h-3.5 w-3.5" />}
            onClick={() => setGates((prev) => prev.slice(0, -1))}
          >
            Undo
          </Button>
          <Button
            variant="ghost"
            size="compact"
            leadingIcon={<RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />}
            onClick={() => {
              setInitialId('zero');
              setGates([]);
            }}
          >
            Reset
          </Button>
        </div>
      }
      className="my-6"
    >
      <div className="space-y-4">
        <p className="text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
          {description}
        </p>

        {/* Initial state selector */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase">
            Start state:
          </span>
          {INITIALS.map((init) => (
            <Button
              key={init.id}
              variant={initialId === init.id ? 'primary' : 'secondary'}
              size="compact"
              aria-pressed={initialId === init.id}
              onClick={() => {
                setInitialId(init.id);
                setGates([]);
              }}
            >
              {init.label}
            </Button>
          ))}
        </div>

        {/* Gate palette */}
        <div className="space-y-1.5">
          <div className="font-mono text-[11px] tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase">
            Apply single-qubit gate:
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Single-qubit gates">
            {GATES.map((g) => (
              <Button
                key={g.id}
                variant="secondary"
                size="compact"
                title={g.description}
                aria-label={`Apply ${g.id} gate (${g.description})`}
                disabled={gates.length >= 12}
                onClick={() => setGates((prev) => [...prev, g.id])}
              >
                <span className="font-mono font-semibold">{g.id}</span>
              </Button>
            ))}
          </div>
        </div>

        {/* Sequence strip */}
        <div className="rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-bg-page)] px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
            <span className="text-[var(--q-sea-green)]">
              {INITIALS.find((i) => i.id === initialId)?.label}
            </span>
            {gates.map((g, idx) => (
              <span key={`${g}-${idx}`} className="flex items-center gap-1.5">
                <span className="text-[var(--q-text-tertiary)]">→</span>
                <span className="rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] bg-[var(--q-surface-interactive)] px-2 py-0.5 text-[var(--q-cream)]">
                  {g}
                </span>
              </span>
            ))}
          </div>

          <MathFormula
            latex={`|\\psi_{\\text{out}}\\rangle = (${formatComplex(state.alpha)})|0\\rangle + (${formatComplex(state.beta)})|1\\rangle`}
            display
            label="Resulting state after gate sequence"
          />

          <div className="grid gap-3 border-t border-[var(--q-border-subtle)] pt-3 font-mono text-xs sm:grid-cols-3">
            <div>
              <span className="text-[var(--q-text-tertiary)]">Z-basis: </span>
              <span className="text-[var(--q-text-primary)]">
                P(0)={(zProbs.p0 * 100).toFixed(1)}%, P(1)={(zProbs.p1 * 100).toFixed(1)}%
              </span>
            </div>
            <div>
              <span className="text-[var(--q-text-tertiary)]">X-basis: </span>
              <span className="text-[var(--q-text-primary)]">
                P(+)={(xProbs.p0 * 100).toFixed(1)}%, P(−)={(xProbs.p1 * 100).toFixed(1)}%
              </span>
            </div>
            <div>
              <span className="text-[var(--q-text-tertiary)]">Bloch: </span>
              <span className="text-[var(--q-text-primary)]">
                ({bloch.x.toFixed(2)}, {bloch.y.toFixed(2)}, {bloch.z.toFixed(2)})
              </span>
            </div>
          </div>
        </div>

        <p className="text-[length:var(--q-text-caption)] leading-relaxed text-[var(--q-text-secondary)]">
          {appliedSummary}
        </p>
      </div>
    </InstrumentPanel>
  );
}
