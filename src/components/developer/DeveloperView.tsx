import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Play,
  Search,
  Shield,
  XCircle,
} from 'lucide-react';
import type {
  AuditLogRecord,
  FaultConfig,
  MCPToolSchema,
  ProviderConfig,
  TestScenarioResult,
} from '../../types';
import { api } from '../../api';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  SegmentedControl,
  Select,
  Switch,
  Table,
  type TableColumn,
} from '../ui';

const MCP_ARG_TEMPLATES: Record<string, string> = {
  search_knowledge: '{"query": "Sunday clinic hours"}',
  list_slots: '{}',
  verify_caller: '{"phone": "9820144102", "pin": "4821"}',
  get_my_appointments: '{}',
  book_appointment:
    '{"slot_id": "SLOT-02", "idempotency_key": "mcp-demo-1", "reason": "Routine checkup"}',
  reschedule_appointment: '{"appointment_id": "APT-2001", "new_slot_id": "SLOT-03"}',
  cancel_appointment: '{"appointment_id": "APT-2001"}',
  handoff_to_human:
    '{"reason": "Caller requested specialist callback", "summary": "Needs human reception follow-up"}',
  triage_symptoms: '{"symptoms": "Skin rash and itching for 3 days"}',
  join_priority_waitlist:
    '{"patient_name": "Priya Sharma", "phone": "9820144102", "preferred_specialty": "Cardiology", "urgency": "priority", "reason": "Follow-up palpitations review"}',
};

interface DeveloperViewProps {
  catalog: { id: string; name: string; category: string; expectedOutcome: string }[];
  results: Record<string, TestScenarioResult>;
  onResultsUpdated: (list: TestScenarioResult[]) => void;
  providerConfig: ProviderConfig | null;
  onProviderUpdated: (cfg: ProviderConfig) => void;
  mcpTools: MCPToolSchema[];
  faults: FaultConfig;
  onUpdateFaults: (next: FaultConfig) => void;
  auditLogs: AuditLogRecord[];
}

type DeveloperTab = 'tests' | 'providers' | 'mcp' | 'faults' | 'audit';

