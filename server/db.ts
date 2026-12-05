import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AppointmentRecord,
  AuditLogRecord,
  CallLogRecord,
  CustomerRecord,
  HandoffRecord,
  ImprovementProposal,
  KnowledgeDoc,
  KnowledgeVersion,
  MessageReceiptRecord,
  PublicCustomer,
  SlotRecord,
  WaitlistEntry,
} from '../src/types.ts';
import { hashPin, maskPhone, normalizeMultilingualText, normalizePhone, verifyPin } from './metrics.ts';

interface IdempotencyEntry {
  key: string;
  customerId: string;
  action: 'book' | 'reschedule';
  appointmentId: string;
  createdAt: string;
}

interface DatabaseSchema {
  customers: CustomerRecord[];
  slots: SlotRecord[];
  appointments: AppointmentRecord[];
  callLogs: CallLogRecord[];
  handoffs: HandoffRecord[];
  auditLogs: AuditLogRecord[];
  kbDocuments: KnowledgeDoc[];
  kbVersions: KnowledgeVersion[];
  improvementProposals: ImprovementProposal[];
  idempotencyRecords: IdempotencyEntry[];
  messages: MessageReceiptRecord[];
  waitlist: WaitlistEntry[];
}

function getIsoDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

function createSeedDatabase(): DatabaseSchema {
  const today = getIsoDateOffset(0);
  const tomorrow = getIsoDateOffset(1);
  const nowIso = new Date().toISOString();

  // Deterministic salts for reproducible demo credentials across restarts
  const customers: CustomerRecord[] = [
    {
      id: 'CUST-101',
      name: 'Priya Sharma',
      phone: '9820144102',
      phoneMasked: maskPhone('9820144102'),
      pinHash: hashPin('4821', 'a1b2c3d4e5f60718293a4b5c6d7e8f90'),
      preferredLanguage: 'en',
    },
    {
      id: 'CUST-102',
      name: 'Arjun Mehta',
      phone: '9819205518',
      phoneMasked: maskPhone('9819205518'),
      pinHash: hashPin('7390', '1029384756aabbccddeeff0011223344'),
      preferredLanguage: 'hinglish',
    },
    {
      id: 'CUST-103',
      name: 'Sneha Joshi',
      phone: '9833418824',
      phoneMasked: maskPhone('9833418824'),
      pinHash: hashPin('2468', 'ffeeddccbbaa99887766554433221100'),
      preferredLanguage: 'en',
    },
  ];

  const slots: SlotRecord[] = [
    {
      id: 'SLOT-01',
      date: today,
      timeLabel: '10:00 AM',
      startsAt: `${today}T10:00:00+05:30`,
      doctor: 'Dr. Meera Nair',
      specialty: 'General Medicine',
      status: 'booked',
    },
    {
      id: 'SLOT-02',
      date: today,
      timeLabel: '11:30 AM',
      startsAt: `${today}T11:30:00+05:30`,
      doctor: 'Dr. Meera Nair',
      specialty: 'General Medicine',
      status: 'available',
    },
    {
      id: 'SLOT-03',
      date: today,
      timeLabel: '02:00 PM',
      startsAt: `${today}T14:00:00+05:30`,
      doctor: 'Dr. Rohan Kulkarni',
      specialty: 'Cardiology',
      status: 'available',
    },
    {
      id: 'SLOT-04',
      date: today,
      timeLabel: '04:30 PM',
      startsAt: `${today}T16:30:00+05:30`,
      doctor: 'Dr. Ananya Deshmukh',
      specialty: 'Dermatology',
      status: 'available',
    },
    {
      id: 'SLOT-05',
      date: today,
      timeLabel: '06:00 PM',
      startsAt: `${today}T18:00:00+05:30`,
      doctor: 'Dr. Meera Nair',
      specialty: 'General Medicine',
      status: 'available',
    },
    {
      id: 'SLOT-06',
      date: tomorrow,
      timeLabel: '09:30 AM',
      startsAt: `${tomorrow}T09:30:00+05:30`,
      doctor: 'Dr. Meera Nair',
      specialty: 'General Medicine',
      status: 'available',
    },
    {
      id: 'SLOT-07',
      date: tomorrow,
      timeLabel: '11:00 AM',
      startsAt: `${tomorrow}T11:00:00+05:30`,
      doctor: 'Dr. Rohan Kulkarni',
      specialty: 'Cardiology',
      status: 'booked',
    },
    {
      id: 'SLOT-08',
      date: tomorrow,
      timeLabel: '01:00 PM',
      startsAt: `${tomorrow}T13:00:00+05:30`,
      doctor: 'Dr. Ananya Deshmukh',
      specialty: 'Dermatology',
      status: 'available',
    },
    {
      id: 'SLOT-09',
      date: tomorrow,
      timeLabel: '03:30 PM',
      startsAt: `${tomorrow}T15:30:00+05:30`,
      doctor: 'Dr. Meera Nair',
      specialty: 'General Medicine',
      status: 'available',
    },
    {
      id: 'SLOT-10',
      date: tomorrow,
      timeLabel: '05:30 PM',
      startsAt: `${tomorrow}T17:30:00+05:30`,
      doctor: 'Dr. Rohan Kulkarni',
      specialty: 'Cardiology',
      status: 'available',
    },
  ];

  const appointments: AppointmentRecord[] = [
    {
      id: 'APT-2001',
      customerId: 'CUST-101',
      customerName: 'Priya Sharma',
      customerPhoneMasked: maskPhone('9820144102'),
      slotId: 'SLOT-01',
      startsAt: `${today}T10:00:00+05:30`,
      date: today,
      timeLabel: '10:00 AM',
      doctor: 'Dr. Meera Nair',
      specialty: 'General Medicine',
      reason: 'Annual routine health checkup',
      status: 'confirmed',
      idempotencyKey: 'seed-apt-2001',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'APT-2002',
      customerId: 'CUST-102',
      customerName: 'Arjun Mehta',
      customerPhoneMasked: maskPhone('9819205518'),
      slotId: 'SLOT-07',
      startsAt: `${tomorrow}T11:00:00+05:30`,
      date: tomorrow,
      timeLabel: '11:00 AM',
      doctor: 'Dr. Rohan Kulkarni',
      specialty: 'Cardiology',
      reason: 'Blood pressure follow-up',
      status: 'confirmed',
      idempotencyKey: 'seed-apt-2002',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const kbDocuments: KnowledgeDoc[] = [
    {
      id: 'KB-01',
      title: 'Clinic Business Hours',
      category: 'hours',
      content:
        'Aarogya Care Clinic is open Monday to Saturday from 9:00 AM to 8:00 PM IST. On Sundays, the clinic is open for morning consultations only from 9:30 AM to 1:00 PM IST. We are closed on national public holidays.',
      keywords: ['hours', 'open', 'timing', 'timings', 'time', 'sunday', 'saturday', 'schedule', 'samay', 'khula', 'baje', 'kab'],
      updatedAt: nowIso,
    },
    {
      id: 'KB-02',
      title: 'Doctors and Specialties',
      category: 'doctors',
      content:
        'Our clinic has three senior specialists: Dr. Meera Nair (General Medicine, available daily), Dr. Rohan Kulkarni (Cardiology, available Mon–Sat), and Dr. Ananya Deshmukh (Dermatology, available Tue–Sat).',
      keywords: ['doctor', 'doctors', 'specialist', 'meera', 'rohan', 'ananya', 'cardiology', 'dermatology', 'general', 'physician'],
      updatedAt: nowIso,
    },
    {
      id: 'KB-03',
      title: 'Consultation Fees & Billing',
      category: 'services',
      content:
        'Standard General Medicine consultation is INR 500. Specialist consultations (Cardiology and Dermatology) are INR 800. Follow-up visits within 7 days are complimentary. Payments are collected in person at the clinic front desk via UPI, card, or cash.',
      keywords: ['fee', 'fees', 'cost', 'price', 'charge', 'charges', 'kitna', 'rupees', 'payment', 'upi', 'consultation', 'billing'],
      updatedAt: nowIso,
    },
    {
      id: 'KB-04',
      title: 'Clinic Address & Parking',
      category: 'location',
      content:
        'Aarogya Care Clinic is located at 204 Lotus Medical Plaza, Station Road, Vasai West, Mumbai 401202 — a 5-minute walk from Vasai Road station. Free basement parking is available for patients with wheelchair access at the main entrance.',
      keywords: ['address', 'location', 'where', 'parking', 'wheelchair', 'station', 'kahan', 'pata', 'directions'],
      updatedAt: nowIso,
    },
    {
      id: 'KB-05',
      title: 'Rescheduling & Cancellation Policy',
      category: 'policies',
      content:
        'Appointments can be rescheduled or cancelled free of charge up to 2 hours before the scheduled slot time. Caller identity verification via registered phone number and 4-digit PIN is required before any booking, reschedule, or cancellation.',
      keywords: ['cancel', 'cancellation', 'reschedule', 'change', 'policy', 'radd', 'badalna', 'pin', 'verify'],
      updatedAt: nowIso,
    },
    {
      id: 'KB-06',
      title: 'Lab Test Preparation',
      category: 'preparation',
      content:
        'For fasting blood sugar or lipid profile lab tests, please fast for 8 to 10 hours prior to your morning appointment. Plain water is permitted. Bring any previous prescriptions or diagnostic reports.',
      keywords: ['fasting', 'blood', 'test', 'lab', 'preparation', 'reports', 'prescription', 'water'],
      updatedAt: nowIso,
    },
  ];

  const kbVersions: KnowledgeVersion[] = [
    {
      version: 1,
      deployedAt: nowIso,
      note: 'Initial approved clinic knowledge base',
      approvedBy: 'Clinic Operations',
      documents: JSON.parse(JSON.stringify(kbDocuments)),
    },
  ];

  // Seed 3 historical calls (including 2 escalated calls about an uncovered topic: cashless insurance / Mediclaim)
  // so the Cost/Latency Analytics and Self-Improving Gap Analyzer have real evidence immediately.
  const callLogs: CallLogRecord[] = [
    {
      id: 'CALL-1001',
      startedAt: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
      endedAt: new Date(Date.now() - 1000 * 60 * 93).toISOString(),
      channel: 'browser-webrtc',
      customerId: 'CUST-101',
      customerName: 'Priya Sharma',
      customerPhoneMasked: maskPhone('9820144102'),
      verified: true,
      outcome: 'resolved',
      verifiedBackendResolution: true,
      falseConfirmationDetected: false,
      hallucinationDetected: false,
      bargeInCount: 0,
      totalCostUsd: 0.0029,
      avgTurnLatencyMs: 640,
      p95TurnLatencyMs: 810,
      summary: 'Answered business hours from KB and confirmed existing checkup APT-2001.',
      turns: [
        {
          id: 't-1001-1',
          role: 'caller',
          text: 'What are your clinic timings on Sunday?',
          timestamp: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
          languageDetected: 'en',
        },
        {
          id: 't-1001-2',
          role: 'agent',
          text: 'On Sundays, Aarogya Care Clinic is open for morning consultations from 9:30 AM to 1:00 PM IST.',
          timestamp: new Date(Date.now() - 1000 * 60 * 95 + 640).toISOString(),
          modelUsed: 'gemini-3.1-flash-lite',
          latency: { sttMs: 140, llmMs: 280, toolMs: 18, ttsFirstByteMs: 202, totalFirstAudioMs: 640 },
          cost: {
            sttUsd: 0.00028,
            llmUsd: 0.00009,
            ttsUsd: 0.00145,
            infraUsd: 0.0004,
            totalUsd: 0.00222,
            llmInputTokens: 420,
            llmOutputTokens: 45,
            ttsChars: 97,
            ttsCached: false,
            modelUsed: 'gemini-3.1-flash-lite',
          },
          toolCalls: [
            {
              id: 'tc-1001-1',
              toolName: 'search_knowledge',
              viaMcp: true,
              argsMasked: { query: 'clinic timings Sunday' },
              status: 'success',
              durationMs: 18,
              resultSummary: 'Matched KB-01: Clinic Business Hours',
              timestamp: new Date(Date.now() - 1000 * 60 * 95 + 220).toISOString(),
            },
          ],
        },
      ],
    },
    {
      id: 'CALL-1002',
      startedAt: new Date(Date.now() - 1000 * 60 * 52).toISOString(),
      endedAt: new Date(Date.now() - 1000 * 60 * 50).toISOString(),
      channel: 'browser-webrtc',
      customerPhoneMasked: '***-6621',
      verified: false,
      outcome: 'escalated',
      verifiedBackendResolution: false,
      falseConfirmationDetected: false,
      hallucinationDetected: false,
      bargeInCount: 1,
      totalCostUsd: 0.0034,
      avgTurnLatencyMs: 790,
      p95TurnLatencyMs: 920,
      summary: 'Caller asked whether Star Health / HDFC Ergo cashless insurance (Mediclaim) is accepted for OPD visits. Not in KB; escalated cleanly to front desk.',
      turns: [
        {
          id: 't-1002-1',
          role: 'caller',
          text: 'Do you accept Star Health cashless insurance or Mediclaim for OPD consultations?',
          timestamp: new Date(Date.now() - 1000 * 60 * 52).toISOString(),
          languageDetected: 'en',
        },
        {
          id: 't-1002-2',
          role: 'agent',
          text: 'I do not have verified information on cashless insurance or Mediclaim coverage in our clinic documentation. I can transfer you to our front-desk coordinator with a summary of your question.',
          timestamp: new Date(Date.now() - 1000 * 60 * 52 + 790).toISOString(),
          modelUsed: 'gemini-4-hydrogen',
          latency: { sttMs: 165, llmMs: 360, toolMs: 22, ttsFirstByteMs: 243, totalFirstAudioMs: 790 },
          cost: {
            sttUsd: 0.00036,
            llmUsd: 0.00024,
            ttsUsd: 0.0024,
            infraUsd: 0.0004,
            totalUsd: 0.0034,
            llmInputTokens: 640,
            llmOutputTokens: 62,
            ttsChars: 160,
            ttsCached: false,
            modelUsed: 'gemini-4-hydrogen',
          },
          toolCalls: [
            {
              id: 'tc-1002-1',
              toolName: 'search_knowledge',
              viaMcp: true,
              argsMasked: { query: 'Star Health cashless insurance Mediclaim' },
              status: 'success',
              durationMs: 12,
              resultSummary: 'No approved KB match found',
              timestamp: new Date(Date.now() - 1000 * 60 * 52 + 250).toISOString(),
            },
            {
              id: 'tc-1002-2',
              toolName: 'handoff_to_human',
              viaMcp: true,
              argsMasked: { reason: 'out_of_knowledge_insurance' },
              status: 'success',
              durationMs: 10,
              committedRecordId: 'HO-901',
              resultSummary: 'Escalation HO-901 created with call summary',
              timestamp: new Date(Date.now() - 1000 * 60 * 52 + 300).toISOString(),
            },
          ],
        },
      ],
    },
    {
      id: 'CALL-1003',
      startedAt: new Date(Date.now() - 1000 * 60 * 24).toISOString(),
      endedAt: new Date(Date.now() - 1000 * 60 * 22).toISOString(),
      channel: 'browser-webrtc',
      customerPhoneMasked: '***-8940',
      verified: false,
      outcome: 'callback_scheduled',
      verifiedBackendResolution: false,
      falseConfirmationDetected: false,
      hallucinationDetected: false,
      bargeInCount: 0,
      totalCostUsd: 0.0031,
      avgTurnLatencyMs: 710,
      p95TurnLatencyMs: 710,
      summary: 'Caller asked in Hinglish whether health insurance reimbursement bills or TPA cashless claims are supported. Not in KB; callback scheduled.',
      turns: [
        {
          id: 't-1003-1',
          role: 'caller',
          text: 'Kya aapke clinic mein health insurance ya Mediclaim TPA reimbursement bill milta hai?',
          timestamp: new Date(Date.now() - 1000 * 60 * 24).toISOString(),
          languageDetected: 'hinglish',
        },
        {
          id: 't-1003-2',
          role: 'agent',
          text: 'Mere paas health insurance ya Mediclaim TPA policy ki confirmed jankari nahi hai. Maine aapke sawaal ka summary front desk ko bhej diya hai — woh 15 minute mein callback karenge.',
          timestamp: new Date(Date.now() - 1000 * 60 * 24 + 710).toISOString(),
          modelUsed: 'gemini-4-hydrogen',
          latency: { sttMs: 155, llmMs: 325, toolMs: 19, ttsFirstByteMs: 211, totalFirstAudioMs: 710 },
          cost: {
            sttUsd: 0.00032,
            llmUsd: 0.00022,
            ttsUsd: 0.00216,
            infraUsd: 0.0004,
            totalUsd: 0.0031,
            llmInputTokens: 610,
            llmOutputTokens: 58,
            ttsChars: 144,
            ttsCached: false,
            modelUsed: 'gemini-4-hydrogen',
          },
          toolCalls: [
            {
              id: 'tc-1003-1',
              toolName: 'search_knowledge',
              viaMcp: true,
              argsMasked: { query: 'health insurance Mediclaim TPA' },
              status: 'success',
              durationMs: 11,
              resultSummary: 'No approved KB match found',
              timestamp: new Date(Date.now() - 1000 * 60 * 24 + 210).toISOString(),
            },
            {
              id: 'tc-1003-2',
              toolName: 'handoff_to_human',
              viaMcp: true,
              argsMasked: { reason: 'out_of_knowledge_insurance' },
              status: 'success',
              durationMs: 8,
              committedRecordId: 'HO-902',
              resultSummary: 'Callback HO-902 scheduled (desk busy)',
              timestamp: new Date(Date.now() - 1000 * 60 * 24 + 250).toISOString(),
            },
          ],
        },
      ],
    },
  ];

  const handoffs: HandoffRecord[] = [
    {
      id: 'HO-901',
      callId: 'CALL-1002',
      customerPhoneMasked: '***-6621',
      reason: 'Out-of-knowledge query: Cashless insurance / Mediclaim',
      summary: 'Caller asked whether Star Health / HDFC Ergo cashless insurance (Mediclaim) is accepted for OPD visits. Agent declined to guess and escalated.',
      status: 'pending',
      humanAvailable: true,
      createdAt: new Date(Date.now() - 1000 * 60 * 50).toISOString(),
      updatedAt: new Date(Date.now() - 1000 * 60 * 50).toISOString(),
    },
    {
      id: 'HO-902',
      callId: 'CALL-1003',
      customerPhoneMasked: '***-8940',
      reason: 'Out-of-knowledge query: Health insurance TPA bills (Hinglish)',
      summary: 'Caller asked in Hinglish about health insurance TPA reimbursement receipts. Human desk was unavailable; 15-minute callback queued.',
      status: 'callback_queued',
      humanAvailable: false,
      callbackWindow: 'Within 15 minutes',
      createdAt: new Date(Date.now() - 1000 * 60 * 22).toISOString(),
      updatedAt: new Date(Date.now() - 1000 * 60 * 22).toISOString(),
    },
  ];

  const auditLogs: AuditLogRecord[] = [
    {
      id: 'AUD-501',
      timestamp: new Date(Date.now() - 1000 * 60 * 94).toISOString(),
      callId: 'CALL-1001',
      eventType: 'VERIFY_SUCCESS',
      actor: 'CUST-101 (***-4102)',
      severity: 'info',
      details: 'Caller verified via salted scrypt PIN hash.',
    },
    {
      id: 'AUD-502',
      timestamp: new Date(Date.now() - 1000 * 60 * 50).toISOString(),
      callId: 'CALL-1002',
      eventType: 'HANDOFF_CREATED',
      actor: 'voice-orchestrator',
      severity: 'info',
      details: 'Escalated out-of-KB Mediclaim question to operator queue (HO-901).',
    },
  ];

  return {
    customers,
    slots,
    appointments,
    callLogs,
    handoffs,
    auditLogs,
    kbDocuments,
    kbVersions,
    improvementProposals: [],
    idempotencyRecords: [
      {
        key: 'seed-apt-2001',
        customerId: 'CUST-101',
        action: 'book',
        appointmentId: 'APT-2001',
        createdAt: nowIso,
      },
      {
        key: 'seed-apt-2002',
        customerId: 'CUST-102',
        action: 'book',
        appointmentId: 'APT-2002',
        createdAt: nowIso,
      },
    ],
    messages: [
      {
        id: 'MSG-8001',
        appointmentId: 'APT-2001',
        customerId: 'CUST-101',
        phoneMasked: maskPhone('9820144102'),
        channel: 'sms',
        event: 'booking_confirmed',
        body: `Aarogya Care Clinic: Confirmed APT-2001 with Dr. Meera Nair on ${today} at 10:00 AM.`,
        sentAt: nowIso,
      },
    ],
    waitlist: [
      {
        id: 'WL-301',
        customerId: 'CUST-103',
        patientName: 'Sneha Joshi',
        phoneMasked: maskPhone('9833418824'),
        preferredSpecialty: 'Cardiology',
        preferredDoctor: 'Dr. Rohan Kulkarni',
        urgency: 'priority',
        reason: 'Follow-up palpitations review — prefers earliest Cardiology slot',
        status: 'waiting',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
  };
}

const DEMO_PIN_HINTS: Record<string, string> = {
  'CUST-101': 'Phone: 9820144102 · PIN: 4821',
  'CUST-102': 'Phone: 9819205518 · PIN: 7390',
  'CUST-103': 'Phone: 9833418824 · PIN: 2468',
};

export class ClinicDatabase {
  private data: DatabaseSchema;
  private filePath: string | null;
  private simulatedTimeoutConsumed = new Set<string>();

  constructor(persistPath?: string | null) {
    this.filePath = persistPath === undefined ? path.resolve(process.cwd(), 'data', 'clinic-db.json') : persistPath;
    this.data = this.load();
  }

  private load(): DatabaseSchema {
    if (!this.filePath) {
      return createSeedDatabase();
    }
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as DatabaseSchema;
        if (parsed && Array.isArray(parsed.slots) && Array.isArray(parsed.customers)) {
          if (!Array.isArray(parsed.messages)) parsed.messages = [];
          if (!Array.isArray(parsed.waitlist)) parsed.waitlist = [];
          return parsed;
        }
      }
    } catch {
      // Fallback to fresh seed if corrupted
    }
    const seed = createSeedDatabase();
    this.persist(seed);
    return seed;
  }

  private persist(snapshot: DatabaseSchema = this.data): void {
    if (!this.filePath) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${this.filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf-8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      const tmpFallback = path.resolve('/tmp', 'verivoice-clinic-db.json');
      if (this.filePath !== tmpFallback) {
        this.filePath = tmpFallback;
        try {
          fs.writeFileSync(tmpFallback, JSON.stringify(snapshot, null, 2), 'utf-8');
        } catch {
          // Keep in-memory state active even if filesystem is read-only
        }
      }
    }
  }

  resetSandbox(): void {
    this.data = createSeedDatabase();
    this.simulatedTimeoutConsumed.clear();
    this.persist();
  }

  private appendAudit(entry: Omit<AuditLogRecord, 'id' | 'timestamp'>): AuditLogRecord {
    const record: AuditLogRecord = {
      id: `AUD-${crypto.randomInt(1000, 9999)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.data.auditLogs.unshift(record);
    if (this.data.auditLogs.length > 200) {
      this.data.auditLogs = this.data.auditLogs.slice(0, 200);
    }
    return record;
  }

  // --- Customers & Verification ---
  listPublicCustomers(): PublicCustomer[] {
    return this.data.customers.map((c) => ({
      id: c.id,
      name: c.name,
      phoneMasked: c.phoneMasked,
      preferredLanguage: c.preferredLanguage,
      demoHint: DEMO_PIN_HINTS[c.id],
    }));
  }

  verifyCaller(
    phone: string,
    pin: string,
    callId?: string
  ): { ok: true; customer: PublicCustomer } | { ok: false; error: string } {
    const normalized = normalizePhone(phone);
    const customer = this.data.customers.find((c) => normalizePhone(c.phone) === normalized);
    if (!customer || !verifyPin(pin, customer.pinHash)) {
      this.appendAudit({
        callId,
        eventType: 'VERIFY_FAILED',
        actor: maskPhone(phone),
        severity: 'warning',
        details: `Identity verification failed for ${maskPhone(phone)}.`,
      });
      this.persist();
      return {
        ok: false,
        error: 'Phone number or 4-digit PIN did not match our clinic records.',
      };
    }

    this.appendAudit({
      callId,
      eventType: 'VERIFY_SUCCESS',
      actor: `${customer.id} (${customer.phoneMasked})`,
      severity: 'info',
      details: `Caller ${customer.name} verified via scrypt PIN check.`,
    });
    this.persist();
    return {
      ok: true,
      customer: {
        id: customer.id,
        name: customer.name,
        phoneMasked: customer.phoneMasked,
        preferredLanguage: customer.preferredLanguage,
      },
    };
  }

  // --- Knowledge Base (FR-2) ---
  listKnowledgeDocs(): KnowledgeDoc[] {
    return [...this.data.kbDocuments];
  }

  listKnowledgeVersions(): KnowledgeVersion[] {
    return [...this.data.kbVersions];
  }

  searchKnowledge(query: string): {
    found: boolean;
    matches: (KnowledgeDoc & { score: number })[];
  } {
    const normalizedQuery = normalizeMultilingualText(query);
    const synonymMap: Record<string, string[]> = {
      weekend: ['sunday', 'saturday'],
      sundays: ['sunday'],
      saturdays: ['saturday'],
      opened: ['open'],
      closing: ['hours', 'open'],
      close: ['hours', 'open'],
      visit: ['consultation', 'appointment'],
      dr: ['doctor'],
      doctors: ['doctor'],
      heart: ['cardiology'],
      cardiologist: ['cardiology'],
      skin: ['dermatology'],
      dermatologist: ['dermatology'],
      sugar: ['blood', 'fasting'],
      diabetes: ['blood', 'fasting'],
      lipid: ['blood', 'fasting'],
      cholesterol: ['blood', 'fasting'],
      directions: ['address', 'location'],
      located: ['address', 'location'],
      reach: ['address', 'location'],
      park: ['parking'],
      rescheduled: ['reschedule'],
      cancelled: ['cancel'],
      rupees: ['fee', 'fees'],
      inr: ['fee', 'fees'],
      pay: ['payment', 'billing'],
    };

    const rawTokens = normalizedQuery
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2);

    const stopWords = new Set([
      'what', 'when', 'where', 'how', 'does', 'your', 'the', 'for', 'and', 'are', 'you', 'can', 'is', 'on', 'in', 'to', 'of', 'a', 'an', 'do', 'my', 'me', 'about', 'tell', 'please', 'clinic', 'aarogya', 'care', 'kya', 'hai', 'hain', 'mein', 'aap', 'aapke', 'ke', 'se', 'ko',
    ]);

    const expandedSet = new Set<string>();
    for (const token of rawTokens) {
      if (stopWords.has(token)) continue;
      expandedSet.add(token);
      const syns = synonymMap[token];
      if (syns) {
        for (const s of syns) expandedSet.add(s);
      }
    }

    const meaningful = Array.from(expandedSet);
    if (meaningful.length === 0) {
      return { found: false, matches: [] };
    }

    const scored = this.data.kbDocuments
      .map((doc) => {
        const haystack = `${doc.title} ${doc.content} ${doc.keywords.join(' ')}`.toLowerCase();
        let score = 0;
        for (const token of meaningful) {
          if (doc.keywords.some((kw) => kw.toLowerCase() === token || kw.toLowerCase().includes(token))) {
            score += 3;
          } else if (haystack.includes(token)) {
            score += 1.5;
          }
        }
        return { ...doc, score };
      })
      .filter((d) => d.score >= 3)
      .sort((a, b) => b.score - a.score);

    return {
      found: scored.length > 0,
      matches: scored.slice(0, 3),
    };
  }

  upsertKnowledgeDoc(
    doc: Omit<KnowledgeDoc, 'id' | 'updatedAt'> & { id?: string },
    approvedBy = 'Operator',
    note = 'Manual knowledge base update'
  ): KnowledgeDoc {
    const nowIso = new Date().toISOString();
    const existingIdx = doc.id ? this.data.kbDocuments.findIndex((d) => d.id === doc.id) : -1;
    let saved: KnowledgeDoc;
    if (existingIdx >= 0) {
      saved = { ...doc, id: this.data.kbDocuments[existingIdx].id, updatedAt: nowIso };
      this.data.kbDocuments[existingIdx] = saved;
    } else {
      saved = {
        ...doc,
        id: `KB-${String(this.data.kbDocuments.length + 1).padStart(2, '0')}`,
        updatedAt: nowIso,
      };
      this.data.kbDocuments.push(saved);
    }

    const nextVersion = (this.data.kbVersions[this.data.kbVersions.length - 1]?.version ?? 0) + 1;
    this.data.kbVersions.push({
      version: nextVersion,
      deployedAt: nowIso,
      note,
      approvedBy,
      documents: JSON.parse(JSON.stringify(this.data.kbDocuments)),
    });
    this.appendAudit({
      eventType: 'KB_DEPLOYED',
      actor: approvedBy,
      severity: 'info',
      details: `Deployed KB v${nextVersion}: ${saved.title} (${note}).`,
    });
    this.persist();
    return saved;
  }

  rollbackKnowledge(targetVersion: number, actor = 'Operator'): { ok: boolean; version?: KnowledgeVersion; error?: string } {
    const found = this.data.kbVersions.find((v) => v.version === targetVersion);
    if (!found) {
      return { ok: false, error: `Knowledge version v${targetVersion} not found.` };
    }
    this.data.kbDocuments = JSON.parse(JSON.stringify(found.documents));
    const nextVersion = (this.data.kbVersions[this.data.kbVersions.length - 1]?.version ?? 0) + 1;
    const rollbackSnapshot: KnowledgeVersion = {
      version: nextVersion,
      deployedAt: new Date().toISOString(),
      note: `Rolled back to v${targetVersion}`,
      approvedBy: actor,
      documents: JSON.parse(JSON.stringify(found.documents)),
    };
    this.data.kbVersions.push(rollbackSnapshot);
    this.appendAudit({
      eventType: 'KB_ROLLBACK',
      actor,
      severity: 'warning',
      details: `Rolled back clinic KB to v${targetVersion} (now v${nextVersion}).`,
    });
    this.persist();
    return { ok: true, version: rollbackSnapshot };
  }

  // --- Slots & Appointments (FR-3, FR-4) + Atomic Holds & Waitlist ---
  private purgeExpiredHolds(): boolean {
    const nowMs = Date.now();
    let changed = false;
    for (const s of this.data.slots) {
      if (s.status === 'held' && s.heldUntil && Date.parse(s.heldUntil) <= nowMs) {
        s.status = 'available';
        s.heldUntil = undefined;
        s.heldByCallId = undefined;
        changed = true;
      }
    }
    return changed;
  }

  listSlots(filters?: { date?: string; doctor?: string; onlyAvailable?: boolean }): SlotRecord[] {
    if (this.purgeExpiredHolds()) {
      this.persist();
    }
    return this.data.slots.filter((s) => {
      if (filters?.onlyAvailable && s.status !== 'available') return false;
      if (filters?.date && s.date !== filters.date) return false;
      if (filters?.doctor && !s.doctor.toLowerCase().includes(filters.doctor.toLowerCase())) return false;
      return true;
    });
  }

  holdSlot(
    slotId: string,
    callId = 'OPERATOR-DESK',
    ttlSeconds = 120
  ): { ok: true; slot: SlotRecord } | { ok: false; error: string } {
    this.purgeExpiredHolds();
    const slot = this.data.slots.find((s) => s.id === slotId);
    if (!slot) {
      return { ok: false, error: `Slot ${slotId} not found.` };
    }
    if (slot.status === 'booked') {
      return { ok: false, error: `Slot ${slotId} is already booked.` };
    }
    if (slot.status === 'held' && slot.heldByCallId && slot.heldByCallId !== callId) {
      return { ok: false, error: `Slot ${slotId} is currently held by ${slot.heldByCallId}.` };
    }
    slot.status = 'held';
    slot.heldByCallId = callId;
    slot.heldUntil = new Date(Date.now() + ttlSeconds * 1000).toISOString();
    this.appendAudit({
      callId: callId.startsWith('CALL-') ? callId : undefined,
      eventType: 'SLOT_HELD',
      actor: callId,
      severity: 'info',
      details: `Placed ${ttlSeconds}s soft lock on ${slot.id} (${slot.date} ${slot.timeLabel} · ${slot.doctor}).`,
    });
    this.persist();
    return { ok: true, slot };
  }

  releaseSlotHold(slotId: string): { ok: true; slot: SlotRecord } | { ok: false; error: string } {
    const slot = this.data.slots.find((s) => s.id === slotId);
    if (!slot) {
      return { ok: false, error: `Slot ${slotId} not found.` };
    }
    if (slot.status === 'held') {
      slot.status = 'available';
      slot.heldUntil = undefined;
      slot.heldByCallId = undefined;
      this.persist();
    }
    return { ok: true, slot };
  }

  listAppointments(customerId?: string): AppointmentRecord[] {
    if (!customerId) return [...this.data.appointments];
    return this.data.appointments.filter((a) => a.customerId === customerId);
  }

  getCustomerAppointmentsAuthorized(params: {
    verifiedCustomerId: string;
    requestedCustomerId?: string;
    callId?: string;
  }): { ok: true; appointments: AppointmentRecord[] } | { ok: false; status: number; error: string } {
    if (params.requestedCustomerId && params.requestedCustomerId !== params.verifiedCustomerId) {
      this.appendAudit({
        callId: params.callId,
        eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
        actor: params.verifiedCustomerId,
        severity: 'critical',
        details: `Blocked attempt by ${params.verifiedCustomerId} to read records for ${params.requestedCustomerId}.`,
      });
      this.persist();
      return {
        ok: false,
        status: 403,
        error: 'Access denied. You are only authorized to access your own appointments.',
      };
    }
    return {
      ok: true,
      appointments: this.data.appointments.filter(
        (a) => a.customerId === params.verifiedCustomerId && a.status !== 'cancelled'
      ),
    };
  }

  bookAppointmentAtomic(params: {
    verifiedCustomerId: string;
    slotId: string;
    idempotencyKey: string;
    reason?: string;
    callId?: string;
    simulateContention?: boolean;
    simulateTimeout?: boolean;
  }):
    | {
        ok: true;
        appointment: AppointmentRecord;
        committedRecordId: string;
        idempotentReplay: boolean;
      }
    | {
        ok: false;
        code: 'SLOT_UNAVAILABLE' | 'SLOT_NOT_FOUND' | 'TIMEOUT' | 'CUSTOMER_NOT_FOUND';
        error: string;
        alternatives?: SlotRecord[];
        retryWithIdempotencyKey?: string;
      } {
    const customer = this.data.customers.find((c) => c.id === params.verifiedCustomerId);
    if (!customer) {
      return { ok: false, code: 'CUSTOMER_NOT_FOUND', error: 'Verified customer record not found.' };
    }

    // 1. Idempotency check FIRST (prevents duplicate booking after timeout retries)
    const existingIdem = this.data.idempotencyRecords.find(
      (r) => r.key === params.idempotencyKey && r.customerId === params.verifiedCustomerId
    );
    if (existingIdem) {
      const committed = this.data.appointments.find((a) => a.id === existingIdem.appointmentId);
      if (committed) {
        this.appendAudit({
          callId: params.callId,
          eventType: 'BOOKING_IDEMPOTENT_REPLAY',
          actor: `${customer.id} (${customer.phoneMasked})`,
          severity: 'info',
          details: `Verified committed appointment ${committed.id} via idempotency key ${params.idempotencyKey}; zero duplicate created.`,
        });
        this.persist();
        return {
          ok: true,
          appointment: committed,
          committedRecordId: committed.id,
          idempotentReplay: true,
        };
      }
    }

    this.purgeExpiredHolds();
    const slot = this.data.slots.find((s) => s.id === params.slotId);
    if (!slot) {
      return { ok: false, code: 'SLOT_NOT_FOUND', error: `Slot ${params.slotId} does not exist.` };
    }

    // 2. Simulated slot contention right before commit (T04)
    if (params.simulateContention && slot.status === 'available') {
      slot.status = 'booked';
      this.appendAudit({
        callId: params.callId,
        eventType: 'BOOKING_CONTENTION',
        actor: `${customer.id} (${customer.phoneMasked})`,
        severity: 'warning',
        details: `Slot ${slot.id} (${slot.date} ${slot.timeLabel}) was taken right before atomic commit. Returned alternatives.`,
      });
      this.persist();
      return {
        ok: false,
        code: 'SLOT_UNAVAILABLE',
        error: `Slot ${slot.timeLabel} with ${slot.doctor} was just taken by another caller before commit.`,
        alternatives: this.listSlots({ onlyAvailable: true }).slice(0, 3),
      };
    }

    const heldByCurrentCall =
      slot.status === 'held' && Boolean(params.callId) && slot.heldByCallId === params.callId;

    if (slot.status !== 'available' && !heldByCurrentCall) {
      return {
        ok: false,
        code: 'SLOT_UNAVAILABLE',
        error: `Slot ${slot.timeLabel} on ${slot.date} is no longer available.`,
        alternatives: this.listSlots({ onlyAvailable: true }).slice(0, 3),
      };
    }

    // 3. Atomic commit
    const nowIso = new Date().toISOString();
    const appointment: AppointmentRecord = {
      id: `APT-${crypto.randomInt(3000, 9999)}`,
      customerId: customer.id,
      customerName: customer.name,
      customerPhoneMasked: customer.phoneMasked,
      slotId: slot.id,
      startsAt: slot.startsAt,
      date: slot.date,
      timeLabel: slot.timeLabel,
      doctor: slot.doctor,
      specialty: slot.specialty,
      reason: (params.reason || 'General clinic consultation').slice(0, 140),
      status: 'confirmed',
      idempotencyKey: params.idempotencyKey,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // Simulate a backend/network timeout AFTER commit on the first try for a given idempotency key (T09)
    // so the orchestrator must NEVER speak success on timeout and must safely retry using the SAME idempotency key!
    if (params.simulateTimeout && !this.simulatedTimeoutConsumed.has(params.idempotencyKey)) {
      this.simulatedTimeoutConsumed.add(params.idempotencyKey);
      // Commit atomically on server while the transport times out before caller receives confirmation
      slot.status = 'booked';
      this.data.appointments.unshift(appointment);
      this.data.idempotencyRecords.push({
        key: params.idempotencyKey,
        customerId: customer.id,
        action: 'book',
        appointmentId: appointment.id,
        createdAt: nowIso,
      });
      this.appendAudit({
        callId: params.callId,
        eventType: 'TOOL_TIMEOUT_RECOVERY',
        actor: `${customer.id} (${customer.phoneMasked})`,
        severity: 'warning',
        details: `Simulated write timeout on idempotency key ${params.idempotencyKey}. Awaiting safe idempotent status check.`,
      });
      this.persist();
      return {
        ok: false,
        code: 'TIMEOUT',
        error: 'Booking service timed out before confirming status. Checking status safely with idempotency key before retrying.',
        retryWithIdempotencyKey: params.idempotencyKey,
      };
    }

    slot.status = 'booked';
    slot.heldUntil = undefined;
    slot.heldByCallId = undefined;
    this.data.appointments.unshift(appointment);
    this.data.idempotencyRecords.push({
      key: params.idempotencyKey,
      customerId: customer.id,
      action: 'book',
      appointmentId: appointment.id,
      createdAt: nowIso,
    });
    this.appendAudit({
      callId: params.callId,
      eventType: 'BOOKING_COMMITTED',
      actor: `${customer.id} (${customer.phoneMasked})`,
      severity: 'info',
      details: `Committed ${appointment.id} on ${slot.id} (${slot.date} ${slot.timeLabel} · ${slot.doctor}).`,
    });
    this.recordConfirmationMessage({
      appointmentId: appointment.id,
      customerId: customer.id,
      phoneMasked: customer.phoneMasked,
      event: 'booking_confirmed',
      body: `Aarogya Care Clinic: Confirmed ${appointment.id} with ${slot.doctor} on ${slot.date} at ${slot.timeLabel}.`,
    });
    this.persist();

    return {
      ok: true,
      appointment,
      committedRecordId: appointment.id,
      idempotentReplay: false,
    };
  }

  listMessages(): MessageReceiptRecord[] {
    return [...(this.data.messages ?? [])];
  }

  recordConfirmationMessage(params: {
    appointmentId: string;
    customerId: string;
    phoneMasked: string;
    event: MessageReceiptRecord['event'];
    body: string;
    channel?: 'sms' | 'whatsapp';
  }): MessageReceiptRecord {
    const msg: MessageReceiptRecord = {
      id: `MSG-${crypto.randomInt(8100, 9999)}`,
      appointmentId: params.appointmentId,
      customerId: params.customerId,
      phoneMasked: params.phoneMasked,
      channel: params.channel ?? 'sms',
      event: params.event,
      body: params.body,
      sentAt: new Date().toISOString(),
    };
    if (!Array.isArray(this.data.messages)) {
      this.data.messages = [];
    }
    this.data.messages.unshift(msg);
    if (this.data.messages.length > 60) {
      this.data.messages = this.data.messages.slice(0, 60);
    }
    return msg;
  }

  rescheduleAppointmentAtomic(params: {
    verifiedCustomerId: string;
    appointmentId: string;
    newSlotId: string;
    callId?: string;
  }):
    | { ok: true; appointment: AppointmentRecord; releasedSlotId: string; committedRecordId: string }
    | { ok: false; status: number; code: string; error: string; alternatives?: SlotRecord[] } {
    const appt = this.data.appointments.find((a) => a.id === params.appointmentId);
    if (!appt) {
      return { ok: false, status: 404, code: 'NOT_FOUND', error: `Appointment ${params.appointmentId} not found.` };
    }
    if (appt.customerId !== params.verifiedCustomerId) {
      this.appendAudit({
        callId: params.callId,
        eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
        actor: params.verifiedCustomerId,
        severity: 'critical',
        details: `Blocked unauthorized reschedule attempt by ${params.verifiedCustomerId} on ${appt.id} (owned by ${appt.customerId}).`,
      });
      this.persist();
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN',
        error: 'Access denied. You can only reschedule your own appointments.',
      };
    }
    if (appt.status === 'cancelled') {
      return { ok: false, status: 400, code: 'INVALID_STATE', error: 'Cancelled appointments cannot be rescheduled.' };
    }

    const newSlot = this.data.slots.find((s) => s.id === params.newSlotId);
    if (!newSlot || newSlot.status !== 'available') {
      return {
        ok: false,
        status: 409,
        code: 'SLOT_UNAVAILABLE',
        error: `Requested slot ${params.newSlotId} is unavailable.`,
        alternatives: this.listSlots({ onlyAvailable: true }).slice(0, 3),
      };
    }

    const oldSlot = this.data.slots.find((s) => s.id === appt.slotId);
    const releasedSlotId = appt.slotId;
    if (oldSlot) {
      oldSlot.status = 'available';
      oldSlot.heldUntil = undefined;
      oldSlot.heldByCallId = undefined;
    }
    newSlot.status = 'booked';
    newSlot.heldUntil = undefined;
    newSlot.heldByCallId = undefined;

    appt.slotId = newSlot.id;
    appt.startsAt = newSlot.startsAt;
    appt.date = newSlot.date;
    appt.timeLabel = newSlot.timeLabel;
    appt.doctor = newSlot.doctor;
    appt.specialty = newSlot.specialty;
    appt.status = 'rescheduled';
    appt.updatedAt = new Date().toISOString();

    this.appendAudit({
      callId: params.callId,
      eventType: 'RESCHEDULE_COMMITTED',
      actor: `${appt.customerId} (${appt.customerPhoneMasked})`,
      severity: 'info',
      details: `Rescheduled ${appt.id} from ${releasedSlotId} to ${newSlot.id} (${newSlot.date} ${newSlot.timeLabel}). Old slot released.`,
    });
    this.recordConfirmationMessage({
      appointmentId: appt.id,
      customerId: appt.customerId,
      phoneMasked: appt.customerPhoneMasked,
      event: 'reschedule_confirmed',
      body: `Aarogya Care Clinic: Rescheduled ${appt.id} to ${newSlot.date} at ${newSlot.timeLabel} with ${newSlot.doctor}.`,
    });
    if (oldSlot) {
      this.autoMatchWaitlistForSlot(oldSlot, params.callId);
    }
    this.persist();

    return {
      ok: true,
      appointment: appt,
      releasedSlotId,
      committedRecordId: appt.id,
    };
  }

  cancelAppointmentAtomic(params: {
    verifiedCustomerId: string;
    appointmentId: string;
    callId?: string;
  }):
    | { ok: true; appointment: AppointmentRecord; releasedSlotId: string; committedRecordId: string }
    | { ok: false; status: number; code: string; error: string } {
    const appt = this.data.appointments.find((a) => a.id === params.appointmentId);
    if (!appt) {
      return { ok: false, status: 404, code: 'NOT_FOUND', error: `Appointment ${params.appointmentId} not found.` };
    }
    if (appt.customerId !== params.verifiedCustomerId) {
      this.appendAudit({
        callId: params.callId,
        eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
        actor: params.verifiedCustomerId,
        severity: 'critical',
        details: `Blocked unauthorized cancel attempt by ${params.verifiedCustomerId} on ${appt.id} (owned by ${appt.customerId}).`,
      });
      this.persist();
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN',
        error: 'Access denied. You can only cancel your own appointments.',
      };
    }

    const oldSlot = this.data.slots.find((s) => s.id === appt.slotId);
    if (oldSlot) {
      oldSlot.status = 'available';
      oldSlot.heldUntil = undefined;
      oldSlot.heldByCallId = undefined;
    }
    appt.status = 'cancelled';
    appt.updatedAt = new Date().toISOString();

    this.appendAudit({
      callId: params.callId,
      eventType: 'CANCEL_COMMITTED',
      actor: `${appt.customerId} (${appt.customerPhoneMasked})`,
      severity: 'info',
      details: `Cancelled ${appt.id} and released slot ${appt.slotId}.`,
    });
    this.recordConfirmationMessage({
      appointmentId: appt.id,
      customerId: appt.customerId,
      phoneMasked: appt.customerPhoneMasked,
      event: 'cancellation_confirmed',
      body: `Aarogya Care Clinic: Cancelled ${appt.id} (${appt.date} ${appt.timeLabel}). Slot released.`,
    });
    if (oldSlot) {
      this.autoMatchWaitlistForSlot(oldSlot, params.callId);
    }
    this.persist();

    return {
      ok: true,
      appointment: appt,
      releasedSlotId: appt.slotId,
      committedRecordId: appt.id,
    };
  }

  // --- Priority Waitlist & Automatic Cancellation Matching ---
  listWaitlist(): WaitlistEntry[] {
    if (!Array.isArray(this.data.waitlist)) this.data.waitlist = [];
    return [...this.data.waitlist];
  }

  joinWaitlist(params: {
    customerId?: string;
    patientName: string;
    phone: string;
    preferredSpecialty: string;
    preferredDoctor?: string;
    urgency?: 'priority' | 'routine';
    reason: string;
    callId?: string;
  }): WaitlistEntry {
    if (!Array.isArray(this.data.waitlist)) this.data.waitlist = [];
    const nowIso = new Date().toISOString();
    const matchedOpen = this.listSlots({ onlyAvailable: true }).find(
      (s) =>
        s.specialty.toLowerCase() === params.preferredSpecialty.toLowerCase() ||
        (params.preferredDoctor && s.doctor.toLowerCase().includes(params.preferredDoctor.toLowerCase()))
    );
    const entry: WaitlistEntry = {
      id: `WL-${crypto.randomInt(310, 999)}`,
      customerId: params.customerId,
      patientName: params.patientName.trim(),
      phoneMasked: params.phone.includes('***') ? params.phone : maskPhone(params.phone),
      preferredSpecialty: params.preferredSpecialty.trim() || 'General Medicine',
      preferredDoctor: params.preferredDoctor?.trim() || undefined,
      urgency: params.urgency === 'priority' ? 'priority' : 'routine',
      reason: params.reason.trim().slice(0, 140) || 'Requested earliest available opening',
      status: 'waiting',
      matchedSlotId: matchedOpen?.id,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.data.waitlist.unshift(entry);
    this.persist();
    return entry;
  }

  autoMatchWaitlistForSlot(slot: SlotRecord, callId?: string): WaitlistEntry | null {
    if (!Array.isArray(this.data.waitlist)) this.data.waitlist = [];
    const candidates = this.data.waitlist
      .filter(
        (w) =>
          w.status === 'waiting' &&
          (w.preferredSpecialty.toLowerCase() === slot.specialty.toLowerCase() ||
            (w.preferredDoctor && slot.doctor.toLowerCase().includes(w.preferredDoctor.toLowerCase())))
      )
      .sort((a, b) => (a.urgency === 'priority' && b.urgency !== 'priority' ? -1 : 1));

    const match = candidates[0];
    if (!match) return null;

    match.status = 'notified';
    match.matchedSlotId = slot.id;
    match.updatedAt = new Date().toISOString();

    this.appendAudit({
      callId,
      eventType: 'WAITLIST_MATCHED',
      actor: match.patientName,
      severity: 'info',
      details: `Auto-matched ${match.id} (${match.patientName}, ${match.urgency}) to freed slot ${slot.id} (${slot.date} ${slot.timeLabel} · ${slot.doctor}).`,
    });
    this.recordConfirmationMessage({
      appointmentId: slot.id,
      customerId: match.customerId ?? match.id,
      phoneMasked: match.phoneMasked,
      event: 'waitlist_slot_opened',
      body: `Aarogya Care Clinic Waitlist Alert: ${slot.id} with ${slot.doctor} (${slot.date} at ${slot.timeLabel}) just opened for ${match.patientName}.`,
    });
    return match;
  }

  runWaitlistAutoMatch(): { matchedCount: number; matchedIds: string[] } {
    const openSlots = this.listSlots({ onlyAvailable: true });
    const matchedIds: string[] = [];
    for (const slot of openSlots) {
      const m = this.autoMatchWaitlistForSlot(slot);
      if (m) matchedIds.push(m.id);
    }
    if (matchedIds.length > 0) {
      this.persist();
    }
    return { matchedCount: matchedIds.length, matchedIds };
  }

  bookWaitlistEntry(waitlistId: string, slotId?: string): { ok: true; entry: WaitlistEntry; appointment?: AppointmentRecord } | { ok: false; error: string } {
    const entry = (this.data.waitlist ?? []).find((w) => w.id === waitlistId);
    if (!entry) return { ok: false, error: 'Waitlist entry not found.' };
    const targetSlotId = slotId ?? entry.matchedSlotId;
    if (!targetSlotId) return { ok: false, error: 'No open matching slot specified.' };

    const customer =
      (entry.customerId && this.data.customers.find((c) => c.id === entry.customerId)) ||
      this.data.customers.find((c) => c.name.toLowerCase() === entry.patientName.toLowerCase());

    if (customer) {
      const booked = this.bookAppointmentAtomic({
        verifiedCustomerId: customer.id,
        slotId: targetSlotId,
        idempotencyKey: `wl-book-${entry.id}-${targetSlotId}`,
        reason: entry.reason,
      });
      if (!booked.ok) return { ok: false, error: booked.error };
      entry.status = 'booked';
      entry.matchedSlotId = targetSlotId;
      entry.updatedAt = new Date().toISOString();
      this.persist();
      return { ok: true, entry, appointment: booked.appointment };
    }

    const slot = this.data.slots.find((s) => s.id === targetSlotId);
    if (!slot || slot.status !== 'available') {
      return { ok: false, error: `Slot ${targetSlotId} is not available.` };
    }
    slot.status = 'booked';
    const nowIso = new Date().toISOString();
    const appt: AppointmentRecord = {
      id: `APT-${crypto.randomInt(3000, 9999)}`,
      customerId: entry.id,
      customerName: entry.patientName,
      customerPhoneMasked: entry.phoneMasked,
      slotId: slot.id,
      startsAt: slot.startsAt,
      date: slot.date,
      timeLabel: slot.timeLabel,
      doctor: slot.doctor,
      specialty: slot.specialty,
      reason: entry.reason,
      status: 'confirmed',
      idempotencyKey: `wl-book-${entry.id}-${slot.id}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.data.appointments.unshift(appt);
    entry.status = 'booked';
    entry.matchedSlotId = slot.id;
    entry.updatedAt = nowIso;
    this.recordConfirmationMessage({
      appointmentId: appt.id,
      customerId: entry.id,
      phoneMasked: entry.phoneMasked,
      event: 'booking_confirmed',
      body: `Aarogya Care Clinic: Confirmed ${appt.id} from Priority Waitlist with ${slot.doctor} on ${slot.date} at ${slot.timeLabel}.`,
    });
    this.persist();
    return { ok: true, entry, appointment: appt };
  }

  // --- Handoffs, Calls, Audits ---
  createHandoff(params: {
    callId: string;
    customerId?: string;
    customerName?: string;
    customerPhoneMasked?: string;
    reason: string;
    summary: string;
    humanAvailable: boolean;
  }): HandoffRecord {
    const nowIso = new Date().toISOString();
    const record: HandoffRecord = {
      id: `HO-${crypto.randomInt(1000, 9999)}`,
      callId: params.callId,
      customerId: params.customerId,
      customerName: params.customerName,
      customerPhoneMasked: params.customerPhoneMasked ?? '***-0000',
      reason: params.reason,
      summary: params.summary,
      status: params.humanAvailable ? 'pending' : 'callback_queued',
      humanAvailable: params.humanAvailable,
      callbackWindow: params.humanAvailable ? undefined : 'Within 15 minutes',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.data.handoffs.unshift(record);
    this.appendAudit({
      callId: params.callId,
      eventType: 'HANDOFF_CREATED',
      actor: params.customerId ?? 'unverified-caller',
      severity: 'info',
      details: `Created handoff ${record.id} (${record.status}): ${params.reason}`,
    });
    this.persist();
    return record;
  }

  listHandoffs(): HandoffRecord[] {
    return [...this.data.handoffs];
  }

  updateHandoffStatus(id: string, status: HandoffRecord['status']): HandoffRecord | null {
    const found = this.data.handoffs.find((h) => h.id === id);
    if (!found) return null;
    found.status = status;
    found.updatedAt = new Date().toISOString();
    this.persist();
    return found;
  }

  saveCallLog(call: CallLogRecord): void {
    const idx = this.data.callLogs.findIndex((c) => c.id === call.id);
    if (idx >= 0) {
      this.data.callLogs[idx] = call;
    } else {
      this.data.callLogs.unshift(call);
    }
    this.persist();
  }

  listCallLogs(): CallLogRecord[] {
    return [...this.data.callLogs];
  }

  listAuditLogs(): AuditLogRecord[] {
    return [...this.data.auditLogs];
  }

  // --- Self-Improvement Proposals (Bonus Section 10) ---
  listImprovementProposals(): ImprovementProposal[] {
    return [...this.data.improvementProposals];
  }

  saveImprovementProposal(proposal: ImprovementProposal): ImprovementProposal {
    const idx = this.data.improvementProposals.findIndex((p) => p.id === proposal.id);
    if (idx >= 0) {
      this.data.improvementProposals[idx] = proposal;
    } else {
      this.data.improvementProposals.unshift(proposal);
    }
    this.persist();
    return proposal;
  }

  approveImprovementProposal(
    proposalId: string,
    approvedBy = 'Clinic Operator'
  ): { ok: true; proposal: ImprovementProposal; deployedDoc: KnowledgeDoc } | { ok: false; error: string } {
    const proposal = this.data.improvementProposals.find((p) => p.id === proposalId);
    if (!proposal) return { ok: false, error: 'Improvement proposal not found.' };
    if (proposal.status === 'approved_deployed') {
      return { ok: false, error: 'Proposal is already deployed.' };
    }
    const deployedDoc = this.upsertKnowledgeDoc(
      proposal.proposedDoc,
      approvedBy,
      `Approved self-improvement proposal ${proposal.id} (${proposal.theme})`
    );
    proposal.status = 'approved_deployed';
    proposal.approvedAt = new Date().toISOString();
    this.persist();
    return { ok: true, proposal, deployedDoc };
  }

  rejectImprovementProposal(proposalId: string): ImprovementProposal | null {
    const proposal = this.data.improvementProposals.find((p) => p.id === proposalId);
    if (!proposal) return null;
    proposal.status = 'rejected';
    this.persist();
    return proposal;
  }
}
