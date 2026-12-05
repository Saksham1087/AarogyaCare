import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Send,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AppointmentRecord, FaultConfig, ProviderConfig, SlotRecord } from '../../types';
import { formatCallDuration } from '../../utils/receptionHelpers';
import {
  EXAMPLE_CALLER_REQUESTS,
  MORE_CALLER_SAMPLES,
  type ReceptionCallState,
  useVoiceSession,
} from '../../hooks/useVoiceSession';
import {
  Badge,
  Button,
  ErrorState,
  SegmentedControl,
  Select,
  Switch,
} from '../ui';
import { CallTurn } from './CallTurn';
import { PatientContextPanel } from './PatientContextPanel';
import { ActivityDrawer } from './ActivityDrawer';

interface ReceptionViewProps {
  providerConfig: ProviderConfig | null;
  appointments: AppointmentRecord[];
  slots: SlotRecord[];
  faults: FaultConfig;
  onDataChanged: () => void;
  onCallActiveChange?: (active: boolean) => void;
  onOpenSchedule?: () => void;
  onOpenDeveloper?: () => void;
}

const CALL_STATE_LABELS: Record<ReceptionCallState, string> = {
  idle: 'Ready for call',
  listening: 'Listening',
  thinking: 'Checking clinic records',
  speaking: 'Speaking',
  ready: 'Call connected',
};

