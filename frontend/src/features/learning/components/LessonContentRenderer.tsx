import { AlertTriangle, ArrowRight, BookOpen, CheckCircle2, Info, Lightbulb } from 'lucide-react';
import { Surface, TextLink } from '../../../components/ui';
import type { FurtherReadingItem, LessonContentBlock } from '../../../lib/learning/types';
import { EntanglementCorrelationDemo } from './demos/EntanglementCorrelationDemo';
import { SingleQubitGateExplorerDemo } from './demos/SingleQubitGateExplorerDemo';
import { SuperpositionMeasurementDemo } from './demos/SuperpositionMeasurementDemo';
import { LessonDiagram } from './LessonDiagram';
import { MathFormula, MathText } from './MathText';

const CALLOUT_STYLES = {
  info: {
    border: 'border-[var(--q-status-info-border)]',
    bg: 'bg-[var(--q-status-info-bg)]',
    label: 'text-[var(--q-status-info)]',
    tag: 'Note',
    Icon: Info,
  },
  tip: {
    border: 'border-[var(--q-status-success-border)]',
    bg: 'bg-[var(--q-status-success-bg)]',
    label: 'text-[var(--q-status-success)]',
    tag: 'Practical Tip',
    Icon: Lightbulb,
  },
  warning: {
    border: 'border-[var(--q-status-warning-border)]',
    bg: 'bg-[var(--q-status-warning-bg)]',
    label: 'text-[var(--q-status-warning)]',
    tag: 'Important Boundary',
    Icon: AlertTriangle,
  },
  misconception: {
    border: 'border-[var(--q-coral)]/45',
    bg: 'bg-[var(--q-coral)]/8',
    label: 'text-[var(--q-coral)]',
    tag: 'Common Misconception',
    Icon: AlertTriangle,
  },
} as const;

