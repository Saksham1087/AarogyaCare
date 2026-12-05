import React, { useEffect, useMemo, useState } from 'react';
import { Bell, CalendarCheck2, MessageSquare, PhoneForwarded, Plus, Sparkles } from 'lucide-react';
import type { HandoffRecord, MessageReceiptRecord, WaitlistEntry } from '../../types';
import { api } from '../../api';
import {
  formatRelativeWait,
  sortHandoffsByUrgency,
  sortWaitlistByUrgency,
} from '../../utils/scheduleHelpers';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  SegmentedControl,
  Select,
  Table,
  type TableColumn,
} from '../ui';

interface FollowUpsViewProps {
  handoffs: HandoffRecord[];
  waitlist: WaitlistEntry[];
  messages: MessageReceiptRecord[];
  onRefresh: () => void;
}

type FollowUpsTab = 'handoffs' | 'callbacks' | 'waitlist' | 'messages';

export const FollowUpsView: React.FC<FollowUpsViewProps> = ({
  handoffs,
  waitlist,
  messages,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<FollowUpsTab>('handoffs');
  const [updatingHandoffId, setUpdatingHandoffId] = useState<string | null>(null);
  const [matchingWaitlist, setMatchingWaitlist] = useState(false);
  const [bookingWaitlistId, setBookingWaitlistId] = useState<string | null>(null);
  const [showAddWaitlist, setShowAddWaitlist] = useState(false);
  const [wlName, setWlName] = useState('');
  const [wlPhone, setWlPhone] = useState('');
  const [wlSpecialty, setWlSpecialty] = useState('General Medicine');
  const [wlUrgency, setWlUrgency] = useState<'priority' | 'routine'>('priority');
  const [wlReason, setWlReason] = useState('');
  const [savingWaitlist, setSavingWaitlist] = useState(false);
  const [banner, setBanner] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const deskHandoffs = useMemo(
    () => sortHandoffsByUrgency(handoffs.filter((h) => h.status !== 'callback_queued')),
    [handoffs]
  );

  const callbackItems = useMemo(
    () => sortHandoffsByUrgency(handoffs.filter((h) => h.status === 'callback_queued')),
    [handoffs]
  );

  const sortedWaitlist = useMemo(() => sortWaitlistByUrgency(waitlist), [waitlist]);

  const handleHandoffAction = async (id: string, status: HandoffRecord['status']) => {
    setBanner(null);
    setUpdatingHandoffId(id);
    try {
      await api.updateHandoffStatus(id, status);
      setBanner({
        type: 'info',
        text: status === 'resolved' ? 'Marked follow-up as resolved.' : 'Picked up call for desk follow-up.',
      });
      onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update follow-up status.',
      });
    } finally {
      setUpdatingHandoffId(null);
    }
  };

  const handleAutoMatchWaitlist = async () => {
    setMatchingWaitlist(true);
    setBanner(null);
    try {
      const res = await api.autoMatchWaitlist();
      setBanner({
        type: 'info',
        text:
          res.matchedCount > 0
            ? `Matched ${res.matchedCount} waiting patient(s) to open slots.`
            : 'No new matching open slots found right now.',
      });
      onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not match open slots.',
      });
    } finally {
      setMatchingWaitlist(false);
    }
  };

  const handleBookWaitlist = async (entry: WaitlistEntry) => {
    setBookingWaitlistId(entry.id);
    setBanner(null);
    try {
      const res = await api.bookWaitlistEntry(entry.id, entry.matchedSlotId);
      setBanner({
        type: 'info',
        text: `Booked ${res.appointment?.id ?? 'appointment'} for ${entry.patientName}.`,
      });
      onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not book matched slot.',
      });
    } finally {
      setBookingWaitlistId(null);
    }
  };

  const handleAddWaitlistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wlName.trim() || !wlPhone.trim()) {
      setBanner({ type: 'error', text: 'Enter both patient name and phone number.' });
      return;
    }
    setSavingWaitlist(true);
    setBanner(null);
    try {
      await api.joinWaitlist({
        patientName: wlName.trim(),
        phone: wlPhone.trim(),
        preferredSpecialty: wlSpecialty,
        urgency: wlUrgency,
        reason: wlReason.trim() || 'Earliest opening requested',
      });
      setWlName('');
      setWlPhone('');
      setWlReason('');
      setShowAddWaitlist(false);
      setBanner({ type: 'info', text: 'Added patient to the waitlist.' });
      onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not add patient to waitlist.',
      });
    } finally {
      setSavingWaitlist(false);
    }
  };

  const pendingHandoffCount = deskHandoffs.filter((h) => h.status !== 'resolved').length;
  const activeWaitlistCount = waitlist.filter((w) => w.status !== 'booked').length;

  const messageColumns: TableColumn<MessageReceiptRecord>[] = [
    {
      key: 'recipient',
      header: 'Patient phone',
      renderCell: (m) => <span className="font-mono text-ink">{m.phoneMasked}</span>,
    },
    {
      key: 'event',
      header: 'Notice type',
      renderCell: (m) => (
        <span>
          {m.event === 'booking_confirmed'
            ? 'Booking confirmation'
            : m.event === 'reschedule_confirmed'
              ? 'Reschedule notice'
              : m.event === 'waitlist_slot_opened'
                ? 'Waitlist slot alert'
                : 'Cancellation notice'}
        </span>
      ),
    },
    {
      key: 'appointment',
      header: 'Reference',
      renderCell: (m) => <span className="font-mono text-teal-text">{m.appointmentId}</span>,
    },
    {
      key: 'body',
      header: 'Message text',
      renderCell: (m) => <span className="text-slate">{m.body}</span>,
    },
    {
      key: 'mode',
      header: 'Channel',
      align: 'right',
      renderCell: () => <Badge tone="neutral">Mock SMS</Badge>,
    },
  ];

  const renderHandoffQueue = (items: HandoffRecord[], emptyTitle: string, emptyDescription: string) => {
    if (items.length === 0) {
      return (
        <EmptyState
          icon={<PhoneForwarded className="w-6 h-6" />}
          title={emptyTitle}
          description={emptyDescription}
        />
      );
    }

    return (
      <div className="divide-y divide-hairline bg-surface border border-hairline rounded-[var(--radius-panel)] overflow-hidden">
        {items.map((item) => {
          const isResolved = item.status === 'resolved';
          const isPickedUp = item.status === 'connected';
          const isCallback = item.status === 'callback_queued';
          const primaryActionLabel = isPickedUp ? 'Mark resolved' : 'Pick up';
          const nextStatus: HandoffRecord['status'] = isPickedUp ? 'resolved' : 'connected';

          return (
            <div
              key={item.id}
              className="p-5 flex flex-wrap items-start justify-between gap-4"
            >
              <div className="space-y-2 max-w-2xl min-w-0">
                <div className="flex flex-wrap items-center gap-2.5 text-sm">
                  <Badge
                    tone={
                      isResolved
                        ? 'confirmed'
                        : isCallback || item.status === 'pending'
                          ? 'attention'
                          : 'neutral'
                    }
                  >
                    {isCallback
                      ? `Callback (${item.callbackWindow ?? 'Within 15m'})`
                      : isPickedUp
                        ? 'In progress'
                        : isResolved
                          ? 'Resolved'
                          : 'Needs pickup'}
                  </Badge>
                  <span className="text-slate tabular-nums">
                    {isResolved ? 'Completed' : formatRelativeWait(item.createdAt, nowMs)}
                  </span>
                  {item.customerPhoneMasked && (
                    <span className="font-mono text-slate">{item.customerPhoneMasked}</span>
                  )}
                </div>

                <h3 className="text-lg font-semibold text-ink">{item.reason}</h3>
                <p className="text-base text-slate leading-relaxed">{item.summary}</p>
              </div>

              {!isResolved && (
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="primary"
                    size="md"
                    disabled={updatingHandoffId === item.id}
                    loading={updatingHandoffId === item.id}
                    onClick={() => handleHandoffAction(item.id, nextStatus)}
                  >
                    {primaryActionLabel}
                  </Button>
                  {!isPickedUp && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={updatingHandoffId === item.id}
                      onClick={() => handleHandoffAction(item.id, 'resolved')}
                    >
                      Mark resolved
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {banner && banner.type === 'error' && (
        <ErrorState
          message={banner.text}
          onRetry={() => setBanner(null)}
          retryLabel="Dismiss"
        />
      )}

      {banner && banner.type === 'info' && (
        <div
          role="status"
          className="px-4 py-3 rounded-[var(--radius-panel)] bg-teal-soft border border-teal text-sm font-medium text-teal-text flex items-center justify-between gap-3"
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="min-h-[44px] sm:min-h-[32px] px-2 inline-flex items-center text-sm font-semibold underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Segmented Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label="Follow-up queue sections"
          value={activeTab}
          onChange={(val) => setActiveTab(val as FollowUpsTab)}
          options={[
            { value: 'handoffs', label: `Handoffs (${pendingHandoffCount})` },
            { value: 'callbacks', label: `Callbacks (${callbackItems.length})` },
            { value: 'waitlist', label: `Waitlist (${activeWaitlistCount})` },
            { value: 'messages', label: `Messages (${messages.length})` },
          ]}
        />
      </div>

      {/* Handoffs Tab */}
      {activeTab === 'handoffs' &&
        renderHandoffQueue(
          deskHandoffs,
          'No desk handoffs waiting',
          'Calls escalated to a receptionist from Reception will appear here sorted by urgency.'
        )}

      {/* Callbacks Tab */}
      {activeTab === 'callbacks' &&
        renderHandoffQueue(
          callbackItems,
          'No callbacks requested',
          'When the desk is busy and a caller requests a callback, their details appear here.'
        )}

      {/* Waitlist Tab */}
      {activeTab === 'waitlist' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-base text-slate">
              Patients waiting for earlier openings. Priority requests are listed first.
            </p>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant="secondary"
                size="sm"
                loading={matchingWaitlist}
                onClick={handleAutoMatchWaitlist}
                leftIcon={<Sparkles className="w-4 h-4" />}
              >
                Match open slots
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setShowAddWaitlist((prev) => !prev)}
                leftIcon={<Plus className="w-4 h-4" />}
              >
                {showAddWaitlist ? 'Close form' : 'Add to waitlist'}
              </Button>
            </div>
          </div>

          {showAddWaitlist && (
            <form
              onSubmit={handleAddWaitlistSubmit}
              className="bg-surface border border-hairline rounded-[var(--radius-panel)] p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
            >
              <Input
                id="wl-name"
                label="Patient name"
                required
                value={wlName}
                onChange={(e) => setWlName(e.target.value)}
                placeholder="Kabir Nair"
              />
              <Input
                id="wl-phone"
                label="Phone number"
                required
                value={wlPhone}
                onChange={(e) => setWlPhone(e.target.value)}
                placeholder="9820199911"
              />
              <Select
                id="wl-spec"
                label="Department"
                value={wlSpecialty}
                onChange={(e) => setWlSpecialty(e.target.value)}
              >
                <option value="General Medicine">General Medicine</option>
                <option value="Cardiology">Cardiology</option>
                <option value="Dermatology">Dermatology</option>
              </Select>
              <Select
                id="wl-urgency"
                label="Priority"
                value={wlUrgency}
                onChange={(e) => setWlUrgency(e.target.value as 'priority' | 'routine')}
              >
                <option value="priority">Priority</option>
                <option value="routine">Routine</option>
              </Select>
              <div className="flex gap-2 items-end">
                <div className="flex-1 min-w-0">
                  <Input
                    id="wl-reason"
                    label="Reason"
                    value={wlReason}
                    onChange={(e) => setWlReason(e.target.value)}
                    placeholder="Earliest slot"
                  />
                </div>
                <Button type="submit" variant="primary" loading={savingWaitlist}>
                  Save
                </Button>
              </div>
            </form>
          )}

          {sortedWaitlist.length === 0 ? (
            <EmptyState
              icon={<Bell className="w-6 h-6" />}
              title="Waitlist is empty"
              description="Add a caller who needs an earlier opening, and they will automatically match when a slot frees up."
            />
          ) : (
            <div className="divide-y divide-hairline bg-surface border border-hairline rounded-[var(--radius-panel)] overflow-hidden">
              {sortedWaitlist.map((entry) => (
                <div
                  key={entry.id}
                  className="p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg font-semibold text-ink">
                        {entry.patientName}
                      </span>
                      <Badge tone={entry.urgency === 'priority' ? 'attention' : 'neutral'}>
                        {entry.urgency === 'priority' ? 'Priority' : 'Routine'}
                      </Badge>
                      <Badge
                        tone={
                          entry.status === 'booked'
                            ? 'confirmed'
                            : entry.status === 'notified'
                              ? 'confirmed'
                              : 'neutral'
                        }
                      >
                        {entry.status === 'booked'
                          ? 'Booked'
                          : entry.status === 'notified'
                            ? 'Opening matched'
                            : 'Waiting'}
                      </Badge>
                    </div>
                    <p className="text-base text-slate">
                      {entry.preferredSpecialty} · {entry.reason} ·{' '}
                      <span className="font-mono">{entry.phoneMasked}</span>
                    </p>
                    {entry.matchedSlotId && (
                      <p className="text-sm font-semibold text-teal-text">
                        Matched open slot: <span className="font-mono">{entry.matchedSlotId}</span>
                      </p>
                    )}
                  </div>

                  {entry.status !== 'booked' && entry.matchedSlotId && (
                    <Button
                      variant="primary"
                      size="md"
                      loading={bookingWaitlistId === entry.id}
                      onClick={() => handleBookWaitlist(entry)}
                      leftIcon={<CalendarCheck2 className="w-4 h-4" />}
                    >
                      Book matched slot
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Sent Messages Tab (Mock SMS Outbox clearly labeled) */}
      {activeTab === 'messages' && (
        <section className="bg-surface border border-hairline rounded-[var(--radius-panel)] overflow-hidden">
          <div className="px-5 py-4 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-ink">Sent confirmation messages</h2>
              <p className="text-sm text-slate">
                Simulated clinic SMS outbox — no external carrier messages are sent.
              </p>
            </div>
            <Badge tone="neutral">Mock outbox</Badge>
          </div>

          <Table
            caption="Simulated SMS outbox"
            columns={messageColumns}
            rows={messages}
            getRowKey={(m) => m.id}
            emptyState={
              <EmptyState
                icon={<MessageSquare className="w-6 h-6" />}
                title="No simulated messages sent yet"
                description="Mock confirmation SMS receipts appear here only after an appointment is booked, rescheduled, or cancelled."
              />
            }
          />
        </section>
      )}
    </div>
  );
};
