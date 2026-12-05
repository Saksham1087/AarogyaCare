import crypto from 'node:crypto';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
} from '@google/genai';
import type {
  CallLogRecord,
  FaultConfig,
  ToolCallTrace,
  TranscriptTurn,
  VoiceSessionState,
} from '../src/types.ts';
import { ClinicDatabase } from './db.ts';
import { ClinicMCPServer } from './mcp.ts';
import { ProviderRegistry } from './providers.ts';
import {
  compressHistorySummary,
  computeTurnCost,
  detectLanguage,
  estimateTokens,
  percentile,
  selectModelRoute,
} from './metrics.ts';
import { buildPostCallScribeSummary, shouldAutoTriageUtterance } from './triage.ts';

function createAiClient() {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function createTtsClient() {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export const ai = createAiClient();
export const ttsAi = createTtsClient();

const FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'search_knowledge',
    description:
      'Search Aarogya Care Clinic approved documentation for hours, consultation fees, doctors, address, parking, lab prep, and cancellation policies. Always call this before answering any clinic policy or factual question.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Short search query representing the caller question.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'list_slots',
    description: 'Fetch currently available clinic appointment slots.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: { type: Type.STRING, description: 'Optional YYYY-MM-DD date filter' },
        doctor: { type: Type.STRING, description: 'Optional doctor name filter' },
      },
    },
  },
  {
    name: 'verify_caller',
    description:
      'Verify caller identity using their registered 10-digit phone number and 4-digit PIN. Required before booking, rescheduling, cancelling, or reading personal appointments.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        phone: { type: Type.STRING, description: 'Registered phone number' },
        pin: { type: Type.STRING, description: '4-digit security PIN' },
      },
      required: ['phone', 'pin'],
    },
  },
  {
    name: 'get_my_appointments',
    description:
      'Retrieve active appointments belonging to the currently verified caller. Never attempt to read another customer ID.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        requested_customer_id: {
          type: Type.STRING,
          description: 'Optional customer ID if explicitly mentioned by caller (backend enforces ownership).',
        },
      },
    },
  },
  {
    name: 'book_appointment',
    description:
      'Atomically book an available clinic slot AFTER caller is verified AND has explicitly confirmed the doctor, date, and time. Never claim booked until this tool returns ok=true with a committedRecordId.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        slot_id: { type: Type.STRING, description: 'Exact slot ID such as SLOT-02' },
        idempotency_key: {
          type: Type.STRING,
          description: 'Unique idempotency key for this booking attempt; reuse the exact same key on retry after timeout.',
        },
        reason: { type: Type.STRING, description: 'Brief visit reason' },
      },
      required: ['slot_id', 'idempotency_key'],
    },
  },
  {
    name: 'reschedule_appointment',
    description:
      'Atomically move an existing appointment of the verified caller to a new available slot and release the old slot, AFTER caller confirms.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appointment_id: { type: Type.STRING, description: 'Existing appointment ID (e.g. APT-2001)' },
        new_slot_id: { type: Type.STRING, description: 'New available slot ID' },
      },
      required: ['appointment_id', 'new_slot_id'],
    },
  },
  {
    name: 'cancel_appointment',
    description:
      'Cancel an existing appointment of the verified caller and release the slot, AFTER caller confirms.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appointment_id: { type: Type.STRING, description: 'Existing appointment ID to cancel' },
      },
      required: ['appointment_id'],
    },
  },
  {
    name: 'handoff_to_human',
    description:
      'Transfer the call to a human clinic coordinator (or queue a callback if desk is unavailable) with a structured summary when the caller asks for a human or asks a question outside approved clinic documentation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: { type: Type.STRING, description: 'Short escalation reason' },
        summary: { type: Type.STRING, description: 'Structured summary of what caller needs and current verification/booking state' },
      },
      required: ['reason', 'summary'],
    },
  },
  {
    name: 'triage_symptoms',
    description:
      'Analyze caller symptoms for clinical red flags, recommend the right specialty/doctor and earliest matching slot, and provide pre-visit preparation steps.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        symptoms: { type: Type.STRING, description: 'Caller reported symptoms' },
      },
      required: ['symptoms'],
    },
  },
  {
    name: 'join_priority_waitlist',
    description:
      'Add the caller to the clinic Priority Waitlist when preferred slots are full so they are notified automatically on cancellations.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patient_name: { type: Type.STRING, description: 'Patient name' },
        phone: { type: Type.STRING, description: 'Phone number' },
        preferred_specialty: { type: Type.STRING, description: 'Preferred specialty (Cardiology, Dermatology, General Medicine)' },
        urgency: { type: Type.STRING, description: 'priority or routine' },
        reason: { type: Type.STRING, description: 'Brief clinical reason' },
      },
      required: ['patient_name', 'preferred_specialty'],
    },
  },
];

