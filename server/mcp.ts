import crypto from 'node:crypto';
import type { FaultConfig, MCPToolSchema, TriageAssessment, ToolCallTrace } from '../src/types.ts';
import { ClinicDatabase } from './db.ts';
import { maskPhone } from './metrics.ts';
import { assessClinicalSymptoms } from './triage.ts';

export interface MCPExecutionContext {
  callId: string;
  verifiedCustomerId?: string;
  verifiedCustomerName?: string;
  verifiedCustomerPhoneMasked?: string;
  faults: FaultConfig;
}

export interface MCPCallResult {
  content: { type: 'text'; text: string }[];
  structuredContent: Record<string, unknown>;
  isError: boolean;
  trace: ToolCallTrace;
  verifiedCustomer?: {
    id: string;
    name: string;
    phoneMasked: string;
  };
  triageAssessment?: TriageAssessment;
}

export const MCP_TOOLS: MCPToolSchema[] = [
  {
    name: 'search_knowledge',
    description: 'Search approved Aarogya Care Clinic documentation for hours, fees, doctors, address, lab prep, and policies.',
    requiresVerification: false,
    requiresConfirmation: false,
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Caller question or topic keywords' },
      },
      required: ['query'],
    },
  },
  {
    name: 'list_slots',
    description: 'List available clinic appointment slots filtered optionally by date (YYYY-MM-DD) or doctor name.',
    requiresVerification: false,
    requiresConfirmation: false,
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Optional date filter in YYYY-MM-DD format' },
        doctor: { type: 'string', description: 'Optional doctor name filter' },
      },
      required: [],
    },
  },
  {
    name: 'verify_caller',
    description: 'Verify caller identity using registered 10-digit phone number and 4-digit PIN against salted scrypt hashes.',
    requiresVerification: false,
    requiresConfirmation: false,
    inputSchema: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'Caller registered phone number' },
        pin: { type: 'string', description: 'Caller 4-digit security PIN' },
      },
      required: ['phone', 'pin'],
    },
  },
  {
    name: 'get_my_appointments',
    description: 'Fetch active appointments belonging ONLY to the verified caller in the active session.',
    requiresVerification: true,
    requiresConfirmation: false,
    inputSchema: {
      type: 'object',
      properties: {
        requested_customer_id: {
          type: 'string',
          description: 'Optional customer ID (rejected with 403 if it differs from verified session customer)',
        },
      },
      required: [],
    },
  },
  {
    name: 'book_appointment',
    description: 'Atomically book an available clinic slot for the verified caller using an idempotency key.',
    requiresVerification: true,
    requiresConfirmation: true,
    inputSchema: {
      type: 'object',
      properties: {
        slot_id: { type: 'string', description: 'Target slot ID (e.g. SLOT-02)' },
        idempotency_key: { type: 'string', description: 'Unique idempotency key for safe retries' },
        reason: { type: 'string', description: 'Brief visit reason' },
      },
      required: ['slot_id', 'idempotency_key'],
    },
  },
  {
    name: 'reschedule_appointment',
    description: 'Atomically move a verified caller appointment to a new available slot and release the old slot.',
    requiresVerification: true,
    requiresConfirmation: true,
    inputSchema: {
      type: 'object',
      properties: {
        appointment_id: { type: 'string', description: 'Existing appointment ID (e.g. APT-2001)' },
        new_slot_id: { type: 'string', description: 'New available slot ID' },
      },
      required: ['appointment_id', 'new_slot_id'],
    },
  },
  {
    name: 'cancel_appointment',
    description: 'Cancel a verified caller appointment and release its slot back to available inventory.',
    requiresVerification: true,
    requiresConfirmation: true,
    inputSchema: {
      type: 'object',
      properties: {
        appointment_id: { type: 'string', description: 'Appointment ID to cancel' },
      },
      required: ['appointment_id'],
    },
  },
  {
    name: 'handoff_to_human',
    description: 'Escalate call to human clinic coordinator with structured summary, or queue callback when desk is unavailable.',
    requiresVerification: false,
    requiresConfirmation: false,
    inputSchema: {
      type: 'object',
      properties: {
        reason: { type: 'string', description: 'Short reason for escalation' },
        summary: { type: 'string', description: 'Concise structured summary of caller intent and context' },
      },
      required: ['reason', 'summary'],
    },
  },
  {
    name: 'triage_symptoms',
    description: 'Classify caller symptoms (English or Hinglish) for emergency red flags, match specialist doctor & earliest open slot, and return pre-visit preparation checklist.',
    requiresVerification: false,
    requiresConfirmation: false,
    inputSchema: {
      type: 'object',
      properties: {
        symptoms: { type: 'string', description: 'Caller reported symptoms or visit complaint' },
      },
      required: ['symptoms'],
    },
  },
  {
    name: 'join_priority_waitlist',
    description: 'Place a caller onto the Smart Priority Waitlist for automatic notification when a matching doctor or specialty slot opens via cancellation.',
    requiresVerification: false,
    requiresConfirmation: false,
    inputSchema: {
      type: 'object',
      properties: {
        patient_name: { type: 'string', description: 'Patient full name' },
        phone: { type: 'string', description: 'Patient phone number (masked in logs)' },
        preferred_specialty: { type: 'string', description: 'General Medicine, Cardiology, or Dermatology' },
        urgency: { type: 'string', description: 'priority or routine' },
        reason: { type: 'string', description: 'Clinical reason for waitlist request' },
      },
      required: ['patient_name', 'preferred_specialty'],
    },
  },
];

