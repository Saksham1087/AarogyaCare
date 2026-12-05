import React from 'react';

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}) => {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <div className="min-w-0">
        <span className="text-base font-medium text-ink block">{label}</span>
        {description && (
          <span className="text-sm text-slate block mt-0.5">{description}</span>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex min-h-[44px] min-w-[44px] items-center justify-end shrink-0 cursor-pointer disabled:opacity-50`}
      >
        <span
          className={`inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors duration-150 ${
            checked ? 'bg-teal' : 'bg-surface-subtle border border-input-border'
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-5 w-5 rounded-full bg-surface border border-hairline transition-transform duration-150 ${
              checked ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </span>
      </button>
    </div>
  );
};
