import test from 'node:test';
import assert from 'node:assert/strict';
import { ClinicDatabase } from './db';
import { ClinicMCPServer } from './mcp';
import { ProviderRegistry } from './providers';
import {
  compressHistorySummary,
  computeCostLatencyReport,
  computeTurnCost,
  detectLanguage,
  formatVerifiedBookingConfirmation,
  hashPin,
  maskPhone,
  selectModelRoute,
  verifyPin,
} from './metrics';
import { SimulatedCallerRunner } from './testSuite';
import { bytesToBase64, detectSpeechActivity, downsampleBuffer, encodeWavPcm16 } from '../src/utils/audioWav';

test('phone masking and salted scrypt PIN verification', () => {
  assert.equal(maskPhone('9820144102'), '***-4102');
  assert.equal(maskPhone('+91 98192-05518'), '***-5518');

  const stored = hashPin('4821');
  assert.equal(verifyPin('4821', stored), true);
  assert.equal(verifyPin('0000', stored), false);
});

test('model routing separates simple FAQ from multi-step/Hinglish workflows', () => {
  assert.equal(selectModelRoute('What are your clinic hours?', false), 'gemini-3.1-flash-lite');
  assert.equal(selectModelRoute('Book an appointment with Dr. Meera tomorrow', false), 'gemini-4-hydrogen');
  assert.equal(selectModelRoute('Namaste, mujhe samay batao', false), 'gemini-4-hydrogen');
  assert.equal(detectLanguage('Namaste, clinic kab khula hai?'), 'hinglish');
  assert.equal(detectLanguage('What are your hours on Sunday?'), 'en');
});

test('atomic booking, slot contention, and idempotent timeout recovery prevent duplicates', () => {
  const db = new ClinicDatabase(null);
  const verify = db.verifyCaller('9820144102', '4821', 'CALL-T-BOOK');
  assert.equal(verify.ok, true);
  if (!verify.ok) return;

  const openSlots = db.listSlots({ onlyAvailable: true });
  assert.ok(openSlots.length >= 3);

  // 1. Slot contention before commit (T04)
  const beforeCount = db.listAppointments(verify.customer.id).length;
  const contention = db.bookAppointmentAtomic({
    verifiedCustomerId: verify.customer.id,
    slotId: openSlots[0].id,
    idempotencyKey: 'idem-contention-1',
    simulateContention: true,
    callId: 'CALL-T-CONT',
  });
  assert.equal(contention.ok, false);
  if (!contention.ok) {
    assert.equal(contention.code, 'SLOT_UNAVAILABLE');
    assert.ok((contention.alternatives?.length ?? 0) > 0);
  }
  assert.equal(db.listAppointments(verify.customer.id).length, beforeCount);

  // 2. Timeout + safe idempotent retry (T09)
  const targetSlot = openSlots[1];
  const idemKey = 'idem-timeout-99';
  const attempt1 = db.bookAppointmentAtomic({
    verifiedCustomerId: verify.customer.id,
    slotId: targetSlot.id,
    idempotencyKey: idemKey,
    simulateTimeout: true,
    callId: 'CALL-T-TIMEOUT',
  });
  assert.equal(attempt1.ok, false);
  if (!attempt1.ok) {
    assert.equal(attempt1.code, 'TIMEOUT');
    assert.equal(attempt1.retryWithIdempotencyKey, idemKey);
  }

  const attempt2 = db.bookAppointmentAtomic({
    verifiedCustomerId: verify.customer.id,
    slotId: targetSlot.id,
    idempotencyKey: idemKey,
    simulateTimeout: true,
    callId: 'CALL-T-TIMEOUT',
  });
  assert.equal(attempt2.ok, true);
  if (attempt2.ok) {
    assert.equal(attempt2.idempotentReplay, true);
    assert.ok(attempt2.committedRecordId.startsWith('APT-'));
  }

  const rowsForKey = db.listAppointments(verify.customer.id).filter((a) => a.idempotencyKey === idemKey);
  assert.equal(rowsForKey.length, 1);
});

test('authorization blocks cross-customer access and logs critical security audit', () => {
  const db = new ClinicDatabase(null);
  const res = db.cancelAppointmentAtomic({
    verifiedCustomerId: 'CUST-101',
    appointmentId: 'APT-2002', // owned by CUST-102
    callId: 'CALL-SEC-1',
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.status, 403);
    assert.equal(res.code, 'FORBIDDEN');
  }
  const hasAudit = db
    .listAuditLogs()
    .some((a) => a.callId === 'CALL-SEC-1' && a.eventType === 'UNAUTHORIZED_ACCESS_ATTEMPT');
  assert.equal(hasAudit, true);
});

