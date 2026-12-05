import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { ClinicDatabase } from './server/db.ts';
import { ClinicMCPServer, MCP_TOOLS } from './server/mcp.ts';
import { computeCostLatencyReport } from './server/metrics.ts';
import { AVAILABLE_PROVIDERS, ProviderRegistry } from './server/providers.ts';
import { VoiceOrchestrator } from './server/voiceAgent.ts';
import { SCENARIO_CATALOG, SimulatedCallerRunner } from './server/testSuite.ts';
import { analyzeTranscriptsAndDraftImprovements } from './server/improver.ts';
import { assessClinicalSymptoms } from './server/triage.ts';

const app = express();
app.use(express.json({ limit: '12mb' }));

// Security headers (iframe-friendly, no X-Frame-Options blocking AI Studio preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const db = new ClinicDatabase();
const mcp = new ClinicMCPServer(db);
const providers = new ProviderRegistry();
const voice = new VoiceOrchestrator(db, mcp, providers);
const testRunner = new SimulatedCallerRunner(db, mcp);

// --- Health & Overview ---
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'verivoice-desk',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    mcpToolsCount: MCP_TOOLS.length,
  });
});

// --- Voice Session Endpoints (FR-1, FR-3, FR-4) ---
app.post('/api/voice/session', (req, res) => {
  const faults = req.body?.faults ?? {};
  const session = voice.startSession({
    simulateSlotContention: Boolean(faults.simulateSlotContention),
    simulateApiTimeout: Boolean(faults.simulateApiTimeout),
    humanAgentUnavailable: Boolean(faults.humanAgentUnavailable),
  });
  res.json({ session });
});

app.get('/api/voice/session/:callId', (req, res) => {
  const session = voice.getSession(req.params.callId);
  if (!session) {
    res.status(404).json({ error: 'Voice session not found.' });
    return;
  }
  res.json({ session });
});

app.patch('/api/voice/session/:callId/faults', (req, res) => {
  const updated = voice.updateSessionFaults(req.params.callId, req.body ?? {});
  if (!updated) {
    res.status(404).json({ error: 'Voice session not found.' });
    return;
  }
  res.json({ session: updated });
});

app.post('/api/voice/session/:callId/barge-in', (req, res) => {
  const updated = voice.recordBargeIn(req.params.callId, req.body?.interruptedTurnId);
  if (!updated) {
    res.status(404).json({ error: 'Voice session not found.' });
    return;
  }
  res.json({ session: updated, haltedAt: new Date().toISOString() });
});

app.post('/api/voice/session/:callId/turn', async (req, res) => {
  const callerText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const sttMs = typeof req.body?.sttMs === 'number' ? req.body.sttMs : undefined;
  const includeTts = req.body?.includeTts !== false;

  if (!callerText) {
    res.status(400).json({ error: 'text is required.' });
    return;
  }

  try {
    const result = await voice.processTurn({
      callId: req.params.callId,
      callerText,
      sttMs,
      includeTts,
    });
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to process voice turn.';
    const status = message.includes('not found') ? 404 : 502;
    res.status(status).json({ error: message });
  }
});

app.post('/api/voice/transcribe', async (req, res) => {
  const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
  const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';
  if (!audioBase64) {
    res.status(400).json({ error: 'audioBase64 is required.' });
    return;
  }
  try {
    const result = await voice.transcribeAudio(audioBase64, mimeType);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Audio transcription failed.';
    res.status(502).json({ error: message });
  }
});

app.post('/api/voice/tts', async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) {
    res.status(400).json({ error: 'text is required.' });
    return;
  }
  try {
    const result = await voice.synthesizeSpeech(text);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Speech synthesis failed.';
    res.status(502).json({ error: message });
  }
});

// Streaming 24kHz raw L16 PCM over SSE for low time-to-first-audio & instant barge-in abort
app.post('/api/voice/tts-stream', async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) {
    res.status(400).json({ error: 'text is required.' });
    return;
  }
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
  });

  try {
    for await (const chunk of voice.streamSpeechPcm(text)) {
      if (clientClosed) break;
      res.write(`data: ${JSON.stringify(chunk)}\n\n`);
    }
    if (!clientClosed) {
      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Streaming TTS failed.';
    if (!clientClosed) {
      res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
      res.end();
    }
  }
});

// Pluggable Provider Swapping Endpoints (Integration Flexibility Rubric)
app.get('/api/providers', (_req, res) => {
  res.json({
    config: providers.getConfig(),
    available: AVAILABLE_PROVIDERS,
  });
});

