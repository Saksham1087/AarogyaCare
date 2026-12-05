import React from 'react';
import { motion } from 'motion/react';
import type { AppointmentRecord, SlotRecord, TranscriptTurn } from '../../types';
import {
  deriveTurnReceipt,
  summarizeToolCallForReception,
} from '../../utils/receptionHelpers';
import { BookingReceipt } from './BookingReceipt';

interface CallTurnProps {
  turn: TranscriptTurn;
  speakerLabel: string;
  isLatestAgentTurn: boolean;
  hasLaterCommittedWrite: boolean;
  slots: SlotRecord[];
  appointments: AppointmentRecord[];
  patientName?: string;
  disabled?: boolean;
  onConfirmPending?: (slotId?: string) => void;
  onChooseOtherSlot?: () => void;
  onViewInSchedule?: () => void;
}

export const CallTurn: React.FC<CallTurnProps> = ({
  turn,
  speakerLabel,
  isLatestAgentTurn,
  hasLaterCommittedWrite,
  slots,
  appointments,
  patientName,
  disabled,
  onConfirmPending,
  onChooseOtherSlot,
  onViewInSchedule,
}) => {
  const isCaller = turn.role === 'caller';
  const receipt = deriveTurnReceipt({
    turn,
    isLatestAgentTurn,
    slots,
    appointments,
    patientName,
    hasLaterCommittedWrite,
  });

  const timeFormatted = new Date(turn.timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <motion.article
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      className={`py-4 first:pt-2 border-b border-hairline last:border-b-0 ${
        isCaller ? 'pl-6 sm:pl-12' : 'pr-2 sm:pr-6'
      }`}
    >
      <div className={`flex flex-col ${isCaller ? 'items-end' : 'items-start'}`}>
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate mb-1.5 tabular-nums">
          <span className="font-semibold text-ink">{speakerLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{timeFormatted}</span>
          {turn.interrupted && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-ink bg-marigold px-2 py-0.5 rounded-[var(--radius-control)] font-semibold text-sm">
                Interrupted
              </span>
            </>
          )}
        </div>

        <div
          className={`max-w-[92%] sm:max-w-[85%] rounded-[var(--radius-panel)] px-4 py-3 text-base leading-relaxed ${
            isCaller
              ? 'bg-teal text-teal-fg'
              : 'bg-surface-subtle text-ink border border-hairline'
          }`}
        >
          {turn.text}
        </div>

        {turn.toolCalls && turn.toolCalls.length > 0 && (
          <ul className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate">
            {turn.toolCalls.map((tc) => (
              <li key={tc.id} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full ${
                    tc.status === 'success'
                      ? 'bg-teal'
                      : tc.status === 'forbidden'
                        ? 'bg-alert'
                        : 'bg-marigold'
                  }`}
                />
                <span>{summarizeToolCallForReception(tc)}</span>
              </li>
            ))}
          </ul>
        )}

        {receipt && (
          <div className="w-full max-w-[92%] sm:max-w-[85%]">
            <BookingReceipt
              receipt={receipt}
              disabled={disabled}
              onConfirmPending={onConfirmPending}
              onChooseOtherSlot={onChooseOtherSlot}
              onViewInSchedule={onViewInSchedule}
            />
          </div>
        )}
      </div>
    </motion.article>
  );
};
