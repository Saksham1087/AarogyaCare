import React from 'react';
import { Clock } from 'lucide-react';
import type { AppointmentRecord, SlotRecord } from '../../types';
import { formatHoldCountdown } from '../../utils/scheduleHelpers';

interface SlotChipProps {
  slot: SlotRecord;
  appointment?: AppointmentRecord;
  nowMs: number;
  selected?: boolean;
  onSelect: (slot: SlotRecord) => void;
}

export const SlotChip: React.FC<SlotChipProps> = ({
  slot,
  appointment,
  nowMs,
  selected = false,
  onSelect,
}) => {
  const isAvailable = slot.status === 'available';
  const isHeld = slot.status === 'held';
  const countdown = isHeld ? formatHoldCountdown(slot.heldUntil, nowMs) : null;

  const toneClasses = isAvailable
    ? 'bg-surface border-hairline hover:border-teal-text text-ink'
    : isHeld
      ? 'bg-marigold-soft border-marigold text-ink'
      : 'bg-surface-subtle border-hairline text-slate';

  return (
    <button
      type="button"
      onClick={() => onSelect(slot)}
      aria-pressed={selected}
      className={`w-full min-h-[64px] p-3 rounded-[var(--radius-panel)] border text-left transition-colors cursor-pointer ${toneClasses} ${
        selected ? 'ring-2 ring-teal-text ring-offset-1' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-base font-semibold text-ink tabular-nums">
          {slot.timeLabel}
        </span>
        {isAvailable && (
          <span className="text-sm font-semibold text-teal-text whitespace-nowrap">
            Available
          </span>
        )}
        {isHeld && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-control)] bg-marigold text-marigold-ink text-sm font-semibold tabular-nums whitespace-nowrap">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Held {countdown}</span>
          </span>
        )}
        {slot.status === 'booked' && (
          <span className="text-sm font-semibold text-slate whitespace-nowrap">
            Booked
          </span>
        )}
      </div>

      <div className="mt-1 flex items-center justify-between gap-2 text-sm">
        <span className="truncate text-slate">
          {appointment ? appointment.customerName : slot.date}
        </span>
        <span className="font-mono text-slate shrink-0">{slot.id}</span>
      </div>
    </button>
  );
};