app.patch('/api/providers', (req, res) => {
  const updated = providers.updateConfig(req.body ?? {});
  res.json({ config: updated });
});

app.post('/api/voice/session/:callId/end', (req, res) => {
  const callLog = voice.endSession(req.params.callId);
  if (!callLog) {
    res.status(404).json({ error: 'Voice session not found.' });
    return;
  }
  res.json({ callLog });
});

// --- MCP JSON-RPC 2.0 Endpoint (FR-7) ---
app.post('/api/mcp', (req, res) => {
  const callId = typeof req.headers['x-call-id'] === 'string' ? req.headers['x-call-id'] : 'MCP-DIRECT';
  const session = voice.getSession(callId);
  const rpcResponse = mcp.handleJsonRpc(req.body ?? {}, {
    callId,
    verifiedCustomerId: session?.customerId,
    verifiedCustomerName: session?.customerName,
    verifiedCustomerPhoneMasked: session?.customerPhoneMasked,
    faults: session?.faults ?? {
      simulateSlotContention: false,
      simulateApiTimeout: false,
      humanAgentUnavailable: false,
    },
  });
  res.json(rpcResponse);
});

app.get('/api/mcp/tools', (_req, res) => {
  res.json({
    protocolVersion: '2025-03-26',
    endpoint: '/api/mcp',
    tools: MCP_TOOLS,
  });
});

// --- Deterministic Clinic Backend & Sandbox Controls ---
app.get('/api/clinic/state', (_req, res) => {
  res.json({
    customers: db.listPublicCustomers(),
    slots: db.listSlots(),
    appointments: db.listAppointments(),
    messages: db.listMessages(),
    waitlist: db.listWaitlist(),
  });
});

app.post('/api/clinic/reset', (_req, res) => {
  db.resetSandbox();
  res.json({
    ok: true,
    customers: db.listPublicCustomers(),
    slots: db.listSlots(),
    appointments: db.listAppointments(),
    messages: db.listMessages(),
    waitlist: db.listWaitlist(),
  });
});

app.post('/api/clinic/slots/:slotId/hold', (req, res) => {
  const callId = typeof req.body?.callId === 'string' ? req.body.callId : 'OPERATOR-DESK';
  const ttlSeconds = typeof req.body?.ttlSeconds === 'number' ? req.body.ttlSeconds : 120;
  const result = db.holdSlot(req.params.slotId, callId, ttlSeconds);
  if (!result.ok) {
    res.status(409).json({ error: result.error });
    return;
  }
  res.json({ ok: true, slot: result.slot, slots: db.listSlots() });
});

app.post('/api/clinic/slots/:slotId/release', (req, res) => {
  const result = db.releaseSlotHold(req.params.slotId);
  if (!result.ok) {
    res.status(404).json({ error: result.error });
    return;
  }
  res.json({ ok: true, slot: result.slot, slots: db.listSlots() });
});

app.post('/api/clinic/waitlist', (req, res) => {
  const patientName = typeof req.body?.patientName === 'string' ? req.body.patientName.trim() : '';
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  const preferredSpecialty =
    typeof req.body?.preferredSpecialty === 'string' ? req.body.preferredSpecialty.trim() : 'General Medicine';
  const urgency = req.body?.urgency === 'priority' ? 'priority' : 'routine';
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

  if (!patientName || !phone) {
    res.status(400).json({ error: 'patientName and phone are required.' });
    return;
  }
  const entry = db.joinWaitlist({
    patientName,
    phone,
    preferredSpecialty,
    urgency,
    reason,
  });
  res.json({ ok: true, entry, waitlist: db.listWaitlist() });
});

app.post('/api/clinic/waitlist/auto-match', (_req, res) => {
  const outcome = db.runWaitlistAutoMatch();
  res.json({
    ok: true,
    ...outcome,
    waitlist: db.listWaitlist(),
    messages: db.listMessages(),
  });
});

app.post('/api/clinic/waitlist/:id/book', (req, res) => {
  const slotId = typeof req.body?.slotId === 'string' ? req.body.slotId : undefined;
  const result = db.bookWaitlistEntry(req.params.id, slotId);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({
    ok: true,
    entry: result.entry,
    appointment: result.appointment,
    waitlist: db.listWaitlist(),
    slots: db.listSlots(),
    appointments: db.listAppointments(),
    messages: db.listMessages(),
  });
});

app.post('/api/triage/assess', (req, res) => {
  const symptoms = typeof req.body?.symptoms === 'string' ? req.body.symptoms.trim() : '';
  if (!symptoms) {
    res.status(400).json({ error: 'symptoms is required.' });
    return;
  }
  const assessment = assessClinicalSymptoms(symptoms, db.listSlots({ onlyAvailable: true }));
  res.json({ assessment });
});

