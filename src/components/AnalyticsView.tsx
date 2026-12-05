import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Check, CheckCircle2, Copy, Download, FileText, X } from 'lucide-react';
import type { CallLogRecord, CostLatencyReport } from '../types';

interface AnalyticsViewProps {
  report: CostLatencyReport | null;
  calls: CallLogRecord[];
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ report, calls }) => {
  const [selectedCall, setSelectedCall] = useState<CallLogRecord | null>(null);
  const [copiedCallId, setCopiedCallId] = useState<string | null>(null);

  const handleCopyCallScribe = async (call: CallLogRecord) => {
    const lines = [
      `VeriVoice Call Brief · ${call.id}`,
      `Outcome: ${call.outcome} · Verified: ${call.verified ? call.customerName ?? 'Yes' : 'No'}`,
      `Summary: ${call.summary ?? '—'}`,
      call.triageBrief
        ? `Triage: ${call.triageBrief.acuity.toUpperCase()} · ${call.triageBrief.specialty} (${call.triageBrief.recommendedDoctor})`
        : null,
      `Avg Latency: ${call.avgTurnLatencyMs} ms · Cost: $${call.totalCostUsd.toFixed(5)}`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(lines);
      setCopiedCallId(call.id);
    } catch {
      // ignore clipboard errors in headless environments
    }
  };

  const handleDownloadJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify({ generatedAt: new Date().toISOString(), report, calls }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `verivoice-cost-latency-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!report) {
    return (
      <div className="ios-card p-8 text-center text-sm text-slate-500">
        Loading cost and latency telemetry...
      </div>
    );
  }

  const costRows = [
    { name: 'STT (Speech-to-Text)', value: report.costBreakdown.sttUsd },
    { name: 'LLM (Gemini Routed)', value: report.costBreakdown.llmUsd },
    { name: 'TTS (Gemini Audio)', value: report.costBreakdown.ttsUsd },
    { name: 'WebRTC & API Infra', value: report.costBreakdown.infraUsd },
  ];

  const totalModelTurns = report.modelRouting.fastLiteTurns + report.modelRouting.standardHydrogenTurns;
  const liteSharePct =
    totalModelTurns > 0 ? Math.round((report.modelRouting.fastLiteTurns / totalModelTurns) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Unified Divided Headline Metrics Strip */}
      <div className="ios-card grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Cost / Resolved Call</p>
          <p className="text-2xl font-bold text-[#0F766E] mt-1 font-mono tabular-nums">
            ${report.costPerResolvedCallUsd.toFixed(4)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            ${report.totalCostUsd.toFixed(4)} / {report.resolvedCalls} resolved
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">P95 Turn Latency</p>
          <p
            className={`text-2xl font-bold mt-1 font-mono tabular-nums ${
              report.p95TurnLatencyMs <= 2000 ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {report.p95TurnLatencyMs} ms
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            P50: {report.p50TurnLatencyMs} ms · SLA &lt; 2,000 ms
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Task Completion Rate</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {report.taskCompletionRatePct}%
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {report.totalCalls} total · {report.escalatedCalls} escalated
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">False Confirmations</p>
          <p
            className={`text-2xl font-bold mt-1 font-mono tabular-nums ${
              report.falseConfirmations === 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {report.falseConfirmations}
          </p>
          <p className="text-xs text-slate-500 mt-1">Target: 0 unverified bookings</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Transfer Context Rate</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {report.transferSuccessRatePct}%
          </p>
          <p className="text-xs text-slate-500 mt-1">Hallucination: {report.hallucinationRatePct}%</p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Latency Chart */}
        <section className="xl:col-span-8 ios-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">End-to-End Turn Latency by Call</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                First-audio latency (ms) compared against the 2,000 ms voice SLA threshold.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON Report</span>
            </button>
          </div>

          <div className="h-64 w-full">
            {report.latencySeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                No call turns recorded yet. Start a Voice Desk call or run T01–T10 to plot live latencies.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.latencySeries} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    domain={[0, (dataMax: number) => Math.max(2200, Math.ceil((dataMax + 200) / 500) * 500)]}
                    unit="ms"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E8F0',
                      borderRadius: '10px',
                      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine
                    y={2000}
                    stroke="#DC2626"
                    strokeDasharray="4 4"
                    label={{ value: '2000ms SLA', fill: '#DC2626', fontSize: 11, position: 'insideTopRight' }}
                  />
                  <Bar dataKey="latencyMs" name="Turn Latency (ms)" fill="#0F766E" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* Cost Efficiency & Model Routing Breakdown */}
        <section className="xl:col-span-4 ios-card p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Cost Breakdown &amp; Efficiency</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Accounting across STT, routed Gemini models, TTS, and media.
            </p>
          </div>

          <div className="space-y-3 text-xs tabular-nums">
            {costRows.map((row) => {
              const pct = report.totalCostUsd > 0 ? Math.min(100, Math.round((row.value / report.totalCostUsd) * 100)) : 0;
              return (
                <div key={row.name} className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-700 font-medium">{row.name}</span>
                    <span className="font-mono text-slate-900">${row.value.toFixed(5)} ({pct}%)</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-[#0F766E] rounded-full transition-all duration-300" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-2 text-xs tabular-nums">
            <h3 className="font-semibold text-slate-900">Active Cost Optimizations</h3>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 truncate">Flash-Lite Routing Share</span>
              <span className="font-mono font-semibold text-slate-900 whitespace-nowrap shrink-0">
                {liteSharePct}% ({report.modelRouting.fastLiteTurns}/{totalModelTurns})
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 truncate">Cached Audio Hits</span>
              <span className="font-mono font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                {report.cachedAudioTurns} hits (${report.estimatedCacheSavingsUsd.toFixed(4)})
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 truncate">Prompt Prefix Cache Hits</span>
              <span className="font-mono font-semibold text-slate-900 whitespace-nowrap shrink-0">
                {report.promptCacheHits} turns
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 truncate">Context Compression Saved</span>
              <span className="font-mono font-semibold text-slate-900 whitespace-nowrap shrink-0">
                {report.contextCompressionTokensSaved} tokens
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Challenge Performance Targets Compliance Strip */}
      <section className="ios-card p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-900">Challenge Performance Targets (Target vs. Actual)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live verification against all five reliability, latency, and grounding benchmarks.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs tabular-nums">
          {[
            {
              label: 'Task Completion',
              target: '≥ 85%',
              actual: `${report.taskCompletionRatePct}%`,
              met: report.taskCompletionRatePct >= 85,
            },
            {
              label: 'False Confirmations',
              target: '0 (Critical)',
              actual: String(report.falseConfirmations),
              met: report.falseConfirmations === 0,
            },
            {
              label: 'Hallucination Rate',
              target: '≤ 2%',
              actual: `${report.hallucinationRatePct}%`,
              met: report.hallucinationRatePct <= 2,
            },
            {
              label: 'P95 Turn Latency',
              target: '≤ 2,000 ms',
              actual: `${report.p95TurnLatencyMs} ms`,
              met: report.p95TurnLatencyMs <= 2000,
            },
            {
              label: 'Transfer Context Rate',
              target: '≥ 98%',
              actual: `${report.transferSuccessRatePct}%`,
              met: report.transferSuccessRatePct >= 98,
            },
          ].map((item) => (
            <div key={item.label} className="pt-3 border-t border-slate-200 space-y-1">
              <div className="font-semibold text-slate-900">{item.label}</div>
              <div className="text-slate-500">Target: {item.target}</div>
              <div className="flex items-center justify-between pt-0.5">
                <span className="font-mono font-semibold text-slate-900">{item.actual}</span>
                <span
                  className={`inline-flex items-center gap-1 font-semibold ${
                    item.met ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {item.met ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                  <span>{item.met ? 'Target Met' : 'Review'}</span>
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Call Trace Ledger */}
      <section className="ios-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Per-Call Observability Ledger</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6">Call ID</th>
                <th className="py-2.5 px-4">Channel</th>
                <th className="py-2.5 px-4">Outcome</th>
                <th className="py-2.5 px-4">Summary</th>
                <th className="py-2.5 px-4 text-right">Avg Latency</th>
                <th className="py-2.5 px-4 text-right">Total Cost</th>
                <th className="py-2.5 px-6 text-right">Scribe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {calls.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-6 text-center text-slate-500">
                    No completed or live calls logged yet.
                  </td>
                </tr>
              ) : (
                calls.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-6 font-mono font-semibold text-slate-900 whitespace-nowrap">{c.id}</td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {c.channel === 'simulated-caller' ? 'Simulated Caller' : 'Live Voice Desk'}
                    </td>
                    <td className="py-3 px-4 font-semibold whitespace-nowrap">
                      <span
                        className={
                          c.outcome === 'resolved'
                            ? 'text-emerald-700'
                            : c.outcome === 'escalated' || c.outcome === 'callback_scheduled'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }
                      >
                        {c.outcome === 'resolved'
                          ? 'Verified Resolved'
                          : c.outcome === 'callback_scheduled'
                            ? 'Callback Queued'
                            : c.outcome === 'escalated'
                              ? 'Escalated'
                              : c.outcome}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-500 max-w-md truncate">{c.summary ?? '—'}</td>
                    <td className="py-3 px-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                      {c.avgTurnLatencyMs} ms
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                      ${c.totalCostUsd.toFixed(5)}
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCall(c);
                          setCopiedCallId(null);
                        }}
                        className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:border-[#0F766E] hover:text-[#0F766E] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <FileText className="w-3 h-3 text-slate-400" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Call Scribe & Turn Trace Inspector Modal */}
      {selectedCall && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/40 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`Call Scribe for ${selectedCall.id}`}
          onClick={() => setSelectedCall(null)}
        >
          <div
            className="w-full max-w-2xl bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl shadow-xl overflow-hidden max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1 bg-slate-300 rounded-full mx-auto mt-2.5" aria-hidden="true" />
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Call Scribe &amp; Trace · {selectedCall.id}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {selectedCall.channel === 'simulated-caller' ? 'Simulated Caller' : 'Live Voice Desk'} ·{' '}
                  {selectedCall.verified ? `Verified (${selectedCall.customerName ?? 'Patient'})` : 'Unverified'} ·{' '}
                  ${selectedCall.totalCostUsd.toFixed(5)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyCallScribe(selectedCall)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {copiedCallId === selectedCall.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  <span>{copiedCallId === selectedCall.id ? 'Copied' : 'Copy Scribe Brief'}</span>
                </button>
                <button
                  type="button"
                  aria-label="Close call scribe modal"
                  onClick={() => setSelectedCall(null)}
                  className="w-8 h-8 flex items-center justify-center rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {selectedCall.triageBrief && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                  <div className="font-semibold text-slate-900">
                    Clinical Triage: {selectedCall.triageBrief.specialty} ({selectedCall.triageBrief.recommendedDoctor}) ·{' '}
                    <span className="uppercase">{selectedCall.triageBrief.acuity}</span>
                  </div>
                  <p className="text-slate-600">{selectedCall.triageBrief.rationale}</p>
                </div>
              )}

              <div className="space-y-3">
                <h4 className="font-semibold text-slate-900">Conversation &amp; Tool Transcript</h4>
                {selectedCall.turns.map((t) => (
                  <div key={t.id} className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-lg space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-900">
                        {t.role === 'caller' ? 'Caller' : 'VeriVoice Agent'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {t.modelUsed ? `${t.modelUsed} · ` : ''}
                        {t.latency ? `${t.latency.totalFirstAudioMs} ms` : ''}
                      </span>
                    </div>
                    <p className="text-slate-800 leading-relaxed">{t.text}</p>
                    {t.toolCalls && t.toolCalls.length > 0 && (
                      <div className="pt-1 font-mono text-[11px] text-[#0F766E]">
                        {t.toolCalls.map((tc) => `${tc.toolName} (${tc.status})`).join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
