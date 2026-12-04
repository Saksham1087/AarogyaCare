import type {
  AppointmentRecord,
  AuditLogRecord,
  CallLogRecord,
  CostLatencyReport,
  FaultConfig,
  HandoffRecord,
  ImprovementProposal,
  KnowledgeDoc,
  KnowledgeVersion,
  MCPToolSchema,
  MessageReceiptRecord,
  ProviderConfig,
  PublicCustomer,
  SlotRecord,
  TestScenarioResult,
  TranscriptTurn,
  TriageAssessment,
  VoiceSessionState,
  WaitlistEntry,
} from './types';

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getHealth: () =>
    requestJson<{ ok: boolean; service: string; geminiConfigured: boolean; mcpToolsCount: number }>(
      '/api/health'
    ),

  // Voice Sessions
  startVoiceSession: (faults?: Partial<FaultConfig>) =>
    requestJson<{ session: VoiceSessionState }>('/api/voice/session', {
      method: 'POST',
      body: JSON.stringify({ faults }),
    }),

  updateSessionFaults: (callId: string, faults: Partial<FaultConfig>) =>
    requestJson<{ session: VoiceSessionState }>(`/api/voice/session/${encodeURIComponent(callId)}/faults`, {
      method: 'PATCH',
      body: JSON.stringify(faults),
    }),

  sendVoiceTurn: (callId: string, payload: { text: string; sttMs?: number; includeTts?: boolean }) =>
    requestJson<{
      session: VoiceSessionState;
      agentTurn: TranscriptTurn;
      audioBase64?: string;
      audioMimeType?: string;
      ttsError?: string;
    }>(`/api/voice/session/${encodeURIComponent(callId)}/turn`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  triggerBargeIn: (callId: string, interruptedTurnId?: string) =>
    requestJson<{ session: VoiceSessionState; haltedAt: string }>(
      `/api/voice/session/${encodeURIComponent(callId)}/barge-in`,
      {
        method: 'POST',
        body: JSON.stringify({ interruptedTurnId }),
      }
    ),

  transcribeAudio: (audioBase64: string, mimeType: string) =>
    requestJson<{ text: string; latencyMs: number }>('/api/voice/transcribe', {
      method: 'POST',
      body: JSON.stringify({ audioBase64, mimeType }),
    }),

  synthesizeTts: (text: string) =>
    requestJson<{
      audioBase64: string;
      mimeType: string;
      cached: boolean;
      latencyMs: number;
      fallback?: 'browser-tts';
    }>(
      '/api/voice/tts',
      {
        method: 'POST',
        body: JSON.stringify({ text }),
      }
    ),

  endVoiceSession: (callId: string) =>
    requestJson<{ callLog: CallLogRecord }>(`/api/voice/session/${encodeURIComponent(callId)}/end`, {
      method: 'POST',
    }),

  // Clinic DB
  getClinicState: () =>
    requestJson<{
      customers: PublicCustomer[];
      slots: SlotRecord[];
      appointments: AppointmentRecord[];
      messages: MessageReceiptRecord[];
      waitlist: WaitlistEntry[];
    }>('/api/clinic/state'),

  resetClinicSandbox: () =>
    requestJson<{
      ok: boolean;
      customers: PublicCustomer[];
      slots: SlotRecord[];
      appointments: AppointmentRecord[];
      messages: MessageReceiptRecord[];
      waitlist: WaitlistEntry[];
    }>('/api/clinic/reset', { method: 'POST' }),

  holdSlot: (slotId: string, callId?: string, ttlSeconds = 120) =>
    requestJson<{ ok: boolean; slot: SlotRecord; slots: SlotRecord[] }>(
      `/api/clinic/slots/${encodeURIComponent(slotId)}/hold`,
      { method: 'POST', body: JSON.stringify({ callId, ttlSeconds }) }
    ),

  releaseSlotHold: (slotId: string) =>
    requestJson<{ ok: boolean; slot: SlotRecord; slots: SlotRecord[] }>(
      `/api/clinic/slots/${encodeURIComponent(slotId)}/release`,
      { method: 'POST' }
    ),

  joinWaitlist: (payload: {
    patientName: string;
    phone: string;
    preferredSpecialty: string;
    urgency: 'priority' | 'routine';
    reason: string;
  }) =>
    requestJson<{ ok: boolean; entry: WaitlistEntry; waitlist: WaitlistEntry[] }>('/api/clinic/waitlist', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  autoMatchWaitlist: () =>
    requestJson<{ ok: boolean; matchedCount: number; matchedIds: string[]; waitlist: WaitlistEntry[] }>(
      '/api/clinic/waitlist/auto-match',
      { method: 'POST' }
    ),

  bookWaitlistEntry: (id: string, slotId?: string) =>
    requestJson<{ ok: boolean; entry: WaitlistEntry; appointment?: AppointmentRecord }>(
      `/api/clinic/waitlist/${encodeURIComponent(id)}/book`,
      { method: 'POST', body: JSON.stringify({ slotId }) }
    ),

  assessTriage: (symptoms: string) =>
    requestJson<{ assessment: TriageAssessment }>('/api/triage/assess', {
      method: 'POST',
      body: JSON.stringify({ symptoms }),
    }),

  // Pluggable Provider Swapping
  getProviders: () =>
    requestJson<{
      config: ProviderConfig;
      available: {
        id: string;
        layer: 'STT' | 'LLM' | 'TTS' | 'Tool Bus';
        name: string;
        latencyProfile: string;
        costProfile: string;
        notes: string;
      }[];
    }>('/api/providers'),

  updateProviders: (patch: Partial<ProviderConfig>) =>
    requestJson<{ config: ProviderConfig }>('/api/providers', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  // Test Suite T01-T10
  getTestCatalog: () =>
    requestJson<{ scenarios: { id: string; name: string; category: string; expectedOutcome: string }[] }>(
      '/api/tests/catalog'
    ),

  runTests: (scenarioId?: string) =>
    requestJson<{ results: TestScenarioResult[] }>('/api/tests/run', {
      method: 'POST',
      body: JSON.stringify(scenarioId ? { scenarioId } : {}),
    }),

  // Handoffs & Audit
  getHandoffsAndAudits: () =>
    requestJson<{ handoffs: HandoffRecord[]; auditLogs: AuditLogRecord[] }>('/api/handoffs'),

  updateHandoffStatus: (id: string, status: HandoffRecord['status']) =>
    requestJson<{ handoff: HandoffRecord }>(`/api/handoffs/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  // Cost & Latency Analytics
  getAnalytics: () =>
    requestJson<{ report: CostLatencyReport; calls: CallLogRecord[] }>('/api/analytics'),

  // KB, Self-Improvement & MCP
  getKnowledgeState: () =>
    requestJson<{
      documents: KnowledgeDoc[];
      versions: KnowledgeVersion[];
      proposals: ImprovementProposal[];
    }>('/api/kb'),

  saveKnowledgeDoc: (doc: {
    id?: string;
    title: string;
    category: KnowledgeDoc['category'];
    content: string;
    keywords: string[];
  }) =>
    requestJson<{
      document: KnowledgeDoc;
      documents: KnowledgeDoc[];
      versions: KnowledgeVersion[];
    }>('/api/kb/documents', {
      method: 'POST',
      body: JSON.stringify(doc),
    }),

  rollbackKnowledge: (version: number) =>
    requestJson<{ ok: boolean; documents: KnowledgeDoc[]; versions: KnowledgeVersion[] }>('/api/kb/rollback', {
      method: 'POST',
      body: JSON.stringify({ version }),
    }),

  analyzeTranscripts: () =>
    requestJson<{ proposals: ImprovementProposal[] }>('/api/improve/analyze', {
      method: 'POST',
    }),

  approveProposal: (id: string) =>
    requestJson<{
      ok: boolean;
      proposal: ImprovementProposal;
      documents: KnowledgeDoc[];
      versions: KnowledgeVersion[];
      proposals: ImprovementProposal[];
    }>(`/api/improve/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
    }),

  rejectProposal: (id: string) =>
    requestJson<{ proposal: ImprovementProposal; proposals: ImprovementProposal[] }>(
      `/api/improve/${encodeURIComponent(id)}/reject`,
      { method: 'POST' }
    ),

  getMcpTools: () =>
    requestJson<{ protocolVersion: string; endpoint: string; tools: MCPToolSchema[] }>('/api/mcp/tools'),

  invokeMcpRpc: (payload: {
    jsonrpc: '2.0';
    id: number;
    method: string;
    params?: Record<string, unknown>;
  }) =>
    requestJson<Record<string, unknown>>('/api/mcp', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
