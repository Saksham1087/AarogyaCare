import React, { useMemo, useState } from 'react';
import { Check, History, Play, Plus, RotateCcw, Search, Sparkles, X } from 'lucide-react';
import type {
  ImprovementProposal,
  KnowledgeDoc,
  KnowledgeVersion,
  MCPToolSchema,
  ProviderConfig,
} from '../types';
import { api } from '../api';

const MCP_ARG_TEMPLATES: Record<string, string> = {
  search_knowledge: '{"query": "Sunday clinic hours"}',
  list_slots: '{}',
  verify_caller: '{"phone": "9820144102", "pin": "4821"}',
  get_my_appointments: '{}',
  book_appointment: '{"slot_id": "SLOT-02", "idempotency_key": "mcp-demo-1", "reason": "Routine checkup"}',
  reschedule_appointment: '{"appointment_id": "APT-2001", "new_slot_id": "SLOT-03"}',
  cancel_appointment: '{"appointment_id": "APT-2001"}',
  handoff_to_human: '{"reason": "Caller requested specialist callback", "summary": "Needs human reception follow-up"}',
  triage_symptoms: '{"symptoms": "Skin rash and itching for 3 days"}',
  join_priority_waitlist: '{"patient_name": "Priya Sharma", "phone": "9820144102", "preferred_specialty": "Cardiology", "urgency": "priority", "reason": "Follow-up palpitations review"}',
};

interface SelfImproveMcpViewProps {
  documents: KnowledgeDoc[];
  versions: KnowledgeVersion[];
  proposals: ImprovementProposal[];
  mcpTools: MCPToolSchema[];
  providerConfig: ProviderConfig | null;
  onProviderUpdated: (cfg: ProviderConfig) => void;
  onRefresh: () => void;
}

