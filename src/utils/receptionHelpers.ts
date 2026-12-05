import type { AppointmentRecord, SlotRecord, ToolCallTrace, TranscriptTurn } from '../types';

export interface DerivedTurnReceipt {
  kind: 'pending' | 'confirmed' | 'failed';
  action: 'book' | 'reschedule' | 'cancel';
  appointmentId?: string;
  slotId?: string;
  doctor?: string;
  date?: string;
  timeLabel?: string;
  patientName?: string;
  headline: string;
  detail: string;
}

export function formatCallDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function summarizeToolCallForReception(trace: ToolCallTrace): string {
  switch (trace.toolName) {
    case 'search_knowledge':
      return trace.status === 'success' ? 'Checked clinic guide' : 'Nothing found in clinic guide';
    case 'list_slots':
      return 'Checked open slots';
    case 'verify_caller':
      return trace.status === 'success' ? 'Caller verified' : 'Verification failed';
    case 'get_my_appointments':
      return trace.status === 'success' ? 'Loaded caller appointments' : 'Could not load appointments';
    case 'book_appointment':
      return trace.status === 'success'
        ? `Booked ${trace.committedRecordId ?? ''}`.trim()
        : "Couldn't confirm. Not booked yet.";
    case 'reschedule_appointment':
      return trace.status === 'success'
        ? `Rescheduled ${trace.committedRecordId ?? ''}`.trim()
        : "Couldn't reschedule. Not changed yet.";
    case 'cancel_appointment':
      return trace.status === 'success'
        ? `Cancelled ${trace.committedRecordId ?? ''}`.trim()
        : "Couldn't cancel. Still active.";
    case 'handoff_to_human':
      return 'Sent to follow-up queue';
    case 'triage_symptoms':
      return 'Checked symptom routing';
    case 'join_priority_waitlist':
      return 'Added to waitlist';
    default:
      return trace.resultSummary;
  }
}

export function deriveTurnReceipt(params: {
  turn: TranscriptTurn;
  isLatestAgentTurn: boolean;
  slots: SlotRecord[];
  appointments: AppointmentRecord[];
  patientName?: string;
  hasLaterCommittedWrite: boolean;
}): DerivedTurnReceipt | null {
  const { turn, isLatestAgentTurn, slots, appointments, patientName, hasLaterCommittedWrite } = params;
  if (turn.role !== 'agent') return null;

  const toolCalls = turn.toolCalls ?? [];
  const writeSuccess = [...toolCalls]
    .reverse()
    .find(
      (tc) =>
        (tc.toolName === 'book_appointment' ||
          tc.toolName === 'reschedule_appointment' ||
          tc.toolName === 'cancel_appointment') &&
        tc.status === 'success' &&
        Boolean(tc.committedRecordId)
    );

  if (writeSuccess) {
    const apptId = writeSuccess.committedRecordId!;
    const appt = appointments.find((a) => a.id === apptId);
    const slotIdFromArgs = typeof writeSuccess.argsMasked.slot_id === 'string'
      ? writeSuccess.argsMasked.slot_id
      : typeof writeSuccess.argsMasked.new_slot_id === 'string'
        ? writeSuccess.argsMasked.new_slot_id
        : undefined;
    const slot = slots.find((s) => s.id === (appt?.slotId ?? slotIdFromArgs));

    const action =
      writeSuccess.toolName === 'reschedule_appointment'
        ? 'reschedule'
        : writeSuccess.toolName === 'cancel_appointment'
          ? 'cancel'
          : 'book';

    const headline =
      action === 'reschedule' ? 'Rescheduled' : action === 'cancel' ? 'Cancelled' : 'Booked';

    return {
      kind: 'confirmed',
      action,
      appointmentId: apptId,
      slotId: appt?.slotId ?? slot?.id,
      doctor: appt?.doctor ?? slot?.doctor,
      date: appt?.date ?? slot?.date,
      timeLabel: appt?.timeLabel ?? slot?.timeLabel,
      patientName: appt?.customerName ?? patientName,
      headline,
      detail: writeSuccess.resultSummary,
    };
  }

  const writeFailure = [...toolCalls]
    .reverse()
    .find(
      (tc) =>
        (tc.toolName === 'book_appointment' ||
          tc.toolName === 'reschedule_appointment' ||
          tc.toolName === 'cancel_appointment') &&
        tc.status !== 'success'
    );

  if (writeFailure) {
    const action =
      writeFailure.toolName === 'reschedule_appointment'
        ? 'reschedule'
        : writeFailure.toolName === 'cancel_appointment'
          ? 'cancel'
          : 'book';
    return {
      kind: 'failed',
      action,
      patientName,
      headline: "Couldn't confirm. Not booked yet.",
      detail: writeFailure.resultSummary,
    };
  }

  // Pending confirmation panel before DB commit on the latest agent turn
  if (isLatestAgentTurn && !hasLaterCommittedWrite) {
    const asksConfirmation =
      /\b(confirm|shall i|would you like me to|want me to book|book this|reschedule this|cancel this|read back)\b/i.test(
        turn.text
      );
    const slotMatch = turn.text.match(/\b(SLOT-\d+)\b/i);
    if (asksConfirmation && slotMatch) {
      const slot = slots.find((s) => s.id.toUpperCase() === slotMatch[1].toUpperCase());
      if (slot) {
        return {
          kind: 'pending',
          action: /\breschedule\b/i.test(turn.text) ? 'reschedule' : 'book',
          slotId: slot.id,
          doctor: slot.doctor,
          date: slot.date,
          timeLabel: slot.timeLabel,
          patientName: patientName ?? 'Caller',
          headline: 'Confirm before booking',
          detail: 'Review details with the caller before saving to the clinic schedule.',
        };
      }
    }
  }

  return null;
}
