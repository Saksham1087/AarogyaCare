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
import { Activity, Check, Copy, Download, FileText } from 'lucide-react';
import type { CallLogRecord, CostLatencyReport } from '../../types';
import {
  Badge,
  Button,
  Drawer,
  EmptyState,
  Skeleton,
  Table,
  type TableColumn,
} from '../ui';

interface InsightsViewProps {
  report: CostLatencyReport | null;
  calls: CallLogRecord[];
}

export const InsightsView: React.FC<InsightsViewProps> = ({ report, calls }) => {
  const [selectedCall, setSelectedCall] = useState<CallLogRecord | null>(null);
  const [copiedCallId, setCopiedCallId] = useState<string | null>(null);

  const handleCopyCallSummary = async (call: CallLogRecord) => {
    const lines = [
      `Call ${call.id} · ${call.verified ? call.customerName ?? 'Verified patient' : 'Unverified'}`,
      `Outcome: ${call.outcome}`,
      `Summary: ${call.summary ?? '—'}`,
      call.triageBrief
        ? `Symptom routing: ${call.triageBrief.acuity} · ${call.triageBrief.specialty} (${call.triageBrief.recommendedDoctor})`
        : null,
      `Average reply speed: ${call.avgTurnLatencyMs} ms · Call cost: $${call.totalCostUsd.toFixed(5)}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      setCopiedCallId(call.id);
      setTimeout(() => setCopiedCallId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadJson = () => {
    if (!report) return;
    const blob = new Blob(
      [JSON.stringify({ generatedAt: new Date().toISOString(), report, calls }, null, 2)],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aarogyacare-insights-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!report) {
    return (
      <div className="space-y-6">
        <Skeleton rows={4} />
        <Skeleton rows={6} />
      </div>
    );
  }

  const costRows = [
    { name: 'Speech recognition', value: report.costBreakdown.sttUsd },
    { name: 'Assistant reasoning', value: report.costBreakdown.llmUsd },
    { name: 'Voice audio', value: report.costBreakdown.ttsUsd },
    { name: 'Call hosting', value: report.costBreakdown.infraUsd },
  ];

  const completionMet = report.taskCompletionRatePct >= 85;
  const speedMet = report.p95TurnLatencyMs <= 2000;

  const callColumns: TableColumn<CallLogRecord>[] = [
    {
      key: 'id',
      header: 'Call',
      renderCell: (c) => (
        <div className="whitespace-nowrap">
          <span className="font-mono text-sm font-semibold text-ink">{c.id}</span>
          <div className="text-sm text-slate">
            {c.channel === 'simulated-caller' ? 'Test scenario' : 'Voice desk'}
          </div>
        </div>
      ),
    },
    {
      key: 'outcome',
      header: 'Result',
      renderCell: (c) => (
        <Badge
          tone={
            c.outcome === 'resolved'
              ? 'confirmed'
              : c.outcome === 'escalated' || c.outcome === 'callback_scheduled'
                ? 'attention'
                : 'alert'
          }
        >
          {c.outcome === 'resolved'
            ? 'Resolved'
            : c.outcome === 'callback_scheduled'
              ? 'Callback queued'
              : c.outcome === 'escalated'
                ? 'Handed off'
                : c.outcome}
        </Badge>
      ),
    },
    {
      key: 'summary',
      header: 'Summary',
      renderCell: (c) => <span className="text-ink">{c.summary ?? '—'}</span>,
    },
    {
      key: 'latency',
      header: 'Reply speed',
      align: 'right',
      numeric: true,
      renderCell: (c) => (
        <span className="font-mono text-sm text-ink">{c.avgTurnLatencyMs} ms</span>
      ),
    },
    {
      key: 'cost',
      header: 'Cost',
      align: 'right',
      numeric: true,
      renderCell: (c) => (
        <span className="font-mono text-sm text-ink">${c.totalCostUsd.toFixed(4)}</span>
      ),
    },
    {
      key: 'action',
      header: 'Transcript',
      align: 'right',
      renderCell: (c) => (
        <Button
          variant="secondary"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedCall(c);
            setCopiedCallId(null);
          }}
          leftIcon={<FileText className="w-4 h-4" />}
        >
          Transcript
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Lead with Three Core Questions + Plain Targets */}
      <section
        aria-label="Key clinic questions"
        className="bg-surface border border-hairline rounded-[var(--radius-panel)] grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-hairline"
      >
        <div className="p-5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">Are calls being resolved?</h2>
            <Badge tone={completionMet ? 'confirmed' : 'attention'}>
              {completionMet ? 'On target' : 'Below goal'}
            </Badge>
          </div>
          <p className="text-2xl font-bold text-ink tabular-nums">
            {report.taskCompletionRatePct}%
          </p>
          <p className="text-sm text-slate tabular-nums">
            {report.resolvedCalls} of {report.totalCalls} calls resolved · Goal: 85% or higher
          </p>
          <p className="text-sm text-slate">
            {report.falseConfirmations === 0
              ? 'No unconfirmed bookings reported.'
              : `${report.falseConfirmations} unconfirmed booking(s) flagged.`}
          </p>
        </div>

        <div className="p-5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">Are replies fast enough?</h2>
            <Badge tone={speedMet ? 'confirmed' : 'attention'}>
              {speedMet ? 'Within target' : 'Slow'}
            </Badge>
          </div>
          <p className="text-2xl font-bold text-ink tabular-nums">
            {report.p95TurnLatencyMs} ms
          </p>
          <p className="text-sm text-slate tabular-nums">
            Typical reply {report.p50TurnLatencyMs} ms · Goal: 2,000 ms or faster
          </p>
          <p className="text-sm text-slate tabular-nums">
            95% of replies begin speaking within {report.p95TurnLatencyMs} ms.
          </p>
        </div>

        <div className="p-5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">What does a resolved call cost?</h2>
            <Badge tone="neutral">Estimate</Badge>
          </div>
          <p className="text-2xl font-bold text-teal-text tabular-nums">
            ${report.costPerResolvedCallUsd.toFixed(4)}
          </p>
          <p className="text-sm text-slate tabular-nums">
            ${report.totalCostUsd.toFixed(4)} total across {report.totalCalls} calls
          </p>
          <p className="text-sm text-slate tabular-nums">
            Saved ${report.estimatedCacheSavingsUsd.toFixed(4)} from {report.cachedAudioTurns} cached phrases.
          </p>
        </div>
      </section>

      {/* Reply Speed Chart + Cost Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 bg-surface border border-hairline rounded-[var(--radius-panel)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-ink">Reply speed by call</h2>
              <p className="text-sm text-slate">
                Time to first spoken word (ms) compared with the 2,000 ms goal line.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleDownloadJson}
              leftIcon={<Download className="w-4 h-4" />}
            >
              Export report
            </Button>
          </div>

          {report.latencySeries.length === 0 ? (
            <EmptyState
              icon={<Activity className="w-6 h-6" />}
              title="No call speed data yet"
              description="Handle a call on Reception or run a check in Developer to chart reply times."
            />
          ) : (
            <div className="h-[280px] min-h-[280px] w-full" data-testid="latency-chart-container">
              <ResponsiveContainer width="100%" height={280}>
                <BarChart
                  data={report.latencySeries}
                  margin={{ top: 12, right: 16, left: 4, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--color-hairline)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 13, fill: 'var(--color-slate)' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 13, fill: 'var(--color-slate)' }}
                    axisLine={false}
                    tickLine={false}
                    domain={[
                      0,
                      (dataMax: number) => Math.max(2200, Math.ceil((dataMax + 250) / 500) * 500),
                    ]}
                    unit=" ms"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--color-surface)',
                      borderColor: 'var(--color-hairline)',
                      color: 'var(--color-ink)',
                      borderRadius: '10px',
                      fontSize: '13px',
                    }}
                  />
                  <ReferenceLine
                    y={2000}
                    stroke="var(--color-alert-text)"
                    strokeDasharray="4 4"
                    label={{
                      value: '2,000 ms goal',
                      fill: 'var(--color-alert-text)',
                      fontSize: 13,
                      position: 'insideTopRight',
                    }}
                  />
                  <Bar
                    dataKey="latencyMs"
                    name="Reply speed (ms)"
                    fill="var(--color-teal-text)"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={40}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="xl:col-span-4 bg-surface border border-hairline rounded-[var(--radius-panel)] p-5 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-ink">Where cost goes</h2>
            <p className="text-sm text-slate">
              Breakdown across speech input, replies, voice audio, and hosting.
            </p>
          </div>

          <div className="space-y-3.5 text-sm tabular-nums">
            {costRows.map((row) => {
              const pct =
                report.totalCostUsd > 0
                  ? Math.min(100, Math.round((row.value / report.totalCostUsd) * 100))
                  : 0;
              return (
                <div key={row.name} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-ink">{row.name}</span>
                    <span className="font-mono text-slate">
                      ${row.value.toFixed(4)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-surface-subtle rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-hairline space-y-2 text-sm tabular-nums">
            <div className="flex justify-between gap-2">
              <span className="text-slate">Handoff notes kept intact</span>
              <span className="font-semibold text-ink">{report.transferSuccessRatePct}% (goal 98%+)</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate">Unsupported answers</span>
              <span className="font-semibold text-ink">{report.hallucinationRatePct}% (goal 2% max)</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate">Prompt tokens trimmed</span>
              <span className="font-semibold text-ink">
                {report.contextCompressionTokensSaved} tokens
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Call History & Transcripts Table */}
      <section className="bg-surface border border-hairline rounded-[var(--radius-panel)] overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-ink">Call history</h2>
            <p className="text-sm text-slate">
              Select any call to read the full conversation transcript and routing summary.
            </p>
          </div>
          <span className="text-sm text-slate tabular-nums">{calls.length} calls</span>
        </div>

        <Table
          caption="Call history and transcripts"
          columns={callColumns}
          rows={calls}
          getRowKey={(c) => c.id}
          onRowClick={(c) => {
            setSelectedCall(c);
            setCopiedCallId(null);
          }}
          emptyState={
            <EmptyState
              icon={<FileText className="w-6 h-6" />}
              title="No completed calls yet"
              description="End a call in Reception to log its transcript, speed, and cost here."
            />
          }
        />
      </section>

      {/* Transcript Slide-Over Drawer */}
      <Drawer
        open={Boolean(selectedCall)}
        onClose={() => setSelectedCall(null)}
        title={selectedCall ? `Call transcript · ${selectedCall.id}` : 'Call transcript'}
        subtitle={
          selectedCall
            ? `${selectedCall.verified ? selectedCall.customerName ?? 'Verified caller' : 'Unverified caller'} · ${selectedCall.avgTurnLatencyMs} ms avg · $${selectedCall.totalCostUsd.toFixed(4)}`
            : undefined
        }
        headerActions={
          selectedCall && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleCopyCallSummary(selectedCall)}
              leftIcon={
                copiedCallId === selectedCall.id ? (
                  <Check className="w-4 h-4 text-teal-text" />
                ) : (
                  <Copy className="w-4 h-4" />
                )
              }
            >
              {copiedCallId === selectedCall.id ? 'Copied' : 'Copy summary'}
            </Button>
          )
        }
      >
        {selectedCall && (
          <div className="space-y-5">
            {selectedCall.triageBrief && (
              <div className="p-4 rounded-[var(--radius-panel)] border border-hairline bg-surface-subtle space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-semibold text-ink">
                    Symptom routing: {selectedCall.triageBrief.specialty}
                  </span>
                  <Badge
                    tone={
                      selectedCall.triageBrief.acuity === 'emergency'
                        ? 'alert'
                        : selectedCall.triageBrief.acuity === 'priority'
                          ? 'attention'
                          : 'confirmed'
                    }
                  >
                    {selectedCall.triageBrief.acuity}
                  </Badge>
                </div>
                <p className="text-sm text-slate">{selectedCall.triageBrief.rationale}</p>
                <p className="text-sm text-slate">Routing aid only, not a diagnosis.</p>
              </div>
            )}

            <div className="divide-y divide-hairline border border-hairline rounded-[var(--radius-panel)] overflow-hidden">
              {selectedCall.turns.map((turn) => (
                <div key={turn.id} className="p-4 space-y-1.5 bg-surface">
                  <div className="flex items-center justify-between gap-2 text-sm text-slate">
                    <span className="font-semibold text-ink">
                      {turn.role === 'caller' ? 'Caller' : 'AarogyaCare Desk'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {turn.latency ? `${turn.latency.totalFirstAudioMs} ms` : ''}
                    </span>
                  </div>
                  <p className="text-base text-ink leading-relaxed">{turn.text}</p>
                  {turn.toolCalls && turn.toolCalls.length > 0 && (
                    <p className="text-sm font-mono text-teal-text">
                      {turn.toolCalls.map((tc) => `${tc.toolName} (${tc.status})`).join(' · ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};
