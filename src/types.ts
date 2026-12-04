export type SlotStatus = 'available' | 'booked' | 'held';
export type AppointmentStatus = 'confirmed' | 'rescheduled' | 'cancelled';
export type CallOutcome = 'resolved' | 'escalated' | 'callback_scheduled' | 'abandoned' | 'failed';
export type HandoffStatus = 'pending' | 'callback_queued' | 'connected' | 'resolved';
export type TriageAcuity = 'routine' | 'priority' | 'emergency';
export type WaitlistStatus = 'waiting' | 'notified' | 'booked';

export interface TriageAssessment {
  acuity: TriageAcuity;
  specialty: string;
  recommendedDoctor: string;
  redFlagsDetected: string[];
  rationale: string;
  prepChecklist: string[];
  matchingSlotId?: string;
  matchingSlotLabel?: string;
  suggestedAction: string;
  assessedAt: string;
}

export interface WaitlistEntry {
  id: string;
  customerId?: string;
  patientName: string;
  phoneMasked: string;
  preferredSpecialty: string;
  preferredDoctor?: string;
  urgency: 'priority' | 'routine';
  reason: string;
  status: WaitlistStatus;
  matchedSlotId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CallScribeSummary {
  callId: string;
  primaryIntent: string;
  verificationLabel: string;
  triageAcuity?: TriageAcuity;
  recommendedSpecialty?: string;
  committedRecordIds: string[];
  actionsTaken: string[];
  nextStep: string;
  generatedAt: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  phoneMasked: string;
  pinHash: string;
  preferredLanguage: 'en' | 'hinglish';
}

export interface PublicCustomer {
  id: string;
  name: string;
  phoneMasked: string;
  preferredLanguage: 'en' | 'hinglish';
  demoHint?: string;
}

export interface SlotRecord {
  id: string;
  date: string; // YYYY-MM-DD
  timeLabel: string; // e.g. "10:30 AM"
  startsAt: string; // ISO string
  doctor: string;
  specialty: string;
  status: SlotStatus;
  heldUntil?: string;
  heldByCallId?: string;
}

export interface AppointmentRecord {
  id: string;
  customerId: string;
  customerName: string;
  customerPhoneMasked: string;
  slotId: string;
  startsAt: string;
  date: string;
  timeLabel: string;
  doctor: string;
  specialty: string;
  reason: string;
  status: AppointmentStatus;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface ToolCallTrace {
  id: string;
  toolName: string;
  viaMcp: boolean;
  argsMasked: Record<string, unknown>;
  status: 'success' | 'error' | 'timeout' | 'forbidden';
  durationMs: number;
  committedRecordId?: string;
  resultSummary: string;
  timestamp: string;
}

export interface TurnLatencyBreakdown {
  sttMs: number;
  llmMs: number;
  toolMs: number;
  ttsFirstByteMs: number;
  totalFirstAudioMs: number;
}

export interface TurnCostBreakdown {
  sttUsd: number;
  llmUsd: number;
  ttsUsd: number;
  infraUsd: number;
  totalUsd: number;
  llmInputTokens: number;
  llmOutputTokens: number;
  tokensSavedByCompression?: number;
  promptCached?: boolean;
  ttsChars: number;
  ttsCached: boolean;
  modelUsed: string;
}

export interface MessageReceiptRecord {
  id: string;
  appointmentId: string;
  customerId: string;
  phoneMasked: string;
  channel: 'sms' | 'whatsapp';
  event: 'booking_confirmed' | 'reschedule_confirmed' | 'cancellation_confirmed' | 'waitlist_slot_opened';
  body: string;
  sentAt: string;
}

export interface ProviderConfig {
  sttProvider: 'gemini-3.5-transcribe' | 'browser-webspeech';
  llmRoutingMode: 'routed-lite-hydrogen' | 'hydrogen-only';
  ttsProvider: 'gemini-3.8-flash-lite-tts-stream' | 'gemini-3.8-flash-lite-tts-unary' | 'browser-local-tts';
  contextCompressionEnabled: boolean;
  fixedPhraseCacheEnabled: boolean;
  toolProtocol: 'mcp-jsonrpc-2.0';
}

export interface TranscriptTurn {
  id: string;
  role: 'caller' | 'agent' | 'system';
  text: string;
  timestamp: string;
  interrupted?: boolean;
  languageDetected?: 'en' | 'hinglish';
  modelUsed?: string;
  latency?: TurnLatencyBreakdown;
  cost?: TurnCostBreakdown;
  toolCalls?: ToolCallTrace[];
  audioCached?: boolean;
}

export interface CallLogRecord {
  id: string;
  startedAt: string;
  endedAt?: string;
  channel: 'browser-webrtc' | 'simulated-caller';
  customerId?: string;
  customerName?: string;
  customerPhoneMasked?: string;
  verified: boolean;
  outcome: CallOutcome;
  verifiedBackendResolution: boolean;
  falseConfirmationDetected: boolean;
  hallucinationDetected: boolean;
  bargeInCount: number;
  turns: TranscriptTurn[];
  totalCostUsd: number;
  avgTurnLatencyMs: number;
  p95TurnLatencyMs: number;
  summary?: string;
  scenarioId?: string;
  triageBrief?: TriageAssessment;
  scribeSummary?: CallScribeSummary;
}

export interface HandoffRecord {
  id: string;
  callId: string;
  customerId?: string;
  customerName?: string;
  customerPhoneMasked?: string;
  reason: string;
  summary: string;
  status: HandoffStatus;
  humanAvailable: boolean;
  callbackWindow?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  timestamp: string;
  callId?: string;
  eventType:
    | 'VERIFY_SUCCESS'
    | 'VERIFY_FAILED'
    | 'UNAUTHORIZED_ACCESS_ATTEMPT'
    | 'BOOKING_COMMITTED'
    | 'BOOKING_IDEMPOTENT_REPLAY'
    | 'BOOKING_CONTENTION'
    | 'RESCHEDULE_COMMITTED'
    | 'CANCEL_COMMITTED'
    | 'TOOL_TIMEOUT_RECOVERY'
    | 'HANDOFF_CREATED'
    | 'KB_DEPLOYED'
    | 'KB_ROLLBACK'
    | 'SLOT_HELD'
    | 'WAITLIST_MATCHED'
    | 'TRIAGE_EMERGENCY_ALERT';
  actor: string;
  severity: 'info' | 'warning' | 'critical';
  details: string;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  category: 'hours' | 'doctors' | 'services' | 'policies' | 'preparation' | 'location';
  content: string;
  keywords: string[];
  updatedAt: string;
}

export interface KnowledgeVersion {
  version: number;
  deployedAt: string;
  note: string;
  approvedBy: string;
  documents: KnowledgeDoc[];
}

export interface ImprovementProposal {
  id: string;
  createdAt: string;
  theme: string;
  evidenceCallIds: string[];
  failureCount: number;
  gapSummary: string;
  proposedActionType: 'kb_addition' | 'kb_update' | 'prompt_guardrail';
  proposedDoc: Omit<KnowledgeDoc, 'id' | 'updatedAt'>;
  generatedRegressionTest: {
    id: string;
    callerPrompt: string;
    expectedKeywords: string[];
    validatedInDraft: boolean;
  };
  status: 'pending_approval' | 'approved_deployed' | 'rejected' | 'rolled_back';
  approvedAt?: string;
}

export interface FaultConfig {
  simulateSlotContention: boolean;
  simulateApiTimeout: boolean;
  humanAgentUnavailable: boolean;
}

export interface TestScenarioResult {
  id: string;
  name: string;
  category: string;
  passed: boolean;
  durationMs: number;
  turnLatencyMs: number;
  falseConfirmation: boolean;
  verifiedByDb: boolean;
  assertions: { label: string; passed: boolean; detail: string }[];
  transcriptPreview: { role: 'caller' | 'agent'; text: string }[];
  toolTraces: ToolCallTrace[];
  callId: string;
  ranAt: string;
}

export interface CostLatencyReport {
  totalCalls: number;
  resolvedCalls: number;
  escalatedCalls: number;
  taskCompletionRatePct: number;
  falseConfirmations: number;
  hallucinationRatePct: number;
  transferSuccessRatePct: number;
  totalCostUsd: number;
  costPerCallUsd: number;
  costPerResolvedCallUsd: number;
  p50TurnLatencyMs: number;
  p95TurnLatencyMs: number;
  avgTurnLatencyMs: number;
  cachedAudioTurns: number;
  estimatedCacheSavingsUsd: number;
  contextCompressionTokensSaved: number;
  promptCacheHits: number;
  modelRouting: {
    fastLiteTurns: number;
    standardHydrogenTurns: number;
  };
  costBreakdown: {
    sttUsd: number;
    llmUsd: number;
    ttsUsd: number;
    infraUsd: number;
  };
  latencySeries: {
    callId: string;
    label: string;
    latencyMs: number;
    costUsd: number;
    outcome: CallOutcome;
  }[];
}

export interface MCPToolSchema {
  name: string;
  description: string;
  requiresVerification: boolean;
  requiresConfirmation: boolean;
  inputSchema: {
    type: 'object';
    properties: Record<string, { type: string; description: string }>;
    required: string[];
  };
}

export interface VoiceSessionState {
  callId: string;
  startedAt: string;
  verified: boolean;
  customerId?: string;
  customerName?: string;
  customerPhoneMasked?: string;
  pendingConfirmation?: {
    action: 'book' | 'reschedule' | 'cancel';
    slotId?: string;
    appointmentId?: string;
    summary: string;
    idempotencyKey: string;
  };
  faults: FaultConfig;
  turns: TranscriptTurn[];
  bargeInCount: number;
  outcome: CallOutcome;
  totalCostUsd: number;
  triageBrief?: TriageAssessment;
  scribeSummary?: CallScribeSummary;
}
