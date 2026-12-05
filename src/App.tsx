import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Activity,
  CalendarCheck,
  CheckSquare,
  Headphones,
  Menu,
  Moon,
  PhoneCall,
  Search,
  Sparkles,
  Sun,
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
type ThemeMode = 'light' | 'dark';

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  shortLabel: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'voice', label: 'Voice Desk', shortLabel: 'Voice', breadcrumb: 'Voice Desk', icon: PhoneCall },
  {
    id: 'appointments',
    label: 'Appointments & Slots',
    shortLabel: 'Slots',
    breadcrumb: 'Appointments & Slots',
    icon: CalendarCheck,
  },
  {
    id: 'tests',
    label: 'Test Suite (T01–T10)',
    shortLabel: 'Tests',
    breadcrumb: 'Test Suite (T01–T10)',
    icon: CheckSquare,
  },
  {
    id: 'handoffs',
    label: 'Handoffs & Audit',
    shortLabel: 'Audit',
    breadcrumb: 'Handoffs & Audit',
    icon: Headphones,
  },
  {
    id: 'analytics',
    label: 'Cost & Latency',
    shortLabel: 'Metrics',
    breadcrumb: 'Cost & Latency',
    icon: Activity,
  },
  {
    id: 'improve',
    label: 'Self-Improve & MCP',
    shortLabel: 'Studio',
    breadcrumb: 'Self-Improve & MCP',
    icon: Sparkles,
  },
];

