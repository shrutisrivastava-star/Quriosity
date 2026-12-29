import { ArrowRight } from 'lucide-react';
import { Container, Divider, Inline, Section, Stack } from '../../components/layout';
import { EyebrowLabel, InstrumentPanel, TextLink } from '../../components/ui';

export function AcademyLabSection() {
  return (
    <Section
      id="environments"
      aria-labelledby="environments-heading"
      className="border-t border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)]/40"
    >
      <div style={{ paddingInline: 'var(--q-gutter)' }}>
        <Container width="content">
          <div className="grid gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
            {/* Editorial Learning Academy composition (no card box) */}
            <article aria-labelledby="academy-title" className="max-w-[56ch]">
              <Stack gap={5}>
                <EyebrowLabel accent>01 · Editorial Context</EyebrowLabel>
                <h2
                  id="academy-title"
                  className="font-display text-[length:var(--q-text-h1)] leading-[1.12] font-medium text-[var(--q-text-primary)]"
                >
                  Learning Academy
                </h2>
                <p className="font-sans text-[length:var(--q-text-intro)] leading-relaxed text-[var(--q-text-secondary)]">
                  Structured beginner, intermediate, and advanced quantum topics designed for calm,
                  focused reading alongside worked mathematical derivations and concept previews.
                </p>

                <Divider />

                <dl className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <dt className="font-mono text-[11px] tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase">
                      Foundations
                    </dt>
                    <dd className="mt-1 font-sans text-[length:var(--q-text-body-sm)] text-[var(--q-text-primary)]">
                      Qubits, Dirac notation, superposition
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase">
                      Algorithms
                    </dt>
                    <dd className="mt-1 font-sans text-[length:var(--q-text-body-sm)] text-[var(--q-text-primary)]">
                      Entanglement, Deutsch–Jozsa, Grover
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase">
                      Availability
                    </dt>
                    <dd className="mt-1 font-mono text-xs text-[var(--q-sea-green)]">
                      Open now · 3 courses
                    </dd>
                  </div>
                </dl>

                <Inline gap={5}>
                  <TextLink to="/learn">
                    View Learning Academy
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </TextLink>
                  <TextLink to="/#interactive-intro" subtle>
                    Explore single-qubit states
                  </TextLink>
                </Inline>
              </Stack>
            </article>

            {/* Technical Quantum Laboratory panel (distinct instrument composition) */}
            <InstrumentPanel
              title="Quantum Laboratory"
              meta="STUDIO LIVE"
              actions={
                <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
                  Canonical IR v1.0
                </span>
              }
            >
              <Stack gap={4}>
                <h2
                  id="environments-heading"
                  className="font-display text-[length:var(--q-text-h2)] font-medium text-[var(--q-text-primary)]"
                >
                  Build, validate, and inspect
                </h2>
                <p className="font-sans text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
                  The laboratory brings together visual circuit editing, supported Python/Qiskit
                  programming, and deterministic result visualization behind one shared circuit
                  representation.
                </p>

                <div className="divide-y divide-[var(--q-border-subtle)] border-y border-[var(--q-border-subtle)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="font-mono text-xs text-[var(--q-text-primary)]">
                      Circuit Studio · Active
                    </span>
                    <TextLink to="/studio" className="font-mono text-xs">
                      Open Studio →
                    </TextLink>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="font-mono text-xs text-[var(--q-text-primary)]">Code Lab</span>
                    <TextLink to="/code-lab" subtle className="font-mono text-xs">
                      /code-lab →
                    </TextLink>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="font-mono text-xs text-[var(--q-text-primary)]">
                      Visualization Lab
                    </span>
                    <TextLink to="/visualize" subtle className="font-mono text-xs">
                      /visualize →
                    </TextLink>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="font-mono text-xs text-[var(--q-text-primary)]">
                      AI Quantum Mentor
                    </span>
                    <TextLink to="/mentor" subtle className="font-mono text-xs">
                      /mentor →
                    </TextLink>
                  </div>
                </div>

                <p className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
                  Explore the interactive single-qubit demonstration while additional laboratory
                  tools are being prepared.
                </p>
              </Stack>
            </InstrumentPanel>
          </div>
        </Container>
      </div>
    </Section>
  );
}
