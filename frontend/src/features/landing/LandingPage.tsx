import { useRef, useState } from 'react';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Container, Inline, Stack } from '../../components/layout';
import { Button, EyebrowLabel, TechnicalLabel } from '../../components/ui';
import { cn } from '../../lib/cn';
import { scrollToElement } from '../../lib/motion';
import { AcademyLabSection } from './AcademyLabSection';
import { BlochSphereDiagram } from './BlochSphereDiagram';
import { getPresetState, PRESET_STATES, type PresetStateId } from './blochMath';
import { LearningWorkflowSection } from './LearningWorkflowSection';

function formatCoord(value: number): string {
  return value === 0 ? '0' : String(value);
}

export function LandingPage() {
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState<PresetStateId>('plus');
  const introRef = useRef<HTMLElement | null>(null);
  const firstPresetRef = useRef<HTMLButtonElement | null>(null);

  const activeState = getPresetState(selectedId);

  const handleStartExploring = () => {
    scrollToElement(introRef.current, { block: 'center' });
    firstPresetRef.current?.focus({ preventScroll: true });
  };

  return (
    <div>
      {/* Asymmetric Observatory Hero + Open Interactive Single-Qubit Stage */}
      <section
        aria-labelledby="hero-headline"
        className="relative overflow-hidden py-8 sm:py-12 lg:py-16"
        style={{
          paddingInline: 'var(--q-gutter)',
          backgroundImage:
            'radial-gradient(ellipse 760px 520px at 76% 38%, rgba(146, 180, 175, 0.09), transparent 72%)',
        }}
      >
        <Container width="content">
          <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.02fr] lg:gap-12">
            {/* Editorial left composition: identity, value, clear action */}
            <div className="min-w-0 max-w-[56ch]">
              <Stack gap={5}>
                <EyebrowLabel accent>Explore. Experiment. Understand.</EyebrowLabel>

                <h1
                  id="hero-headline"
                  className="font-display text-[length:var(--q-text-display-xl)] leading-[1.02] font-medium tracking-[-0.03em] text-[var(--q-text-primary)]"
                >
                  Explore the quantum world.
                </h1>

                <p className="max-w-[46ch] font-sans text-[length:var(--q-text-intro)] leading-relaxed text-[var(--q-text-secondary)]">
                  Build intuition through interactive lessons, quantum circuits, and visual
                  experiments.
                </p>

                <Inline gap={3} className="pt-1">
                  <Button
                    variant="primary"
                    onClick={handleStartExploring}
                    trailingIcon={<ArrowDown aria-hidden="true" className="h-4 w-4" />}
                  >
                    Start exploring
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => navigate('/studio')}
                    trailingIcon={<ArrowRight aria-hidden="true" className="h-4 w-4" />}
                  >
                    Explore the lab
                  </Button>
                </Inline>

                <p className="max-w-[44ch] pt-1 font-sans text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-tertiary)]">
                  Switch between basis and superposition states alongside this sphere to see how
                  geometry drives measurement probability.
                </p>
              </Stack>
            </div>

            {/* Open Observatory Stage: prominent Bloch geometry + compact supporting controls */}
            <aside
              id="interactive-intro"
              ref={introRef}
              aria-labelledby="bloch-intro-heading"
              className="min-w-0"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-1">
                <TechnicalLabel id="bloch-intro-heading">Single-qubit Bloch sphere</TechnicalLabel>
                <span className="font-mono text-xs text-[var(--q-coral)] sm:text-sm">
                  |ψ⟩ = {activeState.diracFormula}
                </span>
              </div>

              <div className="py-1 sm:py-2">
                <BlochSphereDiagram targetState={activeState} />
              </div>

              {/* Compact controls & learner-first explanation anchored cleanly below the sphere */}
              <div className="mt-2 border-t border-[var(--q-border-subtle)] pt-4">
                <div>
                  <p
                    id="state-preset-label"
                    className="mb-2 font-mono text-[11px] tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase"
                  >
                    Select quantum state
                  </p>
                  <div
                    role="group"
                    aria-labelledby="state-preset-label"
                    className="grid grid-cols-4 gap-2"
                  >
                    {PRESET_STATES.map((preset, idx) => {
                      const isSelected = preset.id === selectedId;
                      return (
                        <button
                          key={preset.id}
                          ref={idx === 0 ? firstPresetRef : undefined}
                          type="button"
                          aria-pressed={isSelected}
                          aria-label={`Select state ${preset.ketLabel}, ${preset.name}`}
                          onClick={() => setSelectedId(preset.id)}
                          className={cn(
                            'min-h-[42px] cursor-pointer rounded-[var(--q-radius-small)] border font-mono text-sm font-medium transition-colors duration-[var(--q-duration-hover)]',
                            isSelected
                              ? 'border-[var(--q-coral)] bg-[var(--q-action-primary-bg)] text-[var(--q-action-primary-fg)]'
                              : 'border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] text-[var(--q-text-primary)] hover:border-[var(--q-coral)] hover:text-[var(--q-coral)]',
                          )}
                        >
                          {preset.ketLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live probabilities + concise intuition */}
                <div aria-live="polite" className="mt-4 space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[11px] text-[var(--q-text-tertiary)] uppercase">
                      <span>Theoretical probabilities</span>
                      <span>Exact single-qubit math</span>
                    </div>

                    <div className="grid gap-1.5 sm:grid-cols-2 sm:gap-4">
                      <div className="flex items-center gap-2.5">
                        <span className="w-8 font-mono text-xs text-[var(--q-text-primary)]">
                          P(0)
                        </span>
                        <div className="h-2 flex-1 overflow-hidden rounded-[2px] bg-[var(--q-surface-raised)]">
                          <div
                            className="h-full bg-[var(--q-sea-green)] transition-[width] duration-[var(--q-duration-control)]"
                            style={{ width: `${activeState.probabilities.p0 * 100}%` }}
                          />
                        </div>
                        <span className="w-10 text-right font-mono text-xs text-[var(--q-text-primary)]">
                          {activeState.probabilities.p0.toFixed(2)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span className="w-8 font-mono text-xs text-[var(--q-text-primary)]">
                          P(1)
                        </span>
                        <div className="h-2 flex-1 overflow-hidden rounded-[2px] bg-[var(--q-surface-raised)]">
                          <div
                            className="h-full bg-[var(--q-coral)] transition-[width] duration-[var(--q-duration-control)]"
                            style={{ width: `${activeState.probabilities.p1 * 100}%` }}
                          />
                        </div>
                        <span className="w-10 text-right font-mono text-xs text-[var(--q-text-primary)]">
                          {activeState.probabilities.p1.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <p className="font-sans text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
                    {activeState.explanation}
                  </p>

                  {/* Secondary mathematical parameters tucked cleanly below the primary story */}
                  <div className="border-t border-[var(--q-border-subtle)]/70 pt-3">
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="block font-mono text-[10.5px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
                          Bloch vector (x, y, z)
                        </span>
                        <span className="mt-0.5 block font-mono text-[var(--q-text-primary)]">
                          ({formatCoord(activeState.blochVector.x)},{' '}
                          {formatCoord(activeState.blochVector.y)},{' '}
                          {formatCoord(activeState.blochVector.z)})
                        </span>
                      </div>
                      <div>
                        <span className="block font-mono text-[10.5px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
                          Angles
                        </span>
                        <span className="mt-0.5 block font-mono text-[var(--q-sea-green)]">
                          {activeState.phaseSummary}
                        </span>
                      </div>
                    </div>

                    <details className="mt-2.5 group">
                      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 font-mono text-[11px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase hover:text-[var(--q-sea-green)]">
                        <span>Technical model details</span>
                      </summary>
                      <dl className="mt-2.5 grid gap-3 border-t border-[var(--q-border-subtle)]/60 pt-2.5 sm:grid-cols-3">
                        <div>
                          <dt className="font-mono text-[10.5px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
                            State model
                          </dt>
                          <dd className="mt-0.5 font-mono text-xs text-[var(--q-text-primary)]">
                            Pure qubit |ψ⟩ ∈ ℂ²
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono text-[10.5px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
                            Calculation
                          </dt>
                          <dd className="mt-0.5 font-mono text-xs text-[var(--q-sea-green)]">
                            Exact analytical theory
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono text-[10.5px] tracking-[0.06em] text-[var(--q-text-tertiary)] uppercase">
                            Visual basis
                          </dt>
                          <dd className="mt-0.5 font-mono text-xs text-[var(--q-text-secondary)]">
                            Computational Z-basis
                          </dd>
                        </div>
                      </dl>
                    </details>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </Container>
      </section>

      <LearningWorkflowSection />

      <AcademyLabSection />
    </div>
  );
}