export const ReceptionView: React.FC<ReceptionViewProps> = ({
  providerConfig,
  appointments,
  slots,
  faults,
  onDataChanged,
  onCallActiveChange,
  onOpenSchedule,
  onOpenDeveloper,
}) => {
  const {
    session,
    callState,
    durationSec,
    inputText,
    setInputText,
    isStartingCall,
    isEndingCall,
    isSending,
    isRecording,
    isSpeaking,
    audioEnabled,
    setAudioEnabled,
    handsFreeCall,
    setHandsFreeCall,
    autoSendOnPause,
    setAutoSendOnPause,
    micLevelPct,
    speechDetected,
    liveCaption,
    micPermission,
    errorMsg,
    setErrorMsg,
    statusNote,
    manualTriage,
    triageQuery,
    setTriageQuery,
    assessingTriage,
    holdingSlotId,
    lastCallScribe,
    canvasRef,
    resumeMicTimerRef,
    stopAudioPlayback,
    handleStartCall,
    handleEndCall,
    handleBargeIn,
    handleToggleMicrophone,
    retryMicPermission,
    submitCallerText,
    handleRunManualTriage,
    handleHoldSuggestedSlot,
  } = useVoiceSession({
    providerConfig,
    faults,
    onDataChanged,
    onCallActiveChange,
  });

  const [activityOpen, setActivityOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<'timeline' | 'patient'>('timeline');
  const [copiedScribe, setCopiedScribe] = useState(false);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session?.turns.length, isSending]);

  const turns = session?.turns ?? [];
  const allToolTraces = useMemo(
    () => turns.flatMap((t) => t.toolCalls ?? []),
    [turns]
  );

  const latestTimedTurn = useMemo(
    () => [...turns].reverse().find((t) => t.role === 'agent' && t.latency),
    [turns]
  );

  const latestAgentTurnIndex = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      if (turns[i].role === 'agent') return i;
    }
    return -1;
  }, [turns]);

  const lastCommittedWriteIndex = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      const hasSuccess = (turns[i].toolCalls ?? []).some(
        (tc) =>
          (tc.toolName === 'book_appointment' ||
            tc.toolName === 'reschedule_appointment' ||
            tc.toolName === 'cancel_appointment') &&
          tc.status === 'success' &&
          Boolean(tc.committedRecordId)
      );
      if (hasSuccess) return i;
    }
    return -1;
  }, [turns]);

  const activeTriage = session?.triageBrief ?? manualTriage;
  const activeFaultCount = [
    faults.simulateSlotContention,
    faults.simulateApiTimeout,
    faults.humanAgentUnavailable,
  ].filter(Boolean).length;

  const handleCopyScribe = async () => {
    if (!lastCallScribe) return;
    const summaryText = [
      `Call ${lastCallScribe.callId} · ${lastCallScribe.verificationLabel}`,
      `Reason: ${lastCallScribe.primaryIntent}`,
      lastCallScribe.triageAcuity
        ? `Symptom routing: ${lastCallScribe.triageAcuity} (${lastCallScribe.recommendedSpecialty})`
        : null,
      `Actions: ${lastCallScribe.actionsTaken.join(', ')}`,
      `Next step: ${lastCallScribe.nextStep}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedScribe(true);
      setTimeout(() => setCopiedScribe(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="space-y-4">
      {/* Persistent Emergency Warning Banner — cannot be covered or dismissed silently */}
      {activeTriage?.acuity === 'emergency' && (
        <div
          role="alert"
          data-testid="emergency-banner"
          className="sticky top-14 z-10 rounded-[var(--radius-panel)] bg-alert text-alert-fg px-4 py-3.5 shadow-float flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5 min-w-0">
              <p className="text-base font-bold">
                Emergency warning — Call 108 immediately
              </p>
              <p className="text-sm opacity-95">
                {activeTriage.redFlagsDetected.length > 0
                  ? `Reported signs: ${activeTriage.redFlagsDetected.join(', ')}. `
                  : ''}
                Advise the caller to call 108 or go to the nearest emergency department now. Routing aid only, not a diagnosis.
              </p>
            </div>
          </div>
          <span className="font-mono text-sm font-bold px-3 py-1.5 rounded-[var(--radius-control)] bg-surface text-alert-text shrink-0">
            Dial 108
          </span>
        </div>
      )}

      {/* Active simulated fault warning strip */}
      {activeFaultCount > 0 && (
        <div className="rounded-[var(--radius-panel)] bg-marigold-soft border border-marigold px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold text-ink">
            Simulated fault active ({activeFaultCount}) — booking or desk behavior is under test mode.
          </p>
          {onOpenDeveloper && (
            <Button variant="secondary" size="sm" onClick={onOpenDeveloper}>
              Manage in Developer
            </Button>
          )}
        </div>
      )}

      {/* Mobile View Switcher (keeps both panes reachable cleanly without shrinking desktop) */}
      <div className="xl:hidden">
        <SegmentedControl
          label="Reception view section"
          value={mobileTab}
          onChange={(v) => setMobileTab(v as 'timeline' | 'patient')}
          className="w-full grid grid-cols-2"
          options={[
            { value: 'timeline', label: 'Call timeline' },
            { value: 'patient', label: 'Patient info' },
          ]}
        />
      </div>

      {/* Three-Zone Desktop Grid: Call Timeline (8 cols) + Patient Context (4 cols) + Collapsible Activity Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Call timeline"
          className={`xl:col-span-8 bg-surface border border-hairline rounded-[var(--radius-panel)] overflow-hidden ${
            mobileTab === 'timeline' ? 'block' : 'hidden xl:block'
          }`}
        >
          {/* Active Call Header */}
          <div className="px-4 sm:px-5 py-3.5 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              {session ? (
                <>
                  <span
                    data-testid="call-timer"
                    className="font-mono text-base font-bold text-ink tabular-nums px-2.5 py-1 rounded-[var(--radius-control)] bg-surface-subtle border border-hairline"
                  >
                    {formatCallDuration(durationSec)}
                  </span>
                  <div className="flex items-center gap-2">
                    {isSpeaking && (
                      <span
                        className="inline-flex items-end gap-0.5 h-3.5"
                        aria-hidden="true"
                      >
                        <span className="w-0.5 h-full bg-teal-text rounded-full vv-eq-bar" />
                        <span
                          className="w-0.5 h-full bg-teal-text rounded-full vv-eq-bar"
                          style={{ animationDelay: '160ms' }}
                        />
                        <span
                          className="w-0.5 h-full bg-teal-text rounded-full vv-eq-bar"
                          style={{ animationDelay: '320ms' }}
                        />
                      </span>
                    )}
                    <Badge
                      tone={
                        callState === 'speaking' || callState === 'listening'
                          ? 'confirmed'
                          : callState === 'thinking'
                            ? 'attention'
                            : 'neutral'
                      }
                    >
                      {CALL_STATE_LABELS[callState]}
                    </Badge>
                  </div>
                  <span className="text-sm text-slate truncate">
                    {session.verified && session.customerName
                      ? session.customerName
                      : 'Unverified caller'}
                  </span>
                </>
              ) : (
                <div className="flex items-center gap-2.5">
                  <Badge tone="neutral">Ready</Badge>
                  <span className="text-base text-slate">
                    AarogyaCare Clinic · English &amp; Hinglish
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant={handsFreeCall ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => {
                  setHandsFreeCall((prev) => {
                    const next = !prev;
                    if (!next && resumeMicTimerRef.current) {
                      clearTimeout(resumeMicTimerRef.current);
                      resumeMicTimerRef.current = null;
                    }
                    return next;
                  });
                }}
                leftIcon={<Mic className="w-4 h-4" />}
                aria-pressed={handsFreeCall}
              >
                {handsFreeCall ? 'Auto-mic on' : 'Manual mic'}
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (audioEnabled) stopAudioPlayback();
                  setAudioEnabled((prev) => !prev);
                }}
                leftIcon={
                  audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />
                }
                aria-pressed={audioEnabled}
              >
                {audioEnabled ? 'Audio on' : 'Muted'}
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => setActivityOpen(true)}
                leftIcon={<Activity className="w-4 h-4" />}
              >
                Activity{allToolTraces.length > 0 ? ` (${allToolTraces.length})` : ''}
              </Button>

              {session && (
                <Button
                  variant={isSpeaking ? 'warning' : 'secondary'}
                  size="md"
                  onClick={handleBargeIn}
                  leftIcon={<Square className="w-4 h-4" />}
                >
                  Interrupt
                </Button>
              )}

              {session && (
                <Button
                  variant="danger"
                  size="md"
                  disabled={isEndingCall}
                  loading={isEndingCall}
                  onClick={handleEndCall}
                  leftIcon={<PhoneOff className="w-4 h-4" />}
                >
                  {isEndingCall ? 'Ending...' : 'End call'}
                </Button>
              )}
            </div>
          </div>

          {/* Live Microphone Waveform & Level Meter when listening */}
          {isRecording && (
            <div className="px-4 sm:px-5 py-3 bg-surface-subtle border-b border-hairline flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-teal-text whitespace-nowrap">
                  {speechDetected ? 'Hearing speech' : 'Listening now'}
                </span>
                <div className="flex items-center gap-2" aria-label="Microphone level">
                  <div className="w-20 h-2 bg-hairline rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        micLevelPct > 12 ? 'bg-teal' : 'bg-slate'
                      }`}
                      style={{ width: `${Math.max(4, micLevelPct)}%` }}
                    />
                  </div>
                  <span className="font-mono text-sm text-slate tabular-nums">
                    {micLevelPct}%
                  </span>
                </div>
              </div>

              <canvas
                ref={canvasRef}
                width={360}
                height={34}
                data-testid="mic-waveform"
                className="h-9 flex-1 min-w-[160px] max-w-md rounded-[var(--radius-control)] border border-hairline bg-surface-subtle"
              />

              <Switch
                checked={autoSendOnPause}
                onChange={setAutoSendOnPause}
                label="Send on pause"
              />

              {liveCaption && (
                <p
                  className="w-full text-sm text-ink font-medium truncate"
                  data-testid="live-mic-caption"
                >
                  Heard: &ldquo;{liveCaption}&rdquo;
                </p>
              )}
            </div>
          )}

          {/* Mic Denied / Unavailable Recovery Banner */}
          {(micPermission === 'denied' || micPermission === 'unsupported') && (
            <div
              data-testid="mic-denied-banner"
              className="px-4 sm:px-5 py-3 bg-marigold-soft border-b border-marigold flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <MicOff className="w-4 h-4 text-ink shrink-0 mt-1" aria-hidden="true" />
                <div className="text-sm text-ink">
                  <p className="font-semibold">
                    {micPermission === 'denied'
                      ? 'Microphone access is blocked in this browser'
                      : 'No microphone detected on this device'}
                  </p>
                  <p className="text-slate">
                    Click the lock or microphone icon in your browser address bar, allow Microphone access, then choose Retry. Typing below works anytime.
                  </p>
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={retryMicPermission}>
                Retry microphone
              </Button>
            </div>
          )}

          {/* Error or Quiet Status Banner */}
          {errorMsg && (
            <div className="p-4 border-b border-hairline">
              <ErrorState
                message={errorMsg}
                onRetry={() => setErrorMsg(null)}
                retryLabel="Dismiss"
              />
            </div>
          )}

          {statusNote && !errorMsg && (
            <div className="px-4 sm:px-5 py-2 bg-surface-subtle border-b border-hairline text-sm text-slate">
              {statusNote}
            </div>
          )}

          {/* Call Timeline Area */}
          <div
            data-testid="voice-transcript"
            aria-live="polite"
            aria-relevant="additions text"
            className="px-4 sm:px-5 py-5 min-h-[400px] max-h-[540px] overflow-y-auto"
          >
            {!session ? (
              <div className="py-8 max-w-lg mx-auto text-center space-y-6">
                <div className="space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-[var(--radius-panel)] bg-teal-soft text-teal-text flex items-center justify-center">
                    <Phone className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <h2 className="text-xl font-bold text-ink">
                    Ready for the next clinic call
                  </h2>
                  <p className="text-base text-slate">
                    Answer by voice or type a caller request below. Bookings are only marked confirmed after the clinic schedule updates.
                  </p>
                </div>

                <div>
                  <Button
                    variant="primary"
                    size="lg"
                    disabled={isStartingCall}
                    loading={isStartingCall}
                    onClick={handleStartCall}
                    leftIcon={<Phone className="w-5 h-5" />}
                  >
                    {isStartingCall ? 'Connecting...' : 'Start call'}
                  </Button>
                </div>

                {/* Three calm example requests */}
                <div className="pt-4 border-t border-hairline text-left space-y-2.5">
                  <p className="text-sm font-semibold text-slate">
                    Try an example request
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {EXAMPLE_CALLER_REQUESTS.map((example) => (
                      <button
                        key={example.label}
                        type="button"
                        disabled={isSending || isStartingCall}
                        onClick={() => submitCallerText(example.text)}
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-left rounded-[var(--radius-control)] border border-hairline bg-surface hover:bg-surface-subtle text-base font-medium text-ink flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <span>{example.label}</span>
                        <span className="text-sm text-teal-text font-semibold shrink-0">
                          Try
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Post-call brief if previous call ended */}
                {lastCallScribe && (
                  <div
                    data-testid="post-call-scribe"
                    className="text-left rounded-[var(--radius-panel)] border border-hairline bg-surface-subtle p-4 space-y-2 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        Previous call summary ·{' '}
                        <span className="font-mono">{lastCallScribe.callId}</span>
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleCopyScribe}
                        leftIcon={
                          copiedScribe ? (
                            <Check className="w-4 h-4 text-teal-text" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )
                        }
                      >
                        {copiedScribe ? 'Copied' : 'Copy summary'}
                      </Button>
                    </div>
                    <p className="text-ink">
                      <span className="font-semibold">Goal:</span> {lastCallScribe.primaryIntent}
                    </p>
                    <p className="text-slate">
                      {lastCallScribe.verificationLabel} · {lastCallScribe.actionsTaken.join(', ')}
                    </p>
                    <p className="text-teal-text font-semibold">{lastCallScribe.nextStep}</p>
                  </div>
                )}
              </div>
            ) : (
              <div>
                {turns.map((turn, idx) => (
                  <CallTurn
                    key={turn.id}
                    turn={turn}
                    speakerLabel={
                      turn.role === 'caller'
                        ? (session.customerName ?? 'Caller')
                        : turn.role === 'system'
                          ? 'Clinic notice'
                          : 'AarogyaCare Desk'
                    }
                    isLatestAgentTurn={idx === latestAgentTurnIndex}
                    hasLaterCommittedWrite={idx < lastCommittedWriteIndex}
                    slots={slots}
                    appointments={appointments}
                    patientName={session.customerName}
                    disabled={isSending || isStartingCall}
                    onConfirmPending={(slotId) =>
                      submitCallerText(
                        slotId
                          ? `Yes, please confirm and book ${slotId}.`
                          : 'Yes, please confirm and book that slot.'
                      )
                    }
                    onChooseOtherSlot={() =>
                      submitCallerText('Please show me other available appointment slots instead.')
                    }
                    onViewInSchedule={onOpenSchedule}
                  />
                ))}

                {isSending && (
                  <div className="py-3 text-sm text-slate font-medium">
                    Checking clinic schedule and preparing reply...
                  </div>
                )}
                <div ref={transcriptEndRef} />
              </div>
            )}
          </div>

          {/* Caller Utterance Composer */}
          <div className="px-4 sm:px-5 py-4 bg-surface-subtle border-t border-hairline space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitCallerText(inputText);
              }}
              className="flex flex-wrap sm:flex-nowrap items-center gap-2"
            >
              <Button
                variant={isRecording ? 'danger' : 'secondary'}
                size="md"
                onClick={handleToggleMicrophone}
                disabled={isSending || isStartingCall}
                aria-label={isRecording ? 'Stop microphone and send' : 'Speak using microphone'}
                leftIcon={isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              >
                {isRecording ? 'Stop & send' : 'Speak'}
              </Button>

              <label htmlFor="caller-utterance-input" className="sr-only">
                Type caller message
              </label>
              <input
                id="caller-utterance-input"
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                disabled={isSending || isStartingCall}
                placeholder="Type what the caller says (English or Hinglish)..."
                className="order-first sm:order-none w-full sm:w-auto sm:flex-1 min-w-0 min-h-[44px] px-3.5 py-2 text-base bg-surface text-ink border border-input-border rounded-[var(--radius-control)] placeholder:text-slate disabled:opacity-60"
              />

              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={isSending || isStartingCall || !inputText.trim()}
                leftIcon={<Send className="w-4 h-4" />}
              >
                Send
              </Button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate">
                {session
                  ? 'Press Speak for voice, or type to simulate a caller turn.'
                  : 'Sending a message will open a new call automatically.'}
              </p>

              <div className="w-full sm:w-64">
                <Select
                  id="quick-scenario-select"
                  label="Quick caller examples"
                  value=""
                  disabled={isSending || isStartingCall}
                  onChange={(e) => {
                    const chosen = MORE_CALLER_SAMPLES.find((p) => p.label === e.target.value);
                    if (chosen) submitCallerText(chosen.text);
                  }}
                >
                  <option value="">Insert example caller turn...</option>
                  {MORE_CALLER_SAMPLES.map((sample) => (
                    <option key={sample.label} value={sample.label}>
                      {sample.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </div>
        </section>

        {/* Patient Context Sidebar (4 cols) */}
        <div
          className={`xl:col-span-4 ${
            mobileTab === 'patient' ? 'block' : 'hidden xl:block'
          }`}
        >
          <PatientContextPanel
            session={session}
            appointments={appointments}
            activeTriage={activeTriage}
            triageQuery={triageQuery}
            onTriageQueryChange={setTriageQuery}
            onRunManualTriage={handleRunManualTriage}
            assessingTriage={assessingTriage}
            holdingSlotId={holdingSlotId}
            onHoldSuggestedSlot={handleHoldSuggestedSlot}
            onProposeSlot={(slotId, doctor) =>
              submitCallerText(`Please propose slot ${slotId} with ${doctor}.`)
            }
            disableActions={isSending || isStartingCall}
          />
        </div>
      </div>

      {/* Collapsible Activity Drawer */}
      <ActivityDrawer
        open={activityOpen}
        onClose={() => setActivityOpen(false)}
        toolTraces={allToolTraces}
        latestTimedTurn={latestTimedTurn}
        faults={faults}
        lastCallScribe={lastCallScribe}
        onOpenDeveloper={() => {
          setActivityOpen(false);
          onOpenDeveloper?.();
        }}
      />
    </div>
  );
};