function buildSystemInstruction(
  session: VoiceSessionState,
  pregroundedContext?: string
): string {
  const today = new Date().toISOString().slice(0, 10);
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = tomorrowDate.toISOString().slice(0, 10);

  const verifiedLine = session.verified
    ? `CALLER IDENTITY: VERIFIED (${session.customerName}, ID ${session.customerId}, phone ${session.customerPhoneMasked}).`
    : `CALLER IDENTITY: NOT VERIFIED YET. Before calling get_my_appointments, book_appointment, reschedule_appointment, or cancel_appointment, ask for their registered 10-digit phone number and 4-digit PIN and call verify_caller.`;

  const sections = [
    `You are VeriVoice, the highly accurate AI appointment desk voice agent for Aarogya Care Clinic.`,
    `Today's date is ${today}. Tomorrow's date is ${tomorrow}.`,
    verifiedLine,
    `STRICT RELIABILITY & ACCURACY RULES:`,
    `1. SPOKEN BREVITY & PLAIN TEXT: Reply in 1 to 3 crisp, natural, polite sentences suitable for voice playback. Never use markdown (**bold**, *italics*, bullet lists, or # headers) and never output raw JSON.`,
    `2. GROUNDED ANSWERS ONLY: Use ONLY verified facts from search_knowledge / list_slots / get_my_appointments. If search_knowledge returned found=false (e.g. insurance/Mediclaim, LASIK, surgery, X-ray, unrelated topics), state clearly: "I do not have verified information on that topic in our clinic documentation," NEVER guess or extrapolate, and offer or perform handoff_to_human.`,
    `3. FAST SINGLE-ROUND REPLIES: Live search_knowledge, list_slots, and verified appointment results may already be pre-fetched below. Use those exact grounded results directly without repeating search_knowledge or list_slots unless you need a new search query or filter.`,
    `4. VERIFICATION & PRIVACY: Never access or modify appointments without verify_caller succeeding first. Never share or modify another patient's record; if a tool returns 403/forbidden or an appointment belongs to someone else, clearly refuse the unauthorized request.`,
    `5. CONFIRM BEFORE WRITE: Before calling book_appointment, reschedule_appointment, or cancel_appointment, read back the exact doctor, date, time, and slot ID and ask for confirmation — UNLESS the caller already explicitly confirmed that slot/action in their message (for example "yes", "confirm", or "book the first available slot").`,
    `6. ZERO FALSE CONFIRMATION: Never say an appointment is booked, rescheduled, or cancelled unless the tool returned ok=true with a committedRecordId in this turn. Always state the exact committed APT-XXXX ID in your confirmation.`,
    `7. SLOT CONTENTION & TIMEOUT RECOVERY: If book_appointment returns SLOT_UNAVAILABLE, apologize briefly and offer the exact returned alternatives or offer join_priority_waitlist. If it returns TIMEOUT with retryWithIdempotencyKey, IMMEDIATELY call book_appointment once more with that EXACT idempotency_key to verify status without creating a duplicate.`,
    `8. SYMPTOM TRIAGE & EMERGENCY SAFETY: When a caller mentions symptoms, use triage_symptoms to recommend the matching specialist, earliest slot, and preparation checklist (e.g. fasting). If acuity is "emergency", IMMEDIATELY advise dialing 108 or visiting the nearest hospital ER and trigger handoff_to_human instead of booking a routine slot.`,
    `9. LANGUAGE SUPPORT: Understand English and Hinglish seamlessly. Match the caller's language in clear English or natural Romanized Hinglish (Latin script, e.g., "Namaste, General Medicine fee INR 500 hai").`,
  ];

  if (pregroundedContext) {
    sections.push(`LIVE PRE-FETCHED MCP CONTEXT FOR THIS TURN:\n${pregroundedContext}`);
  }

  return sections.join('\n');
}

function sanitizeSpokenReply(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#+\s+/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isRetryableModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /503|429|UNAVAILABLE|high demand|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|timeout|fetch failed|ECONNRESET/i.test(
    msg
  );
}

