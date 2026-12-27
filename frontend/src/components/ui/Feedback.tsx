import type { ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Info,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { cn } from '../../lib/cn';
import { Button } from './Button';

export type SemanticTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

const BADGE_STYLES: Record<SemanticTone, string> = {
  neutral:
    'border-[var(--q-border-subtle)] bg-[var(--q-surface-interactive)] text-[var(--q-text-secondary)]',
  accent: 'border-[rgba(250,128,91,0.45)] bg-[rgba(250,128,91,0.12)] text-[var(--q-coral)]',
  success:
    'border-[var(--q-status-success-border)] bg-[var(--q-status-success-bg)] text-[var(--q-status-success)]',
  warning:
    'border-[var(--q-status-warning-border)] bg-[var(--q-status-warning-bg)] text-[var(--q-status-warning)]',
  danger:
    'border-[var(--q-status-danger-border)] bg-[var(--q-status-danger-bg)] text-[var(--q-status-danger)]',
  info: 'border-[var(--q-status-info-border)] bg-[var(--q-status-info-bg)] text-[var(--q-status-info)]',
};

export interface BadgeProps {
  tone?: SemanticTone;
  children: ReactNode;
  icon?: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', icon, children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[var(--q-radius-small)] border px-2 py-0.5 font-mono text-[11px] font-medium tracking-[0.06em] uppercase',
        BADGE_STYLES[tone],
        className,
      )}
    >
      {icon && (
        <span aria-hidden="true" className="inline-flex shrink-0">
          {icon}
        </span>
      )}
      <span>{children}</span>
    </span>
  );
}

export type StatusKind = 'ok' | 'pending' | 'warning' | 'error' | 'inactive';

const STATUS_META: Record<StatusKind, { color: string; Icon: typeof CheckCircle2 }> = {
  ok: { color: 'text-[var(--q-status-success)]', Icon: CheckCircle2 },
  pending: { color: 'text-[var(--q-status-warning)]', Icon: Loader2 },
  warning: { color: 'text-[var(--q-status-warning)]', Icon: AlertTriangle },
  error: { color: 'text-[var(--q-status-danger)]', Icon: AlertCircle },
  inactive: { color: 'text-[var(--q-text-tertiary)]', Icon: CircleDashed },
};

export interface StatusIndicatorProps {
  status: StatusKind;
  label: string;
  className?: string;
}

export function StatusIndicator({ status, label, className }: StatusIndicatorProps) {
  const { color, Icon } = STATUS_META[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 font-display text-[length:var(--q-text-h4)] font-medium text-[var(--q-text-primary)]',
        className,
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn('h-4 w-4 shrink-0', color, status === 'pending' && 'animate-spin')}
      />
      <span>{label}</span>
    </span>
  );
}

export type AlertTone = 'info' | 'success' | 'warning' | 'danger';

const ALERT_META: Record<
  AlertTone,
  { className: string; Icon: typeof Info; role: 'status' | 'alert' }
> = {
  info: { className: BADGE_STYLES.info, Icon: Info, role: 'status' },
  success: { className: BADGE_STYLES.success, Icon: CheckCircle2, role: 'status' },
  warning: { className: BADGE_STYLES.warning, Icon: AlertTriangle, role: 'alert' },
  danger: { className: BADGE_STYLES.danger, Icon: AlertCircle, role: 'alert' },
};

export interface AlertProps {
  tone?: AlertTone;
  title: string;
  children?: ReactNode;
  className?: string;
}

export function Alert({ tone = 'info', title, children, className }: AlertProps) {
  const { className: toneStyle, Icon, role } = ALERT_META[tone];
  return (
    <div
      role={role}
      className={cn(
        'flex gap-3 rounded-[var(--q-radius-panel)] border px-4 py-3.5',
        toneStyle,
        className,
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">
        <p className="text-[length:var(--q-text-body-sm)] font-semibold text-[var(--q-text-primary)]">
          {title}
        </p>
        {children && (
          <div className="mt-1 text-[length:var(--q-text-body-sm)] leading-relaxed text-[var(--q-text-secondary)]">
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

export interface SpinnerProps {
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SPINNER_SIZES = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-7 w-7',
} as const;

export function Spinner({ label = 'Loading…', size = 'md', className }: SpinnerProps) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn('inline-flex items-center gap-2', className)}
    >
      <Loader2
        aria-hidden="true"
        className={cn(SPINNER_SIZES[size], 'animate-spin text-[var(--q-coral)]')}
      />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-[var(--q-radius-small)] bg-[var(--q-surface-interactive)]',
        className,
      )}
    />
  );
}

export interface LoadingStateProps {
  label?: string;
  description?: string;
  className?: string;
}

export function LoadingState({
  label = 'Loading content…',
  description,
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-col gap-3 rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] p-5',
        className,
      )}
    >
      <div className="flex items-center gap-2.5 text-[length:var(--q-text-body-sm)] text-[var(--q-text-primary)]">
        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-[var(--q-coral)]" />
        <span>{label}</span>
      </div>
      {description && (
        <p className="text-[length:var(--q-text-caption)] text-[var(--q-text-tertiary)]">
          {description}
        </p>
      )}
      <div className="flex flex-col gap-2 pt-1">
        <Skeleton className="h-3.5 w-3/4" />
        <Skeleton className="h-3.5 w-1/2" />
      </div>
    </div>
  );
}

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, action, icon, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-start gap-3 rounded-[var(--q-radius-panel)] border border-dashed border-[var(--q-border-strong)] bg-[var(--q-surface-raised)] p-6',
        className,
      )}
    >
      {icon && (
        <span aria-hidden="true" className="text-[var(--q-sea-green)]">
          {icon}
        </span>
      )}
      <div>
        <h3 className="font-display text-[length:var(--q-text-h3)] font-medium text-[var(--q-text-primary)]">
          {title}
        </h3>
        <p className="mt-1 max-w-[54ch] text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
          {description}
        </p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export interface ErrorStateProps {
  title: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function ErrorState({
  title,
  message,
  onRetry,
  retryLabel = 'Try again',
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-start gap-3 rounded-[var(--q-radius-panel)] border border-[var(--q-status-danger-border)] bg-[var(--q-status-danger-bg)] p-6',
        className,
      )}
    >
      <div className="flex items-center gap-2 text-[var(--q-status-danger)]">
        <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
        <h3 className="font-display text-[length:var(--q-text-h4)] font-medium text-[var(--q-text-primary)]">
          {title}
        </h3>
      </div>
      <p className="max-w-[56ch] text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
        {message}
      </p>
      {onRetry && (
        <Button
          variant="secondary"
          size="compact"
          onClick={onRetry}
          leadingIcon={<RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />}
        >
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