// --- Handoffs & Security Audit Logs (FR-5) ---
app.get('/api/handoffs', (_req, res) => {
  res.json({
    handoffs: db.listHandoffs(),
    auditLogs: db.listAuditLogs(),
  });
});

app.patch('/api/handoffs/:id', (req, res) => {
  const allowed = new Set(['pending', 'callback_queued', 'connected', 'resolved']);
  const status = String(req.body?.status ?? '');
  if (!allowed.has(status)) {
    res.status(400).json({ error: 'Invalid handoff status.' });
    return;
  }
  const updated = db.updateHandoffStatus(req.params.id, status as 'pending' | 'callback_queued' | 'connected' | 'resolved');
  if (!updated) {
    res.status(404).json({ error: 'Handoff record not found.' });
    return;
  }
  res.json({ handoff: updated });
});

// --- Automated Simulated Caller Test Suite (T01-T10, Section 9) ---
app.get('/api/tests/catalog', (_req, res) => {
  res.json({ scenarios: SCENARIO_CATALOG });
});

app.post('/api/tests/run', (req, res) => {
  const scenarioId = typeof req.body?.scenarioId === 'string' ? req.body.scenarioId : undefined;
  try {
    if (scenarioId) {
      const result = testRunner.runScenario(scenarioId);
      res.json({ results: [result] });
      return;
    }
    const results = testRunner.runAll();
    res.json({ results });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Test execution failed.';
    res.status(400).json({ error: message });
  }
});

// --- Cost & Latency Observability (FR-6, Section 15) ---
app.get('/api/analytics', (_req, res) => {
  const calls = db.listCallLogs();
  const report = computeCostLatencyReport(calls);
  res.json({ report, calls: calls.slice(0, 30) });
});

// --- Knowledge Base & Bonus Self-Improving Loop (Section 10) ---
app.get('/api/kb', (_req, res) => {
  res.json({
    documents: db.listKnowledgeDocs(),
    versions: db.listKnowledgeVersions(),
    proposals: db.listImprovementProposals(),
  });
});

app.post('/api/kb/documents', (req, res) => {
  const { id, title, category, content, keywords } = req.body ?? {};
  if (!title || !content) {
    res.status(400).json({ error: 'title and content are required.' });
    return;
  }
  const saved = db.upsertKnowledgeDoc(
    {
      id: typeof id === 'string' ? id : undefined,
      title: String(title).trim(),
      category: category || 'policies',
      content: String(content).trim(),
      keywords: Array.isArray(keywords)
        ? keywords.map((k: unknown) => String(k).trim().toLowerCase()).filter(Boolean)
        : String(keywords ?? '')
            .split(',')
            .map((k) => k.trim().toLowerCase())
            .filter(Boolean),
    },
    'Clinic Operator',
    'Direct KB article update'
  );
  res.json({
    document: saved,
    documents: db.listKnowledgeDocs(),
    versions: db.listKnowledgeVersions(),
  });
});

app.post('/api/kb/rollback', (req, res) => {
  const version = Number(req.body?.version);
  if (!Number.isInteger(version) || version < 1) {
    res.status(400).json({ error: 'Valid target version integer is required.' });
    return;
  }
  const result = db.rollbackKnowledge(version, 'Clinic Operator');
  if (!result.ok) {
    res.status(404).json({ error: result.error });
    return;
  }
  res.json({
    ok: true,
    documents: db.listKnowledgeDocs(),
    versions: db.listKnowledgeVersions(),
  });
});

app.post('/api/improve/analyze', async (_req, res) => {
  try {
    const proposals = await analyzeTranscriptsAndDraftImprovements(db);
    res.json({ proposals });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Transcript gap analysis failed.';
    res.status(502).json({ error: message });
  }
});

app.post('/api/improve/:id/approve', (req, res) => {
  const result = db.approveImprovementProposal(req.params.id, 'Clinic Operator');
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({
    ok: true,
    proposal: result.proposal,
    deployedDoc: result.deployedDoc,
    documents: db.listKnowledgeDocs(),
    versions: db.listKnowledgeVersions(),
    proposals: db.listImprovementProposals(),
  });
});

app.post('/api/improve/:id/reject', (req, res) => {
  const updated = db.rejectImprovementProposal(req.params.id);
  if (!updated) {
    res.status(404).json({ error: 'Proposal not found.' });
    return;
  }
  res.json({ proposal: updated, proposals: db.listImprovementProposals() });
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VeriVoice Desk server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
