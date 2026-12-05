import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Clock, Plus, RefreshCw, RotateCcw, Search, Sparkles } from 'lucide-react';
import type {
  AppointmentRecord,
  MessageReceiptRecord,
  PublicCustomer,
  SlotRecord,
  WaitlistEntry,
} from '../types';
import { api } from '../api';

interface AppointmentsViewProps {
  customers: PublicCustomer[];
  slots: SlotRecord[];
  appointments: AppointmentRecord[];
  messages: MessageReceiptRecord[];
  waitlist: WaitlistEntry[];
  loading: boolean;
  onRefresh: () => void;
}

export const AppointmentsView: React.FC<AppointmentsViewProps> = ({
  customers,
  slots,
  appointments,
  messages,
  waitlist,
  loading,
  onRefresh,
}) => {
  const [slotFilter, setSlotFilter] = useState<'all' | 'available' | 'held' | 'booked'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [resetting, setResetting] = useState(false);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);
  const [matchingWaitlist, setMatchingWaitlist] = useState(false);
  const [bookingWaitlistId, setBookingWaitlistId] = useState<string | null>(null);
  const [showAddWaitlist, setShowAddWaitlist] = useState(false);
  const [wlName, setWlName] = useState('');
  const [wlPhone, setWlPhone] = useState('');
  const [wlSpecialty, setWlSpecialty] = useState('General Medicine');
  const [wlUrgency, setWlUrgency] = useState<'priority' | 'routine'>('priority');
  const [wlReason, setWlReason] = useState('');
  const [savingWaitlist, setSavingWaitlist] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const filteredSlots = useMemo(() => {
    return slots.filter((s) => {
      if (slotFilter !== 'all' && s.status !== slotFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          s.id.toLowerCase().includes(q) ||
          s.doctor.toLowerCase().includes(q) ||
          s.specialty.toLowerCase().includes(q) ||
          s.date.includes(q)
        );
      }
      return true;
    });
  }, [slots, slotFilter, searchQuery]);

  const handleReset = async () => {
    setResetting(true);
    setBannerMsg(null);
    try {
      await api.resetClinicSandbox();
      setBannerMsg({ type: 'info', text: 'Sandbox database restored to initial demo appointments and slots.' });
      onRefresh();
    } catch (err) {
      setBannerMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to reset clinic sandbox.',
      });
    } finally {
      setResetting(false);
    }
  };

  const handleSlotHoldToggle = async (slot: SlotRecord) => {
    setBusySlotId(slot.id);
    setBannerMsg(null);
    try {
      if (slot.status === 'held') {
        await api.releaseSlotHold(slot.id);
        setBannerMsg({ type: 'info', text: `Released soft lock on ${slot.id} — slot is open again.` });
      } else {
        await api.holdSlot(slot.id, 'OPERATOR-DESK', 120);
        setBannerMsg({ type: 'info', text: `Placed 120s atomic soft lock on ${slot.id} (${slot.timeLabel}).` });
      }
      onRefresh();
    } catch (err) {
      setBannerMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update slot hold state.',
      });
    } finally {
      setBusySlotId(null);
    }
  };

  const handleAutoMatchWaitlist = async () => {
    setMatchingWaitlist(true);
    setBannerMsg(null);
    try {
      const res = await api.autoMatchWaitlist();
      setBannerMsg({
        type: 'info',
        text:
          res.matchedCount > 0
            ? `Auto-matched ${res.matchedCount} waitlist patient(s) to open slots and queued SMS alerts.`
            : 'All waiting patients are already matched or no open matching slots are available.',
      });
      onRefresh();
    } catch (err) {
      setBannerMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Waitlist auto-match failed.',
      });
    } finally {
      setMatchingWaitlist(false);
    }
  };

  const handleBookWaitlist = async (entry: WaitlistEntry) => {
    setBookingWaitlistId(entry.id);
    setBannerMsg(null);
    try {
      const res = await api.bookWaitlistEntry(entry.id, entry.matchedSlotId);
      setBannerMsg({
        type: 'info',
        text: `Confirmed ${res.appointment?.id ?? 'appointment'} from Priority Waitlist for ${entry.patientName}.`,
      });
      onRefresh();
    } catch (err) {
      setBannerMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not book matched waitlist slot.',
      });
    } finally {
      setBookingWaitlistId(null);
    }
  };

  const handleJoinWaitlistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wlName.trim() || !wlPhone.trim()) {
      setBannerMsg({ type: 'error', text: 'Patient name and phone number are required for waitlist.' });
      return;
    }
    setSavingWaitlist(true);
    setBannerMsg(null);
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
      setBannerMsg({ type: 'info', text: 'Added patient to Priority Waitlist.' });
      onRefresh();
    } catch (err) {
      setBannerMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to add waitlist entry.',
      });
    } finally {
      setSavingWaitlist(false);
    }
  };

  const availableCount = slots.filter((s) => s.status === 'available').length;
  const activeAppointments = appointments.filter((a) => a.status !== 'cancelled').length;

  return (
    <div className="space-y-6">
      <AnimatePresence>
        {bannerMsg && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            role={bannerMsg.type === 'error' ? 'alert' : 'status'}
            className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              bannerMsg.type === 'error'
                ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900/70 text-red-800 dark:text-red-200'
                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            <span className="font-medium">{bannerMsg.text}</span>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
              className="font-semibold underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Unified Divided KPI Strip */}
      <div className="ios-card grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Committed Active Appointments</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">{activeAppointments}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Backed by atomic idempotency keys</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Open Clinic Slots</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {availableCount}{' '}
            <span className="text-sm font-normal text-slate-400 dark:text-slate-500">/ {slots.length}</span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Locked atomically during booking</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Registered Patient Profiles</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">{customers.length}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">PINs salted &amp; scrypt-hashed at rest</p>
        </div>
      </div>

      {/* Committed Appointments Table */}
      <section className="ios-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Committed Appointments Ledger</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Every spoken confirmation corresponds to a verified row here.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={resetting}
              onClick={handleReset}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{resetting ? 'Resetting...' : 'Reset Sandbox DB'}</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-6">Appointment ID</th>
                <th className="py-3 px-4">Patient (Masked)</th>
                <th className="py-3 px-4">Doctor &amp; Slot</th>
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Reason</th>
                <th className="py-3 px-6 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 px-6 text-center text-slate-500 dark:text-slate-400 text-xs">
                    Loading clinic appointments...
                  </td>
                </tr>
              ) : appointments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-6 text-center text-slate-500 dark:text-slate-400 text-xs">
                    No appointments committed yet. Book one from the Voice Desk or run T03 in the Test Suite.
                  </td>
                </tr>
              ) : (
                appointments.map((appt) => (
                  <tr key={appt.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-6 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                      {appt.id}
                    </td>
                    <td className="py-3.5 px-4 text-slate-900 dark:text-slate-100">
                      <div className="font-medium whitespace-nowrap">{appt.customerName}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
                        {appt.customerId} · {appt.customerPhoneMasked}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-900 dark:text-slate-100">
                      <div className="font-medium whitespace-nowrap">{appt.doctor}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap">
                        {appt.slotId} · {appt.specialty}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {appt.date} · {appt.timeLabel}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 max-w-xs truncate" title={appt.reason}>
                      {appt.reason}
                    </td>
                    <td className="py-3.5 px-6 text-right text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          appt.status === 'confirmed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : appt.status === 'rescheduled'
                              ? 'text-[#0F766E] dark:text-teal-400'
                              : 'text-slate-400 dark:text-slate-500'
                        }
                      >
                        {appt.status === 'confirmed'
                          ? 'Confirmed'
                          : appt.status === 'rescheduled'
                            ? 'Rescheduled'
                            : 'Cancelled'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Clinic Slot Inventory + Demo Caller Reference */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-9 ios-card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Clinic Slot Inventory</h2>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <label htmlFor="slot-search" className="sr-only">
                  Filter clinic slots
                </label>
                <input
                  id="slot-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search doctor or slot..."
                  className="ios-input pl-8 pr-3 py-1.5 text-xs w-44 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>

              <div className="ios-segmented flex items-center gap-0.5">
                {(['all', 'available', 'held', 'booked'] as const).map((status) => {
                  const active = slotFilter === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setSlotFilter(status)}
                      className={`relative px-3 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                        active
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="slot-filter-pill"
                          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                          className="absolute inset-0 ios-segmented-item-active"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">
                        {status === 'all'
                          ? 'All'
                          : status === 'available'
                            ? 'Available'
                            : status === 'held'
                              ? 'Held'
                              : 'Booked'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-5 pr-2.5">Slot ID</th>
                  <th className="py-2.5 px-2.5">Date &amp; Time</th>
                  <th className="py-2.5 px-2.5">Doctor</th>
                  <th className="py-2.5 px-2.5">Specialty</th>
                  <th className="py-2.5 px-2.5">Availability</th>
                  <th className="py-2.5 pl-2.5 pr-5 text-right">Lock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {filteredSlots.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 px-5 text-center text-slate-500 dark:text-slate-400">
                      <p>No slots match your current filter.</p>
                      {(slotFilter !== 'all' || searchQuery.trim()) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSlotFilter('all');
                            setSearchQuery('');
                          }}
                          className="mt-2.5 px-3.5 py-1.5 font-medium text-[#0F766E] dark:text-teal-300 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          Clear filters
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredSlots.map((slot) => (
                    <tr key={slot.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 pl-5 pr-2.5 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{slot.id}</td>
                      <td className="py-3 px-2.5 font-mono text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {slot.date} · {slot.timeLabel}
                      </td>
                      <td className="py-3 px-2.5 text-slate-900 dark:text-slate-100 font-medium whitespace-nowrap">{slot.doctor}</td>
                      <td className="py-3 px-2.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">{slot.specialty}</td>
                      <td className="py-3 px-2.5 font-semibold whitespace-nowrap">
                        <span
                          className={
                            slot.status === 'available'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : slot.status === 'held'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-400 dark:text-slate-500'
                          }
                        >
                          {slot.status === 'available'
                            ? 'Available'
                            : slot.status === 'held'
                              ? 'Held (2m)'
                              : 'Booked'}
                        </span>
                      </td>
                      <td className="py-3 pl-2.5 pr-5 text-right whitespace-nowrap">
                        {slot.status !== 'booked' ? (
                          <button
                            type="button"
                            disabled={busySlotId === slot.id}
                            onClick={() => handleSlotHoldToggle(slot)}
                            className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#0F766E] dark:hover:border-teal-500 hover:text-[#0F766E] dark:hover:text-teal-300 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <Clock className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                            <span>
                              {busySlotId === slot.id
                                ? 'Updating...'
                                : slot.status === 'held'
                                  ? 'Release'
                                  : 'Hold 2m'}
                            </span>
                          </button>
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Demo Caller Credentials for Testing */}
        <aside className="xl:col-span-3 ios-card p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Sandbox Patient Profiles</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            Test credentials for live Voice Desk calls (T03, T05, T10).
          </p>
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {customers.map((c) => (
              <div key={c.id} className="py-3 first:pt-0 last:pb-0 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{c.name}</span>
                  <span className="font-mono text-slate-400 dark:text-slate-500">{c.id}</span>
                </div>
                <div className="text-slate-700 dark:text-slate-300 mt-0.5 font-mono tabular-nums">
                  {c.demoHint ?? c.phoneMasked}
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                  Masked: <span className="font-mono">{c.phoneMasked}</span> ·{' '}
                  {c.preferredLanguage === 'hinglish' ? 'Hinglish' : 'English'}
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>

      {/* Smart Priority Waitlist & Instant Cancellation Auto-Match */}
      <section className="ios-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Smart Priority Waitlist &amp; Auto-Match</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Cancelled or rescheduled slots automatically match and alert waiting priority patients.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={matchingWaitlist}
              onClick={handleAutoMatchWaitlist}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" />
              <span>{matchingWaitlist ? 'Matching...' : 'Auto-Match Open Slots'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddWaitlist((prev) => !prev)}
              className="px-3.5 py-2 text-xs font-semibold bg-[#0F766E] dark:bg-teal-600 text-white rounded-lg hover:bg-[#0D655E] dark:hover:bg-teal-500 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddWaitlist ? 'Cancel' : 'Add to Waitlist'}</span>
            </button>
          </div>
        </div>

        <AnimatePresence>
          {showAddWaitlist && (
            <motion.form
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              onSubmit={handleJoinWaitlistSubmit}
              className="px-6 py-4 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs items-end"
            >
              <div>
                <label htmlFor="wl-name" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Patient Name
                </label>
                <input
                  id="wl-name"
                  type="text"
                  required
                  value={wlName}
                  onChange={(e) => setWlName(e.target.value)}
                  placeholder="e.g. Kabir Nair"
                  className="ios-input w-full px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="wl-phone" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Phone
                </label>
                <input
                  id="wl-phone"
                  type="text"
                  required
                  value={wlPhone}
                  onChange={(e) => setWlPhone(e.target.value)}
                  placeholder="9820199911"
                  className="ios-input w-full px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="wl-spec" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Specialty
                </label>
                <select
                  id="wl-spec"
                  value={wlSpecialty}
                  onChange={(e) => setWlSpecialty(e.target.value)}
                  className="ios-input w-full px-3 py-2 text-xs"
                >
                  <option value="General Medicine">General Medicine</option>
                  <option value="Cardiology">Cardiology</option>
                  <option value="Dermatology">Dermatology</option>
                </select>
              </div>
              <div>
                <label htmlFor="wl-reason" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Urgency &amp; Reason
                </label>
                <div className="flex gap-1.5">
                  <select
                    aria-label="Waitlist urgency"
                    value={wlUrgency}
                    onChange={(e) => setWlUrgency(e.target.value as 'priority' | 'routine')}
                    className="ios-input px-2.5 py-2 text-xs"
                  >
                    <option value="priority">Priority</option>
                    <option value="routine">Routine</option>
                  </select>
                  <input
                    id="wl-reason"
                    type="text"
                    value={wlReason}
                    onChange={(e) => setWlReason(e.target.value)}
                    placeholder="Earliest slot"
                    className="ios-input flex-1 min-w-0 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingWaitlist}
                className="px-4 py-2 font-semibold bg-slate-900 dark:bg-teal-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {savingWaitlist ? 'Adding...' : 'Save Waitlist Entry'}
              </button>
            </motion.form>
          )}
        </AnimatePresence>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-6">Waitlist ID</th>
                <th className="py-2.5 px-4">Patient</th>
                <th className="py-2.5 px-4">Specialty &amp; Urgency</th>
                <th className="py-2.5 px-4">Matched Slot</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {waitlist.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-6 text-center text-slate-500 dark:text-slate-400">
                    No patients currently on the priority waitlist.
                  </td>
                </tr>
              ) : (
                waitlist.map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-6 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{w.id}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{w.patientName}</div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{w.phoneMasked}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-900 dark:text-slate-100">{w.preferredSpecialty}</div>
                      <div className={w.urgency === 'priority' ? 'text-amber-700 dark:text-amber-400 font-semibold' : 'text-slate-500 dark:text-slate-400'}>
                        {w.urgency === 'priority' ? 'Priority' : 'Routine'} · {w.reason}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[#0F766E] dark:text-teal-400 whitespace-nowrap">
                      {w.matchedSlotId ?? 'Pending match'}
                    </td>
                    <td className="py-3 px-4 font-semibold whitespace-nowrap">
                      <span
                        className={
                          w.status === 'booked'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : w.status === 'notified'
                              ? 'text-[#0F766E] dark:text-teal-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {w.status === 'booked'
                          ? 'Booked'
                          : w.status === 'notified'
                            ? 'Slot Alert Sent'
                            : 'Waiting'}
                      </span>
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      {w.status !== 'booked' && w.matchedSlotId ? (
                        <button
                          type="button"
                          disabled={bookingWaitlistId === w.id}
                          onClick={() => handleBookWaitlist(w)}
                          className="px-3 py-1.5 text-[11px] font-semibold bg-[#0F766E] dark:bg-teal-600 text-white rounded-md hover:bg-[#0D655E] dark:hover:bg-teal-500 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          {bookingWaitlistId === w.id ? 'Booking...' : `Book ${w.matchedSlotId}`}
                        </button>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Deterministic Messaging API Outbox (SMS Confirmations) */}
      <section className="ios-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Verified Messaging Outbox (SMS)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Dispatched strictly after committed database transactions.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">{messages.length} sent</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-6">Receipt ID</th>
                <th className="py-2.5 px-4">Appointment</th>
                <th className="py-2.5 px-4">Recipient</th>
                <th className="py-2.5 px-4">Event</th>
                <th className="py-2.5 px-6">Dispatched Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {messages.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 px-6 text-center text-slate-500 dark:text-slate-400">
                    No confirmation messages dispatched yet.
                  </td>
                </tr>
              ) : (
                messages.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-6 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{m.id}</td>
                    <td className="py-3 px-4 font-mono text-[#0F766E] dark:text-teal-400 whitespace-nowrap">{m.appointmentId}</td>
                    <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">{m.phoneMasked}</td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {m.event === 'booking_confirmed'
                        ? 'Booking Confirmed'
                        : m.event === 'reschedule_confirmed'
                          ? 'Reschedule Confirmed'
                          : m.event === 'waitlist_slot_opened'
                            ? 'Waitlist Opening Alert'
                            : 'Cancellation Confirmed'}
                    </td>
                    <td className="py-3 px-6 text-slate-500 dark:text-slate-400">{m.body}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