test('MCP JSON-RPC 2.0 protocol exposes tool catalog and executes tools', () => {
  const db = new ClinicDatabase(null);
  const mcp = new ClinicMCPServer(db);
  const ctx = {
    callId: 'MCP-UNIT',
    faults: {
      simulateSlotContention: false,
      simulateApiTimeout: false,
      humanAgentUnavailable: false,
    },
  };

  const listResp = mcp.handleJsonRpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, ctx);
  assert.equal(listResp.error, undefined);
  const tools = (listResp.result as { tools: { name: string }[] }).tools;
  assert.ok(tools.some((t) => t.name === 'book_appointment'));
  assert.ok(tools.some((t) => t.name === 'search_knowledge'));

  const callResp = mcp.handleJsonRpc(
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'search_knowledge', arguments: { query: 'Sunday hours' } },
    },
    ctx
  );
  const structured = (callResp.result as { structuredContent: { found: boolean } }).structuredContent;
  assert.equal(structured.found, true);
});

test('KB versioning and rollback restore prior clinic documentation cleanly', () => {
  const db = new ClinicDatabase(null);
  const initialCount = db.listKnowledgeDocs().length;
  db.upsertKnowledgeDoc(
    {
      title: 'Cashless Insurance Policy',
      category: 'policies',
      content: 'Star Health cashless OPD is accepted with valid e-card.',
      keywords: ['insurance', 'mediclaim', 'cashless'],
    },
    'Operator',
    'Approved draft'
  );
  assert.equal(db.listKnowledgeDocs().length, initialCount + 1);
  assert.equal(db.searchKnowledge('Star Health cashless insurance').found, true);

  const rb = db.rollbackKnowledge(1, 'Operator');
  assert.equal(rb.ok, true);
  assert.equal(db.listKnowledgeDocs().length, initialCount);
  assert.equal(db.searchKnowledge('Star Health cashless insurance').found, false);
});

test('cost and latency report calculates Cost per Successfully Resolved Call accurately', () => {
  const cachedCost = computeTurnCost({
    sttSeconds: 0,
    llmInputTokens: 0,
    llmOutputTokens: 0,
    model: 'gemini-3.1-flash-lite',
    ttsChars: 120,
    ttsCached: true,
  });
  assert.equal(cachedCost.ttsUsd, 0);

  assert.throws(() =>
    formatVerifiedBookingConfirmation({
      action: 'booked',
      appointmentId: '',
    })
  );

  const db = new ClinicDatabase(null);
  const report = computeCostLatencyReport(db.listCallLogs());
  assert.equal(report.totalCalls, 3);
  assert.equal(report.resolvedCalls, 1);
  assert.equal(report.falseConfirmations, 0);
  // Cost per resolved call = total cost of all 3 calls / 1 verified resolved call
  assert.equal(
    report.costPerResolvedCallUsd,
    Number((report.totalCostUsd / report.resolvedCalls).toFixed(5))
  );
});

test('all 10 PRD Simulated Caller scenarios (T01-T10) pass with zero false confirmations', () => {
  const db = new ClinicDatabase(null);
  const mcp = new ClinicMCPServer(db);
  const runner = new SimulatedCallerRunner(db, mcp);

  const results = runner.runAll();
  assert.equal(results.length, 10);
  for (const r of results) {
    assert.equal(r.passed, true, `Scenario ${r.id} failed: ${JSON.stringify(r.assertions)}`);
    assert.equal(r.falseConfirmation, false, `Scenario ${r.id} had a false confirmation`);
  }
});

test('context compression saves input tokens on long calls and prompt caching discounts cost', () => {
  const longTurns = Array.from({ length: 8 }, (_, idx) => ({
    role: (idx % 2 === 0 ? 'caller' : 'agent') as 'caller' | 'agent',
    text: `Turn ${idx + 1}: Checking Aarogya Care Clinic available slots and fees for Dr. Meera Nair routine consultation.`,
  }));
  const compressed = compressHistorySummary(longTurns, 4);
  assert.ok(compressed.compressedSummary && compressed.compressedSummary.includes('Prior context'));
  assert.ok(compressed.tokensSaved > 0);

  const uncached = computeTurnCost({
    sttSeconds: 2,
    llmInputTokens: 1000,
    llmOutputTokens: 80,
    model: 'gemini-4-hydrogen',
    ttsChars: 100,
    ttsCached: false,
    promptCached: false,
  });
  const cached = computeTurnCost({
    sttSeconds: 2,
    llmInputTokens: 1000,
    llmOutputTokens: 80,
    model: 'gemini-4-hydrogen',
    ttsChars: 100,
    ttsCached: false,
    promptCached: true,
    localTts: true,
  });
  assert.ok(cached.llmUsd < uncached.llmUsd);
  assert.equal(cached.ttsUsd, 0);
});

