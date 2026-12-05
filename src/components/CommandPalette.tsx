import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, Terminal, X } from 'lucide-react';
import type { AppointmentRecord, SlotRecord } from '../types';

export interface CommandItem {
  id: string;
  group: 'Navigation' | 'Quick Action' | 'Appointments & Slots';
  label: string;
  detail: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: 'voice' | 'appointments' | 'tests' | 'handoffs' | 'analytics' | 'improve') => void;
  onRunQuickAction: (action: 'run-tests' | 'auto-match' | 'reset-db' | 'analyze-gaps') => void;
  appointments: AppointmentRecord[];
  slots: SlotRecord[];
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onNavigate,
  onRunQuickAction,
  appointments,
  slots,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items: CommandItem[] = useMemo(() => {
    const base: CommandItem[] = [
      {
        id: 'nav-voice',
        group: 'Navigation',
        label: 'Go to Live Voice Desk',
        detail: 'Two-way voice call, triage brief & MCP tool trace',
        onSelect: () => onNavigate('voice'),
      },
      {
        id: 'nav-appointments',
        group: 'Navigation',
        label: 'Go to Appointments & Slots',
        detail: 'Committed ledger, 120s slot holds & priority waitlist',
        onSelect: () => onNavigate('appointments'),
      },
      {
        id: 'nav-tests',
        group: 'Navigation',
        label: 'Go to Test Suite (T01–T10)',
        detail: 'Simulated caller regression suite',
        onSelect: () => onNavigate('tests'),
      },
      {
        id: 'nav-handoffs',
        group: 'Navigation',
        label: 'Go to Handoffs & Audit',
        detail: 'Operator escalation queue & security log',
        onSelect: () => onNavigate('handoffs'),
      },
      {
        id: 'nav-analytics',
        group: 'Navigation',
        label: 'Go to Cost & Latency',
        detail: 'Observability ledger, P95 latency & call scribe',
        onSelect: () => onNavigate('analytics'),
      },
      {
        id: 'nav-improve',
        group: 'Navigation',
        label: 'Go to Self-Improve & MCP',
        detail: 'KB versions, gap analyzer & JSON-RPC tester',
        onSelect: () => onNavigate('improve'),
      },
      {
        id: 'act-tests',
        group: 'Quick Action',
        label: 'Run All T01–T10 Regression Tests',
        detail: 'Execute deterministic verification across all 10 scenarios',
        onSelect: () => onRunQuickAction('run-tests'),
      },
      {
        id: 'act-match',
        group: 'Quick Action',
        label: 'Auto-Match Priority Waitlist',
        detail: 'Match open slots to waiting priority patients',
        onSelect: () => onRunQuickAction('auto-match'),
      },
      {
        id: 'act-analyze',
        group: 'Quick Action',
        label: 'Analyze Escalated Transcripts',
        detail: 'Draft KB patch + regression test from escalations',
        onSelect: () => onRunQuickAction('analyze-gaps'),
      },
      {
        id: 'act-reset',
        group: 'Quick Action',
        label: 'Reset Sandbox Clinic Database',
        detail: 'Restore initial appointments, slots & waitlist',
        onSelect: () => onRunQuickAction('reset-db'),
      },
    ];

    for (const appt of appointments.slice(0, 6)) {
      base.push({
        id: `appt-${appt.id}`,
        group: 'Appointments & Slots',
        label: `${appt.id} · ${appt.customerName}`,
        detail: `${appt.doctor} · ${appt.date} ${appt.timeLabel} (${appt.status})`,
        onSelect: () => onNavigate('appointments'),
      });
    }

    for (const slot of slots.filter((s) => s.status === 'available').slice(0, 5)) {
      base.push({
        id: `slot-${slot.id}`,
        group: 'Appointments & Slots',
        label: `${slot.id} · ${slot.doctor}`,
        detail: `Available ${slot.date} at ${slot.timeLabel} (${slot.specialty})`,
        onSelect: () => onNavigate('appointments'),
      });
    }

    return base;
  }, [appointments, slots, onNavigate, onRunQuickAction]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.detail.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      );
      return;
    }
    if (e.key === 'Enter' && filtered[selectedIdx]) {
      e.preventDefault();
      filtered[selectedIdx].onSelect();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-start justify-center sm:pt-[12vh] sm:px-4 bg-black/30 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Operator Command Palette"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl bg-white/95 backdrop-blur-2xl border border-black/[0.08] rounded-t-[24px] sm:rounded-[22px] shadow-[0_24px_64px_-16px_rgba(15,23,42,0.28)] overflow-hidden ios-message-in"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="w-9 h-1 rounded-full bg-slate-300 mx-auto mt-2.5 sm:hidden" aria-hidden="true" />
        <div className="px-4 py-3.5 border-b border-black/[0.06] flex items-center gap-3">
          <Search className="w-4 h-4 text-[#0B847A] shrink-0" aria-hidden="true" />
          <label htmlFor="command-palette-input" className="sr-only">
            Search tabs, actions, appointments, or slots
          </label>
          <input
            ref={inputRef}
            id="command-palette-input"
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            placeholder="Spotlight Search: view, action, APT-, or SLOT-..."
            className="flex-1 min-w-0 text-sm text-[#1C1C1E] placeholder:text-[#8E8E93] bg-transparent focus:outline-none"
          />
          <button
            type="button"
            aria-label="Close command palette"
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center rounded-full bg-black/[0.05] text-[#6E6E73] hover:bg-black/[0.09] hover:text-[#1C1C1E]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-black/[0.05]">
          {filtered.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-[#6E6E73]">
              No matching commands, appointments, or slots for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  item.onSelect();
                  onClose();
                }}
                onMouseEnter={() => setSelectedIdx(idx)}
                className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                  idx === selectedIdx ? 'bg-[#0B847A]/10' : 'hover:bg-black/[0.03]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-medium text-[11px] text-[#8E8E93]">{item.group}</span>
                    <span className="text-[#C7C7CC]" aria-hidden="true">·</span>
                    <span className="font-semibold text-[#1C1C1E] truncate">{item.label}</span>
                  </div>
                  <p className="text-xs text-[#6E6E73] mt-0.5 truncate">{item.detail}</p>
                </div>
                <ArrowRight
                  className={`w-3.5 h-3.5 shrink-0 ${
                    idx === selectedIdx ? 'text-[#0B847A]' : 'text-[#C7C7CC]'
                  }`}
                  aria-hidden="true"
                />
              </button>
            ))
          )}
        </div>

        <div className="px-4 py-2.5 bg-[#F2F2F7]/80 border-t border-black/[0.06] flex items-center justify-between text-[11px] text-[#6E6E73]">
          <span className="inline-flex items-center gap-1.5">
            <Terminal className="w-3 h-3" aria-hidden="true" />
            <span>Up/Down navigate · Return run · Esc dismiss</span>
          </span>
          <span className="font-mono tabular-nums">{filtered.length} items</span>
        </div>
      </div>
    </div>
  );
};
