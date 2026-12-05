import type { HandoffRecord, WaitlistEntry } from '../types';

export function formatHoldCountdown(heldUntilIso: string | undefined, nowMs: number): string {
  if (!heldUntilIso) return '2:00';
  const remainingSec = Math.max(0, Math.floor((new Date(heldUntilIso).getTime() - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatRelativeWait(createdAtIso: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(createdAtIso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `Waiting ${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `Waiting ${hrs}h ${mins % 60}m`;
}

const HANDOFF_RANK: Record<HandoffRecord['status'], number> = {
  pending: 0,
  callback_queued: 1,
  connected: 2,
  resolved: 3,
};

export function sortHandoffsByUrgency(handoffs: HandoffRecord[]): HandoffRecord[] {
  return [...handoffs].sort((a, b) => {
    const rankDiff = HANDOFF_RANK[a.status] - HANDOFF_RANK[b.status];
    if (rankDiff !== 0) return rankDiff;
    // Longest waiting first within same active status
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

export function sortWaitlistByUrgency(entries: WaitlistEntry[]): WaitlistEntry[] {
  const statusRank: Record<WaitlistEntry['status'], number> = {
    notified: 0,
    waiting: 1,
    booked: 2,
  };
  return [...entries].sort((a, b) => {
    const sDiff = statusRank[a.status] - statusRank[b.status];
    if (sDiff !== 0) return sDiff;
    if (a.urgency !== b.urgency) return a.urgency === 'priority' ? -1 : 1;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}
