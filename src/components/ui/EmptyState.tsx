import React from 'react';
import { Button } from './Button';

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  actionLabel,
  onAction,
  icon,
}) => {
  return (
    <div className="py-10 px-6 text-left sm:text-center max-w-lg sm:mx-auto space-y-3">
      {icon && (
        <div
          className="w-11 h-11 rounded-[var(--radius-panel)] bg-teal-soft text-teal-text inline-flex items-center justify-center"
          aria-hidden="true"
        >
          {icon}
        </div>
      )}
      <h3 className="text-lg font-semibold text-ink">{title}</h3>
      <p className="text-base text-slate">{description}</p>
      {actionLabel && onAction && (
        <div className="pt-1">
          <Button variant="secondary" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
};
