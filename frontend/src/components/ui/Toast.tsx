import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '../../lib/cn';
import type { AlertTone } from './Feedback';

export interface ToastItem {
  id: string;
  tone: AlertTone;
  title: string;
  description?: string;
}

interface ToastContextValue {
  toasts: ToastItem[];
  pushToast: (input: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_META: Record<AlertTone, { border: string; iconColor: string; Icon: typeof Info }> = {
  info: {
    border: 'border-[var(--q-status-info-border)]',
    iconColor: 'text-[var(--q-status-info)]',
    Icon: Info,
  },
  success: {
    border: 'border-[var(--q-status-success-border)]',
    iconColor: 'text-[var(--q-status-success)]',
    Icon: CheckCircle2,
  },
  warning: {
    border: 'border-[var(--q-status-warning-border)]',
    iconColor: 'text-[var(--q-status-warning)]',
    Icon: AlertTriangle,
  },
  danger: {
    border: 'border-[var(--q-status-danger-border)]',
    iconColor: 'text-[var(--q-status-danger)]',
    Icon: AlertCircle,
  },
};

export interface ToastProviderProps {
  children: ReactNode;
  maxToasts?: number;
}

const DEFAULT_MAX_TOASTS = 4;

const TONE_PRIORITY: Record<AlertTone, number> = {
  danger: 3,
  warning: 2,
  success: 1,
  info: 1,
};

export function ToastProvider({ children, maxToasts = DEFAULT_MAX_TOASTS }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastsRef = useRef<ToastItem[]>([]);
  const seqRef = useRef(0);
  const capacity = Math.max(1, maxToasts);

  const dismissToast = useCallback((id: string) => {
    if (!id) {
      return;
    }
    const next = toastsRef.current.filter((item) => item.id !== id);
    toastsRef.current = next;
    setToasts(next);
  }, []);

  /**
   * Enqueue a notification respecting bounded capacity and severity priority.
   *
   * Returns:
   * - Existing toast ID when an active identical (tone, title, description) toast is deduplicated.
   * - Newly assigned `toast-<n>` ID when accepted.
   * - Empty string `""` when rejected because all slots hold higher-priority alerts.
   */
  const pushToast = useCallback(
    (input: Omit<ToastItem, 'id'>): string => {
      const current = toastsRef.current;

      const existing = current.find(
        (item) =>
          item.tone === input.tone &&
          item.title === input.title &&
          (item.description ?? '') === (input.description ?? ''),
      );
      if (existing) {
        return existing.id;
      }

      let next: ToastItem[];
      if (current.length < capacity) {
        seqRef.current += 1;
        const id = `toast-${seqRef.current}`;
        next = [...current, { ...input, id }];
        toastsRef.current = next;
        setToasts(next);
        return id;
      }

      // Find the oldest notification with the lowest priority among visible items.
      let evictIndex = 0;
      let lowestPriority = TONE_PRIORITY[current[0].tone];
      for (let i = 1; i < current.length; i += 1) {
        const priority = TONE_PRIORITY[current[i].tone];
        if (priority < lowestPriority) {
          lowestPriority = priority;
          evictIndex = i;
        }
      }

      // Incoming low-priority messages never evict higher-priority alerts.
      if (TONE_PRIORITY[input.tone] < lowestPriority) {
        return '';
      }

      seqRef.current += 1;
      const id = `toast-${seqRef.current}`;
      next = [...current.filter((_, index) => index !== evictIndex), { ...input, id }];
      toastsRef.current = next;
      setToasts(next);
      return id;
    },
    [capacity],
  );

  const value = useMemo(
    () => ({ toasts, pushToast, dismissToast }),
    [toasts, pushToast, dismissToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider.');
  }
  return ctx;
}

export interface ToastRegionProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastRegion({ toasts, onDismiss }: ToastRegionProps) {
  return (
    <div
      role="region"
      aria-label="Notifications"
      className="pointer-events-none fixed right-4 bottom-4 z-[var(--q-z-toast)] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
    >
      {toasts.map((toast) => {
        const { border, iconColor, Icon } = TONE_META[toast.tone];
        const role = toast.tone === 'danger' || toast.tone === 'warning' ? 'alert' : 'status';
        return (
          <div
            key={toast.id}
            role={role}
            aria-live={role === 'alert' ? 'assertive' : 'polite'}
            className={cn(
              'q-toast-in pointer-events-auto flex items-start gap-3 rounded-[var(--q-radius-panel)] border bg-[var(--q-surface-overlay)] px-4 py-3 shadow-[var(--q-shadow-popover)]',
              border,
            )}
          >
            <Icon aria-hidden="true" className={cn('mt-0.5 h-4 w-4 shrink-0', iconColor)} />
            <div className="min-w-0 flex-1">
              <p className="text-[length:var(--q-text-body-sm)] font-medium text-[var(--q-text-primary)]">
                {toast.title}
              </p>
              {toast.description && (
                <p className="mt-0.5 text-[length:var(--q-text-caption)] text-[var(--q-text-secondary)]">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              aria-label={`Dismiss ${toast.title}`}
              onClick={() => onDismiss(toast.id)}
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--q-radius-small)] text-[var(--q-text-secondary)] transition-colors hover:bg-[var(--q-surface-interactive)] hover:text-[var(--q-text-primary)]"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
