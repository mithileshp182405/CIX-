import React, { useMemo, useState } from 'react';
import { Plus, Search, X, CheckSquare, Square } from 'lucide-react';
import type { CasePriority, WorkspacePayload } from '../types/domain';
import { filterCases, validateCaseInput } from '../lib/forensics';

interface InvestigationsViewProps {
  workspace: WorkspacePayload;
  onCreateCase: (input: {
    title: string;
    type: string;
    priority: CasePriority;
    summary: string;
  }) => Promise<void>;
  onToggleTask: (caseId: string, taskId: string, done: boolean) => Promise<void>;
  onJumpToEvidence: (caseId: string) => void;
}

const PRIORITY_STYLE: Record<CasePriority, string> = {
  Critical: 'text-[#E86B78]',
  High: 'text-[#F2B84B]',
  Medium: 'text-[#1EC3F2]',
  Low: 'text-[#9BB0C9]',
};

export function InvestigationsView({
  workspace,
  onCreateCase,
  onToggleTask,
  onJumpToEvidence,
}: InvestigationsViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedCaseId, setSelectedCaseId] = useState<string>(workspace.cases[0]?.id ?? '');
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [type, setType] = useState('Payment Fraud');
  const [priority, setPriority] = useState<CasePriority>('High');
  const [summary, setSummary] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(
    () => filterCases(workspace.cases, query, statusFilter),
    [workspace.cases, query, statusFilter],
  );

  const selectedCase =
    filtered.find((c) => c.id === selectedCaseId) ?? filtered[0] ?? null;
  const caseEvidenceCount = selectedCase
    ? workspace.evidence.filter((e) => e.caseId === selectedCase.id).length
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const check = validateCaseInput({ title, type, priority, summary });
    if (!check.valid) {
      setFormError(check.error || 'Please complete all required fields.');
      return;
    }
    setSubmitting(true);
    try {
      await onCreateCase({ title, type, priority, summary });
      setTitle('');
      setSummary('');
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create case.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-white">Investigations</h1>
          <p className="text-sm text-[#8FA4BE] mt-1">
            Synthetic case files, task checklists, and team assignments
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1BA8D4] hover:bg-[#22BBE8] text-[#05101D] text-sm font-semibold transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>New Case</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-[#70859F] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search case ID, title, or lead..."
            aria-label="Search investigations"
            className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#0E1B2D] border border-[#20334D] text-sm text-white placeholder-[#6B809B] focus:border-[#1EC3F2] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {['All', 'Open', 'Under Review', 'Pending Approval', 'Evidence Intake'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-[#12314A] text-[#1EC3F2] border border-[#23567D]'
                  : 'bg-[#0E1B2D] text-[#8FA4BE] border border-[#1E314B] hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Case List Table */}
        <div className="xl:col-span-7 cx-glass rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1A2D45] text-[11px] font-semibold tracking-[0.05em] text-[#7D95B2]">
                  <th className="py-3 px-4">CASE ID</th>
                  <th className="py-3 px-4">TITLE</th>
                  <th className="py-3 px-4">PRIORITY</th>
                  <th className="py-3 px-4">STATUS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#18273C] text-xs">
                {filtered.map((c) => {
                  const active = selectedCase?.id === c.id;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedCaseId(c.id)}
                      className={`cursor-pointer transition-colors ${
                        active ? 'bg-[#12263E]' : 'hover:bg-[#112034]'
                      }`}
                    >
                      <td className="py-3.5 px-4 font-mono text-[#1EC3F2] whitespace-nowrap">
                        {c.id}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-white">{c.title}</p>
                        <p className="text-[11px] text-[#7D95B2] mt-0.5">
                          {c.type} · {c.assignedLead}
                        </p>
                      </td>
                      <td className={`py-3.5 px-4 font-medium whitespace-nowrap ${PRIORITY_STYLE[c.priority]}`}>
                        {c.priority}
                      </td>
                      <td className="py-3.5 px-4 text-[#B8CAE0] whitespace-nowrap">
                        {c.status}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-10 px-4 text-center text-sm text-[#8FA4BE]">
                      No matching cases found. Try clearing your filter or create a new case.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Selected Case Detail */}
        <aside className="xl:col-span-5 cx-glass rounded-xl p-6 space-y-5">
          {selectedCase ? (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs text-[#8FA4BE]">
                  <span className="font-mono text-[#1EC3F2]">{selectedCase.id}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedCase.type}</span>
                  <span aria-hidden="true">·</span>
                  <span className={PRIORITY_STYLE[selectedCase.priority]}>
                    {selectedCase.priority}
                  </span>
                </div>
                <h2 className="text-lg font-semibold text-white">{selectedCase.title}</h2>
              </div>

              <p className="text-sm text-[#B8CAE0] leading-relaxed">{selectedCase.summary}</p>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#18273C] text-xs">
                <div>
                  <span className="text-[#70859F] block">Assigned Lead</span>
                  <span className="text-white font-medium mt-0.5 block">{selectedCase.assignedLead}</span>
                </div>
                <div>
                  <span className="text-[#70859F] block">Evidence Files</span>
                  <span className="text-[#22D399] font-mono font-semibold mt-0.5 block tabular-nums">
                    {caseEvidenceCount} attached
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 pt-3 border-t border-[#18273C]">
                <h3 className="text-xs font-semibold tracking-[0.04em] text-[#B8CAE0]">
                  INVESTIGATION TASKS
                </h3>
                {selectedCase.tasks.length === 0 ? (
                  <p className="text-xs text-[#70859F]">No open tasks recorded for this case.</p>
                ) : (
                  <ul className="space-y-2">
                    {selectedCase.tasks.map((task) => (
                      <li key={task.id}>
                        <button
                          type="button"
                          onClick={() => onToggleTask(selectedCase.id, task.id, !task.done)}
                          className="w-full flex items-start gap-2.5 text-left rounded-lg bg-[#081322] border border-[#1A2A40] px-3 py-2.5 text-xs hover:border-[#2A4260] transition-colors"
                        >
                          {task.done ? (
                            <CheckSquare className="w-4 h-4 text-[#22D399] shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-4 h-4 text-[#70859F] shrink-0 mt-0.5" />
                          )}
                          <span className={task.done ? 'line-through text-[#70859F]' : 'text-[#DCE8F5]'}>
                            {task.title}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <button
                type="button"
                onClick={() => onJumpToEvidence(selectedCase.id)}
                className="w-full py-2.5 px-4 rounded-lg bg-[#12314A] hover:bg-[#194263] text-[#1EC3F2] text-xs font-semibold transition-colors"
              >
                Open Evidence Lab for {selectedCase.id}
              </button>
            </>
          ) : (
            <p className="text-sm text-[#8FA4BE]">Select a case to inspect details.</p>
          )}
        </aside>
      </div>

      {/* Create Case Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-case-title"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#0E1B2D] border border-[#223854] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 id="new-case-title" className="text-lg font-semibold text-white">
                Create New Case
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close new case dialog"
                className="w-9 h-9 flex items-center justify-center rounded-md text-[#8FA4BE] hover:text-white hover:bg-[#172840]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="case-title" className="block text-xs font-medium text-[#B8CAE0] mb-1.5">
                  Case Title
                </label>
                <input
                  id="case-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Vendor invoice wire diversion"
                  className="w-full h-10 px-3 rounded-lg bg-[#081322] border border-[#243954] text-sm text-white focus:border-[#1EC3F2] focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="case-type" className="block text-xs font-medium text-[#B8CAE0] mb-1.5">
                    Category
                  </label>
                  <select
                    id="case-type"
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[#081322] border border-[#243954] text-sm text-white focus:border-[#1EC3F2] focus:outline-none"
                  >
                    <option value="Payment Fraud">Payment Fraud</option>
                    <option value="Business Email Compromise">Business Email Compromise</option>
                    <option value="Phishing Infrastructure">Phishing Infrastructure</option>
                    <option value="Account Takeover">Account Takeover</option>
                    <option value="Identity Spoofing">Identity Spoofing</option>
                    <option value="Data Exposure">Data Exposure</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="case-priority" className="block text-xs font-medium text-[#B8CAE0] mb-1.5">
                    Priority
                  </label>
                  <select
                    id="case-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as CasePriority)}
                    className="w-full h-10 px-3 rounded-lg bg-[#081322] border border-[#243954] text-sm text-white focus:border-[#1EC3F2] focus:outline-none"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="case-summary" className="block text-xs font-medium text-[#B8CAE0] mb-1.5">
                  Summary (Synthetic Scenario)
                </label>
                <textarea
                  id="case-summary"
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Describe the synthetic investigative scope and intake details..."
                  className="w-full px-3 py-2 rounded-lg bg-[#081322] border border-[#243954] text-sm text-white focus:border-[#1EC3F2] focus:outline-none resize-none"
                  required
                />
              </div>

              {formError && (
                <div role="alert" className="rounded-lg bg-[#2B1620] border border-[#7A3042] px-3 py-2 text-xs text-[#F5A8B2]">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[#16263B] hover:bg-[#1E334E] text-xs font-medium text-[#C5D5E8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-[#1BA8D4] hover:bg-[#22BBE8] disabled:opacity-60 text-[#05101D] text-xs font-semibold"
                >
                  {submitting ? 'Creating...' : 'Create Case'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
