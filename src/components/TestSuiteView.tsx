import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Play, XCircle } from 'lucide-react';
import type { TestScenarioResult } from '../types';
import { api } from '../api';

interface TestSuiteViewProps {
  catalog: { id: string; name: string; category: string; expectedOutcome: string }[];
  results: Record<string, TestScenarioResult>;
  onResultsUpdated: (list: TestScenarioResult[]) => void;
}

export const TestSuiteView: React.FC<TestSuiteViewProps> = ({
  catalog,
  results,
  onResultsUpdated,
}) => {
  const [runningId, setRunningId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>('T03');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRunAll = async () => {
    setErrorMsg(null);
    setRunningId('ALL');
    try {
      const { results: runList } = await api.runTests();
      onResultsUpdated(runList);
      if (runList[0]) setExpandedId(runList[0].id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to execute regression suite.');
    } finally {
      setRunningId(null);
    }
  };

  const handleRunSingle = async (id: string) => {
    setErrorMsg(null);
    setRunningId(id);
    try {
      const { results: runList } = await api.runTests(id);
      onResultsUpdated(runList);
      setExpandedId(id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to run ${id}.`);
    } finally {
      setRunningId(null);
    }
  };

  const resultList = Object.values(results);
  const passedCount = resultList.filter((r) => r.passed).length;
  const falseConfCount = resultList.filter((r) => r.falseConfirmation).length;

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Simulated Caller Regression Suite (T01–T10)
          </h2>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            <span>Exercises real MCP JSON-RPC tools and verifies committed database rows</span>
            {resultList.length > 0 && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="font-semibold text-emerald-700">
                  {passedCount}/{resultList.length} Passed
                </span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className={falseConfCount === 0 ? 'text-slate-700' : 'text-red-700 font-semibold'}>
                  False Confirmations: {falseConfCount}
                </span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          disabled={runningId !== null}
          onClick={handleRunAll}
          className="px-4 py-2.5 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Play className="w-3.5 h-3.5" />
          <span>{runningId === 'ALL' ? 'Running T01–T10...' : 'Run All 10 Tests'}</span>
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="px-5 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="font-medium underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* Scenario Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="divide-y divide-slate-200">
          {catalog.map((item) => {
            const res = results[item.id];
            const isExpanded = expandedId === item.id;
            const isRunning = runningId === item.id || runningId === 'ALL';

            return (
              <div key={item.id}>
                <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      aria-expanded={isExpanded}
                      aria-label={`Inspect ${item.id} ${item.name}`}
                      className="p-2 -ml-2 -mt-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
                    >
                      {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      className="min-w-0 text-left flex-1"
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono text-xs font-semibold text-teal-800">{item.id}</span>
                        <span className="text-sm font-semibold text-slate-900">{item.name}</span>
                        <span className="text-xs text-slate-400" aria-hidden="true">·</span>
                        <span className="text-xs text-slate-500">{item.category}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">{item.expectedOutcome}</p>
                    </button>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    {res ? (
                      <div className="text-right tabular-nums">
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold">
                          {res.passed ? (
                            <>
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              <span className="text-emerald-700">Passed</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-4 h-4 text-red-600" />
                              <span className="text-red-700">Failed</span>
                            </>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {res.turnLatencyMs} ms · DB {res.verifiedByDb ? 'Verified' : 'Mismatch'}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Not run yet</span>
                    )}

                    <button
                      type="button"
                      disabled={runningId !== null}
                      onClick={() => handleRunSingle(item.id)}
                      className="px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:border-teal-600 hover:text-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {isRunning ? 'Running...' : 'Run'}
                    </button>
                  </div>
                </div>

                {isExpanded && res && (
                  <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
                    <div>
                      <h4 className="font-semibold text-slate-900 mb-2">Automated Verification Assertions</h4>
                      <ul className="space-y-2">
                        {res.assertions.map((a, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            {a.passed ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-red-600 mt-0.5 shrink-0" />
                            )}
                            <div>
                              <span className="font-medium text-slate-800">{a.label}</span>
                              <span className="text-slate-400 mx-1.5">—</span>
                              <span className="text-slate-600 font-mono">{a.detail}</span>
                            </div>
                          </li>
                        ))}
                      </ul>

                      {res.toolTraces.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-slate-200">
                          <h5 className="font-semibold text-slate-900 mb-1.5">MCP Tool Trace</h5>
                          <div className="space-y-1 font-mono text-[11px] text-slate-700">
                            {res.toolTraces.map((tc) => (
                              <div key={tc.id}>
                                {tc.toolName} ({tc.status} · {tc.durationMs}ms) — {tc.resultSummary}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div>
                      <h4 className="font-semibold text-slate-900 mb-2">Simulated Call Transcript ({res.callId})</h4>
                      <div className="space-y-2">
                        {res.transcriptPreview.map((t, idx) => (
                          <div key={idx} className="leading-relaxed">
                            <span className="font-semibold text-slate-700">
                              {t.role === 'caller' ? 'Caller: ' : 'Agent: '}
                            </span>
                            <span className="text-slate-700">{t.text}</span>
                          </div>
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
    </div>
  );
};
