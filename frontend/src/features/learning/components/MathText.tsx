import 'katex/dist/katex.min.css';
import katex from 'katex';
import { Fragment, useMemo } from 'react';
import { cn } from '../../../lib/cn';

const INLINE_MATH_SPLIT_RE = /\\\((.+?)\\\)/gs;

export interface MathFormulaProps {
  latex: string;
  display?: boolean;
  label?: string;
  className?: string;
}

/**
 * Safely renders LaTeX via KaTeX with `trust: false` and explicit error fallback
 * so an invalid expression never breaks the lesson page.
 */
export function MathFormula({ latex, display = false, label, className }: MathFormulaProps) {
  const rendered = useMemo<{ html: string; error: string | null }>(() => {
    try {
      const html = katex.renderToString(latex, {
        displayMode: display,
        throwOnError: true,
        strict: 'warn',
        trust: false,
        output: 'htmlAndMathml',
      });
      return { html, error: null };
    } catch (err) {
      return {
        html: '',
        error: err instanceof Error ? err.message : 'Invalid mathematical expression.',
      };
    }
  }, [latex, display]);

  if (rendered.error !== null) {
    return (
      <span
        role="note"
        aria-label={label ?? 'Mathematical expression fallback'}
        className={cn(
          'inline-block rounded-[var(--q-radius-small)] border border-[var(--q-status-warning-border)] bg-[var(--q-status-warning-bg)] px-2 py-0.5 font-mono text-[0.85em] text-[var(--q-status-warning)]',
          display && 'my-2 block overflow-x-auto p-3',
          className,
        )}
        title={`Math rendering fallback: ${rendered.error}`}
      >
        <code>{latex}</code>
        <span className="ml-2 font-sans text-[11px] text-[var(--q-text-tertiary)]">
          (expression preview unavailable)
        </span>
      </span>
    );
  }

  if (display) {
    return (
      <div
        role="math"
        aria-label={label ?? latex}
        className={cn(
          'overflow-x-auto py-2 text-[1.06rem] text-[var(--q-text-primary)]',
          className,
        )}
        dangerouslySetInnerHTML={{ __html: rendered.html }}
      />
    );
  }

  return (
    <span
      className={cn('text-[var(--q-text-primary)]', className)}
      dangerouslySetInnerHTML={{ __html: rendered.html }}
    />
  );
}

export interface MathTextProps {
  text: string;
  className?: string;
}

/**
 * Splits prose containing `\(...\)` inline math delimiters and renders plain text
 * as React text nodes (never raw HTML) alongside safe KaTeX spans.
 */
export function MathText({ text, className }: MathTextProps) {
  const segments = useMemo(() => {
    const parts: Array<{ kind: 'text' | 'math'; value: string }> = [];
    let lastIndex = 0;
    const regex = new RegExp(INLINE_MATH_SPLIT_RE.source, 'gs');
    let match: RegExpExecArray | null = regex.exec(text);
    while (match !== null) {
      if (match.index > lastIndex) {
        parts.push({ kind: 'text', value: text.slice(lastIndex, match.index) });
      }
      parts.push({ kind: 'math', value: match[1] });
      lastIndex = match.index + match[0].length;
      match = regex.exec(text);
    }
    if (lastIndex < text.length) {
      parts.push({ kind: 'text', value: text.slice(lastIndex) });
    }
    return parts;
  }, [text]);

  return (
    <span className={className}>
      {segments.map((seg, idx) =>
        seg.kind === 'math' ? (
          <MathFormula key={idx} latex={seg.value} display={false} />
        ) : (
          <Fragment key={idx}>{seg.value}</Fragment>
        ),
      )}
    </span>
  );
}