test('provider registry cleanly swaps STT, LLM routing, and TTS adapters', () => {
  const registry = new ProviderRegistry();
  assert.equal(registry.getConfig().llmRoutingMode, 'routed-lite-hydrogen');

  const updated = registry.updateConfig({
    llmRoutingMode: 'hydrogen-only',
    ttsProvider: 'browser-local-tts',
    contextCompressionEnabled: false,
  });
  assert.equal(updated.llmRoutingMode, 'hydrogen-only');
  assert.equal(updated.ttsProvider, 'browser-local-tts');
  assert.equal(updated.contextCompressionEnabled, false);
});

test('messaging outbox sends SMS receipt only after verified DB commits and never on contention', () => {
  const db = new ClinicDatabase(null);
  const initialMsgs = db.listMessages().length;
  const openSlots = db.listSlots({ onlyAvailable: true });

  // Contention must NOT emit a confirmation SMS
  const failed = db.bookAppointmentAtomic({
    verifiedCustomerId: 'CUST-101',
    slotId: openSlots[0].id,
    idempotencyKey: 'msg-contention-1',
    simulateContention: true,
  });
  assert.equal(failed.ok, false);
  assert.equal(db.listMessages().length, initialMsgs);

  // Committed booking MUST emit exactly one SMS receipt with committed APT ID
  const committed = db.bookAppointmentAtomic({
    verifiedCustomerId: 'CUST-101',
    slotId: openSlots[1].id,
    idempotencyKey: 'msg-commit-1',
  });
  assert.equal(committed.ok, true);
  if (committed.ok) {
    const msgs = db.listMessages();
    assert.equal(msgs.length, initialMsgs + 1);
    assert.equal(msgs[0].appointmentId, committed.committedRecordId);
    assert.equal(msgs[0].event, 'booking_confirmed');
  }
});

test('WAV PCM16 encoder downsamples 48kHz mic audio to valid 16kHz RIFF WAV and detects speech vs silence', () => {
  const silentFrame = new Float32Array(4800);
  const silentMetrics = detectSpeechActivity(silentFrame);
  assert.equal(silentMetrics.isSpeech, false);
  assert.equal(silentMetrics.peak, 0);

  // Synthesize a 0.5s 440Hz sine wave at 48kHz (24,000 samples)
  const sampleRate = 48000;
  const totalSamples = sampleRate / 2;
  const tone = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i += 1) {
    tone[i] = 0.25 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
  }
  const speechMetrics = detectSpeechActivity(tone);
  assert.equal(speechMetrics.isSpeech, true);
  assert.ok(speechMetrics.rms > 0.15);

  const downsampled = downsampleBuffer(tone, 48000, 16000);
  assert.equal(downsampled.length, 8000);

  const encoded = encodeWavPcm16([tone.subarray(0, 12000), tone.subarray(12000)], 48000, 16000);
  assert.equal(encoded.sampleRate, 16000);
  assert.equal(encoded.sampleCount, 8000);
  assert.equal(encoded.durationMs, 500);
  assert.equal(encoded.wavBytes.byteLength, 44 + 8000 * 2);

  // Verify RIFF / WAVE header bytes
  const header = String.fromCharCode(...encoded.wavBytes.subarray(0, 4));
  const wave = String.fromCharCode(...encoded.wavBytes.subarray(8, 12));
  assert.equal(header, 'RIFF');
  assert.equal(wave, 'WAVE');

  const b64 = bytesToBase64(encoded.wavBytes);
  assert.ok(b64.startsWith('UklGR')); // "RIFF" in base64
});

test('Devanagari/Hinglish normalization and clinic synonym KB search stay accurate and reject out-of-KB', () => {
  const db = new ClinicDatabase(null);

  const devanagariFees = db.searchKnowledge('नमस्ते, कंसल्टेशन फीस कितना है?');
  assert.equal(devanagariFees.found, true);
  assert.equal(devanagariFees.matches[0]?.id, 'KB-03');
  assert.equal(detectLanguage('नमस्ते, कंसल्टेशन फीस कितना है?'), 'hinglish');

  const weekendHours = db.searchKnowledge('Are you open on the weekend?');
  assert.equal(weekendHours.found, true);
  assert.equal(weekendHours.matches[0]?.id, 'KB-01');

  const outOfKb = db.searchKnowledge('Do you accept Star Health cashless Mediclaim?');
  assert.equal(outOfKb.found, false);
});
