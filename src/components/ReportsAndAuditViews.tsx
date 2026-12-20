import React, { useMemo, useState } from 'react';
import { FileText, Printer, Download, ShieldCheck, Search, CheckCircle2, Fingerprint } from 'lucide-react';
import type { WorkspacePayload } from '../types/domain';
import { filterAuditLogs, ROLE_LABELS, ROLE_PERMISSIONS } from '../lib/forensics';
import { StepUpPinModal } from './StepUpPinModal';

interface ReportsViewProps {
  workspace: WorkspacePayload;
  onGenerateReport: (caseId: string) => Promise<void>;
}

export function ReportsView({ workspace, onGenerateReport }: ReportsViewProps) {
  const [selectedCaseId, setSelectedCaseId] = useState(workspace.cases[0]?.id ?? 'CASE-2026-014');
  const [activeReportId, setActiveReportId] = useState(workspace.reports[0]?.id ?? '');
  const [generating, setGenerating] = useState(false);

  const active =
    workspace.reports.find((r) => r.id === activeReportId) ?? workspace.reports[0] ?? null;

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      await onGenerateReport(selectedCaseId);
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadJson = () => {
    if (!active) return;
    const blob = new Blob([JSON.stringify(active, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${active.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-white">Reports</h1>
          <p className="text-sm text-[#8FA4BE] mt-1">
            Generate draft dossiers with sources, methods, limitations, and supervisor approval state
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select case for report generation"
            value={selectedCaseId}
            onChange={(e) => setSelectedCaseId(e.target.value)}
            className="h-10 px-3 rounded-lg bg-[#0E1B2D] border border-[#20334D] text-xs text-white"
          >
            {workspace.cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} — {c.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#1BA8D4] hover:bg-[#22BBE8] disabled:opacity-60 text-[#05101D] text-xs font-semibold whitespace-nowrap"
          >
            <FileText className="w-4 h-4" />
            <span>{generating ? 'Drafting...' : 'Generate Draft'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <aside className="xl:col-span-4 space-y-2.5 no-print">
          {workspace.reports.map((rpt) => {
            const isSelected = active?.id === rpt.id;
            return (
              <button
                key={rpt.id}
                type="button"
                onClick={() => setActiveReportId(rpt.id)}
                className={`w-full text-left rounded-xl border p-4 transition-colors ${
                  isSelected
                    ? 'bg-[#12263E] border-[#25587F]'
                    : 'bg-[#0E1B2D] border-[#20334D] hover:bg-[#112034]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[#1EC3F2] font-semibold">{rpt.id}</span>
                  <span className="font-mono text-[#8FA4BE]">{rpt.caseId}</span>
                </div>
                <p className="text-sm font-medium text-white mt-1.5">{rpt.caseTitle}</p>
                <p className="text-xs text-[#F2B84B] mt-1">{rpt.reviewState}</p>
              </button>
            );
          })}
        </aside>

        <section className="xl:col-span-8 print-report-card cx-glass rounded-xl p-7 space-y-6">
          {active ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#1A2D45]">
                <div>
                  <p className="text-xs font-mono text-[#1EC3F2]">
                    {active.id} · {active.caseId} · {active.version}
                  </p>
                  <h2 className="text-xl font-bold text-white mt-1">{active.caseTitle}</h2>
                  <p className="text-xs text-[#F2B84B] font-medium mt-1.5">
                    Review State: {active.reviewState}
                  </p>
                </div>
                <div className="flex items-center gap-2 no-print">
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#162840] hover:bg-[#1F3756] text-xs text-[#DCE8F5] font-medium whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1BA8D4] hover:bg-[#22BBE8] text-[#05101D] text-xs font-semibold whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print / PDF</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <h3 className="text-xs font-semibold tracking-[0.05em] text-[#8FA4BE]">SCOPE</h3>
                <p className="text-[#DCE8F5] leading-relaxed">{active.scope}</p>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold tracking-[0.05em] text-[#8FA4BE]">METHODS</h3>
                <ul className="list-disc pl-5 space-y-1.5 text-sm text-[#C5D5E8]">
                  {active.methods.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold tracking-[0.05em] text-[#22D399]">
                    VERIFIED FINDINGS
                  </h3>
                  <ul className="list-disc pl-5 space-y-1.5 text-xs text-[#C5D5E8]">
                    {active.verifiedFindings.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold tracking-[0.05em] text-[#F2B84B]">
                    UNVERIFIED LEADS
                  </h3>
                  <ul className="list-disc pl-5 space-y-1.5 text-xs text-[#C5D5E8]">
                    {active.unverifiedLeads.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold tracking-[0.05em] text-[#8FA4BE]">
                  CITED SOURCES & DIGESTS
                </h3>
                <div className="divide-y divide-[#18273C] text-xs">
                  {active.sources.map((src) => (
                    <div key={src.evidenceId} className="py-2 flex flex-wrap justify-between gap-2">
                      <span className="font-mono text-white">{src.fileName}</span>
                      <span className="font-mono text-[#7D95B2]">
                        {src.sha256.slice(0, 18)}… · {src.integrityStatus}
                      </span>
                    </div>
                  ))}
                  {active.sources.length === 0 && (
                    <p className="text-[#70859F] py-2">No source files attached to this case yet.</p>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-[#1A2D45] space-y-1.5 text-xs text-[#8FA4BE]">
                <h3 className="font-semibold text-[#B8CAE0]">LIMITATIONS</h3>
                {active.limitations.map((lim, i) => (
                  <p key={i}>• {lim}</p>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-[#8FA4BE]">Generate a report draft to preview it here.</p>
          )}
        </section>
      </div>
    </div>
  );
}

interface SecurityAuditViewProps {
  workspace: WorkspacePayload;
}

export function SecurityAuditView({ workspace }: SecurityAuditViewProps) {
  const [query, setQuery] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState('All');
  const [stepUpOpen, setStepUpOpen] = useState(false);
  const [stepUpVerifiedMsg, setStepUpVerifiedMsg] = useState<string | null>(null);

  const logs = useMemo(
    () => filterAuditLogs(workspace.auditLogs, query, outcomeFilter),
    [workspace.auditLogs, query, outcomeFilter],
  );

  const permissions = ROLE_PERMISSIONS[workspace.user.role];
  const sec = workspace.securitySummary;

  const barrierStatuses = [
    { level: 1, title: 'Credentials (scrypt)', detail: 'Progressive 5-strike lockout enabled', passed: true },
    { level: 2, title: 'RFC 6238 TOTP / 2FA', detail: `${workspace.user.recoveryCodesRemaining} recovery code(s) left`, passed: sec.totpVerified },
    { level: 3, title: 'Device Proof Binding', detail: `${sec.trustedDevices.length} trusted workstation(s)`, passed: sec.sessionDeviceBound },
    { level: 4, title: 'Clearance PIN', detail: 'Separate scrypt-hashed PIN', passed: sec.pinVerified },
    { level: 5, title: 'Policy Attestation', detail: `Blocked ${sec.failedAttemptsBlocked} invalid attempt(s)`, passed: sec.activeBarrierLevel === 5 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-white">Security & Audit</h1>
          <p className="text-sm text-[#9BB5D2] mt-1">
            5-level security barrier status, trusted devices, RBAC scope, and append-only audit trail
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setStepUpVerifiedMsg(null);
            setStepUpOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl cx-primary-btn text-xs font-semibold whitespace-nowrap"
        >
          <Fingerprint className="w-4 h-4" />
          <span>Verify Step-Up PIN</span>
        </button>
      </div>

      {stepUpVerifiedMsg && (
        <div role="status" className="rounded-xl bg-[#0B2C26]/80 border border-[#22D399]/40 px-4 py-3 text-xs text-[#9CF3D7]">
          {stepUpVerifiedMsg}
        </div>
      )}

      {/* 5-Level Security Barrier Status Matrix */}
      <section className="cx-glass rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#22D399] text-xs font-semibold tracking-[0.06em]">
            <ShieldCheck className="w-4 h-4" />
            <span>ACTIVE 5-LEVEL SECURITY BARRIER</span>
          </div>
          <span className="text-xs font-mono text-[#16D2FF]">
            Level {sec.activeBarrierLevel} / 5 Cleared
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
          {barrierStatuses.map((b) => (
            <div
              key={b.level}
              className="rounded-xl bg-[#061224]/65 border border-[#22D399]/25 p-3.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-[#16D2FF]">LEVEL {b.level}</span>
                <CheckCircle2 className="w-4 h-4 text-[#22D399] shrink-0" />
              </div>
              <p className="text-xs font-semibold text-white">{b.title}</p>
              <p className="text-[11px] text-[#8FA8C6]">{b.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Session & RBAC summary */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 cx-glass rounded-2xl p-6 space-y-4">
          <div className="space-y-1">
            <p className="text-lg font-semibold text-white">{workspace.user.name}</p>
            <p className="text-xs text-[#9BB5D2] font-mono">{workspace.user.email}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/[0.08] text-xs">
            <div>
              <span className="text-[#7088A6] block">Assigned Role</span>
              <span className="text-white font-medium">{ROLE_LABELS[workspace.user.role]}</span>
            </div>
            <div>
              <span className="text-[#7088A6] block">Badge ID</span>
              <span className="text-[#16D2FF] font-mono">{workspace.user.badgeId}</span>
            </div>
          </div>
          <div className="pt-3 border-t border-white/[0.08] space-y-1.5 text-xs">
            <span className="text-[#7088A6] block">Trusted Workstations</span>
            {sec.trustedDevices.map((dev) => (
              <p key={dev.id} className="text-[#DCE9F8] font-mono truncate">
                {dev.label}
              </p>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 cx-glass rounded-2xl p-6 space-y-3">
          <h2 className="text-sm font-semibold text-white">Granted Role Permissions</h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#C5D8EC]">
            {permissions.map((perm) => (
              <li key={perm} className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#16D2FF] shrink-0" aria-hidden="true" />
                <span>{perm}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-[#839BB8] pt-3 border-t border-white/[0.08]">
            Device-bound signed Bearer token held in memory · {workspace.registeredUsersCount} registered account(s) in workspace.
          </p>
        </div>
      </section>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-[#7088A6] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search actor, action, or target..."
            aria-label="Search audit trail"
            className="w-full h-10 pl-9 pr-3 rounded-xl cx-glass-input text-sm text-white placeholder-[#6B809B] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5">
          {['All', 'Success', 'Denied', 'Warning'].map((outcome) => (
            <button
              key={outcome}
              type="button"
              onClick={() => setOutcomeFilter(outcome)}
              className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                outcomeFilter === outcome
                  ? 'bg-[#123452] text-[#16D2FF] border border-[#16D2FF]/40'
                  : 'cx-glass text-[#9BB5D2] hover:text-white'
              }`}
            >
              {outcome}
            </button>
          ))}
        </div>
      </div>

      {/* Audit Table */}
      <div className="cx-glass rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] text-[11px] font-semibold tracking-[0.05em] text-[#839BB8]">
                <th className="py-3 px-4">TIME</th>
                <th className="py-3 px-4">ACTOR</th>
                <th className="py-3 px-4">ACTION</th>
                <th className="py-3 px-4">TARGET</th>
                <th className="py-3 px-4">OUTCOME</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-xs">
              {logs.map((entry) => (
                <tr key={entry.id} className="hover:bg-white/[0.03]">
                  <td className="py-3 px-4 font-mono text-[#9BB5D2] whitespace-nowrap tabular-nums">
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </td>
                  <td className="py-3 px-4 text-white whitespace-nowrap">{entry.actor}</td>
                  <td className="py-3 px-4">
                    <span className="font-mono text-[#16D2FF]">{entry.action}</span>
                    <p className="text-[11px] text-[#839BB8] mt-0.5">{entry.details}</p>
                  </td>
                  <td className="py-3 px-4 font-mono text-[#C5D8EC] whitespace-nowrap">
                    {entry.target}
                  </td>
                  <td
                    className={`py-3 px-4 font-medium whitespace-nowrap ${
                      entry.outcome === 'Success'
                        ? 'text-[#22D399]'
                        : entry.outcome === 'Denied'
                          ? 'text-[#E86B78]'
                          : 'text-[#F2B84B]'
                    }`}
                  >
                    {entry.outcome}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <StepUpPinModal
        open={stepUpOpen}
        actionLabel="Re-verify Level 4 Clearance PIN"
        onClose={() => setStepUpOpen(false)}
        onVerified={() => {
          setStepUpOpen(false);
          setStepUpVerifiedMsg('Level 4 Clearance PIN verified and logged to the security audit trail.');
        }}
      />
    </div>
  );
}
