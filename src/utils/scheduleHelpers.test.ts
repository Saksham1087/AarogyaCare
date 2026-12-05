import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatHoldCountdown,
  formatRelativeWait,
  sortHandoffsByUrgency,
  sortWaitlistByUrgency,
} from './scheduleHelpers';
import type { HandoffRecord, WaitlistEntry } from '../types';

test('formatHoldCountdown formats remaining mm:ss and clamps at zero', () => {
  const base = Date.parse('2026-12-04T10:00:00Z');
  assert.equal(formatHoldCountdown('2026-12-04T10:01:45Z', base), '1:45');
  assert.equal(formatHoldCountdown('2026-12-04T09:59:50Z', base), '0:00');
});

test('formatRelativeWait returns concise reception wait string', () => {
  const base = Date.parse('2026-12-04T10:15:00Z');
  assert.equal(formatRelativeWait('2026-12-04T10:14:40Z', base), 'Just now');
  assert.equal(formatRelativeWait('2026-12-04T10:10:00Z', base), 'Waiting 5m');
});

test('sortHandoffsByUrgency puts pending and callback_queued ahead of resolved', () => {
  const items: HandoffRecord[] = [
    {
      id: 'H1',
      callId: 'C1',
      reason: 'Resolved call',
      summary: 'Done',
      status: 'resolved',
      humanAvailable: true,
      createdAt: '2026-12-04T09:00:00Z',
      updatedAt: '2026-12-04T09:05:00Z',
    },
    {
      id: 'H2',
      callId: 'C2',
      reason: 'Pending urgent call',
      summary: 'Waiting',
      status: 'pending',
      humanAvailable: true,
      createdAt: '2026-12-04T09:10:00Z',
      updatedAt: '2026-12-04T09:10:00Z',
    },
  ];
  const sorted = sortHandoffsByUrgency(items);
  assert.equal(sorted[0].id, 'H2');
  assert.equal(sorted[1].id, 'H1');
});

test('sortWaitlistByUrgency puts notified and priority ahead of routine waiting', () => {
  const entries: WaitlistEntry[] = [
    {
      id: 'W1',
      patientName: 'Routine Caller',
      phoneMasked: '***-0001',
      preferredSpecialty: 'General Medicine',
      urgency: 'routine',
      reason: 'Checkup',
      status: 'waiting',
      createdAt: '2026-12-04T09:00:00Z',
      updatedAt: '2026-12-04T09:00:00Z',
    },
    {
      id: 'W2',
      patientName: 'Priority Caller',
      phoneMasked: '***-0002',
      preferredSpecialty: 'Cardiology',
      urgency: 'priority',
      reason: 'Follow-up',
      status: 'notified',
      matchedSlotId: 'SLOT-01',
      createdAt: '2026-12-04T09:05:00Z',
      updatedAt: '2026-12-04T09:05:00Z',
    },
  ];
  const sorted = sortWaitlistByUrgency(entries);
  assert.equal(sorted[0].id, 'W2');
});
