import React from 'react';

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: 'secondary' | 'ghost' | 'primary' | 'danger';
}

const VARIANT_CLASSES = {
  secondary: 'bg-surface text-slate hover:text-ink border border-hairline hover:bg-surface-subtle',
  ghost: 'bg-transparent text-slate hover:text-ink hover:bg-surface-subtle border border-transparent',
  primary: 'bg-teal text-teal-fg hover:bg-teal-hover border border-transparent',
  danger: 'bg-alert text-alert-fg hover:bg-alert-hover border border-transparent',
};

export const IconButton: React.FC<IconButtonProps> = ({
  label,
  variant = 'secondary',
  className = '',
  type = 'button',
  children,
  ...rest
}) => {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-[var(--radius-control)] shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
