import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Badge, Button, InstrumentPanel } from '../../../../components/ui';
import {
  computeTwoQubitDistribution,
  type BellStateId,
  type MeasurementBasis,
} from '../../quantumDemoMath';
import { MathFormula } from '../MathText';

export interface EntanglementCorrelationDemoProps {
  title: string;
  description: string;
}

const STATES: ReadonlyArray<{ id: BellStateId; label: string }> = [
  { id: 'phi_plus', label: '|Φ⁺⟩' },
  { id: 'phi_minus', label: '|Φ⁻⟩' },
  { id: 'psi_plus', label: '|Ψ⁺⟩' },
  { id: 'psi_minus', label: '|Ψ⁻⟩' },
  { id: 'separable_plus_plus', label: '|++⟩ (separable)' },
];

export function EntanglementCorrelationDemo({
  title,
  description,
}: EntanglementCorrelationDemoProps) {
  const [stateId, setStateId] = useState<BellStateId>('phi_plus');
  const [basis, setBasis] = useState<MeasurementBasis>('Z');

  const dist = useMemo(() => computeTwoQubitDistribution(stateId, basis), [stateId, basis]);
  const [b0, b1] = dist.basisLabels;

  const jointEntries = [
    { key: `${b0}${b0}`, value: dist.joint['00'] },
    { key: `${b0}${b1}`, value: dist.joint['01'] },
    { key: `${b1}${b0}`, value: dist.joint['10'] },
    { key: `${b1}${b1}`, value: dist.joint['11'] },
  ];

  return (
    <InstrumentPanel
      title={title}
      meta="ILLUSTRATIVE DEMO · JOINT VS MARGINAL"
      actions={
        <Button
          variant="ghost"
          size="compact"
          leadingIcon={<RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />}
          onClick={() => {
            setStateId('phi_plus');
            setBasis('Z');
          }}
        >
          Reset
        </Button>
      }
      className="my-6"
    >
      <div className="space-y-4">
        <p className="text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
          {description}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Two-qubit states">
            {STATES.map((s) => (
              <Button
                key={s.id}
                variant={stateId === s.id ? 'primary' : 'secondary'}
                size="compact"
                aria-pressed={stateId === s.id}
                onClick={() => setStateId(s.id)}
              >
                {s.label}
              </Button>
            ))}
          </div>

          <div className="flex items-center gap-1.5" role="group" aria-label="Measurement basis">
            <span className="font-mono text-[11px] text-[var(--q-text-tertiary)] uppercase">
              Basis:
            </span>
            {(['Z', 'X'] as const).map((b) => (
              <Button
                key={b}
                variant={basis === b ? 'primary' : 'secondary'}
                size="compact"
                aria-pressed={basis === b}
                onClick={() => setBasis(b)}
              >
                {b}⊗{b}
              </Button>
            ))}
          </div>
        </div>

        <div className="rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-bg-page)] px-4 py-3">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Badge tone={dist.isEntangled ? 'accent' : 'neutral'}>
              {dist.isEntangled ? 'Entangled state' : 'Separable product state'}
            </Badge>
            <span className="font-mono text-xs text-[var(--q-text-tertiary)]">{dist.label}</span>
          </div>
          <MathFormula latex={dist.formulaLatex} display label={dist.label} />
        </div>

        {/* Joint probabilities */}
        <div className="space-y-2">
          <div className="font-mono text-[11px] tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase">
            Joint Outcome Probabilities P(Alice, Bob)
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {jointEntries.map((entry) => (
              <div
                key={entry.key}
                className="rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-interactive)]/60 p-3"
              >
                <div className="flex items-baseline justify-between font-mono text-xs">
                  <span className="text-[var(--q-text-secondary)]">P({entry.key})</span>
                  <span className="text-[var(--q-text-primary)]">
                    {(entry.value * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--q-bg-page)]">
                  <div
                    className="h-full transition-[width] duration-150 motion-reduce:transition-none"
                    style={{
                      width: `${entry.value * 100}%`,
                      backgroundColor: entry.value > 0 ? 'var(--q-coral)' : 'transparent',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Marginal probabilities */}
        <div className="grid gap-3 border-t border-[var(--q-border-subtle)] pt-3 sm:grid-cols-2">
          <div className="rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] p-3 font-mono text-xs">
            <div className="text-[11px] text-[var(--q-text-tertiary)] uppercase">
              Alice’s Local Marginal
            </div>
            <div className="mt-1 text-[var(--q-text-primary)]">
              P({b0}) = {(dist.marginalAlice.p0 * 100).toFixed(0)}% · P({b1}) ={' '}
              {(dist.marginalAlice.p1 * 100).toFixed(0)}%
            </div>
          </div>
          <div className="rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] p-3 font-mono text-xs">
            <div className="text-[11px] text-[var(--q-text-tertiary)] uppercase">
              Bob’s Local Marginal
            </div>
            <div className="mt-1 text-[var(--q-text-primary)]">
              P({b0}) = {(dist.marginalBob.p0 * 100).toFixed(0)}% · P({b1}) ={' '}
              {(dist.marginalBob.p1 * 100).toFixed(0)}%
            </div>
          </div>
        </div>

        <p className="text-[length:var(--q-text-caption)] leading-relaxed text-[var(--q-text-secondary)]">
          {dist.correlationNote}{' '}
          <strong className="font-medium text-[var(--q-text-primary)]">
            Correlation is not signaling:
          </strong>{' '}
          no local measurement reveals whether the distant party measured, so entanglement cannot
          send faster-than-light messages.
        </p>
      </div>
    </InstrumentPanel>
  );
}
