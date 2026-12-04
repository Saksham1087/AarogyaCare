import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { AuditLogRecord, HandoffRecord } from '../types';
import { api } from '../api';

interface HandoffsAuditViewProps {
  handoffs: HandoffRecord[];
  auditLogs: AuditLogRecord[];
  onRefresh: () => void;
}

export const HandoffsAuditView: React.FC<HandoffsAuditViewProps> = ({
  handoffs,
  auditLogs,
  onRefresh,
}) => {
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<'all' | 'info' | 'warning' | 'critical'>('all');
  const [auditSearch, setAuditSearch] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleStatusChange = async (id: string, status: HandoffRecord['status']) => {
    setErrorMsg(null);
    setUpdatingId(id);
    try {
      await api.updateHandoffStatus(id, status);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update handoff status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredAudits = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (severityFilter !== 'all' && log.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        log.eventType.toLowerCase().includes(q) ||
        log.actor.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, severityFilter, auditSearch]);

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div role="alert" className="px-5 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="font-medium underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* Human Operator Escalation Queue */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Human Handoff &amp; Callback Queue</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Escalated calls arrive with structured summaries so callers never repeat themselves.
          </p>
        </div>

        {handoffs.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500">
            No escalations or callbacks queued.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {handoffs.map((h) => (
              <div
                key={h.id}
                className="px-6 py-4 flex flex-wrap items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="space-y-1 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs tabular-nums">
                    <span className="font-mono font-semibold text-slate-900">{h.id}</span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span className="font-mono text-slate-600">{h.callId}</span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span className="font-mono text-slate-600">{h.customerPhoneMasked ?? '***-0000'}</span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span
                      className={`font-semibold ${
                        h.status === 'resolved'
                          ? 'text-emerald-700'
                          : h.status === 'callback_queued'
                            ? 'text-amber-700'
                            : 'text-teal-700'
                      }`}
                    >
                      {h.status === 'callback_queued'
                        ? `Callback Queued (${h.callbackWindow ?? 'Within 15m'})`
                        : h.status === 'connected'
                          ? 'Connected to Agent'
                          : h.status === 'resolved'
                            ? 'Resolved'
                            : 'Pending Desk Pickup'}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{h.reason}</p>
                  <p className="text-xs text-slate-600 leading-relaxed">{h.summary}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {h.status !== 'connected' && h.status !== 'resolved' && (
                    <button
                      type="button"
                      disabled={updatingId === h.id}
                      onClick={() => handleStatusChange(h.id, 'connected')}
                      className="px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:border-teal-600 hover:text-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {updatingId === h.id ? 'Updating...' : 'Pick Up'}
                    </button>
                  )}
                  {h.status !== 'resolved' && (
                    <button
                      type="button"
                      disabled={updatingId === h.id}
                      onClick={() => handleStatusChange(h.id, 'resolved')}
                      className="px-3.5 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {updatingId === h.id ? 'Updating...' : 'Mark Resolved'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Security & Tool Audit Ledger */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Security &amp; Backend Audit Log</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Masked caller identities, PIN checks, idempotent retries, and blocked unauthorized attempts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="audit-search" className="sr-only">
                Search audit log
              </label>
              <input
                id="audit-search"
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter event or actor..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 w-44"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'info', 'warning', 'critical'] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter(sev)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    severityFilter === sev
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {sev === 'all'
                    ? 'All Events'
                    : sev === 'info'
                      ? 'Info'
                      : sev === 'warning'
                        ? 'Warning'
                        : 'Critical'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-6">Time</th>
                <th className="py-2.5 px-4">Event</th>
                <th className="py-2.5 px-4">Severity</th>
                <th className="py-2.5 px-4">Actor (Masked)</th>
                <th className="py-2.5 px-6">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredAudits.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-6 text-center text-slate-500">
                    <p>No audit events match this filter.</p>
                    {(severityFilter !== 'all' || auditSearch.trim()) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSeverityFilter('all');
                          setAuditSearch('');
                        }}
                        className="mt-2 px-3 py-1.5 font-medium text-teal-800 border border-slate-200 rounded-lg hover:bg-slate-50"
                      >
                        Reset filter
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredAudits.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-6 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                      {new Date(log.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {log.eventType}
                    </td>
                    <td className="py-3 px-4 font-semibold whitespace-nowrap">
                      <span
                        className={
                          log.severity === 'critical'
                            ? 'text-red-700'
                            : log.severity === 'warning'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                        }
                      >
                        {log.severity === 'critical'
                          ? 'Critical'
                          : log.severity === 'warning'
                            ? 'Warning'
                            : 'Info'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">{log.actor}</td>
                    <td className="py-3 px-6 text-slate-600">{log.details}</td>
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
