import type {
  CallLogRecord,
  CallScribeSummary,
  SlotRecord,
  TriageAcuity,
  TriageAssessment,
  VoiceSessionState,
} from '../src/types.ts';

interface SpecialtyRule {
  specialty: 'Cardiology' | 'Dermatology' | 'General Medicine';
  recommendedDoctor: string;
  patterns: RegExp;
  defaultAcuity: TriageAcuity;
  rationale: string;
  prepChecklist: string[];
}

const EMERGENCY_RED_FLAGS: { pattern: RegExp; label: string }[] = [
  {
    pattern:
      /\b(chest pain|seene mein.*dard|radiating.*arm|left arm pain|difficulty breathing|shortness of breath|saans lene mein|unconscious|behosh|severe bleeding|heavy bleeding|stroke|heart attack|paralysis|choking)\b/i,
    label: 'Possible cardiac, respiratory, or acute neurological red-flag symptom',
  },
];

const SPECIALTY_RULES: SpecialtyRule[] = [
  {
    specialty: 'Cardiology',
    recommendedDoctor: 'Dr. Rohan Kulkarni',
    patterns:
      /\b(heart|cardio|cardiology|palpitation|palpitations|bp|blood pressure|hypertension|heartbeat|dhak|dhadkan|chakkar|dizziness|chest tightness)\b/i,
    defaultAcuity: 'priority',
    rationale: 'Cardiovascular / blood-pressure symptom matched to senior Cardiology specialist.',
    prepChecklist: [
      'Bring recent blood pressure readings or ECG reports.',
      'List all current heart or BP medications and dosages.',
    ],
  },
  {
    specialty: 'Dermatology',
    recommendedDoctor: 'Dr. Ananya Deshmukh',
    patterns:
      /\b(skin|rash|rashes|itch|itching|khujli|acne|pimple|eczema|allergy|hives|fungal|hair fall|derma|dermatology|daane)\b/i,
    defaultAcuity: 'routine',
    rationale: 'Skin / allergic symptom matched to senior Dermatology specialist.',
    prepChecklist: [
      'Avoid applying medicated creams right before the exam.',
      'Note when the rash or irritation first appeared.',
    ],
  },
  {
    specialty: 'General Medicine',
    recommendedDoctor: 'Dr. Meera Nair',
    patterns:
      /\b(fever|bukhar|cold|cough|khansi|flu|checkup|routine|sugar|diabetes|thyroid|lipid|cholesterol|blood test|fasting|fatigue|weakness|stomach|headache|sir dard|viral)\b/i,
    defaultAcuity: 'routine',
    rationale: 'Primary care / metabolic / general symptom matched to General Medicine.',
    prepChecklist: [
      'Bring prior prescriptions or diagnostic lab reports.',
    ],
  },
];

const FASTING_LAB_PATTERN =
  /\b(fasting|blood sugar|glucose|diabetes|lipid|cholesterol|hba1c|lab test|blood test|khali pet)\b/i;

export function shouldAutoTriageUtterance(text: string): boolean {
  if (EMERGENCY_RED_FLAGS.some((r) => r.pattern.test(text))) return true;
  if (SPECIALTY_RULES.some((r) => r.patterns.test(text))) return true;
  return /\b(symptom|symptoms|triage|which doctor|kaunse doctor|kaun sa doctor|pain|dard|sick|bimar)\b/i.test(
    text
  );
}

