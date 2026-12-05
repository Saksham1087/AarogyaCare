import React from 'react';
import { motion } from 'motion/react';

interface IosSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
}

export const IosSwitch: React.FC<IosSwitchProps> = ({
  checked,
  onChange,
  label,
  description,
}) => {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <div className="min-w-0">
        <span className="text-xs font-medium text-slate-800 dark:text-slate-200 block">{label}</span>
        {description && (
          <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">{description}</span>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-[22px] w-[40px] shrink-0 cursor-pointer items-center rounded-full p-[2px] transition-colors duration-150 ${
          checked ? 'bg-[#0F766E] dark:bg-teal-600' : 'bg-slate-200 dark:bg-slate-700'
        }`}
      >
        <motion.span
          aria-hidden="true"
          layout
          transition={{ type: 'spring', stiffness: 520, damping: 34 }}
          className={`pointer-events-none inline-block h-[18px] w-[18px] rounded-full bg-white shadow-xs ${
            checked ? 'translate-x-[18px]' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
};
