import React, { useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, CalendarCheck2, Check, Clock, Copy } from 'lucide-react';
import type { DerivedTurnReceipt } from '../../utils/receptionHelpers';
import { Badge, Button } from '../ui';

interface BookingReceiptProps {
  receipt: DerivedTurnReceipt;
  disabled?: boolean;
  onConfirmPending?: (slotId?: string) => void;
  onChooseOtherSlot?: () => void;
  onViewInSchedule?: () => void;
}

export const BookingReceipt: React.FC<BookingReceiptProps> = ({
  receipt,
  disabled = false,
  onConfirmPending,
  onChooseOtherSlot,
  onViewInSchedule,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyId = async () => {
    if (!receipt.appointmentId) return;
    try {
      await navigator.clipboard.writeText(receipt.appointmentId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  if (receipt.kind === 'pending') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        data-testid="booking-receipt-pending"
        className="mt-2.5 w-full rounded-[var(--radius-panel)] border-2 border-marigold bg-marigold-soft p-3.5 space-y-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-ink shrink-0" aria-hidden="true" />
            <span className="text-base font-semibold text-ink">{receipt.headline}</span>
          </div>
          <Badge tone="attention">Not saved yet</Badge>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div>
            <dt className="text-slate">Doctor</dt>
            <dd className="font-semibold text-ink">{receipt.doctor ?? 'Clinic doctor'}</dd>
          </div>
          <div>
            <dt className="text-slate">Date</dt>
            <dd className="font-semibold text-ink tabular-nums">{receipt.date ?? 'Today'}</dd>
          </div>
          <div>
            <dt className="text-slate">Time</dt>
            <dd className="font-semibold text-ink tabular-nums">{receipt.timeLabel ?? 'Next open'}</dd>
          </div>
          <div>
            <dt className="text-slate">Patient</dt>
            <dd className="font-semibold text-ink">{receipt.patientName ?? 'Caller'}</dd>
          </div>
        </dl>

        {onConfirmPending && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              variant="primary"
              size="sm"
              disabled={disabled}
              onClick={() => onConfirmPending(receipt.slotId)}
            >
              Confirm booking
            </Button>
            {onChooseOtherSlot && (
              <Button
                variant="secondary"
                size="sm"
                disabled={disabled}
                onClick={onChooseOtherSlot}
              >
                Choose another slot
              </Button>
            )}
          </div>
        )}
      </motion.div>
    );
  }

  if (receipt.kind === 'failed') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        data-testid="booking-receipt-failed"
        className="mt-2.5 w-full rounded-[var(--radius-panel)] border-2 border-alert bg-alert-soft p-3.5 space-y-2"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-alert-text shrink-0" aria-hidden="true" />
            <span className="text-base font-semibold text-alert-text">{receipt.headline}</span>
          </div>
          <Badge tone="alert">Not booked</Badge>
        </div>
        <p className="text-sm text-ink">{receipt.detail}</p>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      data-testid="booking-receipt-confirmed"
      className="mt-2.5 w-full rounded-[var(--radius-panel)] border border-teal bg-teal-soft p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarCheck2 className="w-4 h-4 text-teal-text shrink-0" aria-hidden="true" />
          <span className="text-base font-semibold text-teal-text">{receipt.headline}</span>
        </div>
        {receipt.appointmentId && (
          <button
            type="button"
            onClick={handleCopyId}
            aria-label={`Copy appointment ID ${receipt.appointmentId}`}
            className="min-h-[44px] sm:min-h-[36px] px-2.5 py-1 rounded-[var(--radius-control)] bg-surface border border-hairline text-ink font-mono text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-surface-subtle cursor-pointer"
          >
            <span>{receipt.appointmentId}</span>
            {copied ? (
              <Check className="w-3.5 h-3.5 text-teal-text" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-slate" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {(receipt.doctor || receipt.timeLabel || receipt.patientName) && (
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          {receipt.doctor && (
            <div>
              <dt className="text-slate">Doctor</dt>
              <dd className="font-semibold text-ink">{receipt.doctor}</dd>
            </div>
          )}
          {receipt.date && (
            <div>
              <dt className="text-slate">Date</dt>
              <dd className="font-semibold text-ink tabular-nums">{receipt.date}</dd>
            </div>
          )}
          {receipt.timeLabel && (
            <div>
              <dt className="text-slate">Time</dt>
              <dd className="font-semibold text-ink tabular-nums">{receipt.timeLabel}</dd>
            </div>
          )}
          {receipt.patientName && (
            <div>
              <dt className="text-slate">Patient</dt>
              <dd className="font-semibold text-ink">{receipt.patientName}</dd>
            </div>
          )}
        </dl>
      )}

      {onViewInSchedule && (
        <div className="pt-1">
          <Button variant="secondary" size="sm" onClick={onViewInSchedule}>
            Open Schedule
          </Button>
        </div>
      )}
    </motion.div>
  );
};
