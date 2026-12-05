import crypto from 'node:crypto';
import { Type } from '@google/genai';
import type { ImprovementProposal } from '../src/types.ts';
import { ClinicDatabase } from './db.ts';
import { ai } from './voiceAgent.ts';

export async function analyzeTranscriptsAndDraftImprovements(
  db: ClinicDatabase
): Promise<ImprovementProposal[]> {
  const calls = db.listCallLogs();
  const escalatedCalls = calls.filter(
    (c) => c.outcome === 'escalated' || c.outcome === 'callback_scheduled' || c.outcome === 'failed'
  );

  if (escalatedCalls.length === 0) {
    return [];
  }

  // Group evidence excerpts from escalated calls
  const evidencePayload = escalatedCalls.slice(0, 12).map((c) => ({
    callId: c.id,
    outcome: c.outcome,
    summary: c.summary ?? '',
    callerMessages: c.turns.filter((t) => t.role === 'caller').map((t) => t.text),
  }));

  let drafted: {
    theme: string;
    gapSummary: string;
    docTitle: string;
    docCategory: 'hours' | 'doctors' | 'services' | 'policies' | 'preparation' | 'location';
    docContent: string;
    docKeywords: string[];
    regressionPrompt: string;
    expectedKeywords: string[];
  } | null = null;

  if (process.env.GEMINI_API_KEY) {
    const promptText = [
      `You are an AI Voice Operations Reliability Analyst for Aarogya Care Clinic.`,
      `Review these escalated / unresolved call transcripts and identify the highest-frequency missing knowledge topic.`,
      `Draft ONE concise, medically safe, accurate clinic policy draft (to be reviewed by a human operator before publishing) and ONE regression test prompt.`,
      `Transcripts JSON:\n${JSON.stringify(evidencePayload, null, 2)}`,
    ].join('\n\n');

    const jsonConfig = {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          theme: { type: Type.STRING, description: 'Short cluster title (e.g. Health Insurance & Mediclaim Policy)' },
          gapSummary: { type: Type.STRING, description: '1-2 sentence explanation of why calls escalated' },
          docTitle: { type: Type.STRING, description: 'KB article title' },
          docCategory: {
            type: Type.STRING,
            description: 'One of: hours, doctors, services, policies, preparation, location',
          },
          docContent: {
            type: Type.STRING,
            description: 'Clear 2-3 sentence clinic policy draft for operator review',
          },
          docKeywords: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '6-10 lowercase search keywords (English and Hinglish)',
          },
          regressionPrompt: { type: Type.STRING, description: 'Simulated caller prompt to verify the fix' },
          expectedKeywords: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Keywords expected to match in KB search after deploying',
          },
        },
        required: [
          'theme',
          'gapSummary',
          'docTitle',
          'docCategory',
          'docContent',
          'docKeywords',
          'regressionPrompt',
          'expectedKeywords',
        ],
      },
    };

    let response;
    try {
      response = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: promptText,
          config: jsonConfig,
        }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 7500)),
      ]);
    } catch {
      response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: promptText,
        config: jsonConfig,
      });
    }

    if (response.text) {
      drafted = JSON.parse(response.text.trim());
    }
  }

  if (!drafted) {
    throw new Error(
      'Unable to analyze transcripts because GEMINI_API_KEY is missing or Gemini returned an empty response.'
    );
  }

  const validCategories = new Set(['hours', 'doctors', 'services', 'policies', 'preparation', 'location']);
  const category = validCategories.has(drafted.docCategory) ? drafted.docCategory : 'policies';

  // Sandbox validation: test whether the drafted doc matches the regression prompt before operator approval
  const draftKeywords = drafted.docKeywords.map((k) => k.toLowerCase());
  const promptTokens = drafted.regressionPrompt.toLowerCase().split(/\W+/);
  const validatedInDraft = promptTokens.some(
    (tok) => tok.length >= 3 && (draftKeywords.includes(tok) || drafted.docContent.toLowerCase().includes(tok))
  );

  const proposal: ImprovementProposal = {
    id: `IMP-${crypto.randomInt(100, 999)}`,
    createdAt: new Date().toISOString(),
    theme: drafted.theme,
    evidenceCallIds: escalatedCalls.map((c) => c.id),
    failureCount: escalatedCalls.length,
    gapSummary: drafted.gapSummary,
    proposedActionType: 'kb_addition',
    proposedDoc: {
      title: drafted.docTitle,
      category,
      content: drafted.docContent,
      keywords: draftKeywords,
    },
    generatedRegressionTest: {
      id: `REG-${crypto.randomInt(100, 999)}`,
      callerPrompt: drafted.regressionPrompt,
      expectedKeywords: drafted.expectedKeywords,
      validatedInDraft,
    },
    status: 'pending_approval',
  };

  db.saveImprovementProposal(proposal);
  return db.listImprovementProposals();
}
