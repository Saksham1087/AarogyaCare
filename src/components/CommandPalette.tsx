import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  appointments: AppointmentRecord[];
  slots: SlotRecord[];
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onNavigate,
  onRunQuickAction,
  theme,
  onToggleTheme,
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
        id: 'act-theme',
        group: 'Quick Action',
        label: theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme',
        detail: `Currently using ${theme === 'dark' ? 'Dark' : 'Light'} appearance`,
        onSelect: () => onToggleTheme(),
      },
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
  }, [appointments, slots, onNavigate, onRunQuickAction, theme, onToggleTheme]);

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
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-end sm:items-start justify-center sm:pt-[12vh] sm:px-4 bg-slate-900/40 dark:bg-black/65 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Operator Command Palette"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.985 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="w-full sm:max-w-xl bg-white dark:bg-[#121A24] border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
          >
            <div className="w-9 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mt-2.5 sm:hidden" aria-hidden="true" />
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <Search className="w-4 h-4 text-[#0F766E] dark:text-teal-400 shrink-0" aria-hidden="true" />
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
                placeholder="Quick jump: view, theme, action, APT-, or SLOT-..."
                className="flex-1 min-w-0 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-transparent focus:outline-none"
              />
              <button
                type="button"
                aria-label="Close command palette"
                onClick={onClose}
                className="w-7 h-7 flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
              {filtered.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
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
                    className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      idx === selectedIdx
                        ? 'bg-teal-50 dark:bg-teal-950/60'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-medium text-[11px] text-slate-400 dark:text-slate-500">{item.group}</span>
                        <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{item.label}</span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">{item.detail}</p>
                    </div>
                    <ArrowRight
                      className={`w-3.5 h-3.5 shrink-0 ${
                        idx === selectedIdx ? 'text-[#0F766E] dark:text-teal-400' : 'text-slate-300 dark:text-slate-600'
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                ))
              )}
            </div>

            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="w-3 h-3" aria-hidden="true" />
                <span>Up/Down navigate · Return run · Esc dismiss</span>
              </span>
              <span className="font-mono tabular-nums">{filtered.length} items</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
