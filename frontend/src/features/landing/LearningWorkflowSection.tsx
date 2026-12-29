import { Container, Section, Stack } from '../../components/layout';
import { SectionHeading } from '../../components/ui';
import { cn } from '../../lib/cn';

interface WorkflowStage {
  step: string;
  title: string;
  description: string;
  availability: 'live' | 'planned';
}

const WORKFLOW_STAGES: readonly WorkflowStage[] = [
  {
    step: '01',
    title: 'Learn',
    description:
      'Study structured quantum concepts with clear notation and conceptual demonstrations.',
    availability: 'live',
  },
  {
    step: '02',
    title: 'Build',
    description:
      'Construct quantum circuits visually with Canonical IR v1, validation, and Qiskit codegen.',
    availability: 'live',
  },
  {
    step: '03',
    title: 'Predict',
    description:
      'Commit to an expected state or measurement probability before running an experiment.',
    availability: 'planned',
  },
  {
    step: '04',
    title: 'Execute',
    description:
      'Dispatch circuits to an isolated Qiskit Aer worker when simulation execution is enabled.',
    availability: 'planned',
  },
  {
    step: '05',
    title: 'Visualize',
    description:
      'Inspect theoretical statevectors, Bloch vectors, and probability distributions cleanly.',
    availability: 'live',
  },
  {
    step: '06',
    title: 'Understand',
    description:
      'Connect circuit structure and validation findings back to the underlying mathematics.',
    availability: 'planned',
  },
  {
    step: '07',
    title: 'Save',
    description:
      'Return to saved circuits, code experiments, and lesson completion in My Workspace.',
    availability: 'planned',
  },
];

export function LearningWorkflowSection() {
  return (
    <Section
      id="workflow"
      aria-labelledby="workflow-heading"
      className="border-t border-[var(--q-border-subtle)]"
    >
      <div style={{ paddingInline: 'var(--q-gutter)' }}>
        <Container width="content">
          <Stack gap={7}>
            <SectionHeading
              id="workflow-heading"
              eyebrow="Core Learning Cycle"
              title="One continuous loop from concept to verification"
              description="Quriosity guides learners through seven connected steps—from building physical intuition to verifying real circuit behavior. Explore single-qubit quantum states live above while the remaining modules are prepared."
            />

            <div className="relative pt-1">
              {/* Continuous horizontal observatory rail spanning all seven desktop nodes */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[5px] right-0 left-0 hidden h-px bg-[var(--q-border-subtle)] lg:block"
              />

              <ol className="m-0 grid list-none gap-y-6 p-0 sm:grid-cols-2 sm:gap-x-6 lg:grid-cols-7 lg:gap-x-5">
                {WORKFLOW_STAGES.map((stage) => {
                  const isLive = stage.availability === 'live';
                  return (
                    <li
                      key={stage.step}
                      className={cn(
                        'relative flex flex-col justify-between border-l pl-4 lg:border-l-0 lg:pt-6 lg:pl-0',
                        isLive ? 'border-[var(--q-coral)]' : 'border-[var(--q-border-subtle)]',
                      )}
                    >
                      {/* Scientific node marker anchored directly on the rail */}
                      <span
                        aria-hidden="true"
                        className={cn(
                          'absolute -left-[5px] top-1.5 flex h-[9px] w-[9px] items-center justify-center rounded-full lg:top-[1px] lg:left-0',
                          isLive
                            ? 'bg-[var(--q-coral)] ring-4 ring-[var(--q-coral)]/20'
                            : 'border border-[var(--q-sea-green)] bg-[var(--q-bg-page)]',
                        )}
                      />

                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'font-mono text-xs tracking-[0.14em]',
                              isLive ? 'text-[var(--q-coral)]' : 'text-[var(--q-sea-green)]',
                            )}
                          >
                            {stage.step}
                          </span>
                          {isLive && (
                            <span className="font-mono text-[10px] tracking-[0.08em] text-[var(--q-coral)] uppercase">
                              Live
                            </span>
                          )}
                        </div>

                        <h3 className="mt-2 font-display text-[length:var(--q-text-h3)] font-medium text-[var(--q-text-primary)]">
                          {stage.title}
                        </h3>

                        <p className="mt-2 font-sans text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
                          {stage.description}
                        </p>
                      </div>

                      <p
                        className={cn(
                          'mt-4 font-mono text-[10.5px] tracking-[0.06em] uppercase',
                          isLive ? 'text-[var(--q-coral)]' : 'text-[var(--q-text-tertiary)]',
                        )}
                      >
                        {stage.step === '01' || stage.step === '02'
                          ? 'Available now'
                          : isLive
                            ? 'Interactive preview active'
                            : 'Coming soon'}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </div>
          </Stack>
        </Container>
      </div>
    </Section>
  );
}
