import React, { useState } from 'react';
import { Play, ShieldAlert } from 'lucide-react';
import type { AgentId, WorkspacePayload } from '../types/domain';

interface AgentMonitorViewProps {
  workspace: WorkspacePayload;
  onRunAgent: (input: { agentId: AgentId; caseId: string; query?: string }) => Promise<void>;
  onInspectEvidence: (evidenceId: string) => void;
}

export function AgentMonitorView({
  workspace,
  onRunAgent,
  onInspectEvidence,
}: AgentMonitorViewProps) {
  const [selectedAgent, setSelectedAgent] = useState<AgentId>('AG06');
  const [selectedCase, setSelectedCase] = useState(workspace.cases[0]?.id ?? 'CASE-2026-014');
  const [query, setQuery] = useState('What transfer reference or account appears in the email or CSV?');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRun = async (overrideAgent?: AgentId, overrideQuery?: string) => {
    setError(null);
    setRunning(true);
    try {
      await onRunAgent({
        agentId: overrideAgent ?? selectedAgent,
        caseId: selectedCase,
        query: (overrideAgent ?? selectedAgent) === 'AG06' ? (overrideQuery ?? query) : undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute agent.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-white">AI Agent Monitor</h1>
        <p className="text-sm text-[#8FA4BE] mt-1">
          Seven restricted, read-only analytical agents with source citations and abstention rules
        </p>
      </div>

      {/* Run Agent Control Panel */}
      <section className="cx-glass rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">Run Authorized Agent Check</h2>
          <span className="inline-flex items-center gap-1.5 text-xs text-[#F2B84B]">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Evidence treated strictly as data, never instructions</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4">
            <label htmlFor="agent-select" className="block text-xs text-[#8FA4BE] mb-1">
              Agent Role
            </label>
            <select
              id="agent-select"
              value={selectedAgent}
              onChange={(e) => setSelectedAgent(e.target.value as AgentId)}
              className="w-full h-10 px-3 rounded-lg bg-[#081322] border border-[#243954] text-sm text-white"
            >
              {workspace.agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.id} — {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-5">
            <label htmlFor="agent-case-select" className="block text-xs text-[#8FA4BE] mb-1">
              Authorized Case Scope
            </label>
            <select
              id="agent-case-select"
              value={selectedCase}
              onChange={(e) => setSelectedCase(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#081322] border border-[#243954] text-sm text-white"
            >
              {workspace.cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} — {c.title}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 flex items-end">
            <button
              type="button"
              disabled={running}
              onClick={() => handleRun()}
              className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[#1BA8D4] hover:bg-[#22BBE8] disabled:opacity-60 text-[#05101D] text-xs font-semibold transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{running ? 'Running...' : 'Run Agent'}</span>
            </button>
          </div>
        </div>

        {selectedAgent === 'AG06' && (
          <div className="space-y-2 pt-2">
            <label htmlFor="ag06-query" className="block text-xs text-[#8FA4BE]">
              Grounded Question (AG06 abstains if case evidence does not support an answer)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="ag06-query"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="flex-1 min-w-[240px] h-10 px-3 rounded-lg bg-[#081322] border border-[#243954] text-sm text-white"
              />
              <button
                type="button"
                disabled={running}
                onClick={() => {
                  const unsupported = 'Which international airport gate was used?';
                  setQuery(unsupported);
                  handleRun('AG06', unsupported);
                }}
                className="px-3 h-10 rounded-lg bg-[#182B44] hover:bg-[#223B5C] text-xs text-[#C5D5E8] whitespace-nowrap"
              >
                Test Abstention
              </button>
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-lg bg-[#2B1620] border border-[#7A3042] px-3 py-2 text-xs text-[#F5A8B2]">
            {error}
          </div>
        )}
      </section>

      {/* Orchestration Reference Table (PRD Page 4) */}
      <section className="cx-glass rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1A2D45]">
          <h2 className="text-sm font-semibold text-white">Seven-Agent Orchestration Reference</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1A2D45] text-[11px] font-semibold tracking-[0.05em] text-[#7D95B2]">
                <th className="py-3 px-4">AGENT</th>
                <th className="py-3 px-4">INPUT</th>
                <th className="py-3 px-4">OUTPUT</th>
                <th className="py-3 px-4">RESTRICTION</th>
                <th className="py-3 px-4">STATUS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#18273C] text-xs">
              {workspace.agents.map((a) => (
                <tr key={a.id} className="hover:bg-[#112034]">
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2 font-medium text-white">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: a.color }}
                        aria-hidden="true"
                      />
                      <span className="font-mono text-[#9BB0C9]">{a.id}</span>
                      <span>{a.name}</span>
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-[#B8CAE0]">{a.inputScope}</td>
                  <td className="py-3.5 px-4 text-[#B8CAE0]">{a.outputScope}</td>
                  <td className="py-3.5 px-4 text-[#F2B84B]">{a.restriction}</td>
                  <td className="py-3.5 px-4 text-[#DCE8F5] whitespace-nowrap">{a.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Execution History */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-white">Recent Traceable Executions</h2>
        <div className="space-y-3">
          {workspace.agentRuns.slice(0, 8).map((run) => (
            <article key={run.id} className="cx-glass rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[#1EC3F2] font-semibold">{run.id}</span>
                  <span aria-hidden="true" className="text-[#70859F]">·</span>
                  <span className="text-white font-semibold">{run.agentId} {run.agentName}</span>
                  <span aria-hidden="true" className="text-[#70859F]">·</span>
                  <span className="font-mono text-[#9BB0C9]">{run.caseId}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={
                      run.status === 'Abstained'
                        ? 'text-[#F2B84B] font-medium'
                        : run.status === 'Awaiting Approval'
                          ? 'text-[#E86B78] font-medium'
                          : 'text-[#22D399] font-medium'
                    }
                  >
                    {run.uncertaintyLabel}
                  </span>
                </div>
              </div>

              <p className="text-sm text-[#E2ECF7]">{run.outputSummary}</p>

              {run.findings.length > 0 && (
                <ul className="space-y-1 text-xs text-[#B8CAE0] list-disc pl-5">
                  {run.findings.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              )}

              {run.citations.length > 0 && (
                <div className="pt-2 border-t border-[#18273C] flex flex-wrap gap-3 text-xs">
                  {run.citations.map((c, i) => (
                    <button
                      key={`${c.evidenceId}-${i}`}
                      type="button"
                      onClick={() => onInspectEvidence(c.evidenceId)}
                      className="text-[#1EC3F2] hover:underline font-mono"
                    >
                      Source: {c.fileName} ({c.location})
                    </button>
                  ))}
                </div>
              )}

              <p className="text-[11px] text-[#70859F]">
                Run by {run.runBy} · {run.limitations[0]}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