function getInitialTheme(): ThemeMode {
  if (typeof document !== 'undefined') {
    return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  }
  return 'light';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('voice');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);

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
  }, [activeTab]);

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
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 flex transition-colors duration-200">
        {/* Desktop Clean Architectural Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen w-60 shrink-0 ios-glass-sidebar border-r">
          <div className="h-14 px-5 flex items-center gap-2.5 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-[#0F766E] dark:bg-teal-600 text-white flex items-center justify-center shrink-0">
              <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            <span className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              VeriVoice Desk
            </span>
          </div>

          <div className="px-3 pt-3">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="w-full px-3 py-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 rounded-lg flex items-center justify-between gap-2 whitespace-nowrap cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                <span>Quick Jump</span>
              </span>
              <kbd className="font-mono text-[10px] text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                Ctrl+K
              </kbd>
            </button>
          </div>

          <nav aria-label="Workspace navigation" className="flex-1 p-3 space-y-0.5 overflow-y-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative w-full px-3 py-2 rounded-lg text-[13px] flex items-center justify-between gap-2 whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'text-[#0F766E] dark:text-teal-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-50 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                      className="absolute inset-0 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200/60 dark:border-teal-800/50"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-2.5 truncate">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[#0F766E] dark:text-teal-400' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'voice' && hasActiveCall && (
                    <span className="relative z-10 text-[11px] font-mono font-semibold text-[#0F766E] dark:text-teal-400 shrink-0">
                      Live
                    </span>
                  )}
                  {item.id === 'handoffs' && pendingHandoffs > 0 && (
                    <span className="relative z-10 text-xs font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400 shrink-0">
                      {pendingHandoffs}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Theme Switcher + Clinic Summary Footer */}
          <div className="px-3.5 py-3 border-t border-slate-200/80 dark:border-slate-800 space-y-3 shrink-0">
            <div
              role="group"
              aria-label="Color theme"
              className="ios-segmented grid grid-cols-2 gap-0.5"
            >
              {(['light', 'dark'] as const).map((mode) => {
                const selected = theme === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => applyTheme(mode)}
                    className={`relative px-2 py-1.5 text-xs font-medium rounded-md inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      selected
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="sidebar-theme-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                        className="absolute inset-0 ios-segmented-item-active"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      {mode === 'light' ? (
                        <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{mode === 'light' ? 'Light' : 'Dark'}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="px-0.5 text-xs text-slate-500 dark:text-slate-400 space-y-1">
              <div className="font-semibold text-slate-900 dark:text-slate-100">Aarogya Care Clinic</div>
              <div className="flex items-center justify-between tabular-nums">
                <span>Cost / Resolved</span>
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  ${analyticsReport ? analyticsReport.costPerResolvedCallUsd.toFixed(4) : '0.0000'}
                </span>
              </div>
              <div className="flex items-center justify-between tabular-nums">
                <span>False Confirmations</span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                  {analyticsReport?.falseConfirmations ?? 0}
                </span>
              </div>
            </div>
          </div>
        </aside>

        {/* Mobile Navigation Sheet Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <div className="fixed inset-0 z-50 lg:hidden flex">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-xs"
                onClick={() => setMobileMenuOpen(false)}
                aria-hidden="true"
              />
              <motion.aside
                initial={{ x: -280 }}
                animate={{ x: 0 }}
                exit={{ x: -280 }}
                transition={{ type: 'spring', stiffness: 420, damping: 38 }}
                className="relative w-72 max-w-[82vw] bg-white dark:bg-[#121A24] h-full border-r border-slate-200 dark:border-slate-800 flex flex-col z-10 shadow-xl"
              >
                <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-[#0F766E] dark:bg-teal-600 text-white flex items-center justify-center">
                      <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                    </div>
                    <span className="text-[15px] font-bold text-slate-900 dark:text-slate-100">VeriVoice Desk</span>
                  </div>
                  <button
                    type="button"
                    aria-label="Close navigation menu"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-8 h-8 flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setCommandOpen(true);
                    }}
                    className="w-full px-3 py-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center gap-2"
                  >
                    <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                    <span>Quick Jump &amp; Search</span>
                  </button>
                </div>
                <nav aria-label="Mobile workspace navigation" className="flex-1 px-3 space-y-1 overflow-y-auto">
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
                        className={`w-full min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 whitespace-nowrap ${
                          isActive
                            ? 'bg-teal-50 dark:bg-teal-950/60 text-[#0F766E] dark:text-teal-300 font-semibold'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-[#0F766E] dark:text-teal-400' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
                <div className="p-3.5 border-t border-slate-200 dark:border-slate-800">
                  <div className="ios-segmented grid grid-cols-2 gap-0.5">
                    {(['light', 'dark'] as const).map((mode) => {
                      const selected = theme === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => applyTheme(mode)}
                          className={`px-2 py-2 text-xs font-medium rounded-md inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                            selected
                              ? 'ios-segmented-item-active'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {mode === 'light' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                          <span>{mode === 'light' ? 'Light' : 'Dark'}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </motion.aside>
            </div>
          )}
        </AnimatePresence>

        {/* Main Content Shell */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Clean Single-Row Top Header (48px mobile, 56px desktop) */}
          <header className="sticky top-0 z-20 h-12 lg:h-14 ios-glass-bar border-b px-4 sm:px-6 flex items-center justify-between gap-6 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center -ml-2 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Menu className="w-5 h-5" />
              </button>
              <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentNav.breadcrumb}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                onClick={() => applyTheme(theme === 'dark' ? 'light' : 'dark')}
                className="lg:hidden w-9 h-9 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              {activeTab !== 'tests' ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('tests')}
                  className="px-4 py-1.5 lg:py-2 text-xs font-semibold bg-slate-900 dark:bg-teal-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-teal-500 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open T01–T10 Suite
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('voice')}
                  className="px-4 py-1.5 lg:py-2 text-xs font-semibold bg-[#0F766E] dark:bg-teal-600 text-white rounded-lg hover:bg-[#0D655E] dark:hover:bg-teal-500 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Back to Voice Desk
                </button>
              )}
            </div>
          </header>

          {/* Active Workspace Viewport */}
          <main className="flex-1 p-4 sm:p-6 pb-20 lg:pb-8 max-w-[1360px] w-full mx-auto">
            {loadError && (
              <div
                role="alert"
                className="mb-5 px-4 py-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/70 rounded-xl text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-3"
              >
                <span>{loadError}</span>
                <button
                  type="button"
                  onClick={refreshAll}
                  className="px-3 py-1.5 font-semibold bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/50 shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Keep VoiceDeskView mounted so live calls persist across tab switches */}
            <div className={activeTab === 'voice' ? 'block' : 'hidden'}>
              <motion.div
                initial={false}
                animate={activeTab === 'voice' ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              >
                <VoiceDeskView
                  providerConfig={providerConfig}
                  onDataChanged={refreshAll}
                  onCallActiveChange={setHasActiveCall}
                  isDark={theme === 'dark'}
                />
              </motion.div>
            </div>

            <AnimatePresence mode="wait">
              {activeTab === 'appointments' && (
                <motion.div
                  key="appointments"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  <AppointmentsView
                    customers={customers}
                    slots={slots}
                    appointments={appointments}
                    messages={messages}
                    waitlist={waitlist}
                    loading={loadingClinic}
                    onRefresh={refreshAll}
                  />
                </motion.div>
              )}
              {activeTab === 'tests' && (
                <motion.div
                  key="tests"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  <TestSuiteView
                    catalog={testCatalog}
                    results={testResults}
                    onResultsUpdated={handleTestResultsUpdated}
                  />
                </motion.div>
              )}
              {activeTab === 'handoffs' && (
                <motion.div
                  key="handoffs"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  <HandoffsAuditView
                    handoffs={handoffs}
                    auditLogs={auditLogs}
                    onRefresh={refreshAll}
                  />
                </motion.div>
              )}
              {activeTab === 'analytics' && (
                <motion.div
                  key="analytics"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  <AnalyticsView report={analyticsReport} calls={callLogs} isDark={theme === 'dark'} />
                </motion.div>
              )}
              {activeTab === 'improve' && (
                <motion.div
                  key="improve"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  <SelfImproveMcpView
                    documents={kbDocs}
                    versions={kbVersions}
                    proposals={proposals}
                    mcpTools={mcpTools}
                    providerConfig={providerConfig}
                    onProviderUpdated={setProviderConfig}
                    onRefresh={refreshAll}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </main>
        </div>

        {/* Mobile Bottom Tab Bar (56px + 48px header = 104px <= 15% of 844px) */}
        <nav
          aria-label="Mobile bottom tab bar"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 ios-glass-bar border-t grid grid-cols-5 items-center px-1"
        >
          {NAV_ITEMS.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg ${
                  isActive ? 'text-[#0F766E] dark:text-teal-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="mobile-tab-indicator"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute top-0.5 w-6 h-0.5 rounded-full bg-[#0F766E] dark:bg-teal-400"
                    aria-hidden="true"
                  />
                )}
                <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-tight leading-none">{item.shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setActiveTab(activeTab === 'analytics' ? 'improve' : 'analytics')}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg ${
              activeTab === 'analytics' || activeTab === 'improve'
                ? 'text-[#0F766E] dark:text-teal-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {(activeTab === 'analytics' || activeTab === 'improve') && (
              <motion.span
                layoutId="mobile-tab-indicator"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute top-0.5 w-6 h-0.5 rounded-full bg-[#0F766E] dark:bg-teal-400"
                aria-hidden="true"
              />
            )}
            <Activity className="w-[18px] h-[18px]" aria-hidden="true" />
            <span className="text-[10px] font-medium tracking-tight leading-none">
              {activeTab === 'improve' ? 'Studio' : 'Metrics'}
            </span>
          </button>
        </nav>

        <CommandPalette
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
          onNavigate={(tab) => setActiveTab(tab)}
          theme={theme}
          onToggleTheme={() => applyTheme(theme === 'dark' ? 'light' : 'dark')}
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
    </MotionConfig>
  );
}