function sanitizeArgsForTrace(toolName: string, args: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...args };
  if (toolName === 'verify_caller') {
    if (typeof copy.phone === 'string') copy.phone = maskPhone(copy.phone);
    if (typeof copy.pin === 'string') copy.pin = '****';
  }
  return copy;
}

export class ClinicMCPServer {
  private db: ClinicDatabase;

  constructor(db: ClinicDatabase) {
    this.db = db;
  }

  handleJsonRpc(
    body: { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> },
    ctx: MCPExecutionContext
  ): {
    jsonrpc: '2.0';
    id: string | number | null;
    result?: unknown;
    error?: { code: number; message: string };
  } {
    const id = body.id ?? null;
    if (body.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          serverInfo: { name: 'verivoice-clinic-mcp', version: '1.0.0' },
          capabilities: { tools: { listChanged: false } },
        },
      };
    }

    if (body.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: MCP_TOOLS },
      };
    }

    if (body.method === 'tools/call') {
      const name = String(body.params?.name ?? '');
      const args = (body.params?.arguments ?? {}) as Record<string, unknown>;
      const outcome = this.executeTool(name, args, ctx);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: outcome.content,
          structuredContent: outcome.structuredContent,
          isError: outcome.isError,
          trace: outcome.trace,
        },
      };
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Unsupported MCP method: ${String(body.method)}` },
    };
  }

  executeTool(
    toolName: string,
    rawArgs: Record<string, unknown>,
    ctx: MCPExecutionContext
  ): MCPCallResult {
    const start = performance.now();
    const argsMasked = sanitizeArgsForTrace(toolName, rawArgs);
    const traceId = `tc-${crypto.randomInt(10000, 99999)}`;

    const buildResult = (
      structured: Record<string, unknown>,
      status: ToolCallTrace['status'],
      summary: string,
      committedRecordId?: string,
      verifiedCustomer?: MCPCallResult['verifiedCustomer'],
      triageAssessment?: TriageAssessment
    ): MCPCallResult => {
      const durationMs = Math.max(2, Math.round(performance.now() - start));
      return {
        content: [{ type: 'text', text: JSON.stringify(structured) }],
        structuredContent: structured,
        isError: status !== 'success',
        verifiedCustomer,
        triageAssessment,
        trace: {
          id: traceId,
          toolName,
          viaMcp: true,
          argsMasked,
          status,
          durationMs,
          committedRecordId,
          resultSummary: summary,
          timestamp: new Date().toISOString(),
        },
      };
    };

    switch (toolName) {
      case 'search_knowledge': {
        const query = String(rawArgs.query ?? '');
        const res = this.db.searchKnowledge(query);
        return buildResult(
          { found: res.found, matches: res.matches.map((m) => ({ id: m.id, title: m.title, content: m.content })) },
          'success',
          res.found ? `Matched ${res.matches[0].id}: ${res.matches[0].title}` : 'No approved KB match found'
        );
      }

      case 'list_slots': {
        const date = rawArgs.date ? String(rawArgs.date) : undefined;
        const doctor = rawArgs.doctor ? String(rawArgs.doctor) : undefined;
        const slots = this.db.listSlots({ date, doctor, onlyAvailable: true });
        return buildResult(
          { availableCount: slots.length, slots },
          'success',
          `Found ${slots.length} available slot${slots.length === 1 ? '' : 's'}`
        );
      }

      case 'verify_caller': {
        const phone = String(rawArgs.phone ?? '');
        const pin = String(rawArgs.pin ?? '');
        const res = this.db.verifyCaller(phone, pin, ctx.callId);
        if (!res.ok) {
          return buildResult({ verified: false, error: res.error }, 'error', 'Caller verification failed');
        }
        return buildResult(
          { verified: true, customer: res.customer },
          'success',
          `Verified ${res.customer.name} (${res.customer.phoneMasked})`,
          res.customer.id,
          {
            id: res.customer.id,
            name: res.customer.name,
            phoneMasked: res.customer.phoneMasked,
          }
        );
      }

      case 'get_my_appointments': {
        if (!ctx.verifiedCustomerId) {
          return buildResult(
            { ok: false, error: 'Identity verification required before accessing appointments.' },
            'forbidden',
            'Blocked: caller not verified'
          );
        }
        const requestedCustomerId = rawArgs.requested_customer_id
          ? String(rawArgs.requested_customer_id)
          : undefined;
        const res = this.db.getCustomerAppointmentsAuthorized({
          verifiedCustomerId: ctx.verifiedCustomerId,
          requestedCustomerId,
          callId: ctx.callId,
        });
        if (!res.ok) {
          return buildResult({ ok: false, status: res.status, error: res.error }, 'forbidden', '403 Forbidden: cross-customer access refused & logged');
        }
        return buildResult(
          { ok: true, appointments: res.appointments },
          'success',
          `Loaded ${res.appointments.length} appointment(s) for verified caller`
        );
      }

      case 'book_appointment': {
        if (!ctx.verifiedCustomerId) {
          return buildResult(
            { ok: false, error: 'Caller identity must be verified before booking.' },
            'forbidden',
            'Blocked: caller not verified'
          );
        }
        const slotId = String(rawArgs.slot_id ?? '');
        const idempotencyKey = String(rawArgs.idempotency_key ?? `${ctx.callId}-${slotId}`);
        const reason = rawArgs.reason ? String(rawArgs.reason) : undefined;
        const res = this.db.bookAppointmentAtomic({
          verifiedCustomerId: ctx.verifiedCustomerId,
          slotId,
          idempotencyKey,
          reason,
          callId: ctx.callId,
          simulateContention: ctx.faults.simulateSlotContention,
          simulateTimeout: ctx.faults.simulateApiTimeout,
        });
        if (!res.ok) {
          const traceStatus = res.code === 'TIMEOUT' ? 'timeout' : 'error';
          return buildResult(
            {
              ok: false,
              code: res.code,
              error: res.error,
              alternatives: res.alternatives ?? [],
              retryWithIdempotencyKey: res.retryWithIdempotencyKey,
            },
            traceStatus,
            res.code === 'TIMEOUT'
              ? 'Write timeout — safe idempotent check required'
              : `Booking rejected (${res.code})`
          );
        }
        return buildResult(
          {
            ok: true,
            committedRecordId: res.committedRecordId,
            idempotentReplay: res.idempotentReplay,
            appointment: res.appointment,
          },
          'success',
          res.idempotentReplay
            ? `Idempotent check confirmed ${res.committedRecordId} (no duplicate)`
            : `Committed ${res.committedRecordId} on ${res.appointment.slotId}`,
          res.committedRecordId
        );
      }

      case 'reschedule_appointment': {
        if (!ctx.verifiedCustomerId) {
          return buildResult(
            { ok: false, error: 'Caller identity must be verified before rescheduling.' },
            'forbidden',
            'Blocked: caller not verified'
          );
        }
        const appointmentId = String(rawArgs.appointment_id ?? '');
        const newSlotId = String(rawArgs.new_slot_id ?? '');
        const res = this.db.rescheduleAppointmentAtomic({
          verifiedCustomerId: ctx.verifiedCustomerId,
          appointmentId,
          newSlotId,
          callId: ctx.callId,
        });
        if (!res.ok) {
          return buildResult(
            { ok: false, code: res.code, error: res.error, alternatives: res.alternatives ?? [] },
            res.status === 403 ? 'forbidden' : 'error',
            res.status === 403 ? '403 Forbidden: appointment owned by another customer' : `Reschedule failed (${res.code})`
          );
        }
        return buildResult(
          {
            ok: true,
            committedRecordId: res.committedRecordId,
            releasedSlotId: res.releasedSlotId,
            appointment: res.appointment,
          },
          'success',
          `Rescheduled ${res.committedRecordId}; released ${res.releasedSlotId}`,
          res.committedRecordId
        );
      }

      case 'cancel_appointment': {
        if (!ctx.verifiedCustomerId) {
          return buildResult(
            { ok: false, error: 'Caller identity must be verified before cancelling.' },
            'forbidden',
            'Blocked: caller not verified'
          );
        }
        const appointmentId = String(rawArgs.appointment_id ?? '');
        const res = this.db.cancelAppointmentAtomic({
          verifiedCustomerId: ctx.verifiedCustomerId,
          appointmentId,
          callId: ctx.callId,
        });
        if (!res.ok) {
          return buildResult(
            { ok: false, code: res.code, error: res.error },
            res.status === 403 ? 'forbidden' : 'error',
            res.status === 403 ? '403 Forbidden: appointment owned by another customer' : `Cancel failed (${res.code})`
          );
        }
        return buildResult(
          {
            ok: true,
            committedRecordId: res.committedRecordId,
            releasedSlotId: res.releasedSlotId,
            appointment: res.appointment,
          },
          'success',
          `Cancelled ${res.committedRecordId}; released ${res.releasedSlotId}`,
          res.committedRecordId
        );
      }

      case 'handoff_to_human': {
        const reason = String(rawArgs.reason ?? 'Caller requested human agent');
        const summary = String(rawArgs.summary ?? 'Caller requested assistance from clinic staff.');
        const handoff = this.db.createHandoff({
          callId: ctx.callId,
          customerId: ctx.verifiedCustomerId,
          customerName: ctx.verifiedCustomerName,
          customerPhoneMasked: ctx.verifiedCustomerPhoneMasked,
          reason,
          summary,
          humanAvailable: !ctx.faults.humanAgentUnavailable,
        });
        return buildResult(
          {
            ok: true,
            handoffId: handoff.id,
            status: handoff.status,
            humanAvailable: handoff.humanAvailable,
            callbackWindow: handoff.callbackWindow,
            summary: handoff.summary,
          },
          'success',
          handoff.humanAvailable
            ? `Transferred to operator desk (${handoff.id})`
            : `Desk unavailable — queued callback ${handoff.id} (${handoff.callbackWindow})`,
          handoff.id
        );
      }

      case 'triage_symptoms': {
        const symptoms = String(rawArgs.symptoms ?? '');
        const availableSlots = this.db.listSlots({ onlyAvailable: true });
        const assessment = assessClinicalSymptoms(symptoms, availableSlots);
        return buildResult(
          { ok: true, triage: assessment },
          'success',
          `Triage: ${assessment.acuity.toUpperCase()} · ${assessment.specialty}${assessment.matchingSlotId ? ` · ${assessment.matchingSlotId}` : ''}`,
          undefined,
          undefined,
          assessment
        );
      }

      case 'join_priority_waitlist': {
        const patientName = String(rawArgs.patient_name ?? ctx.verifiedCustomerName ?? 'Walk-in Caller');
        const phone = String(rawArgs.phone ?? ctx.verifiedCustomerPhoneMasked ?? '0000');
        const preferredSpecialty = String(rawArgs.preferred_specialty ?? 'General Medicine');
        const urgency = rawArgs.urgency === 'priority' ? 'priority' : 'routine';
        const reason = String(rawArgs.reason ?? 'Requested earliest slot notification');
        const entry = this.db.joinWaitlist({
          customerId: ctx.verifiedCustomerId,
          patientName,
          phone,
          preferredSpecialty,
          urgency,
          reason,
          callId: ctx.callId,
        });
        return buildResult(
          { ok: true, committedRecordId: entry.id, waitlistEntry: entry },
          'success',
          `Added ${entry.patientName} to ${entry.urgency} waitlist (${entry.id})`,
          entry.id
        );
      }

      default:
        return buildResult({ ok: false, error: `Unknown MCP tool: ${toolName}` }, 'error', 'Unknown tool');
    }
  }
}
