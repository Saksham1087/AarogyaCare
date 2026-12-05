import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { IconButton } from './IconButton';

export type ToastTone = 'info' | 'success' | 'error';

interface ToastProps {
  message: string | null;
  tone?: ToastTone;
  onDismiss: () => void;
  autoHideMs?: number;
}

export const Toast: React.FC<ToastProps> = ({
  message,
  tone = 'info',
  onDismiss,
  autoHideMs = 6000,
}) => {
  useEffect(() => {
    if (!message || autoHideMs <= 0) return;
    const timer = setTimeout(onDismiss, autoHideMs);
    return () => clearTimeout(timer);
  }, [message, autoHideMs, onDismiss]);

  return (
    <AnimatePresence>
      {message && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          role={tone === 'error' ? 'alert' : 'status'}
          aria-live={tone === 'error' ? 'assertive' : 'polite'}
          className={`fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto sm:max-w-md z-50 rounded-[var(--radius-panel)] border px-4 py-3 shadow-float flex items-start gap-3 ${
            tone === 'error'
              ? 'bg-alert text-alert-fg border-transparent'
              : tone === 'success'
                ? 'bg-teal text-teal-fg border-transparent'
                : 'bg-surface text-ink border-hairline'
          }`}
        >
          <span className="mt-0.5 shrink-0" aria-hidden="true">
            {tone === 'error' ? (
              <AlertCircle className="w-5 h-5" />
            ) : tone === 'success' ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <Info className="w-5 h-5 text-teal-text" />
            )}
          </span>
          <p className="text-base font-medium flex-1 min-w-0">{message}</p>
          <IconButton
            label="Dismiss notice"
            variant={tone === 'info' ? 'ghost' : tone === 'error' ? 'danger' : 'primary'}
            onClick={onDismiss}
            className="-mr-2 -my-1.5"
          >
            <X className="w-4 h-4" />
          </IconButton>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
