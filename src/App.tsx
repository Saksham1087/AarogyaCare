import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CalendarCheck,
  CheckSquare,
  Headphones,
  Menu,
  PhoneCall,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AppointmentRecord,
  AuditLogRecord,
  CallLogRecord,
  CostLatencyReport,
  HandoffRecord,
  ImprovementProposal,
  KnowledgeDoc,
  KnowledgeVersion,
  MCPToolSchema,
  MessageReceiptRecord,
  ProviderConfig,
  PublicCustomer,
  SlotRecord,
  TestScenarioResult,
  WaitlistEntry,
} from './types';
import { api } from './api';
import { VoiceDeskView } from './components/VoiceDeskView';
import { AppointmentsView } from './components/AppointmentsView';
import { TestSuiteView } from './components/TestSuiteView';
import { HandoffsAuditView } from './components/HandoffsAuditView';
import { AnalyticsView } from './components/AnalyticsView';
import { SelfImproveMcpView } from './components/SelfImproveMcpView';
import { CommandPalette } from './components/CommandPalette';

type NavTab = 'voice' | 'appointments' | 'tests' | 'handoffs' | 'analytics' | 'improve';

const NAV_ITEMS: { id: NavTab; label: string; breadcrumb: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'voice', label: 'Voice Desk', breadcrumb: 'Operations / Live Voice Desk', icon: PhoneCall },
  { id: 'appointments', label: 'Appointments & Slots', breadcrumb: 'Clinic Backend / Appointments & Slots', icon: CalendarCheck },
  { id: 'tests', label: 'Test Suite (T01–T10)', breadcrumb: 'Verification / Simulated Caller Suite', icon: CheckSquare },
  { id: 'handoffs', label: 'Handoffs & Audit', breadcrumb: 'Reliability / Handoffs & Security Audit', icon: Headphones },
  { id: 'analytics', label: 'Cost & Latency', breadcrumb: 'Observability / Cost & Latency Report', icon: Activity },
  { id: 'improve', label: 'Self-Improve & MCP', breadcrumb: 'Governance / Knowledge, Self-Improve & MCP', icon: Sparkles },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('voice');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [customers, setCustomers] = useState<PublicCustomer[]>([]);
  const [slots, setSlots] = useState<SlotRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [messages, setMessages] = useState<MessageReceiptRecord[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [providerConfig, setProviderConfig] = useState<ProviderConfig | null>(null);
  const [handoffs, setHandoffs] = useState<HandoffRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [analyticsReport, setAnalyticsReport] = useState<CostLatencyReport | null>(null);
  const [callLogs, setCallLogs] = useState<CallLogRecord[]>([]);
  const [kbDocs, setKbDocs] = useState<KnowledgeDoc[]>([]);
  const [kbVersions, setKbVersions] = useState<KnowledgeVersion[]>([]);
  const [proposals, setProposals] = useState<ImprovementProposal[]>([]);
  const [mcpTools, setMcpTools] = useState<MCPToolSchema[]>([]);
  const [testCatalog, setTestCatalog] = useState<
    { id: string; name: string; category: string; expectedOutcome: string }[]
  >([]);
  const [testResults, setTestResults] = useState<Record<string, TestScenarioResult>>({});
  const [loadingClinic, setLoadingClinic] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasActiveCall, setHasActiveCall] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  const refreshAll = useCallback(async () => {
    setLoadError(null);
    try {
      const [clinic, ho, an, kb, mcp, cat, prov] = await Promise.all([
        api.getClinicState(),
        api.getHandoffsAndAudits(),
        api.getAnalytics(),
        api.getKnowledgeState(),
        api.getMcpTools(),
        api.getTestCatalog(),
        api.getProviders(),
      ]);
      setCustomers(clinic.customers);
      setSlots(clinic.slots);
      setAppointments(clinic.appointments);
      setMessages(clinic.messages ?? []);
      setWaitlist(clinic.waitlist ?? []);
      setProviderConfig(prov.config);
      setHandoffs(ho.handoffs);
      setAuditLogs(ho.auditLogs);
      setAnalyticsReport(an.report);
      setCallLogs(an.calls);
      setKbDocs(kb.documents);
      setKbVersions(kb.versions);
      setProposals(kb.proposals);
      setMcpTools(mcp.tools);
      setTestCatalog(cat.scenarios);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach clinic backend.');
    } finally {
      setLoadingClinic(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleTestResultsUpdated = (list: TestScenarioResult[]) => {
    setTestResults((prev) => {
      const next = { ...prev };
      for (const item of list) {
        next[item.id] = item;
      }
      return next;
    });
    refreshAll();
  };

  const currentNav = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];
  const pendingHandoffs = handoffs.filter((h) => h.status === 'pending' || h.status === 'callback_queued').length;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen w-64 shrink-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200 shrink-0">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            VeriVoice Desk
          </span>
        </div>

        <div className="px-3 pt-3">
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="w-full px-3 py-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:border-teal-600 hover:text-slate-900 flex items-center justify-between gap-2 transition-colors whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <span>Quick Jump</span>
            </span>
            <kbd className="font-mono text-[10px] text-slate-400">Ctrl+K</kbd>
          </button>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full px-3 py-2.5 rounded-lg text-sm font-medium flex items-center justify-between gap-2 transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-teal-50 text-teal-900 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-teal-700' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'voice' && hasActiveCall && (
                  <span className="text-[11px] font-mono text-teal-700 font-semibold shrink-0">
                    Live
                  </span>
                )}
                {item.id === 'handoffs' && pendingHandoffs > 0 && (
                  <span className="text-xs font-mono text-amber-700 font-semibold tabular-nums shrink-0">
                    {pendingHandoffs}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-5 border-t border-slate-200 text-xs text-slate-500 space-y-1 shrink-0">
          <div className="font-semibold text-slate-800">Aarogya Care Clinic</div>
          <div className="tabular-nums">
            Cost/Resolved:{' '}
            <span className="font-mono text-slate-800">
              ${analyticsReport ? analyticsReport.costPerResolvedCallUsd.toFixed(4) : '0.0000'}
            </span>
          </div>
          <div className="tabular-nums">
            False Confirmations:{' '}
            <span className="font-mono text-emerald-700 font-semibold">
              {analyticsReport?.falseConfirmations ?? 0}
            </span>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-base font-bold text-slate-900">VeriVoice Desk</span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile workspace navigation" className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 rounded-lg text-sm font-medium flex items-center gap-2.5 transition-colors whitespace-nowrap ${
                      isActive ? 'bg-teal-50 text-teal-900 font-semibold' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-teal-700' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm font-semibold text-slate-800 truncate">{currentNav.breadcrumb}</h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab !== 'tests' ? (
              <button
                type="button"
                onClick={() => setActiveTab('tests')}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                Open T01–T10 Suite
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('voice')}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                Back to Voice Desk
              </button>
            )}
          </div>
        </header>

        {/* Active Workspace Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {loadError && (
            <div
              role="alert"
              className="mb-5 px-5 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between gap-3"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={refreshAll}
                className="px-3 py-1.5 font-semibold bg-white border border-red-200 text-red-800 rounded-lg hover:bg-red-100 shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* Keep VoiceDeskView mounted so live calls persist smoothly across tab switches */}
          <div className={activeTab === 'voice' ? 'block' : 'hidden'}>
            <VoiceDeskView
              providerConfig={providerConfig}
              onDataChanged={refreshAll}
              onCallActiveChange={setHasActiveCall}
            />
          </div>
          {activeTab === 'appointments' && (
            <AppointmentsView
              customers={customers}
              slots={slots}
              appointments={appointments}
              messages={messages}
              waitlist={waitlist}
              loading={loadingClinic}
              onRefresh={refreshAll}
            />
          )}
          {activeTab === 'tests' && (
            <TestSuiteView
              catalog={testCatalog}
              results={testResults}
              onResultsUpdated={handleTestResultsUpdated}
            />
          )}
          {activeTab === 'handoffs' && (
            <HandoffsAuditView
              handoffs={handoffs}
              auditLogs={auditLogs}
              onRefresh={refreshAll}
            />
          )}
          {activeTab === 'analytics' && (
            <AnalyticsView report={analyticsReport} calls={callLogs} />
          )}
          {activeTab === 'improve' && (
            <SelfImproveMcpView
              documents={kbDocs}
              versions={kbVersions}
              proposals={proposals}
              mcpTools={mcpTools}
              providerConfig={providerConfig}
              onProviderUpdated={setProviderConfig}
              onRefresh={refreshAll}
            />
          )}
        </main>
      </div>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onNavigate={(tab) => setActiveTab(tab)}
        onRunQuickAction={async (action) => {
          try {
            if (action === 'run-tests') {
              setActiveTab('tests');
              const { results } = await api.runTests();
              handleTestResultsUpdated(results);
            } else if (action === 'auto-match') {
              setActiveTab('appointments');
              await api.autoMatchWaitlist();
              await refreshAll();
            } else if (action === 'analyze-gaps') {
              setActiveTab('improve');
              await api.analyzeTranscripts();
              await refreshAll();
            } else if (action === 'reset-db') {
              await api.resetClinicSandbox();
              await refreshAll();
            }
          } catch (err) {
            setLoadError(err instanceof Error ? err.message : 'Quick action failed.');
          }
        }}
        appointments={appointments}
        slots={slots}
      />
    </div>
  );
}
