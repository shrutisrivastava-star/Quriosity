import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '../../lib/cn';

export interface FormFieldProps {
  id: string;
  label: string;
  helperText?: string;
  error?: string;
  required?: boolean;
  children: (controlProps: {
    id: string;
    'aria-describedby'?: string;
    'aria-invalid'?: true;
    required?: boolean;
  }) => ReactNode;
  className?: string;
}

export function FormField({
  id,
  label,
  helperText,
  error,
  required = false,
  children,
  className,
}: FormFieldProps) {
  const helperId = helperText ? `${id}-helper` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, helperId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label
        htmlFor={id}
        className="text-[length:var(--q-text-body-sm)] font-medium text-[var(--q-text-primary)]"
      >
        {label}
        {required && (
          <span aria-hidden="true" className="ml-1 text-[var(--q-coral)]">
            *
          </span>
        )}
      </label>

      {children({
        id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
        required,
      })}

      {error && (
        <p
          id={errorId}
          role="alert"
          className="text-[length:var(--q-text-caption)] text-[var(--q-danger)]"
        >
          {error}
        </p>
      )}
      {helperText && (
        <p
          id={helperId}
          className="text-[length:var(--q-text-caption)] text-[var(--q-text-tertiary)]"
        >
          {helperText}
        </p>
      )}
    </div>
  );
}

const CONTROL_BASE =
  'w-full rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-bg-page)] px-3 text-[length:var(--q-text-body-sm)] text-[var(--q-text-primary)] placeholder:text-[var(--q-text-disabled)] transition-colors duration-[var(--q-duration-control)] hover:border-[var(--q-border-strong)] focus-visible:border-[var(--q-focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-[var(--q-danger)]';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  density?: 'standard' | 'compact';
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { density = 'standard', className, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cn(
        CONTROL_BASE,
        density === 'compact' ? 'h-[var(--q-control-h-compact)]' : 'h-[var(--q-control-h)]',
        className,
      )}
      {...rest}
    />
  );
});

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, rows = 3, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      className={cn(CONTROL_BASE, 'resize-y py-2.5 leading-relaxed', className)}
      {...rest}
    />
  );
});

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  options?: SelectOption[];
  density?: 'standard' | 'compact';
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { options, density = 'standard', className, children, ...rest },
  ref,
) {
  return (
    <select
      ref={ref}
      className={cn(
        CONTROL_BASE,
        'cursor-pointer',
        density === 'compact' ? 'h-[var(--q-control-h-compact)]' : 'h-[var(--q-control-h)]',
        className,
      )}
      {...rest}
    >
      {options
        ? options.map((opt) => (
            <option
              key={opt.value}
              value={opt.value}
              disabled={opt.disabled}
              className="bg-[var(--q-ink-raised)] text-[var(--q-cream)]"
            >
              {opt.label}
            </option>
          ))
        : children}
    </select>
  );
});

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  description?: string;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { id, label, description, className, disabled, ...rest },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const descId = description ? `${inputId}-desc` : undefined;

  return (
    <div className={cn('flex items-start gap-2.5', disabled && 'opacity-50', className)}>
      <input
        ref={ref}
        id={inputId}
        type="checkbox"
        disabled={disabled}
        aria-describedby={descId}
        className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--q-coral)] disabled:cursor-not-allowed"
        {...rest}
      />
      <div className="min-w-0">
        <label
          htmlFor={inputId}
          className={cn(
            'block text-[length:var(--q-text-body-sm)] text-[var(--q-text-primary)]',
            disabled ? 'cursor-not-allowed' : 'cursor-pointer',
          )}
        >
          {label}
        </label>
        {description && (
          <p
            id={descId}
            className="mt-0.5 text-[length:var(--q-text-caption)] text-[var(--q-text-tertiary)]"
          >
            {description}
          </p>
        )}
      </div>
    </div>
  );
});

export interface RadioOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface RadioGroupProps {
  name: string;
  legend: string;
  options: RadioOption[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

export function RadioGroup({
  name,
  legend,
  options,
  value,
  onChange,
  disabled = false,
  className,
}: RadioGroupProps) {
  const baseId = useId();

  return (
    <fieldset disabled={disabled} className={cn('m-0 border-0 p-0', className)}>
      <legend className="mb-2 text-[length:var(--q-text-body-sm)] font-medium text-[var(--q-text-primary)]">
        {legend}
      </legend>
      <div className="flex flex-col gap-2">
        {options.map((opt) => {
          const optId = `${baseId}-${opt.value}`;
          const optDisabled = disabled || Boolean(opt.disabled);
          return (
            <div
              key={opt.value}
              className={cn('flex items-start gap-2.5', optDisabled && 'opacity-50')}
            >
              <input
                id={optId}
                type="radio"
                name={name}
                value={opt.value}
                checked={value === opt.value}
                disabled={optDisabled}
                onChange={() => onChange(opt.value)}
                className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[var(--q-coral)] disabled:cursor-not-allowed"
              />
              <div className="min-w-0">
                <label
                  htmlFor={optId}
                  className={cn(
                    'block text-[length:var(--q-text-body-sm)] text-[var(--q-text-primary)]',
                    optDisabled ? 'cursor-not-allowed' : 'cursor-pointer',
                  )}
                >
                  {opt.label}
                </label>
                {opt.description && (
                  <p className="mt-0.5 text-[length:var(--q-text-caption)] text-[var(--q-text-tertiary)]">
                    {opt.description}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

export interface SwitchProps {
  id?: string;
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export function Switch({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  disabled = false,
  className,
}: SwitchProps) {
  const generatedId = useId();
  const switchId = id ?? generatedId;
  const descId = description ? `${switchId}-desc` : undefined;

  return (
    <div
      className={cn('flex items-center justify-between gap-4', disabled && 'opacity-50', className)}
    >
      <div className="min-w-0">
        <label
          htmlFor={switchId}
          className={cn(
            'block text-[length:var(--q-text-body-sm)] font-medium text-[var(--q-text-primary)]',
            disabled ? 'cursor-not-allowed' : 'cursor-pointer',
          )}
        >
          {label}
        </label>
        {description && (
          <p
            id={descId}
            className="mt-0.5 text-[length:var(--q-text-caption)] text-[var(--q-text-tertiary)]"
          >
            {description}
          </p>
        )}
      </div>

      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={descId}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-[var(--q-duration-control)] ease-[var(--q-ease-standard)] disabled:cursor-not-allowed',
          checked
            ? 'border-[var(--q-coral)] bg-[var(--q-coral)]'
            : 'border-[var(--q-border-strong)] bg-[var(--q-bg-page)]',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'inline-block h-4 w-4 rounded-full transition-transform duration-[var(--q-duration-control)] ease-[var(--q-ease-out)]',
            checked
              ? 'translate-x-5.5 bg-[var(--q-ink)]'
              : 'translate-x-1 bg-[var(--q-text-secondary)]',
          )}
        />
      </button>
    </div>
  );
}