export function LessonSourcesList({ items }: { items: FurtherReadingItem[] }) {
  if (items.length === 0) {
    return null;
  }
  return (
    <section
      aria-label="References and further reading"
      className="mt-8 border-t border-[var(--q-border-subtle)] pt-6"
    >
      <div className="mb-3 flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] text-[var(--q-text-tertiary)] uppercase">
        <BookOpen aria-hidden="true" className="h-3.5 w-3.5 text-[var(--q-sea-green)]" />
        <span>Sources &amp; Further Reading</span>
      </div>
      <ul className="m-0 space-y-2.5 p-0 list-none">
        {items.map((item, idx) => (
          <li
            key={`${item.title}-${idx}`}
            className="text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]"
          >
            {item.url ? (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[var(--q-text-primary)] underline decoration-[var(--q-rule-strong)] underline-offset-4 hover:decoration-[var(--q-coral)]"
              >
                {item.title}
              </a>
            ) : (
              <span className="font-medium text-[var(--q-text-primary)]">{item.title}</span>
            )}{' '}
            — {item.author} ({item.source})
            {item.note && (
              <span className="block text-[length:var(--q-text-caption)] text-[var(--q-text-tertiary)]">
                {item.note}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function LessonContentRenderer({ blocks }: { blocks: LessonContentBlock[] }) {
  return (
    <div className="space-y-5">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading':
            return block.level === 2 ? (
              <h2
                key={idx}
                className="mt-9 mb-2 scroll-mt-24 border-b border-[var(--q-border-subtle)] pb-2 font-display text-[length:var(--q-text-h2)] leading-[1.2] font-medium text-[var(--q-text-primary)]"
              >
                <MathText text={block.text} />
              </h2>
            ) : (
              <h3
                key={idx}
                className="mt-6 mb-1 scroll-mt-24 font-display text-[length:var(--q-text-h3)] leading-[1.3] font-medium text-[var(--q-text-primary)]"
              >
                <MathText text={block.text} />
              </h3>
            );

          case 'paragraph':
            return (
              <p
                key={idx}
                className="text-[length:var(--q-text-body)] leading-[1.72] text-[var(--q-text-secondary)]"
              >
                <MathText text={block.text} />
              </p>
            );

          case 'math':
            return (
              <figure
                key={idx}
                className="my-5 rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] px-4 py-4 sm:px-6"
              >
                {block.label && (
                  <div className="mb-1.5 font-mono text-[11px] tracking-[0.1em] text-[var(--q-sea-green)] uppercase">
                    {block.label}
                  </div>
                )}
                <MathFormula latex={block.latex} display label={block.label ?? block.latex} />
                {block.caption && (
                  <figcaption className="mt-2 border-t border-[var(--q-border-subtle)] pt-2 text-[length:var(--q-text-caption)] leading-relaxed text-[var(--q-text-tertiary)]">
                    <MathText text={block.caption} />
                  </figcaption>
                )}
              </figure>
            );

          case 'definition':
            return (
              <Surface
                key={idx}
                tone="soft"
                padded="standard"
                className="my-5 border-l-2 border-l-[var(--q-sea-green)]"
              >
                <div className="mb-1 font-mono text-[11px] tracking-[0.12em] text-[var(--q-sea-green)] uppercase">
                  Definition
                </div>
                <div className="font-display text-[length:var(--q-text-h3)] font-medium text-[var(--q-text-primary)]">
                  {block.term}
                </div>
                <p className="mt-2 text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
                  <MathText text={block.text} />
                </p>
                {block.latex && (
                  <div className="mt-3 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-bg-page)] px-4 py-2">
                    <MathFormula latex={block.latex} display label={block.term} />
                  </div>
                )}
              </Surface>
            );

          case 'callout': {
            const style = CALLOUT_STYLES[block.tone];
            const Icon = style.Icon;
            return (
              <aside
                key={idx}
                aria-label={block.title}
                className={`my-5 rounded-[var(--q-radius-panel)] border p-4 sm:p-5 ${style.border} ${style.bg}`}
              >
                <div
                  className={`flex items-center gap-2 font-mono text-[11px] tracking-[0.1em] uppercase ${style.label}`}
                >
                  <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span>{style.tag}</span>
                </div>
                <div className="mt-1.5 font-display text-[length:var(--q-text-h4)] font-medium text-[var(--q-text-primary)]">
                  {block.title}
                </div>
                <p className="mt-1.5 text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
                  <MathText text={block.text} />
                </p>
                {block.latex && (
                  <div className="mt-2.5 overflow-x-auto rounded-[var(--q-radius-small)] bg-[var(--q-bg-page)]/70 px-3 py-2">
                    <MathFormula latex={block.latex} display />
                  </div>
                )}
              </aside>
            );
          }

          case 'worked_example':
            return (
              <section
                key={idx}
                aria-label={`Worked example: ${block.title}`}
                className="my-6 overflow-hidden rounded-[var(--q-radius-panel)] border border-[var(--q-border-strong)] bg-[var(--q-surface-raised)]"
              >
                <div className="border-b border-[var(--q-border-subtle)] bg-[var(--q-surface-interactive)] px-4 py-2.5 sm:px-5">
                  <div className="font-mono text-[11px] tracking-[0.12em] text-[var(--q-coral)] uppercase">
                    Worked Example
                  </div>
                  <h3 className="m-0 mt-0.5 font-display text-[length:var(--q-text-h4)] font-medium text-[var(--q-text-primary)]">
                    {block.title}
                  </h3>
                </div>
                <div className="space-y-4 p-4 sm:p-5">
                  <p className="text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-primary)]">
                    <MathText text={block.problem} />
                  </p>
                  <ol className="m-0 space-y-3 pl-5">
                    {block.steps.map((step, sIdx) => (
                      <li
                        key={sIdx}
                        className="text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]"
                      >
                        <MathText text={step.explanation} />
                        {step.latex && (
                          <div className="mt-2 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-bg-page)] px-3 py-2">
                            <MathFormula latex={step.latex} display />
                          </div>
                        )}
                      </li>
                    ))}
                  </ol>
                  <div className="border-t border-[var(--q-border-subtle)] pt-3 text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-primary)]">
                    <span className="font-mono text-[11px] tracking-[0.08em] text-[var(--q-sea-green)] uppercase mr-2">
                      Result
                    </span>
                    <MathText text={block.conclusion} />
                  </div>
                </div>
              </section>
            );

          case 'list': {
            const ListTag = block.style === 'ordered' ? 'ol' : 'ul';
            return (
              <ListTag
                key={idx}
                className={`my-4 space-y-2 pl-6 text-[length:var(--q-text-body)] leading-[1.68] text-[var(--q-text-secondary)] ${
                  block.style === 'ordered' ? 'list-decimal' : 'list-disc'
                }`}
              >
                {block.items.map((item, iIdx) => (
                  <li key={iIdx}>
                    <MathText text={item} />
                  </li>
                ))}
              </ListTag>
            );
          }

          case 'diagram':
            return (
              <LessonDiagram
                key={idx}
                diagramId={block.diagram_id}
                caption={block.caption}
                altText={block.alt_text}
              />
            );

          case 'interactive_demo': {
            const studioExample =
              block.demo_id === 'superposition-measurement'
                ? 'hadamard'
                : block.demo_id === 'single-qubit-gate-explorer'
                  ? 'rotation'
                  : block.demo_id === 'entanglement-correlation'
                    ? 'bell-state'
                    : null;

            const demoNode =
              block.demo_id === 'superposition-measurement' ? (
                <SuperpositionMeasurementDemo title={block.title} description={block.description} />
              ) : block.demo_id === 'single-qubit-gate-explorer' ? (
                <SingleQubitGateExplorerDemo title={block.title} description={block.description} />
              ) : block.demo_id === 'entanglement-correlation' ? (
                <EntanglementCorrelationDemo title={block.title} description={block.description} />
              ) : null;

            if (!demoNode) return null;
            return (
              <div key={idx} className="space-y-2">
                {demoNode}
                {studioExample && (
                  <div className="flex justify-end">
                    <TextLink to={`/studio?example=${studioExample}`} className="font-mono text-xs">
                      Open compatible circuit in Circuit Studio
                      <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                    </TextLink>
                  </div>
                )}
              </div>
            );
          }

          case 'summary':
            return (
              <Surface
                key={idx}
                tone="raised"
                padded="standard"
                className="my-7 border-t-2 border-t-[var(--q-coral)]"
              >
                <div className="mb-3 flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] text-[var(--q-coral)] uppercase">
                  <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>{block.title}</span>
                </div>
                <ul className="m-0 space-y-2 pl-5 list-disc text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
                  {block.points.map((point, pIdx) => (
                    <li key={pIdx}>
                      <MathText text={point} />
                    </li>
                  ))}
                </ul>
              </Surface>
            );

          case 'further_reading':
            return <LessonSourcesList key={idx} items={block.items} />;

          default:
            return null;
        }
      })}
    </div>
  );
}
