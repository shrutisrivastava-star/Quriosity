import {
  forwardRef,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { Loader2 } from 'lucide-react';
import { Link, type LinkProps } from 'react-router-dom';
import { cn } from '../../lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
export type ButtonSize = 'standard' | 'compact';

const BUTTON_BASE =
  'inline-flex cursor-pointer select-none items-center justify-center gap-2 font-sans font-medium transition-colors duration-[var(--q-duration-hover)] ease-[var(--q-ease-standard)] focus-visible:outline-2 focus-visible:outline-[var(--q-focus-ring)] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 rounded-[var(--q-radius-small)]';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'border border-transparent bg-[var(--q-action-primary-bg)] text-[var(--q-action-primary-fg)] hover:bg-[var(--q-action-primary-hover)] active:bg-[var(--q-action-primary-active)]',
  secondary:
    'border border-[var(--q-border-strong)] bg-[var(--q-surface-interactive)] text-[var(--q-text-primary)] hover:border-[var(--q-coral)] hover:text-[var(--q-coral)] active:bg-[var(--q-surface-raised)]',
  ghost:
    'border border-transparent bg-transparent text-[var(--q-text-secondary)] hover:bg-[var(--q-surface-selected)] hover:text-[var(--q-text-primary)] active:bg-[var(--q-surface-interactive)]',
  destructive:
    'border border-transparent bg-[var(--q-danger)] text-[var(--q-text-inverse)] hover:brightness-110 active:brightness-95',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  standard: 'min-h-[var(--q-control-h)] px-4 text-[length:var(--q-text-body-sm)]',
  compact: 'min-h-[var(--q-control-h-compact)] px-3 text-[length:var(--q-text-caption)]',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  loadingLabel?: string;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'standard',
    loading = false,
    loadingLabel,
    leadingIcon,
    trailingIcon,
    disabled,
    type = 'button',
    className,
    children,
    onClick,
    ...rest
  },
  ref,
) {
  const isBlocked = Boolean(disabled || loading);

  return (
    <button
      ref={ref}
      type={type}
      disabled={isBlocked}
      aria-busy={loading || undefined}
      onClick={(event) => {
        if (isBlocked) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      className={cn(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className)}
      {...rest}
    >
      {loading ? (
        <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin" />
      ) : (
        leadingIcon && <span className="inline-flex shrink-0">{leadingIcon}</span>
      )}
      <span>{loading && loadingLabel ? loadingLabel : children}</span>
      {!loading && trailingIcon && <span className="inline-flex shrink-0">{trailingIcon}</span>}
    </button>
  );
});

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'aria-label'
> {
  'aria-label': string;
  icon: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const ICON_SIZES: Record<ButtonSize, string> = {
  standard: 'h-[var(--q-control-h)] w-[var(--q-control-h)]',
  compact: 'h-[var(--q-control-h-compact)] w-[var(--q-control-h-compact)]',
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    variant = 'ghost',
    size = 'standard',
    loading = false,
    icon,
    disabled,
    type = 'button',
    className,
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={Boolean(disabled || loading)}
      aria-busy={loading || undefined}
      className={cn(BUTTON_BASE, BUTTON_VARIANTS[variant], ICON_SIZES[size], 'p-0', className)}
      {...rest}
    >
      {loading ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : icon}
    </button>
  );
});

export type TextLinkProps =
  | (LinkProps & { external?: false; subtle?: boolean })
  | (AnchorHTMLAttributes<HTMLAnchorElement> & { external: true; to?: never; subtle?: boolean });

export function TextLink({ className, subtle = false, external, ...props }: TextLinkProps) {
  const linkClass = cn(
    'inline-flex items-center gap-1 underline underline-offset-4 transition-colors duration-[var(--q-duration-hover)]',
    subtle
      ? 'text-[var(--q-text-secondary)] decoration-[var(--q-border-strong)] hover:text-[var(--q-text-primary)] hover:decoration-[var(--q-coral)]'
      : 'text-[var(--q-coral)] decoration-[rgba(250,128,91,0.45)] hover:text-[var(--q-coral-hover)] hover:decoration-[var(--q-coral-hover)]',
    className,
  );

  if (external) {
    const anchorProps = props as AnchorHTMLAttributes<HTMLAnchorElement>;
    return <a className={linkClass} rel="noreferrer" target="_blank" {...anchorProps} />;
  }

  const routerProps = props as LinkProps;
  return <Link className={linkClass} {...routerProps} />;
}