export const DeveloperView: React.FC<DeveloperViewProps> = ({
  catalog,
  results,
  onResultsUpdated,
  providerConfig,
  onProviderUpdated,
  mcpTools,
  faults,
  onUpdateFaults,
  auditLogs,
}) => {
  const [activeTab, setActiveTab] = useState<DeveloperTab>('tests');
  const [runningId, setRunningId] = useState<string | null>(null);
  const [expandedTestId, setExpandedTestId] = useState<string | null>('T03');

  const [selectedTool, setSelectedTool] = useState('search_knowledge');
  const [mcpArgsText, setMcpArgsText] = useState(MCP_ARG_TEMPLATES.search_knowledge);
  const [mcpResponseText, setMcpResponseText] = useState<string | null>(null);
  const [runningRpc, setRunningRpc] = useState(false);

  const [auditSearch, setAuditSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'info' | 'warning' | 'critical'>(
    'all'
  );

  const [banner, setBanner] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const activeFaults = [
    faults.simulateSlotContention && 'Slot contention (T04)',
    faults.simulateApiTimeout && 'Booking timeout (T09)',
    faults.humanAgentUnavailable && 'Human desk unavailable (T08)',
  ].filter(Boolean) as string[];

  const handleRunAllTests = async () => {
    setBanner(null);
    setRunningId('ALL');
    try {
      const { results: runList } = await api.runTests();
      onResultsUpdated(runList);
      if (runList[0]) setExpandedTestId(runList[0].id);
      const passed = runList.filter((r) => r.passed).length;
      setBanner({
        type: 'info',
        text: `Completed ${runList.length} scenario tests: ${passed}/${runList.length} passed.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to run automated test suite.',
      });
    } finally {
      setRunningId(null);
    }
  };

  const handleRunSingleTest = async (id: string) => {
    setBanner(null);
    setRunningId(id);
    try {
      const { results: runList } = await api.runTests(id);
      onResultsUpdated(runList);
      setExpandedTestId(id);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : `Failed to run scenario ${id}.`,
      });
    } finally {
      setRunningId(null);
    }
  };

  const handleSwapProvider = async (patch: Partial<ProviderConfig>) => {
    setBanner(null);
    try {
      const { config } = await api.updateProviders(patch);
      onProviderUpdated(config);
      setBanner({
        type: 'info',
        text: 'Updated runtime pipeline provider settings.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update provider settings.',
      });
    }
  };

  const handleRunMcpRpc = async () => {
    setBanner(null);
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
        JSON.stringify(
          { error: err instanceof Error ? err.message : 'Invalid JSON arguments or RPC failure' },
          null,
          2
        )
      );
    } finally {
      setRunningRpc(false);
    }
  };

  const filteredAudits = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (severityFilter !== 'all' && log.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        log.eventType.toLowerCase().includes(q) ||
        log.actor.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, severityFilter, auditSearch]);

  const resultList = Object.values(results);
  const passedCount = resultList.filter((r) => r.passed).length;

  const auditColumns: TableColumn<AuditLogRecord>[] = [
    {
      key: 'time',
      header: 'Time',
      numeric: true,
      renderCell: (log) => (
        <span className="font-mono text-sm text-slate tabular-nums">
          {new Date(log.timestamp).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}
        </span>
      ),
    },
    {
      key: 'event',
      header: 'Event',
      renderCell: (log) => (
        <span className="font-mono text-sm font-semibold text-ink">{log.eventType}</span>
      ),
    },
    {
      key: 'severity',
      header: 'Severity',
      renderCell: (log) => (
        <Badge
          tone={
            log.severity === 'critical'
              ? 'alert'
              : log.severity === 'warning'
                ? 'attention'
                : 'neutral'
          }
        >
          {log.severity}
        </Badge>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      renderCell: (log) => <span className="font-mono text-sm text-ink">{log.actor}</span>,
    },
    {
      key: 'details',
      header: 'Details',
      renderCell: (log) => <span className="text-slate">{log.details}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Persistent Active Fault Notice */}
      {activeFaults.length > 0 && (
        <div
          role="alert"
          data-testid="active-fault-notice"
          className="rounded-[var(--radius-panel)] border-2 border-marigold bg-marigold-soft p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-ink shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="text-base font-bold text-ink">
                Simulated fault injection is active ({activeFaults.length})
              </p>
              <p className="text-sm text-ink">
                Enabled: {activeFaults.join(' · ')}. Reception calls will observe these simulated failures.
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              onUpdateFaults({
                simulateSlotContention: false,
                simulateApiTimeout: false,
                humanAgentUnavailable: false,
              })
            }
          >
            Clear all faults
          </Button>
        </div>
      )}

      {banner && banner.type === 'error' && (
        <ErrorState
          message={banner.text}
          onRetry={() => setBanner(null)}
          retryLabel="Dismiss"
        />
      )}

      {banner && banner.type === 'info' && (
        <div
          role="status"
          className="px-4 py-3 rounded-[var(--radius-panel)] bg-teal-soft border border-teal text-sm font-medium text-teal-text flex items-center justify-between gap-3"
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-sm font-semibold underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <SegmentedControl
        label="Developer sections"
        value={activeTab}
        onChange={(v) => setActiveTab(v as DeveloperTab)}
        options={[
          { value: 'tests', label: 'Automated tests' },
          { value: 'providers', label: 'Providers' },
          { value: 'mcp', label: 'MCP console' },
          {
            value: 'faults',
            label: activeFaults.length > 0 ? `Fault injection (${activeFaults.length})` : 'Fault injection',
          },
          { value: 'audit', label: 'Audit log' },
        ]}
      />

      {/* Tab 1: Automated Tests (T01–T10) */}
      {activeTab === 'tests' && (
        <section className="bg-surface border border-hairline rounded-[var(--radius-panel)] overflow-hidden">
          <div className="px-5 py-4 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-ink">
                End-to-end call verification suite (T01–T10)
              </h2>
              <p className="text-sm text-slate tabular-nums">
                Exercises MCP JSON-RPC tools and verifies committed clinic database state.
                {resultList.length > 0 && ` · ${passedCount}/${resultList.length} passed`}
              </p>
            </div>
            <Button
              variant="primary"
              size="md"
              disabled={runningId !== null}
              loading={runningId === 'ALL'}
              onClick={handleRunAllTests}
              leftIcon={<Play className="w-4 h-4" />}
            >
              {runningId === 'ALL' ? 'Running all...' : 'Run all'}
            </Button>
          </div>

          <div className="divide-y divide-hairline">
            {catalog.map((item) => {
              const res = results[item.id];
              const isExpanded = expandedTestId === item.id;
              const isRunning = runningId === item.id || runningId === 'ALL';

              return (
                <div key={item.id}>
                  <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setExpandedTestId(isExpanded ? null : item.id)}
                        aria-expanded={isExpanded}
                        aria-label={`Toggle details for ${item.id} ${item.name}`}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-[var(--radius-control)] text-slate hover:text-ink hover:bg-surface-subtle shrink-0 cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedTestId(isExpanded ? null : item.id)}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-teal-text">
                            {item.id}
                          </span>
                          <span className="text-base font-semibold text-ink">{item.name}</span>
                          <Badge tone="neutral">{item.category}</Badge>
                        </div>
                        <p className="text-sm text-slate mt-0.5">{item.expectedOutcome}</p>
                      </button>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {res ? (
                        <div className="flex items-center gap-2 tabular-nums">
                          <Badge tone={res.passed ? 'confirmed' : 'alert'}>
                            {res.passed ? 'Pass' : 'Fail'}
                          </Badge>
                          <span className="font-mono text-sm text-slate">
                            {res.turnLatencyMs} ms
                          </span>
                        </div>
                      ) : (
                        <span className="text-sm text-slate">Not run</span>
                      )}

                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={runningId !== null}
                        loading={isRunning}
                        onClick={() => handleRunSingleTest(item.id)}
                      >
                        {isRunning ? 'Running...' : 'Run'}
                      </Button>
                    </div>
                  </div>

                  {isExpanded && res && (
                    <div className="px-5 py-4 bg-surface-subtle border-t border-hairline grid grid-cols-1 lg:grid-cols-2 gap-6 text-sm">
                      <div className="space-y-3">
                        <h3 className="text-base font-semibold text-ink">Assertions</h3>
                        <ul className="space-y-2">
                          {res.assertions.map((a, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              {a.passed ? (
                                <CheckCircle2
                                  className="w-4 h-4 text-teal-text shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                              ) : (
                                <XCircle
                                  className="w-4 h-4 text-alert-text shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                              )}
                              <div>
                                <span className="font-semibold text-ink">{a.label}</span>
                                <span className="text-slate"> — </span>
                                <span className="font-mono text-slate">{a.detail}</span>
                              </div>
                            </li>
                          ))}
                        </ul>

                        {res.toolTraces.length > 0 && (
                          <div className="pt-3 border-t border-hairline space-y-1.5">
                            <h4 className="text-sm font-semibold text-ink">Tool trace</h4>
                            <div className="space-y-1 font-mono text-sm text-slate">
                              {res.toolTraces.map((tc) => (
                                <div key={tc.id}>
                                  {tc.toolName} ({tc.status} · {tc.durationMs}ms) — {tc.resultSummary}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="space-y-2">
                        <h3 className="text-base font-semibold text-ink">
                          Transcript (<span className="font-mono">{res.callId}</span>)
                        </h3>
                        <div className="space-y-2 rounded-[var(--radius-panel)] border border-hairline bg-surface p-3.5">
                          {res.transcriptPreview.map((t, idx) => (
                            <p key={idx} className="text-sm text-ink leading-relaxed">
                              <span className="font-semibold">
                                {t.role === 'caller' ? 'Caller: ' : 'Desk: '}
                              </span>
                              {t.text}
                            </p>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Tab 2: Providers */}
      {activeTab === 'providers' && providerConfig && (
        <section className="bg-surface border border-hairline rounded-[var(--radius-panel)] p-5 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-ink">Pipeline providers</h2>
            <p className="text-sm text-slate">
              Switch speech-to-text, LLM routing, TTS playback, compression, and audio caching at runtime.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Select
              id="prov-stt"
              label="Speech input (STT)"
              value={providerConfig.sttProvider}
              onChange={(e) =>
                handleSwapProvider({
                  sttProvider: e.target.value as ProviderConfig['sttProvider'],
                })
              }
            >
              <option value="gemini-3.5-transcribe">Gemini 3.5 Transcribe (EN + Hinglish)</option>
              <option value="browser-webspeech">Browser Web Speech STT</option>
            </Select>

            <Select
              id="prov-llm"
              label="Reasoning & routing (LLM)"
              value={providerConfig.llmRoutingMode}
              onChange={(e) =>
                handleSwapProvider({
                  llmRoutingMode: e.target.value as ProviderConfig['llmRoutingMode'],
                })
              }
            >
              <option value="routed-lite-hydrogen">Adaptive Router (Flash-Lite + Hydrogen)</option>
              <option value="hydrogen-only">Gemini 4 Hydrogen Only</option>
            </Select>

            <Select
              id="prov-tts"
              label="Speech output (TTS)"
              value={providerConfig.ttsProvider}
              onChange={(e) =>
                handleSwapProvider({
                  ttsProvider: e.target.value as ProviderConfig['ttsProvider'],
                })
              }
            >
              <option value="gemini-3.8-flash-lite-tts-stream">
                Gemini 3.8 TTS · Streaming PCM 24kHz
              </option>
              <option value="gemini-3.8-flash-lite-tts-unary">
                Gemini 3.8 TTS · Unary WAV
              </option>
              <option value="browser-local-tts">Browser SpeechSynthesis · Local</option>
            </Select>
          </div>

          <div className="pt-4 border-t border-hairline flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-6">
              <Switch
                checked={providerConfig.contextCompressionEnabled}
                onChange={(next) => handleSwapProvider({ contextCompressionEnabled: next })}
                label="Context compression (turns > 6)"
              />
              <Switch
                checked={providerConfig.fixedPhraseCacheEnabled}
                onChange={(next) => handleSwapProvider({ fixedPhraseCacheEnabled: next })}
                label="Fixed-phrase audio caching"
              />
            </div>
            <span className="font-mono text-sm text-slate">
              Tool protocol: {providerConfig.toolProtocol}
            </span>
          </div>
        </section>
      )}

      {/* Tab 3: MCP Console */}
      {activeTab === 'mcp' && (
        <section className="bg-surface border border-hairline rounded-[var(--radius-panel)] p-5 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-ink">MCP JSON-RPC 2.0 inspector</h2>
            <p className="font-mono text-sm text-slate">
              POST /api/mcp · {mcpTools.length} registered clinic tools
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="divide-y divide-hairline border border-hairline rounded-[var(--radius-panel)] max-h-96 overflow-y-auto">
              {mcpTools.map((tool) => (
                <button
                  key={tool.name}
                  type="button"
                  onClick={() => {
                    setSelectedTool(tool.name);
                    setMcpArgsText(MCP_ARG_TEMPLATES[tool.name] ?? '{}');
                  }}
                  className={`w-full p-3.5 text-left space-y-1 cursor-pointer ${
                    selectedTool === tool.name ? 'bg-teal-soft' : 'bg-surface hover:bg-surface-subtle'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-ink">{tool.name}</span>
                    <span className="text-sm text-slate">
                      {tool.requiresVerification ? 'PIN required' : 'Public'}
                      {tool.requiresConfirmation ? ' · Confirm write' : ''}
                    </span>
                  </div>
                  <p className="text-sm text-slate">{tool.description}</p>
                </button>
              ))}
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap sm:flex-nowrap items-end gap-2">
                <div className="flex-1 min-w-0">
                  <Select
                    id="mcp-tool-select"
                    label="Tool method"
                    value={selectedTool}
                    onChange={(e) => {
                      const name = e.target.value;
                      setSelectedTool(name);
                      setMcpArgsText(MCP_ARG_TEMPLATES[name] ?? '{}');
                    }}
                  >
                    {mcpTools.map((t) => (
                      <option key={t.name} value={t.name}>
                        tools/call · {t.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button
                  variant="primary"
                  size="md"
                  loading={runningRpc}
                  onClick={handleRunMcpRpc}
                  leftIcon={<Play className="w-4 h-4" />}
                >
                  Send JSON-RPC
                </Button>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="mcp-args-input" className="block text-sm font-medium text-ink">
                  Arguments (JSON)
                </label>
                <textarea
                  id="mcp-args-input"
                  rows={4}
                  value={mcpArgsText}
                  onChange={(e) => setMcpArgsText(e.target.value)}
                  className="w-full rounded-[var(--radius-control)] bg-surface border border-input-border focus:border-teal-text font-mono text-sm text-ink p-3"
                />
              </div>

              {mcpResponseText && (
                <pre
                  data-testid="mcp-response"
                  className="p-4 rounded-[var(--radius-panel)] bg-surface-subtle border border-hairline font-mono text-sm text-ink overflow-auto max-h-64 whitespace-pre-wrap break-words"
                >
                  {mcpResponseText}
                </pre>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Tab 4: Fault Injection */}
      {activeTab === 'faults' && (
        <section className="bg-surface border border-hairline rounded-[var(--radius-panel)] p-5 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-ink">Fault injection</h2>
            <p className="text-sm text-slate">
              Toggle simulated backend errors to verify that Reception never confirms a failed booking.
            </p>
          </div>

          <div className="divide-y divide-hairline border border-hairline rounded-[var(--radius-panel)]">
            <div className="p-4 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <p className="text-base font-semibold text-ink">Simulate slot contention (T04)</p>
                <p className="text-sm text-slate">
                  Rejects booking attempts as if another caller took the slot at the last second.
                </p>
              </div>
              <Switch
                checked={faults.simulateSlotContention}
                onChange={(next) => onUpdateFaults({ ...faults, simulateSlotContention: next })}
                label="Toggle slot contention"
              />
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <p className="text-base font-semibold text-ink">Simulate booking timeout (T09)</p>
                <p className="text-sm text-slate">
                  Triggers an upstream timeout to verify safe idempotent retry and zero false confirmation.
                </p>
              </div>
              <Switch
                checked={faults.simulateApiTimeout}
                onChange={(next) => onUpdateFaults({ ...faults, simulateApiTimeout: next })}
                label="Toggle booking timeout"
              />
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <p className="text-base font-semibold text-ink">Human desk unavailable (T08)</p>
                <p className="text-sm text-slate">
                  Routes escalations to the callback queue with a callback window instead of live pickup.
                </p>
              </div>
              <Switch
                checked={faults.humanAgentUnavailable}
                onChange={(next) => onUpdateFaults({ ...faults, humanAgentUnavailable: next })}
                label="Toggle human desk unavailable"
              />
            </div>
          </div>
        </section>
      )}

      {/* Tab 5: Security Audit Log */}
      {activeTab === 'audit' && (
        <section className="bg-surface border border-hairline rounded-[var(--radius-panel)] overflow-hidden">
          <div className="px-5 py-4 border-b border-hairline flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-ink">Security &amp; backend audit log</h2>
              <p className="text-sm text-slate">
                Masked caller checks, booking commits, idempotent retries, and blocked unauthorized actions.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="w-full sm:w-56">
                <Input
                  id="audit-search"
                  label="Search audit log"
                  hideLabel
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Filter event or actor..."
                  leadingIcon={<Search className="w-4 h-4" />}
                />
              </div>

              <SegmentedControl
                label="Filter audit severity"
                value={severityFilter}
                onChange={(v) =>
                  setSeverityFilter(v as 'all' | 'info' | 'warning' | 'critical')
                }
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'info', label: 'Info' },
                  { value: 'warning', label: 'Warning' },
                  { value: 'critical', label: 'Critical' },
                ]}
              />
            </div>
          </div>

          <Table
            caption="Backend security audit log"
            columns={auditColumns}
            rows={filteredAudits}
            getRowKey={(log) => log.id}
            emptyState={
              <EmptyState
                icon={<Shield className="w-6 h-6" />}
                title="No matching audit events"
                description="Reset the severity filter or search query to inspect all backend events."
                actionLabel={
                  severityFilter !== 'all' || auditSearch.trim() ? 'Reset filters' : undefined
                }
                onAction={() => {
                  setSeverityFilter('all');
                  setAuditSearch('');
                }}
              />
            }
          />
        </section>
      )}
    </div>
  );
};
