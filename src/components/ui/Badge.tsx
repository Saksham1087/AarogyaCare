import React from 'react';

export type BadgeTone = 'neutral' | 'confirmed' | 'attention' | 'alert';

interface BadgeProps {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-subtle text-ink border border-hairline',
  confirmed: 'bg-teal-soft text-teal-text border border-hairline',
  attention: 'bg-marigold text-marigold-ink border border-transparent',
  alert: 'bg-alert text-alert-fg border border-transparent',
};

export const Badge: React.FC<BadgeProps> = ({
  tone = 'neutral',
  children,
  className = '',
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[var(--radius-control)] text-sm font-semibold whitespace-nowrap shrink-0 ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
};
