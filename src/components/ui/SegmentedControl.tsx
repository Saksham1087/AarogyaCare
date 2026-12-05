import React from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  fullWidth?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  fullWidth = false,
  className = '',
}: SegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`inline-flex items-center gap-1 p-1 rounded-[var(--radius-control)] bg-surface-subtle border border-hairline overflow-x-auto max-w-full ${
        fullWidth ? 'w-full' : ''
      } ${className}`}
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(opt.value)}
            className={`min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-[4px] text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5 ${
              fullWidth ? 'flex-1' : ''
            } ${
              selected
                ? 'bg-surface text-ink border border-hairline'
                : 'text-slate hover:text-ink border border-transparent'
            }`}
          >
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span className="tabular-nums text-sm opacity-80">({opt.count})</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
