import React, { useState } from 'react';
import { Calendar, Check, Clock, Copy, ShieldAlert, ShieldCheck, Stethoscope } from 'lucide-react';
import type { AppointmentRecord, TriageAssessment, VoiceSessionState } from '../../types';
import { Badge, Button, Input } from '../ui';

interface PatientContextPanelProps {
  session: VoiceSessionState | null;
  appointments: AppointmentRecord[];
  activeTriage: TriageAssessment | null;
  triageQuery: string;
  onTriageQueryChange: (val: string) => void;
  onRunManualTriage: (e: React.FormEvent) => void;
  assessingTriage: boolean;
  holdingSlotId: string | null;
  onHoldSuggestedSlot: (slotId: string) => void;
  onProposeSlot: (slotId: string, doctor: string) => void;
  disableActions?: boolean;
}

export const PatientContextPanel: React.FC<PatientContextPanelProps> = ({
  session,
  appointments,
  activeTriage,
  triageQuery,
  onTriageQueryChange,
  onRunManualTriage,
  assessingTriage,
  holdingSlotId,
  onHoldSuggestedSlot,
  onProposeSlot,
  disableActions = false,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const callerAppointments = session?.verified && session.customerId
    ? appointments.filter(
        (a) => a.customerId === session.customerId && a.status !== 'cancelled'
      )
    : [];

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <aside className="space-y-5" aria-label="Patient and triage details">
      {/* Section 1: Caller verification & upcoming appointments */}
      <section className="bg-surface border border-hairline rounded-[var(--radius-panel)] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-ink">Caller verification</h2>
            <p className="text-sm text-slate mt-0.5">
              {session?.verified
                ? `${session.customerName} · ${session.customerPhoneMasked}`
                : 'Required before viewing or changing bookings'}
            </p>
          </div>
          {session?.verified ? (
            <Badge tone="confirmed">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Verified</span>
            </Badge>
          ) : (
            <Badge tone="neutral">
              <ShieldAlert className="w-4 h-4" aria-hidden="true" />
              <span>Unverified</span>
            </Badge>
          )}
        </div>

        <dl className="pt-3 border-t border-hairline space-y-2 text-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate">Check status</dt>
            <dd className="font-semibold text-ink">
              {session?.verified ? 'PIN confirmed' : 'Awaiting phone and 4-digit PIN'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 tabular-nums">
            <dt className="text-slate">Patient record</dt>
            <dd className="font-mono text-ink">
              {session?.verified ? `${session.customerId} · ${session.customerPhoneMasked}` : 'Not linked'}
            </dd>
          </div>
        </dl>

        {/* Upcoming appointments for the verified caller */}
        <div className="pt-3 border-t border-hairline space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-ink inline-flex items-center gap-2">
              <Calendar className="w-4 h-4 text-teal-text" aria-hidden="true" />
              <span>Upcoming bookings</span>
            </h3>
            {session?.verified && (
              <span className="text-sm text-slate tabular-nums">
                {callerAppointments.length} active
              </span>
            )}
          </div>

          {!session?.verified ? (
            <p className="text-sm text-slate">
              Bookings appear here once the caller confirms their phone number and PIN.
            </p>
          ) : callerAppointments.length === 0 ? (
            <p className="text-sm text-slate">
              No active bookings on file for {session.customerName}.
            </p>
          ) : (
            <ul className="divide-y divide-hairline">
              {callerAppointments.map((appt) => (
                <li key={appt.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-semibold text-ink">{appt.doctor}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyId(appt.id)}
                      aria-label={`Copy booking ID ${appt.id}`}
                      className="min-h-[44px] sm:min-h-[36px] px-2.5 py-1 rounded-[var(--radius-control)] border border-hairline bg-surface-subtle font-mono text-sm text-ink inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{appt.id}</span>
                      {copiedId === appt.id ? (
                        <Check className="w-3.5 h-3.5 text-teal-text" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-slate" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-sm text-slate tabular-nums">
                    <span>
                      {appt.date} at {appt.timeLabel}
                    </span>
                    <span className="capitalize">{appt.status}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Section 2: Symptom routing aid (explicitly not a diagnosis) */}
      <section
        className="bg-surface border border-hairline rounded-[var(--radius-panel)] p-5 space-y-4"
        data-testid="triage-brief-card"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-ink">Symptom routing</h2>
            <p className="text-sm text-slate mt-0.5">
              Routing aid only, not a diagnosis.
            </p>
          </div>
          <Stethoscope className="w-5 h-5 text-teal-text shrink-0 mt-0.5" aria-hidden="true" />
        </div>

        <form onSubmit={onRunManualTriage} className="flex items-end gap-2">
          <div className="flex-1 min-w-0">
            <Input
              id="manual-triage-input"
              label="Check caller symptoms"
              value={triageQuery}
              onChange={(e) => onTriageQueryChange(e.target.value)}
              placeholder="Fever, skin rash, chest pain..."
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            disabled={assessingTriage || !triageQuery.trim()}
            loading={assessingTriage}
          >
            {assessingTriage ? 'Checking...' : 'Check'}
          </Button>
        </form>

        {activeTriage ? (
          <div className="pt-3 border-t border-hairline space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-base font-semibold text-ink">
                {activeTriage.specialty} · {activeTriage.recommendedDoctor}
              </span>
              <Badge
                tone={
                  activeTriage.acuity === 'emergency'
                    ? 'alert'
                    : activeTriage.acuity === 'priority'
                      ? 'attention'
                      : 'confirmed'
                }
              >
                {activeTriage.acuity === 'emergency'
                  ? 'Emergency (Call 108)'
                  : activeTriage.acuity === 'priority'
                    ? 'Priority'
                    : 'Routine'}
              </Badge>
            </div>

            <p className="text-base text-slate leading-relaxed">{activeTriage.rationale}</p>

            {activeTriage.matchingSlotId && (
              <div className="pt-3 border-t border-hairline space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-slate">Next matching slot</span>
                  <span className="font-mono text-sm font-semibold text-teal-text">
                    {activeTriage.matchingSlotLabel}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={holdingSlotId === activeTriage.matchingSlotId}
                    onClick={() => onHoldSuggestedSlot(activeTriage.matchingSlotId!)}
                    leftIcon={<Clock className="w-4 h-4" />}
                  >
                    {holdingSlotId === activeTriage.matchingSlotId
                      ? 'Holding...'
                      : 'Hold for 2 minutes'}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={disableActions}
                    onClick={() =>
                      onProposeSlot(activeTriage.matchingSlotId!, activeTriage.recommendedDoctor)
                    }
                  >
                    Suggest slot
                  </Button>
                </div>
              </div>
            )}

            {activeTriage.prepChecklist.length > 0 && (
              <div className="pt-3 border-t border-hairline space-y-1.5">
                <h3 className="text-sm font-semibold text-ink">Visit preparation</h3>
                <ul className="space-y-1 text-sm text-slate list-disc pl-5">
                  {activeTriage.prepChecklist.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate">
            Updates automatically when the caller describes symptoms, or type symptoms above to route to the right doctor.
          </p>
        )}
      </section>
    </aside>
  );
};
