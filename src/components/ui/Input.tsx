import React from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hideLabel?: boolean;
  hint?: string;
  error?: string;
  leadingIcon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, hideLabel = false, hint, error, leadingIcon, id, className = '', ...rest }, ref) => {
    const inputId = id ?? (label ? `input-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);

    return (
      <div className="space-y-1.5 min-w-0">
        {label && (
          <label
            htmlFor={inputId}
            className={hideLabel ? 'sr-only' : 'block text-sm font-medium text-ink'}
          >
            {label}
          </label>
        )}
        <div className="relative">
          {leadingIcon && (
            <span
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate pointer-events-none inline-flex items-center"
              aria-hidden="true"
            >
              {leadingIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={Boolean(error)}
            className={`w-full min-h-[44px] rounded-[var(--radius-control)] bg-surface border ${
              error ? 'border-alert' : 'border-input-border focus:border-teal-text'
            } text-base text-ink placeholder:text-slate py-2 ${
              leadingIcon ? 'pl-10 pr-3' : 'px-3'
            } disabled:opacity-60 ${className}`}
            {...rest}
          />
        </div>
        {error ? (
          <p className="text-sm text-alert-text" role="alert">
            {error}
          </p>
        ) : hint ? (
          <p className="text-sm text-slate">{hint}</p>
        ) : null}
      </div>
    );
  }
);
Input.displayName = 'Input';
