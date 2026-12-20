import React, { useCallback, useEffect, useState } from 'react';
import { LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import type {
  AgentId,
  AuthUser,
  CasePriority,
  ReviewDecision,
  ReviewQueueItem,
  WorkspacePayload,
} from './types/domain';
import {
  ApiError,
  createCaseApi,
  decideReviewApi,
  fetchWorkspace,
  generateReportApi,
  logoutUser,
  runAgentApi,
  setAuthToken,
  toggleCaseTaskApi,
  uploadEvidenceApi,
  verifyEvidenceApi,
} from './api/client';
import { ROLE_LABELS } from './lib/forensics';
import { AuthScreen, CIX_LOGO_URL } from './components/AuthScreen';
import { CommandCenterView } from './components/CommandCenterView';
import { InvestigationsView } from './components/InvestigationsView';
import { EvidenceLabView } from './components/EvidenceLabView';
import { AgentMonitorView } from './components/AgentMonitorView';
import { EntityGraphCanvas } from './components/EntityGraphCanvas';
import { TimelineStrip } from './components/TimelineStrip';
import { ReportsView, SecurityAuditView } from './components/ReportsAndAuditViews';
import { ReviewModal } from './components/ReviewModal';

type NavTab =
  | 'command'
  | 'investigations'
  | 'evidence'
  | 'agents'
  | 'graph'
  | 'timeline'
  | 'reports'
  | 'security';

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'command', label: 'Command Center' },
  { id: 'investigations', label: 'Investigations' },
  { id: 'evidence', label: 'Evidence Lab' },
  { id: 'agents', label: 'AI Agent Monitor' },
  { id: 'graph', label: 'Intelligence Graph' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'reports', label: 'Reports' },
  { id: 'security', label: 'Security & Audit' },
];

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('command');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeReview, setActiveReview] = useState<ReviewQueueItem | null>(null);

  const [evidenceFilterCase, setEvidenceFilterCase] = useState<string>('All');
  const [focusedEvidenceId, setFocusedEvidenceId] = useState<string | undefined>(undefined);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchWorkspace();
      setWorkspace(data);
      setUser(data.user);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthToken(null);
        setUser(null);
        setWorkspace(null);
      } else {
        setLoadError(err instanceof Error ? err.message : 'Unable to load workspace.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user && !workspace && !loading && !loadError) {
      void loadWorkspace();
    }
  }, [user, workspace, loading, loadError, loadWorkspace]);

  const handleAuthenticated = (authedUser: AuthUser) => {
    setUser(authedUser);
    setLoadError(null);
    void loadWorkspace();
  };

  const handleSignOut = async () => {
    await logoutUser();
    setUser(null);
    setWorkspace(null);
    setActiveTab('command');
    setActiveReview(null);
    setMobileMenuOpen(false);
  };

  const handleNavigate = (tab: string) => {
    setActiveTab(tab as NavTab);
    setMobileMenuOpen(false);
  };

  const handleInspectEvidence = (evidenceId: string) => {
    setFocusedEvidenceId(evidenceId);
    setEvidenceFilterCase('All');
    setActiveTab('evidence');
  };

  const handleJumpToCaseEvidence = (caseId: string) => {
    setEvidenceFilterCase(caseId);
    setFocusedEvidenceId(undefined);
    setActiveTab('evidence');
  };

  const handleCreateCase = async (input: {
    title: string;
    type: string;
    priority: CasePriority;
    summary: string;
  }) => {
    const res = await createCaseApi(input);
    setWorkspace(res.workspace);
  };

  const handleToggleTask = async (caseId: string, taskId: string, done: boolean) => {
    const res = await toggleCaseTaskApi(caseId, taskId, done);
    setWorkspace(res.workspace);
  };

  const handleUploadEvidence = async (input: {
    caseId: string;
    fileName: string;
    content: string;
  }) => {
    const res = await uploadEvidenceApi(input);
    setWorkspace(res.workspace);
    setFocusedEvidenceId(res.evidenceRecord.id);
  };

  const handleVerifyEvidence = async (evidenceId: string, candidateContent?: string) => {
    const res = await verifyEvidenceApi(evidenceId, candidateContent);
    setWorkspace(res.workspace);
    return {
      integrityStatus: res.integrityStatus,
      recomputedSha256: res.recomputedSha256,
    };
  };

  const handleRunAgent = async (input: { agentId: AgentId; caseId: string; query?: string }) => {
    const res = await runAgentApi(input);
    setWorkspace(res.workspace);
  };

  const handleReviewDecision = async (
    reviewId: string,
    decision: ReviewDecision,
    note: string,
  ) => {
    const res = await decideReviewApi(reviewId, { decision, note });
    setWorkspace(res.workspace);
  };

  const handleGenerateReport = async (caseId: string) => {
    const res = await generateReportApi(caseId);
    setWorkspace(res.workspace);
  };

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="min-h-screen text-[#F1F5F9] flex flex-col">
      {/* Frosted Glass Top Header Bar */}
      <header className="sticky top-0 z-30 h-16 border-b cx-glass-bar px-4 lg:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden w-9 h-9 flex items-center justify-center rounded-md text-[#B8CAE0] hover:text-white hover:bg-white/[0.08]"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <img
            src={CIX_LOGO_URL}
            alt="CyberIntelligence X crest"
            className="w-9 h-9 rounded-full object-cover cx-logo-halo shrink-0"
          />
          <span className="text-[17px] lg:text-[19px] font-bold tracking-[0.05em] text-white whitespace-nowrap shrink-0">
            CYBERINTELLIGENCE X
          </span>
          <span className="hidden md:inline text-[11px] font-medium tracking-[0.12em] text-[#9BB5D2] ml-3 whitespace-nowrap truncate">
            INVESTIGATION INTELLIGENCE PLATFORM
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => handleNavigate('security')}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0D2B28]/75 border border-[#22D399]/35 text-[11px] font-medium text-[#7EF0CB] whitespace-nowrap hover:bg-[#113834]/85 transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Level 5 Verified</span>
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg cx-glass hover:bg-white/[0.1] text-xs font-medium text-[#DCE8F5] transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 relative">
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-20 bg-black/60 backdrop-blur-xs lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Frosted Glass Sidebar */}
        <aside
          className={`${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          } lg:translate-x-0 fixed lg:sticky inset-y-0 left-0 top-16 lg:h-[calc(100vh-4rem)] z-30 w-[232px] shrink-0 cx-glass-bar border-r flex flex-col justify-between transition-transform duration-200 ease-out`}
          aria-label="Primary navigation"
        >
          <nav className="p-3.5 space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full text-left px-4 py-2.5 rounded-xl text-[14px] font-medium transition-all whitespace-nowrap ${
                    active
                      ? 'bg-gradient-to-r from-[#123B5C]/90 to-[#222B5B]/70 border border-[#16D2FF]/35 text-[#16D2FF]'
                      : 'text-[#A6B9D0] border border-transparent hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-white/[0.08] text-xs space-y-2">
            <div className="flex items-center gap-2.5">
              <img
                src={CIX_LOGO_URL}
                alt="CIX"
                className="w-7 h-7 rounded-full object-cover ring-1 ring-[#16D2FF]/35 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-white font-medium truncate">{user.name}</p>
                <p className="text-[11px] text-[#8FA8C6] truncate">
                  {ROLE_LABELS[user.role]} · <span className="font-mono">{user.badgeId}</span>
                </p>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Workspace Content */}
        <main className="flex-1 min-w-0 p-4 lg:px-7 lg:py-5 overflow-y-auto">
          {loading && !workspace ? (
            <div className="cx-glass rounded-xl p-12 text-center text-sm text-[#8FA4BE]">
              Loading authorized workspace...
            </div>
          ) : loadError ? (
            <div role="alert" className="rounded-xl bg-[#2B1620] border border-[#7A3042] p-6 space-y-3 max-w-lg">
              <p className="text-sm text-[#F5A8B2]">{loadError}</p>
              <button
                type="button"
                onClick={() => void loadWorkspace()}
                className="px-4 py-2 rounded-lg bg-[#1BA8D4] text-[#05101D] text-xs font-semibold"
              >
                Retry
              </button>
            </div>
          ) : workspace ? (
            <div className="max-w-[1280px] mx-auto">
              {activeTab === 'command' && (
                <CommandCenterView
                  workspace={workspace}
                  onReviewItem={(item) => setActiveReview(item)}
                  onNavigate={handleNavigate}
                  onInspectEvidence={handleInspectEvidence}
                />
              )}

              {activeTab === 'investigations' && (
                <InvestigationsView
                  workspace={workspace}
                  onCreateCase={handleCreateCase}
                  onToggleTask={handleToggleTask}
                  onJumpToEvidence={handleJumpToCaseEvidence}
                />
              )}

              {activeTab === 'evidence' && (
                <EvidenceLabView
                  workspace={workspace}
                  initialCaseFilter={evidenceFilterCase}
                  initialEvidenceId={focusedEvidenceId}
                  onUploadEvidence={handleUploadEvidence}
                  onVerifyEvidence={handleVerifyEvidence}
                />
              )}

              {activeTab === 'agents' && (
                <AgentMonitorView
                  workspace={workspace}
                  onRunAgent={handleRunAgent}
                  onInspectEvidence={handleInspectEvidence}
                />
              )}

              {activeTab === 'graph' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="text-[28px] font-bold tracking-tight text-white">
                      Intelligence Graph
                    </h1>
                    <p className="text-sm text-[#8FA4BE] mt-1">
                      Candidate entity links across accounts, emails, devices, IP addresses, and
                      transactions — every edge cites source evidence
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0E1B2D] border border-[#20334D] p-6">
                    <EntityGraphCanvas
                      entities={workspace.entities}
                      edges={workspace.edges}
                      evidence={workspace.evidence}
                      onInspectEvidence={handleInspectEvidence}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'timeline' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="text-[28px] font-bold tracking-tight text-white">Timeline</h1>
                    <p className="text-sm text-[#8FA4BE] mt-1">
                      Chronological sequence of extracted events preserving timezone ambiguity
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0E1B2D] border border-[#20334D] p-6">
                    <TimelineStrip
                      events={workspace.timeline}
                      evidence={workspace.evidence}
                      onInspectEvidence={handleInspectEvidence}
                    />
                  </div>
                </div>
              )}

              {activeTab === 'reports' && (
                <ReportsView workspace={workspace} onGenerateReport={handleGenerateReport} />
              )}

              {activeTab === 'security' && <SecurityAuditView workspace={workspace} />}
            </div>
          ) : null}
        </main>
      </div>

      <ReviewModal
        item={activeReview}
        user={user}
        onClose={() => setActiveReview(null)}
        onSubmit={handleReviewDecision}
        onOpenEvidence={handleInspectEvidence}
      />
    </div>
  );
}