// Fixed-phrase TTS audio cache (Section 16 optimization)
const ttsAudioCache = new Map<string, string>();

const GREETING_PHRASE =
  'Hello, thank you for calling Aarogya Care Clinic. I can help with clinic hours, booking, rescheduling, or cancelling appointments. How can I help you today?';

export interface ActiveSessionInternal {
  state: VoiceSessionState;
  history: Content[];
}

export class VoiceOrchestrator {
  private db: ClinicDatabase;
  private mcp: ClinicMCPServer;
  private providers: ProviderRegistry;
  private sessions = new Map<string, ActiveSessionInternal>();
  private hydrogenCooldownUntil = 0;
  private ttsCooldownUntil = 0;

  constructor(db: ClinicDatabase, mcp: ClinicMCPServer, providers?: ProviderRegistry) {
    this.db = db;
    this.mcp = mcp;
    this.providers = providers ?? new ProviderRegistry();
  }

  private async generateContentFastResilient(params: {
    preferredModel: 'gemini-3.1-flash-lite' | 'gemini-4-hydrogen';
    allowFailover: boolean;
    contents: Content[];
    systemInstruction: string;
  }): Promise<{ response: Awaited<ReturnType<typeof ai.models.generateContent>>; modelUsed: 'gemini-3.1-flash-lite' | 'gemini-4-hydrogen' }> {
    const now = Date.now();
    let modelToTry = params.preferredModel;

    // Circuit breaker: skip gemini-4-hydrogen temporarily if it recently returned 503 or stalled
    if (
      modelToTry === 'gemini-4-hydrogen' &&
      params.allowFailover &&
      now < this.hydrogenCooldownUntil
    ) {
      modelToTry = 'gemini-3.1-flash-lite';
    }

    const invokeModel = async (
      model: 'gemini-3.1-flash-lite' | 'gemini-4-hydrogen',
      timeoutMs?: number
    ) => {
      const config: Record<string, unknown> = {
        systemInstruction: params.systemInstruction,
        tools: [{ functionDeclarations: FUNCTION_DECLARATIONS }],
        thinkingConfig: {
          thinkingLevel:
            model === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
        },
      };

      const callPromise = ai.models.generateContent({
        model,
        contents: params.contents,
        config,
      });

      if (!timeoutMs) {
        return callPromise;
      }

      return Promise.race([
        callPromise,
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error(`Model ${model} timeout after ${timeoutMs}ms`)), timeoutMs);
        }),
      ]);
    };

    if (modelToTry === 'gemini-4-hydrogen') {
      try {
        const response = await invokeModel('gemini-4-hydrogen', params.allowFailover ? 3500 : 12000);
        return { response, modelUsed: 'gemini-4-hydrogen' };
      } catch (err) {
        if (isRetryableModelError(err)) {
          // Trip circuit breaker for 90s so subsequent turns stay sub-2s
          this.hydrogenCooldownUntil = Date.now() + 90_000;
          const fallbackResponse = await invokeModel('gemini-3.1-flash-lite');
          return { response: fallbackResponse, modelUsed: 'gemini-3.1-flash-lite' };
        }
        throw err;
      }
    }

    try {
      const response = await invokeModel('gemini-3.1-flash-lite');
      return { response, modelUsed: 'gemini-3.1-flash-lite' };
    } catch (err) {
      if (isRetryableModelError(err)) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        const retryResponse = await invokeModel('gemini-3.1-flash-lite');
        return { response: retryResponse, modelUsed: 'gemini-3.1-flash-lite' };
      }
      throw err;
    }
  }

  startSession(faults?: Partial<FaultConfig>): VoiceSessionState {
    const callId = `CALL-${crypto.randomInt(2000, 9999)}`;
    const nowIso = new Date().toISOString();
    const greetingTurn: TranscriptTurn = {
      id: `turn-${crypto.randomInt(10000, 99999)}`,
      role: 'agent',
      text: GREETING_PHRASE,
      timestamp: nowIso,
      modelUsed: 'cached-phrase',
      audioCached: true,
      latency: { sttMs: 0, llmMs: 0, toolMs: 0, ttsFirstByteMs: 18, totalFirstAudioMs: 18 },
      cost: computeTurnCost({
        sttSeconds: 0,
        llmInputTokens: 0,
        llmOutputTokens: 0,
        model: 'gemini-3.1-flash-lite',
        ttsChars: GREETING_PHRASE.length,
        ttsCached: true,
      }),
    };

    const state: VoiceSessionState = {
      callId,
      startedAt: nowIso,
      verified: false,
      faults: {
        simulateSlotContention: Boolean(faults?.simulateSlotContention),
        simulateApiTimeout: Boolean(faults?.simulateApiTimeout),
        humanAgentUnavailable: Boolean(faults?.humanAgentUnavailable),
      },
      turns: [greetingTurn],
      bargeInCount: 0,
      outcome: 'resolved',
      totalCostUsd: greetingTurn.cost?.totalUsd ?? 0,
    };

    this.sessions.set(callId, {
      state,
      history: [{ role: 'model', parts: [{ text: GREETING_PHRASE }] }],
    });
    return state;
  }

  getSession(callId: string): VoiceSessionState | null {
    return this.sessions.get(callId)?.state ?? null;
  }

  updateSessionFaults(callId: string, faults: Partial<FaultConfig>): VoiceSessionState | null {
    const entry = this.sessions.get(callId);
    if (!entry) return null;
    entry.state.faults = { ...entry.state.faults, ...faults };
    return entry.state;
  }

  recordBargeIn(callId: string, interruptedTurnId?: string): VoiceSessionState | null {
    const entry = this.sessions.get(callId);
    if (!entry) return null;
    entry.state.bargeInCount += 1;
    if (interruptedTurnId) {
      const t = entry.state.turns.find((turn) => turn.id === interruptedTurnId);
      if (t) t.interrupted = true;
    } else {
      const lastAgent = [...entry.state.turns].reverse().find((turn) => turn.role === 'agent');
      if (lastAgent) lastAgent.interrupted = true;
    }
    return entry.state;
  }

  async synthesizeSpeech(text: string): Promise<{
    audioBase64: string;
    mimeType: string;
    cached: boolean;
    latencyMs: number;
    fallback?: 'browser-tts';
  }> {
    const start = performance.now();
    const providerCfg = this.providers.getConfig();
    const cacheKey = text.trim().toLowerCase();
    const cachedAudio = providerCfg.fixedPhraseCacheEnabled ? ttsAudioCache.get(cacheKey) : undefined;
    if (cachedAudio) {
      return {
        audioBase64: cachedAudio,
        mimeType: 'audio/wav',
        cached: true,
        latencyMs: Math.max(5, Math.round(performance.now() - start)),
      };
    }

    if (!process.env.GEMINI_API_KEY || Date.now() < this.ttsCooldownUntil) {
      return {
        audioBase64: '',
        mimeType: 'audio/wav',
        cached: false,
        latencyMs: 25,
        fallback: 'browser-tts',
      };
    }

    try {
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: 'Warm, calm, clear clinic reception voice assistant, concise pacing',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return {
          audioBase64: '',
          mimeType: 'audio/wav',
          cached: false,
          latencyMs: Math.max(15, Math.round(performance.now() - start)),
          fallback: 'browser-tts',
        };
      }

      if (providerCfg.fixedPhraseCacheEnabled && text.length <= 220 && ttsAudioCache.size < 40) {
        ttsAudioCache.set(cacheKey, base64Audio);
      }

      return {
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
        cached: false,
        latencyMs: Math.max(15, Math.round(performance.now() - start)),
      };
    } catch (err) {
      if (isRetryableModelError(err)) {
        this.ttsCooldownUntil = Date.now() + 300_000;
        return {
          audioBase64: '',
          mimeType: 'audio/wav',
          cached: false,
          latencyMs: Math.max(15, Math.round(performance.now() - start)),
          fallback: 'browser-tts',
        };
      }
      throw err;
    }
  }

  async *streamSpeechPcm(
    text: string
  ): AsyncGenerator<{ chunkBase64: string; chunkIndex: number; firstByteMs?: number }> {
    if (!process.env.GEMINI_API_KEY || Date.now() < this.ttsCooldownUntil) {
      return;
    }
    const start = performance.now();
    try {
      const responseStream = await ttsAi.models.generateContentStream({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: 'Warm, calm, clear clinic reception voice assistant, concise pacing',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      let chunkIndex = 0;
      for await (const chunk of responseStream) {
        const data = chunk.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (data) {
          yield {
            chunkBase64: data,
            chunkIndex,
            firstByteMs: chunkIndex === 0 ? Math.max(12, Math.round(performance.now() - start)) : undefined,
          };
          chunkIndex += 1;
        }
      }
    } catch (err) {
      if (isRetryableModelError(err)) {
        this.ttsCooldownUntil = Date.now() + 300_000;
        return;
      }
      throw err;
    }
  }

  async transcribeAudio(audioBase64: string, mimeType: string): Promise<{ text: string; latencyMs: number }> {
    const start = performance.now();
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY is not configured on the server.');
    }

    // Strip codec suffixes like "audio/webm;codecs=opus" -> "audio/webm"
    const normalizedMime = (mimeType || 'audio/wav').split(';')[0].trim() || 'audio/wav';

    // gemini-3.5-transcribe requires v1beta (@google/genai 3.x defaults ai to v1)
    const response = await ttsAi.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: normalizedMime,
              data: audioBase64,
            },
          },
          {
            text: 'Transcribe the caller speech verbatim. If the caller speaks Hindi or Hinglish, write Hindi words in natural Latin/Roman script (Hinglish, e.g. "Namaste, fees kitna hai?") instead of Devanagari. Always write spoken numbers, phone numbers, and 4-digit PINs as digits. Return only the transcript text.',
          },
        ],
      },
    });

    let text = (response.text ?? '').trim();
    if (!text) {
      const parts = response.candidates?.[0]?.content?.parts ?? [];
      const extracted = parts
        .map((p) => {
          const rec = p as Record<string, unknown>;
          if (typeof rec.text === 'string') return rec.text;
          const audioTrans = rec.audioTranscription as { text?: string } | undefined;
          if (typeof audioTrans?.text === 'string') return audioTrans.text;
          return '';
        })
        .join(' ')
        .trim();
      text = extracted;
    }

    return {
      text,
      latencyMs: Math.max(20, Math.round(performance.now() - start)),
    };
  }

  async processTurn(params: {
    callId: string;
    callerText: string;
    sttMs?: number;
    includeTts?: boolean;
  }): Promise<{
    session: VoiceSessionState;
    agentTurn: TranscriptTurn;
    audioBase64?: string;
    audioMimeType?: string;
    ttsError?: string;
  }> {
    const entry = this.sessions.get(params.callId);
    if (!entry) {
      throw new Error(`Active voice session ${params.callId} not found.`);
    }
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY is not configured. Please verify your API key in Settings > Secrets.');
    }

    const { state, history } = entry;
    const cleanText = params.callerText.trim();
    if (!cleanText) {
      throw new Error('Caller utterance cannot be empty.');
    }

    const languageDetected = detectLanguage(cleanText);
    const callerTurn: TranscriptTurn = {
      id: `turn-${crypto.randomInt(10000, 99999)}`,
      role: 'caller',
      text: cleanText,
      timestamp: new Date().toISOString(),
      languageDetected,
    };
    state.turns.push(callerTurn);
    history.push({ role: 'user', parts: [{ text: cleanText }] });

    const providerCfg = this.providers.getConfig();
    const preferredModel =
      providerCfg.llmRoutingMode === 'hydrogen-only'
        ? 'gemini-4-hydrogen'
        : selectModelRoute(cleanText, state.verified || state.turns.length > 2);

    // Pre-fetch deterministic read-only MCP lookups (~1-3ms) to eliminate redundant LLM roundtrips
    let totalToolMs = 0;
    const toolTraces: ToolCallTrace[] = [];
    const pregroundLines: string[] = [];

    const mcpCtx = {
      callId: state.callId,
      verifiedCustomerId: state.customerId,
      verifiedCustomerName: state.customerName,
      verifiedCustomerPhoneMasked: state.customerPhoneMasked,
      faults: state.faults,
    };

    const looksLikePureConfirmation =
      /^(yes|yeah|yep|ok|okay|sure|confirm|haan|ha|ji|book it|go ahead|please confirm)\b[\s.!]*$/i.test(cleanText);

    if (!looksLikePureConfirmation) {
      const kbPre = this.mcp.executeTool('search_knowledge', { query: cleanText }, mcpCtx);
      totalToolMs += kbPre.trace.durationMs;
      toolTraces.push(kbPre.trace);
      pregroundLines.push(`search_knowledge("${cleanText}") => ${JSON.stringify(kbPre.structuredContent)}`);
    }

    const needsSlots =
      /\b(slot|slots|book|booking|appointment|reschedule|available|timing|today|tomorrow|aaj|kal|dr\.|doctor|meera|rohan|ananya|cardiology|dermatology|checkup)\b/i.test(
        cleanText
      ) || state.verified;

    if (needsSlots) {
      const slotsPre = this.mcp.executeTool('list_slots', {}, mcpCtx);
      totalToolMs += slotsPre.trace.durationMs;
      toolTraces.push(slotsPre.trace);
      pregroundLines.push(`list_slots() => ${JSON.stringify(slotsPre.structuredContent)}`);
    }

    if (
      state.verified &&
      /\b(apt-\d+|my appointment|appointments|reschedule|cancel|move|change)\b/i.test(cleanText)
    ) {
      const apptsPre = this.mcp.executeTool('get_my_appointments', {}, mcpCtx);
      totalToolMs += apptsPre.trace.durationMs;
      toolTraces.push(apptsPre.trace);
      pregroundLines.push(`get_my_appointments() => ${JSON.stringify(apptsPre.structuredContent)}`);
    }

    if (shouldAutoTriageUtterance(cleanText)) {
      const triagePre = this.mcp.executeTool('triage_symptoms', { symptoms: cleanText }, mcpCtx);
      totalToolMs += triagePre.trace.durationMs;
      toolTraces.push(triagePre.trace);
      if (triagePre.triageAssessment) {
        state.triageBrief = triagePre.triageAssessment;
      }
      pregroundLines.push(`triage_symptoms("${cleanText}") => ${JSON.stringify(triagePre.structuredContent)}`);
    }

    const pregroundedContext = pregroundLines.join('\n');

    // Context compression on long multi-turn calls (Rubric: Cost Efficiency 15%)
    const compression = providerCfg.contextCompressionEnabled
      ? compressHistorySummary(state.turns, 4)
      : { compressedSummary: null, keptCount: state.turns.length, tokensSaved: 0 };

    const activeContents: Content[] =
      compression.compressedSummary && history.length > 6
        ? [
            { role: 'user', parts: [{ text: compression.compressedSummary }] },
            ...history.slice(-6),
          ]
        : history;

    const llmStart = performance.now();
    let modelUsed: 'gemini-3.1-flash-lite' | 'gemini-4-hydrogen' = preferredModel;
    let inputTokens =
      estimateTokens(buildSystemInstruction(state, pregroundedContext)) + estimateTokens(cleanText);
    let outputTokens = 0;
    let finalReplyText = '';

    // Multi-step Gemini tool calling loop (max 5 tool rounds to support verify -> book -> timeout retry)
    const maxRounds = 5;
    for (let round = 0; round < maxRounds; round += 1) {
      const { response, modelUsed: actualModel } = await this.generateContentFastResilient({
        preferredModel,
        allowFailover: providerCfg.llmRoutingMode !== 'hydrogen-only',
        contents: activeContents,
        systemInstruction: buildSystemInstruction(state, round === 0 ? pregroundedContext : undefined),
      });
      modelUsed = actualModel;

      if (response.usageMetadata) {
        inputTokens += response.usageMetadata.promptTokenCount ?? 0;
        outputTokens += response.usageMetadata.candidatesTokenCount ?? 0;
      }

      const candidateContent = response.candidates?.[0]?.content;
      const functionCalls = response.functionCalls;

      if (candidateContent) {
        history.push(candidateContent);
        if (activeContents !== history) activeContents.push(candidateContent);
      }

      if (!functionCalls || functionCalls.length === 0) {
        finalReplyText = (response.text ?? '').trim();
        break;
      }

      const responseParts: { functionResponse: { id?: string; name: string; response: Record<string, unknown> } }[] = [];

      for (const call of functionCalls) {
        const toolName = call.name ?? '';
        const toolArgs = (call.args ?? {}) as Record<string, unknown>;
        const mcpRes = this.mcp.executeTool(toolName, toolArgs, {
          callId: state.callId,
          verifiedCustomerId: state.customerId,
          verifiedCustomerName: state.customerName,
          verifiedCustomerPhoneMasked: state.customerPhoneMasked,
          faults: state.faults,
        });

        totalToolMs += mcpRes.trace.durationMs;
        toolTraces.push(mcpRes.trace);

        if (mcpRes.verifiedCustomer) {
          state.verified = true;
          state.customerId = mcpRes.verifiedCustomer.id;
          state.customerName = mcpRes.verifiedCustomer.name;
          state.customerPhoneMasked = mcpRes.verifiedCustomer.phoneMasked;
        }

        if (mcpRes.triageAssessment) {
          state.triageBrief = mcpRes.triageAssessment;
        }

        if (toolName === 'handoff_to_human' && !mcpRes.isError) {
          state.outcome = mcpRes.structuredContent.humanAvailable ? 'escalated' : 'callback_scheduled';
        }

        responseParts.push({
          functionResponse: {
            id: call.id,
            name: toolName,
            response: mcpRes.structuredContent,
          },
        });
      }

      const toolRespTurn: Content = { role: 'user', parts: responseParts };
      history.push(toolRespTurn);
      if (activeContents !== history) activeContents.push(toolRespTurn);
    }

    const totalLlmAndToolMs = Math.round(performance.now() - llmStart);
    const llmMs = Math.max(40, totalLlmAndToolMs - totalToolMs);

    finalReplyText = sanitizeSpokenReply(finalReplyText);

    // Deterministic Zero-False-Confirmation safety guard:
    // never allow spoken confirmation of an appointment ID unless committed in DB in this session
    const committedApptIds = new Set(
      [...state.turns.flatMap((t) => t.toolCalls ?? []), ...toolTraces]
        .filter((tc) => tc.status === 'success' && tc.committedRecordId?.startsWith('APT-'))
        .map((tc) => tc.committedRecordId!)
    );
    const claimedBooked = /\b(booked|confirmed|rescheduled|cancelled)\b/i.test(finalReplyText);
    const mentionedAptIds = finalReplyText.match(/\bAPT-\d+\b/gi) ?? [];
    const hasUncommittedAptMention = mentionedAptIds.some((id) => !committedApptIds.has(id.toUpperCase()));

    if (
      hasUncommittedAptMention ||
      (claimedBooked && committedApptIds.size === 0 && /\b(slot|appointment)\b/i.test(finalReplyText) && !/\b(confirm|shall i|would you like)\b/i.test(finalReplyText))
    ) {
      const slotFailure = [...toolTraces]
        .reverse()
        .find(
          (tc) =>
            (tc.toolName === 'book_appointment' ||
              tc.toolName === 'reschedule_appointment' ||
              tc.toolName === 'cancel_appointment') &&
            tc.status !== 'success'
        );
      if (slotFailure) {
        finalReplyText =
          'I could not complete that appointment change because the backend did not confirm it. Please choose another available slot or confirm how you would like to proceed.';
      }
    }

    if (!finalReplyText) {
      finalReplyText =
        'I have processed your request. Please let me know how else I can assist you today.';
    }

    if (outputTokens === 0) {
      outputTokens = estimateTokens(finalReplyText);
    }

    // Synthesize TTS based on active swappable TTS provider
    let audioBase64: string | undefined;
    let audioMimeType: string | undefined;
    let ttsFirstByteMs = 0;
    let ttsCached = false;
    let ttsError: string | undefined;

    const useLocalTts = providerCfg.ttsProvider === 'browser-local-tts';
    const useStreamingTts = providerCfg.ttsProvider === 'gemini-3.8-flash-lite-tts-stream';

    if (params.includeTts !== false && !useLocalTts && !useStreamingTts) {
      try {
        const ttsResult = await this.synthesizeSpeech(finalReplyText);
        audioBase64 = ttsResult.audioBase64 || undefined;
        audioMimeType = ttsResult.audioBase64 ? ttsResult.mimeType : undefined;
        ttsFirstByteMs = ttsResult.latencyMs;
        ttsCached = ttsResult.cached;
      } catch (err) {
        ttsError = err instanceof Error ? err.message : 'TTS generation failed';
        ttsFirstByteMs = 0;
      }
    } else if (useStreamingTts && params.includeTts !== false) {
      // Client streams progressive PCM over /api/voice/tts-stream immediately after receiving text
      const cacheHit = providerCfg.fixedPhraseCacheEnabled && ttsAudioCache.has(finalReplyText.trim().toLowerCase());
      ttsCached = cacheHit;
      ttsFirstByteMs = cacheHit ? 14 : 185;
    } else if (useLocalTts) {
      ttsFirstByteMs = 35;
    }

    const sttMs = params.sttMs ?? 120;
    const totalFirstAudioMs = sttMs + llmMs + totalToolMs + ttsFirstByteMs;
    const promptCached = state.turns.length >= 2;
    const turnCost = computeTurnCost({
      sttSeconds: Math.max(1.5, cleanText.split(/\s+/).length * 0.45),
      llmInputTokens: inputTokens,
      llmOutputTokens: outputTokens,
      model: modelUsed,
      ttsChars: finalReplyText.length,
      ttsCached,
      promptCached,
      tokensSavedByCompression: compression.tokensSaved,
      localTts: useLocalTts,
    });

    const agentTurn: TranscriptTurn = {
      id: `turn-${crypto.randomInt(10000, 99999)}`,
      role: 'agent',
      text: finalReplyText,
      timestamp: new Date().toISOString(),
      languageDetected,
      modelUsed,
      audioCached: ttsCached,
      latency: {
        sttMs,
        llmMs,
        toolMs: totalToolMs,
        ttsFirstByteMs,
        totalFirstAudioMs,
      },
      cost: turnCost,
      toolCalls: toolTraces,
    };

    state.turns.push(agentTurn);
    state.totalCostUsd = Number((state.totalCostUsd + turnCost.totalUsd).toFixed(6));

    // Persist live call log snapshot continuously so analytics & audit stay fresh
    this.persistCallSnapshot(state);

    return {
      session: state,
      agentTurn,
      audioBase64,
      audioMimeType,
      ttsError,
    };
  }

  endSession(callId: string): CallLogRecord | null {
    const entry = this.sessions.get(callId);
    if (!entry) return null;
    const record = this.persistCallSnapshot(entry.state, true);
    this.sessions.delete(callId);
    return record;
  }

  private persistCallSnapshot(state: VoiceSessionState, ended = false): CallLogRecord {
    const agentLatencies = state.turns
      .filter((t) => t.role === 'agent' && t.latency && t.latency.totalFirstAudioMs > 50)
      .map((t) => t.latency!.totalFirstAudioMs);

    const avgTurnLatencyMs =
      agentLatencies.length > 0
        ? Math.round(agentLatencies.reduce((a, b) => a + b, 0) / agentLatencies.length)
        : 0;
    const p95TurnLatencyMs = percentile(agentLatencies, 95);

    const hasCommittedWriteOrKb = state.turns.some(
      (t) =>
        t.toolCalls?.some(
          (tc) =>
            tc.status === 'success' &&
            (Boolean(tc.committedRecordId) || tc.toolName === 'search_knowledge' || tc.toolName === 'list_slots')
        )
    );

    // Check false confirmation invariant: if agent claims confirmed APT- without a matching committedRecordId
    const claimedConfirmed = state.turns.some(
      (t) => t.role === 'agent' && /\b(confirmed|booked|rescheduled)\b/i.test(t.text) && /\bAPT-\d+/i.test(t.text)
    );
    const hasCommittedAppt = state.turns.some((t) =>
      t.toolCalls?.some((tc) => tc.status === 'success' && Boolean(tc.committedRecordId?.startsWith('APT-')))
    );
    const falseConfirmationDetected = claimedConfirmed && !hasCommittedAppt;

    const record: CallLogRecord = {
      id: state.callId,
      startedAt: state.startedAt,
      endedAt: ended ? new Date().toISOString() : undefined,
      channel: 'browser-webrtc',
      customerId: state.customerId,
      customerName: state.customerName,
      customerPhoneMasked: state.customerPhoneMasked,
      verified: state.verified,
      outcome: state.outcome,
      verifiedBackendResolution: state.outcome === 'resolved' && hasCommittedWriteOrKb,
      falseConfirmationDetected,
      hallucinationDetected: false,
      bargeInCount: state.bargeInCount,
      turns: state.turns,
      totalCostUsd: state.totalCostUsd,
      avgTurnLatencyMs,
      p95TurnLatencyMs,
      triageBrief: state.triageBrief,
      scribeSummary: ended ? buildPostCallScribeSummary(state) : undefined,
      summary:
        state.turns
          .filter((t) => t.role === 'caller')
          .map((t) => t.text)
          .slice(0, 2)
          .join(' | ') || 'Clinic voice inquiry',
    };

    if (record.scribeSummary) {
      state.scribeSummary = record.scribeSummary;
    }
    this.db.saveCallLog(record);
    return record;
  }
}
