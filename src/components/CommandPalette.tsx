import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Search, X } from 'lucide-react';
import type { AppointmentRecord, SlotRecord } from '../types';
import { IconButton } from './ui';

export type WorkspaceSection =
  | 'reception'
  | 'schedule'
  | 'followups'
  | 'insights'
  | 'knowledge'
  | 'developer';

export interface CommandItem {
  id: string;
  group: 'Screens' | 'Quick actions' | 'Appointments & slots';
  label: string;
  detail: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: WorkspaceSection) => void;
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    setQuery('');
    setSelectedIdx(0);
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    return () => {
      clearTimeout(timer);
      previousFocusRef.current?.focus?.();
    };
  }, [open]);

  const items: CommandItem[] = useMemo(() => {
    const base: CommandItem[] = [
      {
        id: 'act-theme',
        group: 'Quick actions',
        label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        detail: `Currently using ${theme === 'dark' ? 'dark' : 'light'} appearance`,
        onSelect: () => onToggleTheme(),
      },
      {
        id: 'nav-reception',
        group: 'Screens',
        label: 'Reception',
        detail: 'Live calls, patient verification, and symptom routing',
        onSelect: () => onNavigate('reception'),
      },
      {
        id: 'nav-schedule',
        group: 'Screens',
        label: 'Schedule',
        detail: 'Doctor day schedule, slot holds, appointments, and demo patients',
        onSelect: () => onNavigate('schedule'),
      },
      {
        id: 'nav-followups',
        group: 'Screens',
        label: 'Follow-ups',
        detail: 'Urgency-sorted handoffs, callbacks, waitlist, and mock SMS log',
        onSelect: () => onNavigate('followups'),
      },
      {
        id: 'nav-insights',
        group: 'Screens',
        label: 'Insights',
        detail: 'Resolution rate, response speed, call cost, and transcripts',
        onSelect: () => onNavigate('insights'),
      },
      {
        id: 'nav-knowledge',
        group: 'Screens',
        label: 'Knowledge',
        detail: 'Clinic articles, improvement diffs, and version rollback',
        onSelect: () => onNavigate('knowledge'),
      },
      {
        id: 'nav-developer',
        group: 'Screens',
        label: 'Developer',
        detail: 'Test scenarios, provider settings, MCP console, fault toggles, audit log',
        onSelect: () => onNavigate('developer'),
      },
      {
        id: 'act-match',
        group: 'Quick actions',
        label: 'Match open slots to waitlist',
        detail: 'Check waiting patients against open clinic slots',
        onSelect: () => onRunQuickAction('auto-match'),
      },
      {
        id: 'act-analyze',
        group: 'Quick actions',
        label: 'Review escalated calls for knowledge gaps',
        detail: 'Draft clinic article updates for staff approval',
        onSelect: () => onRunQuickAction('analyze-gaps'),
      },
      {
        id: 'act-tests',
        group: 'Quick actions',
        label: 'Run automated call scenarios',
        detail: 'Verify booking, security, and handoff checks in Developer',
        onSelect: () => onRunQuickAction('run-tests'),
      },
      {
        id: 'act-reset',
        group: 'Quick actions',
        label: 'Reset demo clinic data',
        detail: 'Restore initial appointments, slots, and waitlist',
        onSelect: () => onRunQuickAction('reset-db'),
      },
    ];

    for (const appt of appointments.slice(0, 6)) {
      base.push({
        id: `appt-${appt.id}`,
        group: 'Appointments & slots',
        label: `${appt.id} · ${appt.customerName}`,
        detail: `${appt.doctor} · ${appt.date} ${appt.timeLabel} (${appt.status})`,
        onSelect: () => onNavigate('schedule'),
      });
    }

    for (const slot of slots.filter((s) => s.status === 'available').slice(0, 5)) {
      base.push({
        id: `slot-${slot.id}`,
        group: 'Appointments & slots',
        label: `${slot.id} · ${slot.doctor}`,
        detail: `Available ${slot.date} at ${slot.timeLabel} (${slot.specialty})`,
        onSelect: () => onNavigate('schedule'),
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
    if (e.key === 'Tab' && containerRef.current) {
      const nodes = containerRef.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled)'
      );
      if (nodes.length > 0) {
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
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
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-end sm:items-start justify-center sm:pt-[12vh] sm:px-4 bg-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Quick search and jump"
          onClick={onClose}
        >
          <motion.div
            ref={containerRef}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-full sm:max-w-xl bg-surface border border-hairline rounded-t-[var(--radius-modal)] sm:rounded-[var(--radius-modal)] shadow-float overflow-hidden"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
          >
            <div className="px-4 py-3 border-b border-hairline flex items-center gap-3">
              <Search className="w-5 h-5 text-teal-text shrink-0" aria-hidden="true" />
              <label htmlFor="command-palette-input" className="sr-only">
                Search screens, actions, appointments, or slots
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
                placeholder="Jump to a screen, appointment, or slot..."
                className="flex-1 min-w-0 min-h-[40px] text-base text-ink placeholder:text-slate bg-transparent focus:outline-none"
              />
              <IconButton label="Close quick jump" variant="ghost" onClick={onClose}>
                <X className="w-4 h-4" />
              </IconButton>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-hairline">
              {filtered.length === 0 ? (
                <div className="px-5 py-10 text-center text-base text-slate">
                  No matches for &ldquo;{query}&rdquo;. Try a doctor name, appointment number, or screen name.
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
                    className={`w-full min-h-[44px] px-4 py-3 text-left flex items-center justify-between gap-3 cursor-pointer ${
                      idx === selectedIdx ? 'bg-teal-soft' : 'hover:bg-surface-subtle/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-base">
                        <span className="text-sm text-slate">{item.group}</span>
                        <span className="text-slate" aria-hidden="true">·</span>
                        <span className="font-semibold text-ink truncate">{item.label}</span>
                      </div>
                      <p className="text-sm text-slate mt-0.5 truncate">{item.detail}</p>
                    </div>
                    <ArrowRight
                      className={`w-4 h-4 shrink-0 ${idx === selectedIdx ? 'text-teal-text' : 'text-slate'}`}
                      aria-hidden="true"
                    />
                  </button>
                ))
              )}
            </div>

            <div className="px-4 py-2.5 bg-surface-subtle border-t border-hairline flex items-center justify-between text-sm text-slate">
              <span>Use arrow keys, Enter to open, Esc to close</span>
              <span className="tabular-nums">{filtered.length} items</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
