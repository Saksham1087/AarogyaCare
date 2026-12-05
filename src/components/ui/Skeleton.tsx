import React from 'react';

interface SkeletonProps {
  rows?: number;
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ rows = 4, className = '' }) => {
  return (
    <div className={`space-y-3 ${className}`} aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="space-y-2 py-2">
          <div className="h-4 w-2/5 rounded-[var(--radius-control)] bg-surface-subtle animate-pulse" />
          <div className="h-4 w-4/5 rounded-[var(--radius-control)] bg-surface-subtle animate-pulse" />
        </div>
      ))}
    </div>
  );
};
