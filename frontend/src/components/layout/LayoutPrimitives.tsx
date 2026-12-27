import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface PageFrameProps {
  children: ReactNode;
  className?: string;
}

export function PageFrame({ children, className }: PageFrameProps) {
  return (
    <div
      className={cn(
        'flex min-h-[100svh] flex-col bg-[var(--q-bg-page)] text-[var(--q-text-primary)]',
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface ContainerProps {
  children: ReactNode;
  width?: 'content' | 'reading' | 'wide';
  className?: string;
}

const CONTAINER_MAX: Record<NonNullable<ContainerProps['width']>, string> = {
  reading: 'var(--q-reading-max)',
  content: 'var(--q-content-max)',
  wide: '100%',
};

export function Container({ children, width = 'content', className }: ContainerProps) {
  return (
    <div className={cn('mx-auto w-full', className)} style={{ maxWidth: CONTAINER_MAX[width] }}>
      {children}
    </div>
  );
}

export interface SectionProps {
  children: ReactNode;
  id?: string;
  density?: 'editorial' | 'instrument';
  className?: string;
  'aria-labelledby'?: string;
  'aria-label'?: string;
}

export function Section({ children, id, density = 'editorial', className, ...aria }: SectionProps) {
  return (
    <section
      id={id}
      className={cn(
        density === 'editorial'
          ? 'py-[var(--q-space-7)] sm:py-[var(--q-space-8)]'
          : 'py-[var(--q-space-5)]',
        className,
      )}
      {...aria}
    >
      {children}
    </section>
  );
}

type GapToken = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

const GAP_STYLE: Record<GapToken, string> = {
  1: 'var(--q-space-1)',
  2: 'var(--q-space-2)',
  3: 'var(--q-space-3)',
  4: 'var(--q-space-4)',
  5: 'var(--q-space-5)',
  6: 'var(--q-space-6)',
  7: 'var(--q-space-7)',
  8: 'var(--q-space-8)',
};

export interface StackProps {
  children: ReactNode;
  gap?: GapToken;
  className?: string;
}

export function Stack({ children, gap = 4, className }: StackProps) {
  return (
    <div className={cn('flex flex-col', className)} style={{ gap: GAP_STYLE[gap] }}>
      {children}
    </div>
  );
}

export interface InlineProps {
  children: ReactNode;
  gap?: GapToken;
  align?: 'start' | 'center' | 'end' | 'stretch';
  justify?: 'start' | 'center' | 'end' | 'between';
  wrap?: boolean;
  className?: string;
}

const ALIGN_MAP = {
  start: 'items-start',
  center: 'items-center',
  end: 'items-end',
  stretch: 'items-stretch',
} as const;

const JUSTIFY_MAP = {
  start: 'justify-start',
  center: 'justify-center',
  end: 'justify-end',
  between: 'justify-between',
} as const;

export function Inline({
  children,
  gap = 3,
  align = 'center',
  justify = 'start',
  wrap = true,
  className,
}: InlineProps) {
  return (
    <div
      className={cn('flex', wrap && 'flex-wrap', ALIGN_MAP[align], JUSTIFY_MAP[justify], className)}
      style={{ gap: GAP_STYLE[gap] }}
    >
      {children}
    </div>
  );
}

export interface DividerProps {
  strong?: boolean;
  className?: string;
}

export function Divider({ strong = false, className }: DividerProps) {
  return (
    <hr
      className={cn('m-0 border-0 border-t', className)}
      style={{
        borderColor: strong ? 'var(--q-border-strong)' : 'var(--q-border-subtle)',
      }}
    />
  );
}
