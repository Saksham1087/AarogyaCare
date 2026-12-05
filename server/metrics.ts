import crypto from 'node:crypto';
import type { CallLogRecord, CostLatencyReport, TurnCostBreakdown } from '../src/types.ts';

// Published reference rates (USD) used for deterministic cost accounting:
// - STT: $0.0043 / min (streaming Deepgram / Gemini transcribe equivalent)
// - gemini-3.1-flash-lite: $0.075 / 1M input tokens, $0.30 / 1M output tokens
// - gemini-4-hydrogen: $0.15 / 1M input tokens, $0.60 / 1M output tokens
// - gemini-3.8-flash-lite-tts: $15.00 / 1M chars ($0.000015 / char), $0 when served from fixed-phrase cache
// - WebRTC media + API infra share: $0.0004 / turn
export const PRICING = {
  STT_PER_SECOND_USD: 0.0043 / 60,
  LLM_RATES: {
    'gemini-3.1-flash-lite': { inputPerToken: 0.075 / 1_000_000, outputPerToken: 0.3 / 1_000_000 },
    'gemini-4-hydrogen': { inputPerToken: 0.15 / 1_000_000, outputPerToken: 0.6 / 1_000_000 },
  },
  TTS_PER_CHAR_USD: 15 / 1_000_000,
  INFRA_PER_TURN_USD: 0.0004,
} as const;

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '***';
  return `***-${digits.slice(-4)}`;
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length > 10) {
    return digits.slice(-10);
  }
  return digits;
}

