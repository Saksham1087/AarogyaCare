import React from 'react';

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hideLabel?: boolean;
  hint?: string;
}

export const Select: React.FC<SelectProps> = ({
  label,
  hideLabel = false,
  hint,
  id,
  className = '',
  children,
  ...rest
}) => {
  const selectId = id ?? (label ? `select-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);

  return (
    <div className="space-y-1.5 min-w-0">
      {label && (
        <label
          htmlFor={selectId}
          className={hideLabel ? 'sr-only' : 'block text-sm font-medium text-ink'}
        >
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full min-h-[44px] rounded-[var(--radius-control)] bg-surface border border-input-border focus:border-teal-text text-base text-ink px-3 py-2 cursor-pointer disabled:opacity-60 ${className}`}
        {...rest}
      >
        {children}
      </select>
      {hint && <p className="text-sm text-slate">{hint}</p>}
    </div>
  );
};