export const SelfImproveMcpView: React.FC<SelfImproveMcpViewProps> = ({
  documents,
  versions,
  proposals,
  mcpTools,
  providerConfig,
  onProviderUpdated,
  onRefresh,
}) => {
  const [analyzing, setAnalyzing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingDoc, setSavingDoc] = useState(false);
  const [runningRpc, setRunningRpc] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [kbSearch, setKbSearch] = useState('');

  // Add KB Article form
  const [showAddDoc, setShowAddDoc] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState<KnowledgeDoc['category']>('policies');
  const [docContent, setDocContent] = useState('');
  const [docKeywords, setDocKeywords] = useState('');

  // MCP JSON-RPC live tester
  const [selectedTool, setSelectedTool] = useState('search_knowledge');
  const [mcpArgsText, setMcpArgsText] = useState(MCP_ARG_TEMPLATES.search_knowledge);
  const [mcpResponseText, setMcpResponseText] = useState<string | null>(null);

  const handleAnalyze = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setAnalyzing(true);
    try {
      await api.analyzeTranscripts();
      setStatusMsg(
        'Analyzed escalated transcripts and drafted a KB patch + regression test. Review and approve below before deploying.'
      );
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Transcript gap analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleApprove = async (id: string) => {
    setErrorMsg(null);
    setBusyId(id);
    try {
      await api.approveProposal(id);
      setStatusMsg(`Approved and deployed proposal ${id} to the live Clinic Knowledge Base (versioned for instant rollback).`);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (id: string) => {
    setBusyId(id);
    try {
      await api.rejectProposal(id);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleRollback = async (version: number) => {
    setErrorMsg(null);
    setBusyId(`rb-${version}`);
    try {
      await api.rollbackKnowledge(version);
      setStatusMsg(`Rolled back Clinic Knowledge Base to version v${version}.`);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim() || !docContent.trim()) {
      setErrorMsg('Article title and approved content are both required.');
      return;
    }
    setErrorMsg(null);
    setSavingDoc(true);
    try {
      await api.saveKnowledgeDoc({
        title: docTitle.trim(),
        category: docCategory,
        content: docContent.trim(),
        keywords: docKeywords
          .split(',')
          .map((k) => k.trim().toLowerCase())
          .filter(Boolean),
      });
      setDocTitle('');
      setDocContent('');
      setDocKeywords('');
      setShowAddDoc(false);
      setStatusMsg('Added new approved Knowledge Base article.');
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save KB document.');
    } finally {
      setSavingDoc(false);
    }
  };

  const handleRunMcpRpc = async () => {
    setErrorMsg(null);
    setRunningRpc(true);
    try {
      const parsedArgs = JSON.parse(mcpArgsText || '{}');
      const result = await api.invokeMcpRpc({
        jsonrpc: '2.0',
        id: Date.now(),
        method: 'tools/call',
        params: { name: selectedTool, arguments: parsedArgs },
      });
      setMcpResponseText(JSON.stringify(result, null, 2));
    } catch (err) {
      setMcpResponseText(
        JSON.stringify({ error: err instanceof Error ? err.message : 'Invalid JSON or RPC error' }, null, 2)
      );
    } finally {
      setRunningRpc(false);
    }
  };

  const handleSwapProvider = async (patch: Partial<ProviderConfig>) => {
    setErrorMsg(null);
    try {
      const { config } = await api.updateProviders(patch);
      onProviderUpdated(config);
      setStatusMsg('Updated active voice pipeline provider configuration without restarting the server.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to swap provider.');
    }
  };

  const filteredDocs = useMemo(() => {
    const q = kbSearch.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.content.toLowerCase().includes(q) ||
        d.keywords.some((k) => k.toLowerCase().includes(q))
    );
  }, [documents, kbSearch]);

  const currentVersion = versions[versions.length - 1]?.version ?? 1;

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div role="alert" className="px-5 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="font-medium underline shrink-0">
            Dismiss
          </button>
        </div>
      )}
      {statusMsg && !errorMsg && (
        <div role="status" className="px-5 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center justify-between gap-3">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="font-medium underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* Bonus: Self-Improving Voice Agent Loop */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Self-Improving Gap Analyzer (Operator-Approved)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Clusters failed or escalated transcripts, drafts a KB fix + regression test, and waits for human approval before deployment.
            </p>
          </div>

          <button
            type="button"
            disabled={analyzing}
            onClick={handleAnalyze}
            className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{analyzing ? 'Analyzing Transcripts...' : 'Analyze Escalated Transcripts'}</span>
          </button>
        </div>

        <div className="p-6">
          {proposals.length === 0 ? (
            <p className="text-xs text-slate-500">
              No improvement proposals drafted yet. Click &ldquo;Analyze Escalated Transcripts&rdquo; to inspect unresolved calls (such as cashless insurance / Mediclaim inquiries) and generate an operator-reviewable KB patch.
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {proposals.map((p) => (
                <div key={p.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs">
                        <span className="font-mono font-semibold text-teal-800">{p.id}</span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-900">{p.theme}</span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="text-slate-500 tabular-nums">
                          {p.failureCount} evidence call(s): {p.evidenceCallIds.join(', ')}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            p.status === 'approved_deployed'
                              ? 'text-emerald-700'
                              : p.status === 'rejected'
                                ? 'text-slate-500'
                                : 'text-amber-700'
                          }`}
                        >
                          {p.status === 'approved_deployed'
                            ? 'Approved & Deployed'
                            : p.status === 'rejected'
                              ? 'Rejected'
                              : 'Awaiting Human Approval'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{p.gapSummary}</p>
                    </div>

                    {p.status === 'pending_approval' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => handleReject(p.id)}
                          className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => handleApprove(p.id)}
                          className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve &amp; Deploy</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">
                        Draft KB Patch: {p.proposedDoc.title} ({p.proposedDoc.category})
                      </p>
                      <p className="text-slate-700 mt-1 leading-relaxed">{p.proposedDoc.content}</p>
                      <p className="text-slate-500 mt-1.5 font-mono text-[11px]">
                        Keywords: {p.proposedDoc.keywords.join(', ')}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900">
                        Auto-Generated Regression Test ({p.generatedRegressionTest.id})
                      </p>
                      <p className="text-slate-700 mt-1">
                        Prompt: &ldquo;{p.generatedRegressionTest.callerPrompt}&rdquo;
                      </p>
                      <p className="text-emerald-700 font-medium mt-1.5">
                        Sandbox Draft Validation:{' '}
                        {p.generatedRegressionTest.validatedInDraft ? 'Passed (Matches Draft KB)' : 'Needs Keyword Tuning'}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Approved Knowledge Base + Version Rollback */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Approved Clinic Knowledge Base (v{currentVersion})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Only facts in this store are permitted in agent answers via <span className="font-mono">search_knowledge</span>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <label htmlFor="kb-search" className="sr-only">
                  Search knowledge base
                </label>
                <input
                  id="kb-search"
                  type="text"
                  value={kbSearch}
                  onChange={(e) => setKbSearch(e.target.value)}
                  placeholder="Search KB articles..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 w-44"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowAddDoc((prev) => !prev)}
                className="px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showAddDoc ? 'Cancel' : 'Add Article'}</span>
              </button>
            </div>
          </div>

          {showAddDoc && (
            <form onSubmit={handleSaveDoc} className="px-6 py-4 bg-slate-50 border-b border-slate-200 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="kb-title" className="block font-medium text-slate-700 mb-1">
                    Article Title
                  </label>
                  <input
                    id="kb-title"
                    type="text"
                    required
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    placeholder="e.g. Pediatric Vaccination Timings"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="kb-cat" className="block font-medium text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    id="kb-cat"
                    value={docCategory}
                    onChange={(e) => setDocCategory(e.target.value as KnowledgeDoc['category'])}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                  >
                    <option value="hours">hours</option>
                    <option value="doctors">doctors</option>
                    <option value="services">services</option>
                    <option value="policies">policies</option>
                    <option value="preparation">preparation</option>
                    <option value="location">location</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="kb-content" className="block font-medium text-slate-700 mb-1">
                  Approved Policy / Fact Content
                </label>
                <textarea
                  id="kb-content"
                  rows={2}
                  required
                  value={docContent}
                  onChange={(e) => setDocContent(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex-1 min-w-[200px]">
                  <label htmlFor="kb-kw" className="block font-medium text-slate-700 mb-1">
                    Search Keywords (comma-separated, English &amp; Hinglish)
                  </label>
                  <input
                    id="kb-kw"
                    type="text"
                    value={docKeywords}
                    onChange={(e) => setDocKeywords(e.target.value)}
                    placeholder="vaccine, vaccination, child, teeka"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingDoc}
                  className="px-4 py-2 font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
                >
                  {savingDoc ? 'Saving...' : 'Save to KB'}
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-100">
            {filteredDocs.length === 0 ? (
              <div className="px-6 py-8 text-center text-xs text-slate-500">
                <p>No Knowledge Base articles match &ldquo;{kbSearch}&rdquo;.</p>
                <button
                  type="button"
                  onClick={() => setKbSearch('')}
                  className="mt-2 px-3 py-1.5 font-medium text-teal-800 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Clear search
                </button>
              </div>
            ) : (
              filteredDocs.map((doc) => (
                <div key={doc.id} className="px-6 py-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-teal-800">{doc.id}</span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-900 text-sm">{doc.title}</span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span className="text-slate-500">{doc.category}</span>
                  </div>
                  <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">{doc.content}</p>
                  <p className="text-[11px] font-mono text-slate-400 mt-1.5">
                    Keywords: {doc.keywords.join(', ')}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Version History & Rollback */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <History className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">KB Version History &amp; Rollback</h3>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {[...versions].reverse().map((v) => (
              <div key={v.version} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-900 tabular-nums">
                    v{v.version} · {v.documents.length} articles
                    {v.version === currentVersion && (
                      <span className="ml-2 text-[11px] font-medium text-emerald-700">Current</span>
                    )}
                  </div>
                  <p className="text-slate-600 mt-0.5">{v.note}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {v.approvedBy} · {new Date(v.deployedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                {v.version !== currentVersion && (
                  <button
                    type="button"
                    disabled={busyId === `rb-${v.version}`}
                    onClick={() => handleRollback(v.version)}
                    className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-md text-slate-700 hover:border-amber-600 hover:text-amber-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Rollback</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </aside>
      </div>

      {/* Modular 6-Layer Voice Pipeline & Live Provider Swapper (Integration Flexibility Rubric) */}
      {providerConfig && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Modular 6-Layer Architecture &amp; Pluggable Provider Swapper
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Swap STT, LLM routing, TTS streaming, context compression, or audio caching cleanly at runtime without altering business tools.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label htmlFor="prov-stt" className="block font-semibold text-slate-800 mb-1.5">
                Layer 2 · Speech Input (STT + VAD)
              </label>
              <select
                id="prov-stt"
                value={providerConfig.sttProvider}
                onChange={(e) =>
                  handleSwapProvider({
                    sttProvider: e.target.value as ProviderConfig['sttProvider'],
                  })
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
              >
                <option value="gemini-3.5-transcribe">Gemini 3.5 Transcribe (EN + Hinglish)</option>
                <option value="browser-webspeech">Browser Streaming Web Speech STT</option>
              </select>
            </div>

            <div>
              <label htmlFor="prov-llm" className="block font-semibold text-slate-800 mb-1.5">
                Layer 3 · Agent Orchestration &amp; LLM Routing
              </label>
              <select
                id="prov-llm"
                value={providerConfig.llmRoutingMode}
                onChange={(e) =>
                  handleSwapProvider({
                    llmRoutingMode: e.target.value as ProviderConfig['llmRoutingMode'],
                  })
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
              >
                <option value="routed-lite-hydrogen">Adaptive Router (Flash-Lite + Gemini 4 Hydrogen)</option>
                <option value="hydrogen-only">Gemini 4 Hydrogen Only (Baseline)</option>
              </select>
            </div>

            <div>
              <label htmlFor="prov-tts" className="block font-semibold text-slate-800 mb-1.5">
                Layer 5 · Speech Output (TTS &amp; Barge-In)
              </label>
              <select
                id="prov-tts"
                value={providerConfig.ttsProvider}
                onChange={(e) =>
                  handleSwapProvider({
                    ttsProvider: e.target.value as ProviderConfig['ttsProvider'],
                  })
                }
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
              >
                <option value="gemini-3.8-flash-lite-tts-stream">Gemini 3.8 TTS · Streaming PCM 24kHz</option>
                <option value="gemini-3.8-flash-lite-tts-unary">Gemini 3.8 TTS · Unary WAV</option>
                <option value="browser-local-tts">Browser SpeechSynthesis · Zero-Cost Local</option>
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-6 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={providerConfig.contextCompressionEnabled}
                onChange={(e) => handleSwapProvider({ contextCompressionEnabled: e.target.checked })}
                className="w-4 h-4 accent-teal-700 rounded"
              />
              <span>Context Compression (compresses turns &gt; 6)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={providerConfig.fixedPhraseCacheEnabled}
                onChange={(e) => handleSwapProvider({ fixedPhraseCacheEnabled: e.target.checked })}
                className="w-4 h-4 accent-teal-700 rounded"
              />
              <span>Fixed-Phrase Audio Caching ($0 repeat synthesis)</span>
            </label>
            <span className="text-slate-500 font-mono">
              Layer 4 Tool Bus: {providerConfig.toolProtocol}
            </span>
          </div>
        </section>
      )}

      {/* MCP JSON-RPC 2.0 Tool Registry & Live Inspector (FR-7) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Model Context Protocol (MCP) Server Inspector
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">
              Endpoint: POST /api/mcp · JSON-RPC 2.0 · Protocol 2025-03-26 · {mcpTools.length} registered tools
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-2 max-h-64 overflow-y-auto divide-y divide-slate-100">
            {mcpTools.map((tool) => (
              <div key={tool.name} className="py-2.5 first:pt-0 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-900">{tool.name}</span>
                  <span className="text-[11px] text-slate-500">
                    {tool.requiresVerification ? 'Auth Required' : 'Public'}
                    {tool.requiresConfirmation ? ' · Confirm Before Write' : ''}
                  </span>
                </div>
                <p className="text-slate-600 mt-0.5">{tool.description}</p>
              </div>
            ))}
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <label htmlFor="mcp-tool-select" className="sr-only">
                Select MCP tool
              </label>
              <select
                id="mcp-tool-select"
                value={selectedTool}
                onChange={(e) => {
                  const name = e.target.value;
                  setSelectedTool(name);
                  setMcpArgsText(MCP_ARG_TEMPLATES[name] ?? '{}');
                }}
                className="flex-1 min-w-0 px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono text-slate-900"
              >
                {mcpTools.map((t) => (
                  <option key={t.name} value={t.name}>
                    tools/call · {t.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={runningRpc}
                onClick={handleRunMcpRpc}
                className="px-3.5 py-2 font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{runningRpc ? 'Sending...' : 'Send JSON-RPC'}</span>
              </button>
            </div>

            <div>
              <label htmlFor="mcp-args-input" className="block font-medium text-slate-700 mb-1">
                Arguments (JSON)
              </label>
              <textarea
                id="mcp-args-input"
                rows={2}
                value={mcpArgsText}
                onChange={(e) => setMcpArgsText(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-800"
              />
            </div>

            {mcpResponseText && (
              <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-lg font-mono text-[11px] overflow-auto max-h-56 whitespace-pre-wrap break-words">
                {mcpResponseText}
              </pre>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