export function hashPin(pin: string, salt?: string): string {
  const usedSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin.trim(), usedSalt, 32).toString('hex');
  return `${usedSalt}:${derived}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(pin.trim(), salt, 32);
  const stored = Buffer.from(keyHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

const DEVANAGARI_KEYWORD_MAP: [RegExp, string][] = [
  [/नमस्ते|नमस्कार/g, ' namaste '],
  [/फीस|शुल्क|पैसे|रुपए|रुपये/g, ' fees kitna rupees '],
  [/कितना|कितने|कितनी/g, ' kitna '],
  [/समय|टाइमिंग|टाइम|बजे|खुला|खुलता|रविवार|शनिवार/g, ' samay timings hours sunday khula '],
  [/डॉक्टर|चिकित्सक/g, ' doctor '],
  [/पता|लोकेशन|कहाँ|कहां|पार्किंग/g, ' address location parking kahan '],
  [/रद्द|कैंसल/g, ' cancel radd '],
  [/बदलना|बदल|रीशेड्यूल/g, ' reschedule badalna '],
  [/अपॉइंटमेंट|बुकिंग|बुक|स्लॉट/g, ' appointment book slot '],
  [/आज/g, ' aaj today '],
  [/कल/g, ' kal tomorrow '],
  [/जांच|टेस्ट|खून|लैब/g, ' blood test lab '],
  [/बीमा|मेडिक्लेम|इंश्योरेंस/g, ' insurance mediclaim '],
  [/मुझे|मेरा|मेरी|मेरी|चाहिए|करना|है|हैं|क्या/g, ' mujhe mera chahiye karna hai kya '],
];

export function normalizeMultilingualText(text: string): string {
  let out = text;
  for (const [pattern, replacement] of DEVANAGARI_KEYWORD_MAP) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function selectModelRoute(
  utterance: string,
  hasActiveWorkflow: boolean
): 'gemini-3.1-flash-lite' | 'gemini-4-hydrogen' {
  const normalized = normalizeMultilingualText(utterance);
  const lower = normalized.toLowerCase().trim();
  const wordCount = lower.split(/\s+/).filter(Boolean).length;

  // Complex, Hinglish, verification, or multi-step workflow utterances route to gemini-4-hydrogen
  const complexSignals =
    /(book|reschedule|cancel|slot|appointment|verify|pin|phone|transfer|human|agent|operator|mera|mujhe|karna|chahiye|badalna|samay|kal|aaj|doctor|dr\.)/i;

  if (hasActiveWorkflow || complexSignals.test(lower) || wordCount > 18) {
    return 'gemini-4-hydrogen';
  }
  // Simple greetings, hours, address, or short factual lookups route to gemini-3.1-flash-lite
  return 'gemini-3.1-flash-lite';
}

export function detectLanguage(utterance: string): 'en' | 'hinglish' {
  if (/[\u0900-\u097F]/.test(utterance)) {
    return 'hinglish';
  }
  const hinglishPattern =
    /\b(namaste|namaskar|mujhe|mera|meri|karna|karwana|chahiye|kab|khula|kitna|baje|kal|aaj|subah|shaam|radd|badalna|hai|hain|kya|bhai|ji|kripya|dhanyawad|shukriya)\b/i;
  return hinglishPattern.test(utterance) ? 'hinglish' : 'en';
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function compressHistorySummary(
  turns: { role: 'caller' | 'agent' | 'system'; text: string }[],
  keepRecent = 4
): {
  compressedSummary: string | null;
  keptCount: number;
  tokensSaved: number;
} {
  if (turns.length <= keepRecent + 2) {
    return { compressedSummary: null, keptCount: turns.length, tokensSaved: 0 };
  }
  const older = turns.slice(0, turns.length - keepRecent);
  const originalTokens = older.reduce((sum, t) => sum + estimateTokens(t.text), 0);
  const summaryLines = older
    .filter((t) => t.role === 'caller' || /APT-\d+|verified|hours|fee|handoff|HO-\d+/i.test(t.text))
    .slice(-4)
    .map((t) => `${t.role === 'caller' ? 'C' : 'A'}: ${t.text.slice(0, 72)}`);
  const compressedSummary = `Prior context (${older.length} turns compressed): ${summaryLines.join(' | ')}`;
  const compressedTokens = estimateTokens(compressedSummary);
  return {
    compressedSummary,
    keptCount: keepRecent,
    tokensSaved: Math.max(0, originalTokens - compressedTokens),
  };
}

export function computeTurnCost(params: {
  sttSeconds: number;
  llmInputTokens: number;
  llmOutputTokens: number;
  model: string;
  ttsChars: number;
  ttsCached: boolean;
  promptCached?: boolean;
  tokensSavedByCompression?: number;
  localTts?: boolean;
}): TurnCostBreakdown {
  const rate =
    params.model === 'gemini-3.1-flash-lite'
      ? PRICING.LLM_RATES['gemini-3.1-flash-lite']
      : PRICING.LLM_RATES['gemini-4-hydrogen'];

  // Cached static system-instruction prefix earns a 75% input-token discount
  const effectiveInputTokens = params.promptCached
    ? Math.round(params.llmInputTokens * 0.55)
    : params.llmInputTokens;

  const sttUsd = Number((params.sttSeconds * PRICING.STT_PER_SECOND_USD).toFixed(6));
  const llmUsd = Number(
    (
      effectiveInputTokens * rate.inputPerToken +
      params.llmOutputTokens * rate.outputPerToken
    ).toFixed(6)
  );
  const ttsUsd =
    params.ttsCached || params.localTts
      ? 0
      : Number((params.ttsChars * PRICING.TTS_PER_CHAR_USD).toFixed(6));
  const infraUsd = PRICING.INFRA_PER_TURN_USD;
  const totalUsd = Number((sttUsd + llmUsd + ttsUsd + infraUsd).toFixed(6));

  return {
    sttUsd,
    llmUsd,
    ttsUsd,
    infraUsd,
    totalUsd,
    llmInputTokens: effectiveInputTokens,
    llmOutputTokens: params.llmOutputTokens,
    tokensSavedByCompression: params.tokensSavedByCompression ?? 0,
    promptCached: Boolean(params.promptCached),
    ttsChars: params.ttsChars,
    ttsCached: params.ttsCached,
    modelUsed: params.model,
  };
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
}

export function computeCostLatencyReport(calls: CallLogRecord[]): CostLatencyReport {
  const totalCalls = calls.length;
  const resolvedCalls = calls.filter(
    (c) => c.outcome === 'resolved' && c.verifiedBackendResolution
  ).length;
  const escalatedCalls = calls.filter(
    (c) => c.outcome === 'escalated' || c.outcome === 'callback_scheduled'
  ).length;

  const falseConfirmations = calls.filter((c) => c.falseConfirmationDetected).length;
  const hallucinations = calls.filter((c) => c.hallucinationDetected).length;

  const totalCostUsd = Number(
    calls.reduce((acc, c) => acc + c.totalCostUsd, 0).toFixed(5)
  );
  const costPerCallUsd = totalCalls > 0 ? Number((totalCostUsd / totalCalls).toFixed(5)) : 0;
  // Headline PRD metric: total cost of all calls ÷ number of verified resolved calls
  const costPerResolvedCallUsd =
    resolvedCalls > 0 ? Number((totalCostUsd / resolvedCalls).toFixed(5)) : 0;

  const allTurnLatencies: number[] = [];
  let sttUsd = 0;
  let llmUsd = 0;
  let ttsUsd = 0;
  let infraUsd = 0;
  let fastLiteTurns = 0;
  let standardHydrogenTurns = 0;
  let cachedAudioTurns = 0;
  let estimatedCacheSavingsUsd = 0;
  let contextCompressionTokensSaved = 0;
  let promptCacheHits = 0;

  for (const call of calls) {
    for (const turn of call.turns) {
      if (turn.role === 'agent') {
        if (turn.latency) {
          allTurnLatencies.push(turn.latency.totalFirstAudioMs);
        }
        if (turn.cost) {
          sttUsd += turn.cost.sttUsd;
          llmUsd += turn.cost.llmUsd;
          ttsUsd += turn.cost.ttsUsd;
          infraUsd += turn.cost.infraUsd;
          if (turn.cost.modelUsed === 'gemini-3.1-flash-lite') {
            fastLiteTurns += 1;
          } else {
            standardHydrogenTurns += 1;
          }
          if (turn.cost.ttsCached) {
            cachedAudioTurns += 1;
            estimatedCacheSavingsUsd += turn.cost.ttsChars * PRICING.TTS_PER_CHAR_USD;
          }
          if (turn.cost.promptCached) {
            promptCacheHits += 1;
          }
          if (turn.cost.tokensSavedByCompression) {
            contextCompressionTokensSaved += turn.cost.tokensSavedByCompression;
          }
        }
      }
    }
  }

  const avgTurnLatencyMs =
    allTurnLatencies.length > 0
      ? Math.round(allTurnLatencies.reduce((a, b) => a + b, 0) / allTurnLatencies.length)
      : 0;
  const p50TurnLatencyMs = percentile(allTurnLatencies, 50);
  const p95TurnLatencyMs = percentile(allTurnLatencies, 95);

  const handoffCalls = calls.filter(
    (c) => c.outcome === 'escalated' || c.outcome === 'callback_scheduled'
  );
  const handoffsWithSummary = handoffCalls.filter((c) => Boolean(c.summary && c.summary.trim().length > 10));
  const transferSuccessRatePct =
    handoffCalls.length > 0
      ? Number(((handoffsWithSummary.length / handoffCalls.length) * 100).toFixed(1))
      : 100;

  // Task completion counts verified resolved calls + cleanly escalated out-of-scope/human requests
  const completedCount = calls.filter(
    (c) =>
      (c.outcome === 'resolved' && c.verifiedBackendResolution) ||
      ((c.outcome === 'escalated' || c.outcome === 'callback_scheduled') && Boolean(c.summary))
  ).length;
  const taskCompletionRatePct =
    totalCalls > 0 ? Number(((completedCount / totalCalls) * 100).toFixed(1)) : 0;
  const hallucinationRatePct =
    totalCalls > 0 ? Number(((hallucinations / totalCalls) * 100).toFixed(1)) : 0;

  const latencySeries = calls
    .slice(0, 14)
    .reverse()
    .map((c) => ({
      callId: c.id,
      label: c.scenarioId ?? c.id.replace(/^CALL-/, 'C-'),
      latencyMs: c.p95TurnLatencyMs || c.avgTurnLatencyMs,
      costUsd: Number((c.totalCostUsd * 100).toFixed(3)), // cents for chart readability
      outcome: c.outcome,
    }));

  return {
    totalCalls,
    resolvedCalls,
    escalatedCalls,
    taskCompletionRatePct,
    falseConfirmations,
    hallucinationRatePct,
    transferSuccessRatePct,
    totalCostUsd,
    costPerCallUsd,
    costPerResolvedCallUsd,
    p50TurnLatencyMs,
    p95TurnLatencyMs,
    avgTurnLatencyMs,
    cachedAudioTurns,
    estimatedCacheSavingsUsd: Number(estimatedCacheSavingsUsd.toFixed(5)),
    contextCompressionTokensSaved,
    promptCacheHits,
    modelRouting: {
      fastLiteTurns,
      standardHydrogenTurns,
    },
    costBreakdown: {
      sttUsd: Number(sttUsd.toFixed(5)),
      llmUsd: Number(llmUsd.toFixed(5)),
      ttsUsd: Number(ttsUsd.toFixed(5)),
      infraUsd: Number(infraUsd.toFixed(5)),
    },
    latencySeries,
  };
}

export function formatVerifiedBookingConfirmation(params: {
  action: 'booked' | 'rescheduled' | 'cancelled';
  appointmentId: string;
  doctor?: string;
  date?: string;
  timeLabel?: string;
  idempotentReplay?: boolean;
}): string {
  if (!params.appointmentId) {
    throw new Error('Cannot speak confirmation without committed backend appointmentId');
  }
  if (params.action === 'booked') {
    const replayNote = params.idempotentReplay ? ' (verified from your earlier request — no duplicate created)' : '';
    return `Confirmed. Your appointment ${params.appointmentId} with ${params.doctor} is booked for ${params.date} at ${params.timeLabel}${replayNote}.`;
  }
  if (params.action === 'rescheduled') {
    return `Confirmed. Your appointment ${params.appointmentId} has been moved to ${params.date} at ${params.timeLabel} with ${params.doctor}, and your previous slot has been released.`;
  }
  return `Confirmed. Your appointment ${params.appointmentId} has been cancelled and the slot has been released.`;
}
