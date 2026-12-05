import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  CalendarDays,
  Inbox,
  Menu,
  Moon,
  PhoneCall,
  Search,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type {
  AppointmentRecord,
  AuditLogRecord,
  CallLogRecord,
  CostLatencyReport,
  FaultConfig,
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
import { CommandPalette, type WorkspaceSection } from './components/CommandPalette';
import { Badge, ErrorState, IconButton } from './components/ui';
import { ReceptionView } from './components/reception/ReceptionView';
import { ScheduleView } from './components/schedule/ScheduleView';
import { FollowUpsView } from './components/followups/FollowUpsView';
import { InsightsView } from './components/insights/InsightsView';
import { KnowledgeView } from './components/knowledge/KnowledgeView';
import { DeveloperView } from './components/developer/DeveloperView';

type ThemeMode = 'light' | 'dark';

interface NavConfig {
  id: WorkspaceSection;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV: NavConfig[] = [
  {
    id: 'reception',
    label: 'Reception',
    description: 'Live calls & triage',
    icon: PhoneCall,
  },
  {
    id: 'schedule',
    label: 'Schedule',
    description: 'Day slots & bookings',
    icon: CalendarDays,
  },
  {
    id: 'followups',
    label: 'Follow-ups',
    description: 'Callbacks & waitlist',
    icon: Inbox,
  },
  {
    id: 'insights',
    label: 'Insights',
    description: 'Resolution, speed & cost',
    icon: Activity,
  },
  {
    id: 'knowledge',
    label: 'Knowledge',
    description: 'Clinic answers & edits',
    icon: BookOpen,
  },
];

const DEVELOPER_NAV: NavConfig = {
  id: 'developer',
  label: 'Developer',
  description: 'Tests, providers, faults & log',
  icon: SlidersHorizontal,
};

function getInitialTheme(): ThemeMode {
  if (typeof document !== 'undefined') {
    return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  }
  return 'light';
}

export default function App() {
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('reception');
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [commandOpen, setCommandOpen] = useState(false);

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
  const [faults, setFaults] = useState<FaultConfig>({
    simulateSlotContention: false,
    simulateApiTimeout: false,
    humanAgentUnavailable: false,
  });

  const applyTheme = useCallback((next: ThemeMode) => {
    setTheme(next);
    document.documentElement.classList.toggle('dark', next === 'dark');
    document.documentElement.style.colorScheme = next;
    try {
      localStorage.setItem('verivoice-theme', next);
    } catch {
      // ignore storage errors
    }
  }, []);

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
    window.scrollTo(0, 0);
  }, [activeSection]);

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

  const pendingFollowUps =
    handoffs.filter((h) => h.status === 'pending' || h.status === 'callback_queued').length +
    waitlist.filter((w) => w.status === 'waiting' || w.status === 'notified').length;

  const activeFaultCount = [
    faults.simulateSlotContention,
    faults.simulateApiTimeout,
    faults.humanAgentUnavailable,
  ].filter(Boolean).length;

  const currentNav =
    [...PRIMARY_NAV, DEVELOPER_NAV].find((item) => item.id === activeSection) ?? PRIMARY_NAV[0];

  const isMoreSectionActive =
    activeSection === 'insights' || activeSection === 'knowledge' || activeSection === 'developer';

  const selectSection = (section: WorkspaceSection) => {
    setActiveSection(section);
    setMobileMoreOpen(false);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-canvas text-ink flex">
        {/* Desktop Sidebar (240px, Developer apart at bottom) */}
        <aside
          aria-label="Clinic navigation"
          className="hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen w-60 shrink-0 bg-surface border-r border-hairline"
        >
          <div className="px-5 py-4 border-b border-hairline flex items-center gap-3 shrink-0">
            <div
              className="w-9 h-9 rounded-[var(--radius-control)] bg-teal text-teal-fg flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <PhoneCall className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-lg font-bold text-ink leading-tight truncate">
                AarogyaCare
              </div>
              <div className="text-sm text-slate leading-tight truncate">Reception desk</div>
            </div>
          </div>

          <div className="px-3 pt-3 pb-1">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="w-full min-h-[40px] px-3 py-2 text-sm text-slate bg-surface-subtle hover:text-ink border border-hairline rounded-[var(--radius-control)] flex items-center justify-between gap-2 whitespace-nowrap cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Search className="w-4 h-4" aria-hidden="true" />
                <span>Quick search</span>
              </span>
              <kbd className="font-mono text-sm text-slate bg-surface px-1.5 py-0.5 rounded border border-hairline">
                Ctrl+K
              </kbd>
            </button>
          </div>

          <nav aria-label="Main clinic screens" className="flex-1 p-3 space-y-1 overflow-y-auto">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => selectSection(item.id)}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-[var(--radius-control)] text-base flex items-center justify-between gap-2 whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-teal-soft text-teal-text font-semibold'
                      : 'text-slate hover:bg-surface-subtle hover:text-ink font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'reception' && hasActiveCall && (
                    <Badge tone="confirmed">Live</Badge>
                  )}
                  {item.id === 'followups' && pendingFollowUps > 0 && (
                    <span className="tabular-nums text-sm font-semibold px-2 py-0.5 rounded-[var(--radius-control)] bg-marigold text-marigold-ink">
                      {pendingFollowUps}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Separated Developer item + quiet theme & demo notice */}
          <div className="p-3 border-t border-hairline space-y-3 shrink-0">
            <button
              type="button"
              aria-current={activeSection === 'developer' ? 'page' : undefined}
              onClick={() => selectSection('developer')}
              className={`w-full min-h-[44px] px-3 py-2 rounded-[var(--radius-control)] text-base flex items-center justify-between gap-2 whitespace-nowrap cursor-pointer ${
                activeSection === 'developer'
                  ? 'bg-teal-soft text-teal-text font-semibold'
                  : 'text-slate hover:bg-surface-subtle hover:text-ink font-medium'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <DEVELOPER_NAV.icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{DEVELOPER_NAV.label}</span>
              </span>
              {activeFaultCount > 0 && (
                <Badge tone="attention">{activeFaultCount} fault</Badge>
              )}
            </button>

            <div
              role="group"
              aria-label="Color theme"
              className="grid grid-cols-2 gap-1 p-1 rounded-[var(--radius-control)] bg-surface-subtle border border-hairline"
            >
              {(['light', 'dark'] as const).map((mode) => {
                const selected = theme === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => applyTheme(mode)}
                    className={`min-h-[36px] px-2 py-1 text-sm font-semibold rounded-[4px] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      selected
                        ? 'bg-surface text-ink border border-hairline'
                        : 'text-slate hover:text-ink'
                    }`}
                  >
                    {mode === 'light' ? (
                      <Sun className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Moon className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>{mode === 'light' ? 'Light' : 'Dark'}</span>
                  </button>
                );
              })}
            </div>

            <p className="px-1 text-sm text-slate">
              Demo clinic data · SMS outbox is simulated
            </p>
          </div>
        </aside>

        {/* Main Shell */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Calm Single-Row Top Header */}
          <header className="sticky top-0 z-20 h-14 bg-surface border-b border-hairline px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <h1 className="text-xl font-bold text-ink truncate">{currentNav.label}</h1>
              {activeFaultCount > 0 && (
                <button
                  type="button"
                  onClick={() => selectSection('developer')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-control)] bg-marigold text-marigold-ink text-sm font-semibold whitespace-nowrap cursor-pointer"
                >
                  <span>Simulated fault active ({activeFaultCount})</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <IconButton
                label="Quick search"
                onClick={() => setCommandOpen(true)}
                className="lg:hidden"
              >
                <Search className="w-5 h-5" />
              </IconButton>

              <IconButton
                label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark')}
                className="lg:hidden"
              >
                {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </IconButton>

              {hasActiveCall && activeSection !== 'reception' && (
                <button
                  type="button"
                  onClick={() => selectSection('reception')}
                  className="min-h-[40px] px-3 py-1.5 rounded-[var(--radius-control)] bg-teal text-teal-fg text-sm font-semibold whitespace-nowrap cursor-pointer"
                >
                  Return to active call
                </button>
              )}
            </div>
          </header>

          {/* Main Workspace Content */}
          <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-[1400px] w-full mx-auto">
            {loadError && (
              <div className="mb-6">
                <ErrorState message={loadError} onRetry={refreshAll} />
              </div>
            )}

            {/* Keep Reception mounted so live voice calls survive screen navigation */}
            <div className={activeSection === 'reception' ? 'block' : 'hidden'}>
              <ReceptionView
                providerConfig={providerConfig}
                appointments={appointments}
                slots={slots}
                faults={faults}
                onDataChanged={refreshAll}
                onCallActiveChange={setHasActiveCall}
                onOpenSchedule={() => selectSection('schedule')}
                onOpenDeveloper={() => selectSection('developer')}
              />
            </div>

            {activeSection === 'schedule' && (
              <ScheduleView
                customers={customers}
                slots={slots}
                appointments={appointments}
                loading={loadingClinic}
                onRefresh={refreshAll}
              />
            )}

            {activeSection === 'followups' && (
              <FollowUpsView
                handoffs={handoffs}
                waitlist={waitlist}
                messages={messages}
                onRefresh={refreshAll}
              />
            )}

            {activeSection === 'insights' && (
              <InsightsView
                report={analyticsReport}
                calls={callLogs}
              />
            )}

            {activeSection === 'knowledge' && (
              <KnowledgeView
                documents={kbDocs}
                versions={kbVersions}
                proposals={proposals}
                onRefresh={refreshAll}
              />
            )}

            {activeSection === 'developer' && (
              <DeveloperView
                catalog={testCatalog}
                results={testResults}
                onResultsUpdated={handleTestResultsUpdated}
                providerConfig={providerConfig}
                onProviderUpdated={setProviderConfig}
                mcpTools={mcpTools}
                faults={faults}
                onUpdateFaults={setFaults}
                auditLogs={auditLogs}
              />
            )}
          </main>
        </div>

        {/* Mobile Bottom Tab Bar: Reception, Schedule, Follow-ups, More */}
        <nav
          aria-label="Mobile bottom navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-surface border-t border-hairline grid grid-cols-4 items-center px-1"
        >
          {PRIMARY_NAV.slice(0, 3).map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => selectSection(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-[var(--radius-control)] cursor-pointer ${
                  isActive ? 'text-teal-text font-semibold' : 'text-slate'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                  {item.id === 'followups' && pendingFollowUps > 0 && (
                    <span
                      aria-label={`${pendingFollowUps} pending`}
                      className="absolute -top-1.5 left-5 px-1.5 py-0.5 rounded-[var(--radius-control)] bg-marigold text-marigold-ink text-xs font-bold tabular-nums leading-none"
                    >
                      {pendingFollowUps}
                    </span>
                  )}
                </span>
                <span className="text-sm leading-none whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            aria-expanded={mobileMoreOpen}
            aria-haspopup="dialog"
            onClick={() => setMobileMoreOpen(true)}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-[var(--radius-control)] cursor-pointer ${
              isMoreSectionActive || mobileMoreOpen ? 'text-teal-text font-semibold' : 'text-slate'
            }`}
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
            <span className="text-sm leading-none whitespace-nowrap">More</span>
          </button>
        </nav>

        {/* Mobile "More" Sheet listing Insights, Knowledge, Developer */}
        <AnimatePresence>
          {mobileMoreOpen && (
            <div
              className="fixed inset-0 z-50 lg:hidden flex items-end"
              role="dialog"
              aria-modal="true"
              aria-label="More clinic screens"
            >
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="fixed inset-0 bg-backdrop"
                onClick={() => setMobileMoreOpen(false)}
                aria-hidden="true"
              />
              <motion.div
                initial={{ y: 40, opacity: 0.95 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 40, opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="relative z-10 w-full bg-surface border-t border-hairline rounded-t-[var(--radius-modal)] shadow-float p-4 pb-8 space-y-3"
              >
                <div className="flex items-center justify-between gap-3 pb-2 border-b border-hairline">
                  <div>
                    <h2 className="text-lg font-semibold text-ink">More screens</h2>
                    <p className="text-sm text-slate">Demo clinic data · Simulated SMS outbox</p>
                  </div>
                  <IconButton label="Close menu" onClick={() => setMobileMoreOpen(false)}>
                    <X className="w-5 h-5" />
                  </IconButton>
                </div>

                <div className="space-y-1">
                  {[...PRIMARY_NAV.slice(3), DEVELOPER_NAV].map((item) => {
                    const Icon = item.icon;
                    const active = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectSection(item.id)}
                        className={`w-full min-h-[48px] px-3 py-2.5 rounded-[var(--radius-control)] flex items-center justify-between gap-3 text-left cursor-pointer ${
                          active
                            ? 'bg-teal-soft text-teal-text font-semibold'
                            : 'text-ink hover:bg-surface-subtle'
                        }`}
                      >
                        <span className="inline-flex items-center gap-3">
                          <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                          <span>
                            <span className="block text-base font-semibold">{item.label}</span>
                            <span className="block text-sm text-slate">{item.description}</span>
                          </span>
                        </span>
                        {item.id === 'developer' && activeFaultCount > 0 && (
                          <Badge tone="attention">{activeFaultCount} fault</Badge>
                        )}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        <CommandPalette
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
          onNavigate={selectSection}
          theme={theme}
          onToggleTheme={() => applyTheme(theme === 'dark' ? 'light' : 'dark')}
          onRunQuickAction={async (action) => {
            try {
              if (action === 'run-tests') {
                selectSection('developer');
                const { results } = await api.runTests();
                handleTestResultsUpdated(results);
              } else if (action === 'auto-match') {
                selectSection('followups');
                await api.autoMatchWaitlist();
                await refreshAll();
              } else if (action === 'analyze-gaps') {
                selectSection('knowledge');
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
    </MotionConfig>
  );
}
