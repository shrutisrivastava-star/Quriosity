import {
  ChevronLeft,
  ChevronRight,
  GitCommitHorizontal,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Surface } from '../../../components/ui';
import {
  formatComplexNumber,
  type CircuitEvolutionResult,
  type EvolutionStepFrame,
} from '../quantumMath';
import { BlochSphereView } from './BlochSphereView';

interface GateEvolutionViewProps {
  evolution: CircuitEvolutionResult | null;
  activeStepIndex: number;
  onStepChange: (stepIndex: number) => void;
  onSwitchToProbabilities?: () => void;
  onSwitchToStatevector?: () => void;
}

export function GateEvolutionView({
  evolution,
  activeStepIndex,
  onStepChange,
  onSwitchToProbabilities,
  onSwitchToStatevector,
}: GateEvolutionViewProps) {
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState<number>(1100);

  const steps = evolution?.steps ?? [];
  const safeIdx = Math.max(0, Math.min(activeStepIndex, Math.max(0, steps.length - 1)));
  const currentStep: EvolutionStepFrame | null = steps[safeIdx] ?? null;
  const prevStep: EvolutionStepFrame | null = safeIdx > 0 ? (steps[safeIdx - 1] ?? null) : null;

  useEffect(() => {
    if (!playing || steps.length <= 1) return;
    if (safeIdx >= steps.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      onStepChange(safeIdx + 1);
    }, speedMs);
    return () => window.clearTimeout(timer);
  }, [playing, safeIdx, steps.length, speedMs, onStepChange]);

  if (!evolution) {
    return (
      <Surface tone="raised" padded="standard" className="space-y-2">
        <div className="flex items-center gap-2 font-mono text-xs text-[var(--q-text-tertiary)] uppercase">
          <GitCommitHorizontal aria-hidden="true" className="h-4 w-4 text-[var(--q-sea-green)]" />
          <span>Gate Evolution Unavailable</span>
        </div>
        <p className="m-0 text-sm text-[var(--q-text-secondary)]">
          No canonical circuit snapshot is attached to this run, so gate-by-gate replay cannot be
          reconstructed.
        </p>
      </Surface>
    );
  }

  if (!evolution.supported) {
    return (
      <Alert tone="warning" title="Stepwise gate evolution outside bounds">
        <div className="space-y-2">
          <p className="m-0">{evolution.reason}</p>
          <div className="flex flex-wrap gap-2">
            {onSwitchToProbabilities && (
              <Button variant="secondary" size="compact" onClick={onSwitchToProbabilities}>
                Inspect Probability Distribution
              </Button>
            )}
            {onSwitchToStatevector && (
              <Button variant="secondary" size="compact" onClick={onSwitchToStatevector}>
                Inspect Final Statevector
              </Button>
            )}
          </div>
        </div>
      </Alert>
    );
  }

  if (!currentStep) return null;

  const significantDeltas = currentStep.deltas.filter(
    (d) => Math.abs(d.deltaProb) > 1e-6 || d.afterProb > 1e-6 || d.beforeProb > 1e-6,
  );

  return (
    <div className="space-y-4">
      {evolution.partialDueToMeasurement && evolution.reason && (
        <Alert tone="info" title="Measurement boundary in unitary evolution">
          {evolution.reason}
        </Alert>
      )}

      {/* Evolution Timeline & Playback Bar */}
      <Surface tone="raised" padded="standard" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="m-0 font-display text-[length:var(--q-text-h3)] font-medium text-[var(--q-text-primary)]">
              Gate-by-Gate Quantum State Evolution
            </h2>
            <Badge tone="info">
              Step {safeIdx} / {steps.length - 1}
            </Badge>
            <Badge tone={currentStep.kind === 'measurement_boundary' ? 'warning' : 'neutral'}>
              {currentStep.label}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="ghost"
              size="compact"
              onClick={() => {
                setPlaying(false);
                onStepChange(0);
              }}
              disabled={safeIdx === 0}
              leadingIcon={<RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />}
            >
              Reset
            </Button>
            <Button
              variant="secondary"
              size="compact"
              onClick={() => {
                setPlaying(false);
                onStepChange(Math.max(0, safeIdx - 1));
              }}
              disabled={safeIdx === 0}
              leadingIcon={<ChevronLeft aria-hidden="true" className="h-3.5 w-3.5" />}
            >
              Previous
            </Button>
            <Button
              variant="primary"
              size="compact"
              disabled={steps.length <= 1}
              onClick={() => {
                if (safeIdx >= steps.length - 1) {
                  onStepChange(0);
                  setPlaying(true);
                } else {
                  setPlaying((p) => !p);
                }
              }}
              leadingIcon={
                playing ? (
                  <Pause aria-hidden="true" className="h-3.5 w-3.5" />
                ) : (
                  <Play aria-hidden="true" className="h-3.5 w-3.5" />
                )
              }
            >
              {playing ? 'Pause' : 'Play'}
            </Button>
            <Button
              variant="secondary"
              size="compact"
              onClick={() => {
                setPlaying(false);
                onStepChange(Math.min(steps.length - 1, safeIdx + 1));
              }}
              disabled={safeIdx >= steps.length - 1}
              trailingIcon={<ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />}
            >
              Next
            </Button>
            <label htmlFor="evo-speed-select" className="sr-only">
              Playback speed
            </label>
            <select
              id="evo-speed-select"
              value={String(speedMs)}
              onChange={(e) => setSpeedMs(Number(e.target.value))}
              className="h-[var(--q-control-h-compact)] rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] bg-[var(--q-surface-base)] px-2 font-mono text-xs text-[var(--q-text-primary)]"
            >
              <option value="1800">0.5x</option>
              <option value="1100">1x</option>
              <option value="550">2x</option>
            </select>
          </div>
        </div>

        {/* Seekable operation slider + discrete step pills */}
        <div className="space-y-2">
          <label htmlFor="evo-timeline-range" className="sr-only">
            Seek circuit operation step
          </label>
          <input
            id="evo-timeline-range"
            type="range"
            min={0}
            max={Math.max(0, steps.length - 1)}
            value={safeIdx}
            onChange={(e) => {
              setPlaying(false);
              onStepChange(Number(e.target.value));
            }}
            className="w-full accent-[var(--q-coral)]"
          />
          <div
            className="flex flex-wrap gap-1.5"
            role="list"
            aria-label="Circuit evolution operations"
          >
            {steps.map((st) => {
              const active = st.stepIndex === safeIdx;
              return (
                <button
                  key={st.stepIndex}
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    onStepChange(st.stepIndex);
                  }}
                  aria-current={active ? 'step' : undefined}
                  className={`cursor-pointer rounded-[var(--q-radius-small)] border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                    active
                      ? 'border-[var(--q-coral)] bg-[var(--q-coral)]/15 font-semibold text-[var(--q-text-primary)]'
                      : 'border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] text-[var(--q-text-secondary)] hover:border-[var(--q-border-strong)]'
                  }`}
                >
                  {st.stepIndex}. {st.label}
                </button>
              );
            })}
          </div>
        </div>

        <p className="m-0 text-sm leading-relaxed text-[var(--q-text-secondary)]">
          {currentStep.explanation}
        </p>
      </Surface>

      {/* Before / After State Comparison Table */}
      <Surface tone="raised" padded="standard" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 font-display text-[length:var(--q-text-h4)] font-medium text-[var(--q-text-primary)]">
            {safeIdx === 0
              ? 'Initial Register State Probabilities & Amplitudes'
              : `Before / After State Comparison (Step ${safeIdx - 1} → Step ${safeIdx})`}
          </h3>
          <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
            Σ|α|² = {currentStep.normSquared.toFixed(6)}
          </span>
        </div>

        {safeIdx === 0 ? (
          <div className="overflow-x-auto rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[#030D11]">
            <table className="w-full border-collapse font-mono text-xs">
              <thead>
                <tr className="border-b border-[var(--q-border-subtle)] text-left text-[11px] text-[var(--q-text-tertiary)]">
                  <th className="px-3 py-2">Basis</th>
                  <th className="px-3 py-2">Amplitude α</th>
                  <th className="px-3 py-2 text-right">Exact |α|²</th>
                </tr>
              </thead>
              <tbody>
                {currentStep.amplitudes.slice(0, 16).map((a) => (
                  <tr
                    key={a.basisState}
                    className="border-b border-[var(--q-border-subtle)]/40 last:border-b-0"
                  >
                    <td className="px-3 py-1.5 font-semibold text-[var(--q-text-primary)]">
                      |{a.basisState}⟩
                    </td>
                    <td className="px-3 py-1.5 text-[var(--q-text-secondary)]">
                      {formatComplexNumber(a.real, a.imag)}
                    </td>
                    <td className="px-3 py-1.5 text-right text-[var(--q-sea-green)]">
                      {(a.probability * 100).toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[#030D11]">
            <table className="w-full border-collapse font-mono text-xs">
              <thead>
                <tr className="border-b border-[var(--q-border-subtle)] text-left text-[11px] text-[var(--q-text-tertiary)]">
                  <th className="px-3 py-2">Basis</th>
                  <th className="px-3 py-2">Before α</th>
                  <th className="px-3 py-2">After α</th>
                  <th className="px-3 py-2 text-right">Before P</th>
                  <th className="px-3 py-2 text-right">After P</th>
                  <th className="px-3 py-2 text-right">Δ Probability</th>
                </tr>
              </thead>
              <tbody>
                {(significantDeltas.length > 0 ? significantDeltas : currentStep.deltas)
                  .slice(0, 24)
                  .map((d) => {
                    const deltaPct = d.deltaProb * 100;
                    return (
                      <tr
                        key={d.basisState}
                        className="border-b border-[var(--q-border-subtle)]/40 last:border-b-0"
                      >
                        <td className="px-3 py-1.5 font-semibold text-[var(--q-text-primary)]">
                          |{d.basisState}⟩
                        </td>
                        <td className="px-3 py-1.5 text-[var(--q-text-tertiary)]">
                          {formatComplexNumber(d.beforeAmp.real, d.beforeAmp.imag)}
                        </td>
                        <td className="px-3 py-1.5 text-[var(--q-text-secondary)]">
                          {formatComplexNumber(d.afterAmp.real, d.afterAmp.imag)}
                        </td>
                        <td className="px-3 py-1.5 text-right text-[var(--q-text-tertiary)]">
                          {(d.beforeProb * 100).toFixed(2)}%
                        </td>
                        <td className="px-3 py-1.5 text-right text-[var(--q-sea-green)]">
                          {(d.afterProb * 100).toFixed(2)}%
                        </td>
                        <td
                          className={`px-3 py-1.5 text-right font-semibold ${
                            deltaPct > 0.01
                              ? 'text-[var(--q-sea-green)]'
                              : deltaPct < -0.01
                                ? 'text-[var(--q-coral)]'
                                : 'text-[var(--q-text-tertiary)]'
                          }`}
                        >
                          {deltaPct >= 0 ? `+${deltaPct.toFixed(2)}%` : `${deltaPct.toFixed(2)}%`}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </Surface>

      {/* Step-synchronized Bloch sphere (1q) or Reduced Subsystem comparison (multi-qubit) */}
      <BlochSphereView
        numQubits={evolution.numQubits}
        pureBloch={currentStep.bloch}
        beforeBloch={prevStep?.bloch ?? null}
        reducedQubits={currentStep.reducedQubits}
        unavailableReason={
          evolution.numQubits > 1
            ? `Step ${safeIdx} evolves a ${evolution.numQubits}-qubit register. Pure single-qubit Bloch coordinates apply strictly to 1-qubit registers; inspect per-qubit reduced subsystem purities and the full amplitude delta table above.`
            : null
        }
        onSwitchToProbabilities={onSwitchToProbabilities}
        onSwitchToStatevector={onSwitchToStatevector}
      />
    </div>
  );
}
