import React, { useMemo, useState } from 'react';
import { RefreshCw, RotateCcw, Search } from 'lucide-react';
import type { AppointmentRecord, MessageReceiptRecord, PublicCustomer, SlotRecord } from '../types';
import { api } from '../api';

interface AppointmentsViewProps {
  customers: PublicCustomer[];
  slots: SlotRecord[];
  appointments: AppointmentRecord[];
  messages: MessageReceiptRecord[];
  loading: boolean;
  onRefresh: () => void;
}

export const AppointmentsView: React.FC<AppointmentsViewProps> = ({
  customers,
  slots,
  appointments,
  messages,
  loading,
  onRefresh,
}) => {
  const [slotFilter, setSlotFilter] = useState<'all' | 'available' | 'booked'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [resetting, setResetting] = useState(false);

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
    try {
      await api.resetClinicSandbox();
      onRefresh();
    } finally {
      setResetting(false);
    }
  };

  const availableCount = slots.filter((s) => s.status === 'available').length;
  const activeAppointments = appointments.filter((a) => a.status !== 'cancelled').length;

  return (
    <div className="space-y-6">
      {/* Top KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Committed Active Appointments</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{activeAppointments}</p>
          <p className="text-xs text-slate-500 mt-1">Backed by atomic idempotency keys</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Open Clinic Slots</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {availableCount} <span className="text-sm font-normal text-slate-500">/ {slots.length}</span>
          </p>
          <p className="text-xs text-slate-500 mt-1">Locked atomically during booking</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Registered Patient Profiles</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{customers.length}</p>
          <p className="text-xs text-slate-500 mt-1">PINs salted &amp; scrypt-hashed at rest</p>
        </div>
      </div>

      {/* Committed Appointments Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Committed Appointments Ledger</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Every spoken confirmation in VeriVoice must correspond to a verified row here.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={resetting}
              onClick={handleReset}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{resetting ? 'Resetting...' : 'Reset Sandbox DB'}</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-6">Appointment ID</th>
                <th className="py-3 px-4">Patient (Masked)</th>
                <th className="py-3 px-4">Doctor &amp; Slot</th>
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Reason</th>
                <th className="py-3 px-6 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 px-6 text-center text-slate-500 text-xs">
                    Loading clinic appointments...
                  </td>
                </tr>
              ) : appointments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-6 text-center text-slate-500 text-xs">
                    No appointments committed yet. Book one from the Voice Desk or run T03 in the Test Suite.
                  </td>
                </tr>
              ) : (
                appointments.map((appt) => (
                  <tr key={appt.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-6 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {appt.id}
                    </td>
                    <td className="py-3.5 px-4 text-slate-800">
                      <div className="font-medium">{appt.customerName}</div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums">
                        {appt.customerId} · {appt.customerPhoneMasked}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-800">
                      <div>{appt.doctor}</div>
                      <div className="text-xs text-slate-500 font-mono">{appt.slotId} · {appt.specialty}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums">
                      {appt.date} · {appt.timeLabel}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 max-w-xs truncate">{appt.reason}</td>
                    <td className="py-3.5 px-6 text-right text-xs font-semibold">
                      <span
                        className={
                          appt.status === 'confirmed'
                            ? 'text-emerald-700'
                            : appt.status === 'rescheduled'
                              ? 'text-teal-700'
                              : 'text-slate-500'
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
        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">Clinic Slot Inventory</h2>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <label htmlFor="slot-search" className="sr-only">
                  Filter clinic slots
                </label>
                <input
                  id="slot-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search doctor or slot..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 w-44"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['all', 'available', 'booked'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setSlotFilter(status)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      slotFilter === status
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {status === 'all' ? 'All' : status === 'available' ? 'Available' : 'Booked'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-6">Slot ID</th>
                  <th className="py-2.5 px-4">Date &amp; Time</th>
                  <th className="py-2.5 px-4">Doctor</th>
                  <th className="py-2.5 px-4">Specialty</th>
                  <th className="py-2.5 px-6 text-right">Availability</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredSlots.map((slot) => (
                  <tr key={slot.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-6 font-mono font-semibold text-slate-900">{slot.id}</td>
                    <td className="py-3 px-4 font-mono text-slate-700 tabular-nums">
                      {slot.date} · {slot.timeLabel}
                    </td>
                    <td className="py-3 px-4 text-slate-800 font-medium">{slot.doctor}</td>
                    <td className="py-3 px-4 text-slate-600">{slot.specialty}</td>
                    <td className="py-3 px-6 text-right font-semibold">
                      <span className={slot.status === 'available' ? 'text-emerald-700' : 'text-slate-500'}>
                        {slot.status === 'available' ? 'Available' : 'Booked'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Demo Caller Credentials for Testing */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900">Sandbox Patient Profiles</h3>
          <p className="text-xs text-slate-500 mt-1">
            Use these test credentials during live Voice Desk calls to verify identity and test T03, T05, and T10 ownership enforcement.
          </p>
          <div className="mt-4 divide-y divide-slate-100">
            {customers.map((c) => (
              <div key={c.id} className="py-3 first:pt-0 last:pb-0 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">{c.name}</span>
                  <span className="font-mono text-slate-500">{c.id}</span>
                </div>
                <div className="text-slate-600 mt-0.5 font-mono tabular-nums">
                  {c.demoHint ?? c.phoneMasked}
                </div>
                <div className="text-slate-500 mt-0.5">
                  Masked in logs: <span className="font-mono">{c.phoneMasked}</span> · Prefers{' '}
                  {c.preferredLanguage === 'hinglish' ? 'Hinglish' : 'English'}
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>

      {/* Deterministic Messaging API Outbox (SMS Confirmations) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Verified Messaging Outbox (Mock SMS API)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              SMS confirmations dispatch strictly after committed database transactions — never on timeouts or contested slots.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">{messages.length} sent</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-6">Receipt ID</th>
                <th className="py-2.5 px-4">Appointment</th>
                <th className="py-2.5 px-4">Recipient</th>
                <th className="py-2.5 px-4">Event</th>
                <th className="py-2.5 px-6">Dispatched Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {messages.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 px-6 text-center text-slate-500">
                    No confirmation messages dispatched yet.
                  </td>
                </tr>
              ) : (
                messages.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-6 font-mono font-semibold text-slate-900 whitespace-nowrap">{m.id}</td>
                    <td className="py-3 px-4 font-mono text-teal-800 whitespace-nowrap">{m.appointmentId}</td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">{m.phoneMasked}</td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {m.event === 'booking_confirmed'
                        ? 'Booking Confirmed'
                        : m.event === 'reschedule_confirmed'
                          ? 'Reschedule Confirmed'
                          : 'Cancellation Confirmed'}
                    </td>
                    <td className="py-3 px-6 text-slate-600">{m.body}</td>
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
