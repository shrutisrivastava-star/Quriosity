import { useMemo, useState } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import { Button, InstrumentPanel } from '../../../../components/ui';
import {
  blochCoordsFromState,
  formatComplex,
  sampleShots,
  stateFromBlochAngles,
  xBasisProbabilities,
  zBasisProbabilities,
} from '../../quantumDemoMath';
import { MathFormula } from '../MathText';

export interface SuperpositionMeasurementDemoProps {
  title: string;
  description: string;
}

const PRESETS = [
  { id: 'zero', label: '|0⟩', thetaDeg: 0, phiDeg: 0 },
  { id: 'one', label: '|1⟩', thetaDeg: 180, phiDeg: 0 },
  { id: 'plus', label: '|+⟩', thetaDeg: 90, phiDeg: 0 },
  { id: 'minus', label: '|−⟩', thetaDeg: 90, phiDeg: 180 },
  { id: 'plus_i', label: '|+i⟩', thetaDeg: 90, phiDeg: 90 },
] as const;

export function SuperpositionMeasurementDemo({
  title,
  description,
}: SuperpositionMeasurementDemoProps) {
  const [thetaDeg, setThetaDeg] = useState(90);
  const [phiDeg, setPhiDeg] = useState(0);
  const [sampleResult, setSampleResult] = useState<{
    shots: number;
    count0: number;
    count1: number;
  } | null>(null);

  const thetaRad = (thetaDeg * Math.PI) / 180;
  const phiRad = (phiDeg * Math.PI) / 180;

  const { state, zProbs, xProbs, bloch } = useMemo(() => {
    const s = stateFromBlochAngles(thetaRad, phiRad);
    return {
      state: s,
      zProbs: zBasisProbabilities(s),
      xProbs: xBasisProbabilities(s),
      bloch: blochCoordsFromState(s),
    };
  }, [thetaRad, phiRad]);

  function handleReset() {
    setThetaDeg(90);
    setPhiDeg(0);
    setSampleResult(null);
  }

  function handleSample() {
    const shots = 200;
    const { count0, count1 } = sampleShots(zProbs.p0, shots);
    setSampleResult({ shots, count0, count1 });
  }

  return (
    <InstrumentPanel
      title={title}
      meta="ILLUSTRATIVE DEMO · NORMALIZED STATE"
      actions={
        <Button
          variant="ghost"
          size="compact"
          leadingIcon={<RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />}
          onClick={handleReset}
        >
          Reset
        </Button>
      }
      className="my-6"
    >
      <div className="space-y-5">
        <p className="text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
          {description}
        </p>

        {/* Presets */}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Preset single-qubit states">
          {PRESETS.map((preset) => {
            const active = thetaDeg === preset.thetaDeg && phiDeg === preset.phiDeg;
            return (
              <Button
                key={preset.id}
                variant={active ? 'primary' : 'secondary'}
                size="compact"
                aria-pressed={active}
                onClick={() => {
                  setThetaDeg(preset.thetaDeg);
                  setPhiDeg(preset.phiDeg);
                  setSampleResult(null);
                }}
              >
                {preset.label}
              </Button>
            );
          })}
        </div>

        {/* Sliders */}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="flex items-center justify-between font-mono text-xs text-[var(--q-text-secondary)]">
              <span>Polar angle θ</span>
              <span className="text-[var(--q-text-primary)]">{thetaDeg}°</span>
            </span>
            <input
              type="range"
              min={0}
              max={180}
              step={5}
              value={thetaDeg}
              onChange={(e) => {
                setThetaDeg(Number(e.target.value));
                setSampleResult(null);
              }}
              aria-label="Polar angle theta in degrees"
              className="w-full accent-[var(--q-coral)]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="flex items-center justify-between font-mono text-xs text-[var(--q-text-secondary)]">
              <span>Relative phase φ</span>
              <span className="text-[var(--q-text-primary)]">{phiDeg}°</span>
            </span>
            <input
              type="range"
              min={0}
              max={360}
              step={15}
              value={phiDeg}
              onChange={(e) => {
                setPhiDeg(Number(e.target.value));
                setSampleResult(null);
              }}
              aria-label="Relative phase phi in degrees"
              className="w-full accent-[var(--q-sea-green)]"
            />
          </label>
        </div>

        {/* State readout */}
        <div className="rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-bg-page)] px-4 py-3">
          <div className="font-mono text-[11px] tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase">
            Normalized state |ψ⟩ (|α|² + |β|² = {(zProbs.p0 + zProbs.p1).toFixed(4)})
          </div>
          <MathFormula
            latex={`|\\psi\\rangle = (${formatComplex(state.alpha)})|0\\rangle + (${formatComplex(state.beta)})|1\\rangle`}
            display
            label="Normalized qubit state vector"
          />
          <div className="font-mono text-xs text-[var(--q-text-tertiary)]">
            Bloch coordinates: ({bloch.x.toFixed(2)}, {bloch.y.toFixed(2)}, {bloch.z.toFixed(2)})
          </div>
        </div>

        {/* Exact Z vs X probabilities */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2.5">
            <div className="font-mono text-[11px] tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase">
              Exact Z-Basis Probabilities
            </div>
            {[
              { label: 'P(0)', value: zProbs.p0, color: 'var(--q-coral)' },
              { label: 'P(1)', value: zProbs.p1, color: 'var(--q-sea-green)' },
            ].map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between font-mono text-xs">
                  <span className="text-[var(--q-text-secondary)]">{item.label}</span>
                  <span className="text-[var(--q-text-primary)]">
                    {(item.value * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--q-surface-interactive)]">
                  <div
                    className="h-full transition-[width] duration-150 motion-reduce:transition-none"
                    style={{ width: `${item.value * 100}%`, backgroundColor: item.color }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2.5">
            <div className="font-mono text-[11px] tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase">
              Exact X-Basis (After H)
            </div>
            {[
              { label: 'P(+)', value: xProbs.p0, color: 'var(--q-cream)' },
              { label: 'P(−)', value: xProbs.p1, color: 'var(--q-muted)' },
            ].map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between font-mono text-xs">
                  <span className="text-[var(--q-text-secondary)]">{item.label}</span>
                  <span className="text-[var(--q-text-primary)]">
                    {(item.value * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--q-surface-interactive)]">
                  <div
                    className="h-full transition-[width] duration-150 motion-reduce:transition-none"
                    style={{ width: `${item.value * 100}%`, backgroundColor: item.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Illustrative finite-shot sampler */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--q-border-subtle)] pt-3">
          <div className="text-xs text-[var(--q-text-secondary)]">
            {sampleResult ? (
              <span className="font-mono">
                Illustrative Z-basis sample ({sampleResult.shots} shots): 0 → {sampleResult.count0}{' '}
                ({((sampleResult.count0 / sampleResult.shots) * 100).toFixed(1)}%), 1 →{' '}
                {sampleResult.count1} (
                {((sampleResult.count1 / sampleResult.shots) * 100).toFixed(1)}%)
              </span>
            ) : (
              'Compare exact Born-rule probabilities with a finite-shot Z-basis sample.'
            )}
          </div>
          <Button
            variant="secondary"
            size="compact"
            leadingIcon={<Sparkles aria-hidden="true" className="h-3.5 w-3.5" />}
            onClick={handleSample}
          >
            Sample 200 shots
          </Button>
        </div>
      </div>
    </InstrumentPanel>
  );
}
