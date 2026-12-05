import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveTurnReceipt, formatCallDuration, summarizeToolCallForReception } from './receptionHelpers';
import type { AppointmentRecord, SlotRecord, TranscriptTurn } from '../types';

const SAMPLE_SLOTS: SlotRecord[] = [
  {
    id: 'SLOT-02',
    date: '2026-12-04',
    timeLabel: '11:30 AM',
    startsAt: '2026-12-04T11:30:00',
    doctor: 'Dr. Meera Nair',
    specialty: 'General Medicine',
    status: 'available',
  },
];

const SAMPLE_APPOINTMENTS: AppointmentRecord[] = [
  {
    id: 'APT-2041',
    customerId: 'CUST-101',
    customerName: 'Priya Sharma',
    customerPhoneMasked: '***-4102',
    slotId: 'SLOT-02',
    startsAt: '2026-12-04T11:30:00',
    date: '2026-12-04',
    timeLabel: '11:30 AM',
    doctor: 'Dr. Meera Nair',
    specialty: 'General Medicine',
    reason: 'Routine checkup',
    status: 'confirmed',
    idempotencyKey: 'k1',
    createdAt: '2026-12-04T10:00:00Z',
    updatedAt: '2026-12-04T10:00:00Z',
  },
];

test('formatCallDuration formats mm:ss with zero padding', () => {
  assert.equal(formatCallDuration(0), '00:00');
  assert.equal(formatCallDuration(74), '01:14');
  assert.equal(formatCallDuration(-5), '00:00');
});

test('deriveTurnReceipt returns confirmed receipt only after committed DB tool success', () => {
  const turn: TranscriptTurn = {
    id: 't1',
    role: 'agent',
    text: 'Your appointment APT-2041 is confirmed.',
    timestamp: '2026-12-04T10:00:00Z',
    toolCalls: [
      {
        id: 'tc1',
        toolName: 'book_appointment',
        viaMcp: true,
        argsMasked: { slot_id: 'SLOT-02' },
        status: 'success',
        durationMs: 12,
        committedRecordId: 'APT-2041',
        resultSummary: 'Booked slot SLOT-02',
        timestamp: '2026-12-04T10:00:00Z',
      },
    ],
  };

  const receipt = deriveTurnReceipt({
    turn,
    isLatestAgentTurn: true,
    slots: SAMPLE_SLOTS,
    appointments: SAMPLE_APPOINTMENTS,
    patientName: 'Priya Sharma',
    hasLaterCommittedWrite: false,
  });

  assert.ok(receipt);
  assert.equal(receipt.kind, 'confirmed');
  assert.equal(receipt.headline, 'Booked');
  assert.equal(receipt.appointmentId, 'APT-2041');
  assert.equal(receipt.doctor, 'Dr. Meera Nair');
});

test('deriveTurnReceipt returns failed receipt when booking times out or contends', () => {
  const turn: TranscriptTurn = {
    id: 't2',
    role: 'agent',
    text: 'I could not complete that booking yet.',
    timestamp: '2026-12-04T10:00:00Z',
    toolCalls: [
      {
        id: 'tc2',
        toolName: 'book_appointment',
        viaMcp: true,
        argsMasked: { slot_id: 'SLOT-02' },
        status: 'timeout',
        durationMs: 25,
        resultSummary: 'Booking request timed out before database confirmation.',
        timestamp: '2026-12-04T10:00:00Z',
      },
    ],
  };

  const receipt = deriveTurnReceipt({
    turn,
    isLatestAgentTurn: true,
    slots: SAMPLE_SLOTS,
    appointments: [],
    hasLaterCommittedWrite: false,
  });

  assert.ok(receipt);
  assert.equal(receipt.kind, 'failed');
  assert.equal(receipt.headline, "Couldn't confirm. Not booked yet.");
});

test('deriveTurnReceipt surfaces pending confirmation card before commit when slot is proposed', () => {
  const turn: TranscriptTurn = {
    id: 't3',
    role: 'agent',
    text: 'Shall I confirm SLOT-02 with Dr. Meera Nair on 2026-12-04 at 11:30 AM?',
    timestamp: '2026-12-04T10:00:00Z',
  };

  const receipt = deriveTurnReceipt({
    turn,
    isLatestAgentTurn: true,
    slots: SAMPLE_SLOTS,
    appointments: [],
    patientName: 'Priya Sharma',
    hasLaterCommittedWrite: false,
  });

  assert.ok(receipt);
  assert.equal(receipt.kind, 'pending');
  assert.equal(receipt.slotId, 'SLOT-02');
  assert.equal(receipt.doctor, 'Dr. Meera Nair');
});

test('summarizeToolCallForReception uses plain front-desk wording', () => {
  assert.equal(
    summarizeToolCallForReception({
      id: 'x',
      toolName: 'book_appointment',
      viaMcp: true,
      argsMasked: {},
      status: 'timeout',
      durationMs: 10,
      resultSummary: 'TIMEOUT',
      timestamp: '2026-12-04T10:00:00Z',
    }),
    "Couldn't confirm. Not booked yet."
  );
});