export function assessClinicalSymptoms(
  symptomsText: string,
  availableSlots: SlotRecord[] = []
): TriageAssessment {
  const clean = symptomsText.trim();
  const isEmergency = EMERGENCY_RED_FLAGS.some((r) => r.pattern.test(clean));
  const needsFastingPrep = FASTING_LAB_PATTERN.test(clean);

  if (isEmergency) {
    return {
      acuity: 'emergency',
      specialty: 'Emergency / Acute Care',
      recommendedDoctor: 'Emergency Services (108) / Desk Alert',
      redFlagsDetected: EMERGENCY_RED_FLAGS.filter((r) => r.pattern.test(clean)).map(
        (r) => r.label
      ),
      rationale:
        'Caller described acute red-flag symptoms. Do not book a delayed outpatient slot; advise calling 108 or visiting the nearest hospital ER immediately and escalate to human coordinator.',
      prepChecklist: [
        'Advise immediate emergency care (dial 108 or nearest hospital ER).',
        'Do not delay care waiting for a routine outpatient appointment.',
      ],
      suggestedAction: 'Advise calling 108 / nearest ER immediately and log priority desk alert.',
      assessedAt: new Date().toISOString(),
    };
  }

  const matchedRule =
    SPECIALTY_RULES.find((r) => r.patterns.test(clean)) ?? SPECIALTY_RULES[2];

  const matchingSlot = availableSlots.find(
    (s) =>
      s.status === 'available' &&
      (s.specialty.toLowerCase() === matchedRule.specialty.toLowerCase() ||
        s.doctor.toLowerCase().includes(matchedRule.recommendedDoctor.toLowerCase()))
  );

  const prepChecklist = [...matchedRule.prepChecklist];
  if (needsFastingPrep) {
    prepChecklist.unshift(
      'Fasting required: 8 to 10 hours before morning blood sugar or lipid profile tests (plain water is allowed).'
    );
  }

  return {
    acuity: matchedRule.defaultAcuity,
    specialty: matchedRule.specialty,
    recommendedDoctor: matchedRule.recommendedDoctor,
    redFlagsDetected: [],
    rationale: matchedRule.rationale,
    prepChecklist,
    matchingSlotId: matchingSlot?.id,
    matchingSlotLabel: matchingSlot
      ? `${matchingSlot.id} · ${matchingSlot.date} ${matchingSlot.timeLabel}`
      : undefined,
    suggestedAction: matchingSlot
      ? `Offer ${matchingSlot.id} (${matchingSlot.date} at ${matchingSlot.timeLabel} with ${matchingSlot.doctor})`
      : `No open ${matchedRule.specialty} slots right now — offer Priority Waitlist or alternative doctor`,
    assessedAt: new Date().toISOString(),
  };
}

export function buildPostCallScribeSummary(
  source: Pick<
    VoiceSessionState | CallLogRecord,
    'verified' | 'customerName' | 'outcome' | 'turns' | 'bargeInCount' | 'totalCostUsd' | 'triageBrief'
  > & { callId?: string; id?: string }
): CallScribeSummary {
  const callerTexts = source.turns
    .filter((t) => t.role === 'caller')
    .map((t) => t.text.trim())
    .filter(Boolean);

  const committedIds = Array.from(
    new Set(
      source.turns
        .flatMap((t) => t.toolCalls ?? [])
        .filter((tc) => tc.status === 'success' && Boolean(tc.committedRecordId))
        .map((tc) => tc.committedRecordId!)
    )
  );

  const toolNames = Array.from(
    new Set(source.turns.flatMap((t) => t.toolCalls ?? []).map((tc) => tc.toolName))
  );

  const primaryIntent =
    callerTexts.length > 0
      ? callerTexts.slice(0, 2).join(' · ').slice(0, 160)
      : 'Clinic reception greeting / general call';

  const verificationLabel = source.verified
    ? `Verified (${source.customerName ?? 'Registered Caller'})`
    : 'Unverified caller';

  let nextStep = 'No follow-up action pending.';
  if (source.triageBrief?.acuity === 'emergency') {
    nextStep = 'Immediate emergency guidance given (108 / ER) and coordinator alerted.';
  } else if (source.outcome === 'callback_scheduled') {
    nextStep = 'Front-desk callback queued within 15 minutes with structured context.';
  } else if (source.outcome === 'escalated') {
    nextStep = 'Human coordinator handoff active in Handoffs & Audit queue.';
  } else if (committedIds.some((id) => id.startsWith('APT-'))) {
    nextStep = 'SMS confirmation dispatched to verified patient phone.';
  } else if (committedIds.some((id) => id.startsWith('WL-'))) {
    nextStep = 'Caller placed on Priority Waitlist for automatic slot-opening alerts.';
  }

  const actionsTaken =
    committedIds.length > 0
      ? committedIds.map((id) => `Committed ${id}`)
      : toolNames.length > 0
        ? [`Executed ${toolNames.join(', ')} (read-only)`]
        : ['Greeting / informational dialogue'];

  return {
    callId: ('callId' in source ? source.callId : undefined) ?? ('id' in source ? source.id : undefined) ?? 'CALL',
    primaryIntent,
    verificationLabel,
    triageAcuity: source.triageBrief?.acuity,
    recommendedSpecialty: source.triageBrief?.specialty,
    committedRecordIds: committedIds,
    actionsTaken,
    nextStep,
    generatedAt: new Date().toISOString(),
  };
}
