import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, Clock, Copy, RefreshCw, RotateCcw, Search } from 'lucide-react';
import type {
  AppointmentRecord,
  PublicCustomer,
  SlotRecord,
} from '../../types';
import { api } from '../../api';
import { formatHoldCountdown } from '../../utils/scheduleHelpers';
import {
  Badge,
  Button,
  Dialog,
  Drawer,
  EmptyState,
  ErrorState,
  Input,
  SegmentedControl,
  Select,
  Skeleton,
  Table,
  type TableColumn,
} from '../ui';
import { SlotChip } from './SlotChip';

interface ScheduleViewProps {
  customers: PublicCustomer[];
  slots: SlotRecord[];
  appointments: AppointmentRecord[];
  loading: boolean;
  onRefresh: () => void;
}

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  customers,
  slots,
  appointments,
  loading,
  onRefresh,
}) => {
  const [slotFilter, setSlotFilter] = useState<'all' | 'available' | 'held' | 'booked'>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Tick every second only when there is at least one held slot
  const hasHeldSlots = slots.some((s) => s.status === 'held');
  useEffect(() => {
    if (!hasHeldSlots) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasHeldSlots]);

  const uniqueDates = useMemo(() => {
    const set = new Set<string>();
    for (const slot of slots) set.add(slot.date);
    return Array.from(set).sort();
  }, [slots]);

  const appointmentBySlotId = useMemo(() => {
    const map = new Map<string, AppointmentRecord>();
    for (const appt of appointments) {
      if (appt.status !== 'cancelled') {
        map.set(appt.slotId, appt);
      }
    }
    return map;
  }, [appointments]);

  const filteredSlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return slots
      .filter((s) => {
        if (slotFilter !== 'all' && s.status !== slotFilter) return false;
        if (dateFilter !== 'all' && s.date !== dateFilter) return false;
        if (!q) return true;
        const appt = appointmentBySlotId.get(s.id);
        return (
          s.id.toLowerCase().includes(q) ||
          s.doctor.toLowerCase().includes(q) ||
          s.specialty.toLowerCase().includes(q) ||
          s.timeLabel.toLowerCase().includes(q) ||
          (appt?.customerName.toLowerCase().includes(q) ?? false) ||
          (appt?.id.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  }, [slots, slotFilter, dateFilter, searchQuery, appointmentBySlotId]);

  // Group slots by doctor for desktop day view
  const doctorGroups = useMemo(() => {
    const groups = new Map<
      string,
      { doctor: string; specialty: string; slots: SlotRecord[] }
    >();
    for (const slot of filteredSlots) {
      const existing = groups.get(slot.doctor);
      if (existing) {
        existing.slots.push(slot);
      } else {
        groups.set(slot.doctor, {
          doctor: slot.doctor,
          specialty: slot.specialty,
          slots: [slot],
        });
      }
    }
    return Array.from(groups.values());
  }, [filteredSlots]);

  const selectedSlot = useMemo(
    () => slots.find((s) => s.id === selectedSlotId) ?? null,
    [slots, selectedSlotId]
  );
  const selectedSlotAppt = selectedSlot ? appointmentBySlotId.get(selectedSlot.id) : undefined;

  const handleSlotHoldToggle = async (slot: SlotRecord) => {
    setBusySlotId(slot.id);
    setBanner(null);
    try {
      if (slot.status === 'held') {
        await api.releaseSlotHold(slot.id);
        setBanner({ type: 'info', text: `Released hold on ${slot.timeLabel} (${slot.doctor}).` });
      } else {
        await api.holdSlot(slot.id, 'OPERATOR-DESK', 120);
        setBanner({
          type: 'info',
          text: `Held ${slot.timeLabel} with ${slot.doctor} for 2 minutes.`,
        });
      }
      onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update slot hold.',
      });
    } finally {
      setBusySlotId(null);
    }
  };

  const handleConfirmReset = async () => {
    setResetting(true);
    setBanner(null);
    try {
      await api.resetClinicSandbox();
      setResetDialogOpen(false);
      setSelectedSlotId(null);
      setBanner({
        type: 'info',
        text: 'Demo clinic data restored to the default schedule and appointments.',
      });
      onRefresh();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to reset demo clinic.',
      });
    } finally {
      setResetting(false);
    }
  };

  const handleCopyAppointmentId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const availableCount = slots.filter((s) => s.status === 'available').length;
  const heldCount = slots.filter((s) => s.status === 'held').length;
  const activeAppointments = appointments.filter((a) => a.status !== 'cancelled').length;

  const appointmentColumns: TableColumn<AppointmentRecord>[] = [
    {
      key: 'id',
      header: 'Booking ID',
      renderCell: (appt) => (
        <button
          type="button"
          onClick={() => handleCopyAppointmentId(appt.id)}
          aria-label={`Copy booking ID ${appt.id}`}
          className="min-h-[44px] sm:min-h-[36px] px-2.5 py-1 rounded-[var(--radius-control)] border border-hairline bg-surface-subtle font-mono text-sm text-ink inline-flex items-center gap-1.5 cursor-pointer"
        >
          <span>{appt.id}</span>
          {copiedId === appt.id ? (
            <Check className="w-3.5 h-3.5 text-teal-text" aria-hidden="true" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-slate" aria-hidden="true" />
          )}
        </button>
      ),
    },
    {
      key: 'patient',
      header: 'Patient',
      renderCell: (appt) => (
        <div>
          <div className="font-semibold text-ink">{appt.customerName}</div>
          <div className="text-sm text-slate font-mono">{appt.customerPhoneMasked}</div>
        </div>
      ),
    },
    {
      key: 'doctor',
      header: 'Doctor',
      renderCell: (appt) => (
        <div>
          <div className="font-medium text-ink">{appt.doctor}</div>
          <div className="text-sm text-slate">{appt.specialty}</div>
        </div>
      ),
    },
    {
      key: 'time',
      header: 'Date & time',
      numeric: true,
      renderCell: (appt) => (
        <div className="text-ink tabular-nums">
          {appt.date} · {appt.timeLabel}
        </div>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      hideOnMobile: true,
      renderCell: (appt) => <span className="text-slate">{appt.reason}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      align: 'right',
      renderCell: (appt) => (
        <Badge
          tone={
            appt.status === 'confirmed'
              ? 'confirmed'
              : appt.status === 'rescheduled'
                ? 'attention'
                : 'neutral'
          }
        >
          {appt.status === 'confirmed'
            ? 'Booked'
            : appt.status === 'rescheduled'
              ? 'Rescheduled'
              : 'Cancelled'}
        </Badge>
      ),
    },
  ];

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

      {/* Calm Schedule Summary & Desk Actions */}
      <section className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-hairline">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-base tabular-nums">
          <span>
            <strong className="font-semibold text-ink">{availableCount}</strong>{' '}
            <span className="text-slate">available slots</span>
          </span>
          <span>
            <strong className="font-semibold text-ink">{heldCount}</strong>{' '}
            <span className="text-slate">held</span>
          </span>
          <span>
            <strong className="font-semibold text-ink">{activeAppointments}</strong>{' '}
            <span className="text-slate">active bookings</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={onRefresh}
            leftIcon={<RefreshCw className="w-4 h-4" />}
          >
            Refresh
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setResetDialogOpen(true)}
            leftIcon={<RotateCcw className="w-4 h-4" />}
          >
            Reset demo clinic
          </Button>
        </div>
      </section>

      {/* Search and Filters */}
      <section aria-label="Doctor day schedule" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3 flex-1 min-w-[240px]">
            <div className="w-full sm:w-64">
              <Input
                id="schedule-search"
                label="Search doctor, patient, or slot"
                hideLabel
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search doctor, patient, or slot..."
                leadingIcon={<Search className="w-4 h-4" />}
              />
            </div>

            {uniqueDates.length > 1 && (
              <div className="w-full sm:w-44">
                <Select
                  id="schedule-date-filter"
                  label="Filter by day"
                  hideLabel
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                >
                  <option value="all">All days</option>
                  {uniqueDates.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </div>

          <SegmentedControl
            label="Filter slots by status"
            value={slotFilter}
            onChange={(val) =>
              setSlotFilter(val as 'all' | 'available' | 'held' | 'booked')
            }
            options={[
              { value: 'all', label: 'All' },
              { value: 'available', label: 'Available' },
              { value: 'held', label: 'Held' },
              { value: 'booked', label: 'Booked' },
            ]}
          />
        </div>

        {/* Loading / Empty / Day View */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Skeleton rows={4} />
            <Skeleton rows={4} />
            <Skeleton rows={4} />
          </div>
        ) : filteredSlots.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="w-6 h-6" />}
            title="No slots match this view"
            description="Try clearing your search or switching the status filter to All."
            actionLabel={
              slotFilter !== 'all' || dateFilter !== 'all' || searchQuery.trim()
                ? 'Clear filters'
                : undefined
            }
            onAction={() => {
              setSlotFilter('all');
              setDateFilter('all');
              setSearchQuery('');
            }}
          />
        ) : (
          <>
            {/* Desktop Day View Grouped by Doctor */}
            <div className="hidden md:grid md:grid-cols-2 xl:grid-cols-3 gap-5">
              {doctorGroups.map((group) => {
                const openInGroup = group.slots.filter((s) => s.status === 'available').length;
                return (
                  <section
                    key={group.doctor}
                    className="bg-surface border border-hairline rounded-[var(--radius-panel)] p-4 space-y-3"
                  >
                    <div className="pb-3 border-b border-hairline flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-semibold text-ink">{group.doctor}</h2>
                        <p className="text-sm text-slate">{group.specialty}</p>
                      </div>
                      <Badge tone={openInGroup > 0 ? 'confirmed' : 'neutral'}>
                        {openInGroup} open
                      </Badge>
                    </div>

                    <div className="space-y-2">
                      {group.slots.map((slot) => (
                        <SlotChip
                          key={slot.id}
                          slot={slot}
                          appointment={appointmentBySlotId.get(slot.id)}
                          nowMs={nowMs}
                          selected={selectedSlotId === slot.id}
                          onSelect={(s) => setSelectedSlotId(s.id)}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>

            {/* Mobile Time-Ordered Slot List */}
            <div className="md:hidden divide-y divide-hairline bg-surface border border-hairline rounded-[var(--radius-panel)] overflow-hidden">
              {filteredSlots.map((slot) => {
                const appt = appointmentBySlotId.get(slot.id);
                const countdown =
                  slot.status === 'held' ? formatHoldCountdown(slot.heldUntil, nowMs) : null;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => setSelectedSlotId(slot.id)}
                    className="w-full min-h-[60px] p-4 text-left flex items-center justify-between gap-3 hover:bg-surface-subtle cursor-pointer"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 text-base font-semibold text-ink tabular-nums">
                        <span>{slot.timeLabel}</span>
                        <span className="text-sm font-normal text-slate">{slot.date}</span>
                      </div>
                      <p className="text-sm text-slate truncate">
                        {slot.doctor} · {slot.specialty}
                      </p>
                      {appt && (
                        <p className="text-sm text-ink truncate">
                          Patient: {appt.customerName}
                        </p>
                      )}
                    </div>

                    <Badge
                      tone={
                        slot.status === 'available'
                          ? 'confirmed'
                          : slot.status === 'held'
                            ? 'attention'
                            : 'neutral'
                      }
                    >
                      {slot.status === 'available'
                        ? 'Available'
                        : slot.status === 'held'
                          ? `Held ${countdown}`
                          : 'Booked'}
                    </Badge>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Booked Appointments List */}
      <section className="bg-surface border border-hairline rounded-[var(--radius-panel)] overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-ink">Appointments</h2>
            <p className="text-sm text-slate">
              Bookings saved in the clinic schedule.
            </p>
          </div>
          <Badge tone="neutral">Demo data</Badge>
        </div>

        <Table
          caption="Clinic appointments"
          columns={appointmentColumns}
          rows={appointments}
          getRowKey={(appt) => appt.id}
          emptyState={
            <EmptyState
              icon={<CalendarDays className="w-6 h-6" />}
              title="No appointments yet"
              description="Bookings made from Reception will appear here right away."
            />
          }
        />
      </section>

      {/* Quiet Demo Patient Reference */}
      <section className="bg-surface border border-hairline rounded-[var(--radius-panel)] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-ink">Demo patients</h2>
            <p className="text-sm text-slate">
              Sample caller phone numbers and 4-digit PINs for testing Reception verification.
            </p>
          </div>
          <Badge tone="neutral">Demo data</Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {customers.map((c) => (
            <div
              key={c.id}
              className="p-3.5 rounded-[var(--radius-control)] border border-hairline bg-surface-subtle space-y-1 text-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink">{c.name}</span>
                <span className="text-slate">
                  {c.preferredLanguage === 'hinglish' ? 'Hinglish' : 'English'}
                </span>
              </div>
              <p className="font-mono text-ink">{c.demoHint ?? c.phoneMasked}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Slot Detail Side Panel Drawer */}
      <Drawer
        open={Boolean(selectedSlot)}
        onClose={() => setSelectedSlotId(null)}
        title={selectedSlot ? `${selectedSlot.timeLabel} · ${selectedSlot.doctor}` : 'Slot details'}
        subtitle={selectedSlot ? `${selectedSlot.date} · ${selectedSlot.specialty}` : undefined}
      >
        {selectedSlot && (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-hairline">
              <div className="space-y-0.5">
                <span className="text-sm text-slate">Slot ID</span>
                <p className="font-mono text-base font-semibold text-ink">{selectedSlot.id}</p>
              </div>
              <Badge
                tone={
                  selectedSlot.status === 'available'
                    ? 'confirmed'
                    : selectedSlot.status === 'held'
                      ? 'attention'
                      : 'neutral'
                }
              >
                {selectedSlot.status === 'available'
                  ? 'Available'
                  : selectedSlot.status === 'held'
                    ? `Held (${formatHoldCountdown(selectedSlot.heldUntil, nowMs)})`
                    : 'Booked'}
              </Badge>
            </div>

            {selectedSlotAppt ? (
              <div className="rounded-[var(--radius-panel)] border border-hairline bg-surface-subtle p-4 space-y-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-semibold text-ink">
                    {selectedSlotAppt.customerName}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyAppointmentId(selectedSlotAppt.id)}
                    className="min-h-[44px] sm:min-h-[36px] px-2.5 py-1 rounded-[var(--radius-control)] border border-hairline bg-surface font-mono text-ink inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{selectedSlotAppt.id}</span>
                    {copiedId === selectedSlotAppt.id ? (
                      <Check className="w-3.5 h-3.5 text-teal-text" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <p className="text-slate font-mono">{selectedSlotAppt.customerPhoneMasked}</p>
                <p className="text-ink">
                  <span className="text-slate">Visit reason: </span>
                  {selectedSlotAppt.reason}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-base text-slate">
                  {selectedSlot.status === 'held'
                    ? 'This slot is temporarily held while confirming with a caller.'
                    : 'This slot is open for booking. You can place a 2-minute hold while talking with a patient.'}
                </p>

                <Button
                  variant={selectedSlot.status === 'held' ? 'secondary' : 'primary'}
                  disabled={busySlotId === selectedSlot.id}
                  loading={busySlotId === selectedSlot.id}
                  onClick={() => handleSlotHoldToggle(selectedSlot)}
                  leftIcon={<Clock className="w-4 h-4" />}
                >
                  {selectedSlot.status === 'held' ? 'Release hold' : 'Hold for 2 minutes'}
                </Button>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Reset Confirmation Dialog */}
      <Dialog
        open={resetDialogOpen}
        onClose={() => setResetDialogOpen(false)}
        title="Reset demo clinic schedule?"
        subtitle="This restores all sample appointments, slots, and simulated messages."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setResetDialogOpen(false)}
              disabled={resetting}
            >
              Keep current data
            </Button>
            <Button
              variant="danger"
              loading={resetting}
              onClick={handleConfirmReset}
            >
              {resetting ? 'Resetting...' : 'Reset demo clinic'}
            </Button>
          </>
        }
      >
        <p className="text-base text-slate">
          Any bookings, holds, or waitlist updates made during this session will be replaced with the original sample schedule.
        </p>
      </Dialog>
    </div>
  );
};
