import React from 'react';
import { Wrench } from 'lucide-react';
import type {
  CallScribeSummary,
  FaultConfig,
  ToolCallTrace,
  TranscriptTurn,
} from '../../types';
import { summarizeToolCallForReception } from '../../utils/receptionHelpers';
import { Badge, Button, Drawer, EmptyState } from '../ui';

interface ActivityDrawerProps {
  open: boolean;
  onClose: () => void;
  toolTraces: ToolCallTrace[];
  latestTimedTurn?: TranscriptTurn;
  faults: FaultConfig;
  lastCallScribe: CallScribeSummary | null;
  onOpenDeveloper?: () => void;
}

export const ActivityDrawer: React.FC<ActivityDrawerProps> = ({
  open,
  onClose,
  toolTraces,
  latestTimedTurn,
  faults,
  lastCallScribe,
  onOpenDeveloper,
}) => {
  const activeFaultLabels = [
    faults.simulateSlotContention && 'Slot contention simulation',
    faults.simulateApiTimeout && 'Booking timeout simulation',
    faults.humanAgentUnavailable && 'Human desk unavailable simulation',
  ].filter(Boolean) as string[];

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Call activity & response timing"
      subtitle="System actions recorded for the current or previous call"
    >
      <div className="space-y-6">
        {activeFaultLabels.length > 0 && (
          <div className="rounded-[var(--radius-panel)] border border-marigold bg-marigold-soft p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-base font-semibold text-ink">
                Simulated fault active
              </span>
              <Badge tone="attention">{activeFaultLabels.length} active</Badge>
            </div>
            <p className="text-sm text-ink">
              {activeFaultLabels.join(', ')}. Change simulation settings in Developer.
            </p>
            {onOpenDeveloper && (
              <Button variant="secondary" size="sm" onClick={onOpenDeveloper}>
                Open Developer
              </Button>
            )}
          </div>
        )}

        {/* Latest reply timing */}
        <section className="space-y-3">
          <h3 className="text-base font-semibold text-ink">Latest reply speed</h3>
          {latestTimedTurn?.latency ? (
            <dl className="rounded-[var(--radius-panel)] border border-hairline bg-surface-subtle p-4 space-y-2 text-sm tabular-nums">
              <div className="flex justify-between gap-3">
                <dt className="text-slate">Speech recognition</dt>
                <dd className="font-mono text-ink">{latestTimedTurn.latency.sttMs} ms</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate">Assistant reasoning</dt>
                <dd className="font-mono text-ink">{latestTimedTurn.latency.llmMs} ms</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate">Schedule lookup / save</dt>
                <dd className="font-mono text-ink">{latestTimedTurn.latency.toolMs} ms</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate">
                  Voice audio {latestTimedTurn.audioCached ? '(cached)' : '(generated)'}
                </dt>
                <dd className="font-mono text-ink">
                  {latestTimedTurn.latency.ttsFirstByteMs} ms
                </dd>
              </div>
              <div className="pt-2 border-t border-hairline flex justify-between gap-3 font-semibold">
                <dt className="text-ink">Total time to first audio (target 2,000 ms)</dt>
                <dd
                  className={`font-mono ${
                    latestTimedTurn.latency.totalFirstAudioMs <= 2000
                      ? 'text-teal-text'
                      : 'text-alert-text'
                  }`}
                >
                  {latestTimedTurn.latency.totalFirstAudioMs} ms
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate">
              Send a caller turn to measure response timing.
            </p>
          )}
        </section>

        {/* System actions list */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-ink">System actions</h3>
            <span className="text-sm text-slate tabular-nums">{toolTraces.length} total</span>
          </div>

          {toolTraces.length === 0 ? (
            <EmptyState
              icon={<Wrench className="w-5 h-5" />}
              title="No actions recorded yet"
              description="Verification checks, slot lookups, and saved bookings will appear here during a call."
            />
          ) : (
            <ul className="divide-y divide-hairline border border-hairline rounded-[var(--radius-panel)]">
              {[...toolTraces].reverse().map((tc) => (
                <li key={tc.id} className="p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-semibold text-ink">
                      {summarizeToolCallForReception(tc)}
                    </span>
                    <Badge
                      tone={
                        tc.status === 'success'
                          ? 'confirmed'
                          : tc.status === 'forbidden'
                            ? 'alert'
                            : 'attention'
                      }
                    >
                      {tc.durationMs} ms
                    </Badge>
                  </div>
                  <p className="text-sm text-slate">{tc.resultSummary}</p>
                  <div className="flex flex-wrap items-center gap-3 text-sm text-slate font-mono">
                    <span>{tc.toolName}</span>
                    {tc.committedRecordId && <span>ID: {tc.committedRecordId}</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Post-call brief if present */}
        {lastCallScribe && (
          <section className="space-y-2 pt-2 border-t border-hairline">
            <h3 className="text-base font-semibold text-ink">Previous call brief</h3>
            <div className="rounded-[var(--radius-panel)] border border-hairline bg-surface-subtle p-4 space-y-1.5 text-sm">
              <div className="font-mono text-ink">{lastCallScribe.callId}</div>
              <p className="text-ink">
                <span className="font-semibold">Goal:</span> {lastCallScribe.primaryIntent}
              </p>
              <p className="text-slate">{lastCallScribe.verificationLabel}</p>
              <p className="text-teal-text font-semibold">{lastCallScribe.nextStep}</p>
            </div>
          </section>
        )}
      </div>
    </Drawer>
  );
};
