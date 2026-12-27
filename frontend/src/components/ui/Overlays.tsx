import { useEffect, useRef, type ReactNode } from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import * as RadixPopover from '@radix-ui/react-popover';
import * as RadixTabs from '@radix-ui/react-tabs';
import * as RadixTooltip from '@radix-ui/react-tooltip';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn';
import { Button, type ButtonVariant } from './Button';

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: DialogProps) {
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open && document.activeElement instanceof HTMLElement) {
      previousFocusRef.current = document.activeElement;
    }
  }, [open]);

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[var(--q-z-dialog)] bg-[rgba(2,10,13,0.72)] backdrop-blur-[2px]" />
        <RadixDialog.Content
          onCloseAutoFocus={(event) => {
            if (previousFocusRef.current && previousFocusRef.current.isConnected) {
              event.preventDefault();
              previousFocusRef.current.focus();
            }
          }}
          className={cn(
            'q-overlay-in fixed top-1/2 left-1/2 z-[var(--q-z-dialog)] w-[min(520px,calc(100vw-2rem))] max-h-[calc(100svh-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[var(--q-radius-panel)] border border-[var(--q-border-strong)] bg-[var(--q-surface-overlay)] p-5 shadow-[var(--q-shadow-overlay)] sm:p-6',
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <RadixDialog.Title className="font-display text-[length:var(--q-text-h3)] font-medium text-[var(--q-text-primary)]">
                {title}
              </RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="mt-1.5 text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close
              aria-label="Close dialog"
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--q-radius-small)] text-[var(--q-text-secondary)] transition-colors hover:bg-[var(--q-surface-interactive)] hover:text-[var(--q-text-primary)]"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </RadixDialog.Close>
          </div>

          <div className="mt-4">{children}</div>

          {footer && (
            <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-[var(--q-border-subtle)] pt-4">
              {footer}
            </div>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmVariant?: Extract<ButtonVariant, 'primary' | 'destructive'>;
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmVariant = 'destructive',
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button
            variant={confirmVariant}
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <span className="sr-only">{description}</span>
    </Dialog>
  );
}

export interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
}

export function TooltipProvider({ children }: { children: ReactNode }) {
  return <RadixTooltip.Provider delayDuration={180}>{children}</RadixTooltip.Provider>;
}

export function Tooltip({ content, children, side = 'top' }: TooltipProps) {
  return (
    <RadixTooltip.Root>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          side={side}
          sideOffset={6}
          collisionPadding={12}
          className="z-[var(--q-z-tooltip)] max-w-[260px] rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] bg-[var(--q-surface-overlay)] px-2.5 py-1.5 text-[length:var(--q-text-caption)] text-[var(--q-text-primary)] shadow-[var(--q-shadow-popover)]"
        >
          {content}
          <RadixTooltip.Arrow className="fill-[var(--q-surface-overlay)]" />
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}

export interface PopoverProps {
  trigger: ReactNode;
  title?: string;
  ariaLabel?: string;
  children: ReactNode;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'right' | 'bottom' | 'left';
}

export function Popover({
  trigger,
  title,
  ariaLabel,
  children,
  align = 'start',
  side = 'bottom',
}: PopoverProps) {
  return (
    <RadixPopover.Root>
      <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      <RadixPopover.Portal>
        <RadixPopover.Content
          align={align}
          side={side}
          sideOffset={8}
          collisionPadding={12}
          aria-label={ariaLabel ?? title ?? 'Popover menu'}
          className="z-[var(--q-z-popover)] w-[min(300px,calc(100vw-2rem))] rounded-[var(--q-radius-panel)] border border-[var(--q-border-strong)] bg-[var(--q-surface-overlay)] p-4 text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)] shadow-[var(--q-shadow-popover)]"
        >
          {title && (
            <p className="mb-1.5 font-display text-[length:var(--q-text-h4)] font-medium text-[var(--q-text-primary)]">
              {title}
            </p>
          )}
          {children}
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}

export interface TabItem {
  value: string;
  label: string;
  content: ReactNode;
  disabled?: boolean;
}

export interface TabsProps {
  items: TabItem[];
  defaultValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  ariaLabel: string;
  className?: string;
}

export function Tabs({
  items,
  defaultValue,
  value,
  onValueChange,
  ariaLabel,
  className,
}: TabsProps) {
  const initialValue = defaultValue ?? items[0]?.value;

  return (
    <RadixTabs.Root
      defaultValue={value === undefined ? initialValue : undefined}
      value={value}
      onValueChange={onValueChange}
      className={cn('w-full', className)}
    >
      <RadixTabs.List
        aria-label={ariaLabel}
        className="flex flex-wrap gap-1 border-b border-[var(--q-border-subtle)]"
      >
        {items.map((item) => (
          <RadixTabs.Trigger
            key={item.value}
            value={item.value}
            disabled={item.disabled}
            className="cursor-pointer border-b-2 border-transparent px-3.5 py-2.5 font-mono text-[length:var(--q-text-tech)] tracking-[0.06em] text-[var(--q-text-secondary)] uppercase transition-colors duration-[var(--q-duration-hover)] hover:text-[var(--q-text-primary)] data-[state=active]:border-[var(--q-coral)] data-[state=active]:text-[var(--q-text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {item.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>

      {items.map((item) => (
        <RadixTabs.Content
          key={item.value}
          value={item.value}
          className="pt-4 focus-visible:outline-2 focus-visible:outline-[var(--q-focus-ring)]"
        >
          {item.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
