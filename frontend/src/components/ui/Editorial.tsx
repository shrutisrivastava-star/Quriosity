import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface EyebrowLabelProps {
  children: ReactNode;
  accent?: boolean;
  className?: string;
}

export function EyebrowLabel({ children, accent = false, className }: EyebrowLabelProps) {
  return (
    <p
      className={cn(
        'font-mono text-[length:var(--q-text-eyebrow)] tracking-[0.16em] uppercase',
        accent ? 'text-[var(--q-coral)]' : 'text-[var(--q-text-tertiary)]',
        className,
      )}
    >
      {children}
    </p>
  );
}

export interface TechnicalLabelProps {
  children: ReactNode;
  id?: string;
  muted?: boolean;
  className?: string;
}

export function TechnicalLabel({ children, id, muted = false, className }: TechnicalLabelProps) {
  return (
    <span
      id={id}
      className={cn(
        'font-mono text-[length:var(--q-text-tech)] tracking-[0.06em] uppercase',
        muted ? 'text-[var(--q-text-tertiary)]' : 'text-[var(--q-sea-green)]',
        className,
      )}
    >
      {children}
    </span>
  );
}

export interface PageHeadingProps {
  eyebrow?: string;
  title: string;
  lead?: string;
  actions?: ReactNode;
  id?: string;
  className?: string;
}

export function PageHeading({ eyebrow, title, lead, actions, id, className }: PageHeadingProps) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-6', className)}>
      <div className="min-w-0 max-w-[66ch]">
        {eyebrow && <EyebrowLabel accent>{eyebrow}</EyebrowLabel>}
        <h1
          id={id}
          className={cn(
            'font-display text-[length:var(--q-text-display)] leading-[1.06] font-medium text-[var(--q-text-primary)]',
            eyebrow && 'mt-3',
          )}
        >
          {title}
        </h1>
        {lead && (
          <p className="mt-4 text-[length:var(--q-text-intro)] leading-relaxed text-[var(--q-text-secondary)]">
            {lead}
          </p>
        )}
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </div>
  );
}

export interface SectionHeadingProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  id?: string;
  className?: string;
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  actions,
  id,
  className,
}: SectionHeadingProps) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0 max-w-[62ch]">
        {eyebrow && <EyebrowLabel>{eyebrow}</EyebrowLabel>}
        <h2
          id={id}
          className={cn(
            'font-display text-[length:var(--q-text-h2)] leading-[1.15] font-medium text-[var(--q-text-primary)]',
            eyebrow && 'mt-2',
          )}
        >
          {title}
        </h2>
        {description && (
          <p className="mt-2 text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </div>
  );
}

export interface SurfaceProps extends HTMLAttributes<HTMLDivElement> {
  tone?: 'raised' | 'soft' | 'plain';
  padded?: 'none' | 'compact' | 'standard';
}

const SURFACE_TONES = {
  plain: 'border border-[var(--q-border-subtle)] bg-transparent',
  raised: 'border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)]',
  soft: 'border border-[var(--q-border-strong)] bg-[var(--q-surface-interactive)]',
} as const;

const SURFACE_PADDING = {
  none: '',
  compact: 'p-4',
  standard: 'p-5 sm:p-6',
} as const;

export function Surface({
  tone = 'raised',
  padded = 'standard',
  className,
  children,
  ...rest
}: SurfaceProps) {
  return (
    <div
      className={cn(
        'rounded-[var(--q-radius-panel)]',
        SURFACE_TONES[tone],
        SURFACE_PADDING[padded],
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface InstrumentPanelProps {
  title: string;
  meta?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function InstrumentPanel({
  title,
  meta,
  actions,
  children,
  className,
}: InstrumentPanelProps) {
  return (
    <section
      aria-label={title}
      className={cn(
        'overflow-hidden rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)]',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--q-border-subtle)] bg-[var(--q-surface-interactive)] px-4 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span className="font-mono text-[length:var(--q-text-tech)] font-medium tracking-[0.08em] text-[var(--q-text-primary)] uppercase">
            {title}
          </span>
          {meta && (
            <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">{meta}</span>
          )}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}
