import React from 'react';
import type { AgentStatus, ReviewQueueItem, WorkspacePayload } from '../types/domain';
import { computeDashboardMetrics } from '../lib/forensics';
import { EntityGraphCanvas } from './EntityGraphCanvas';
import { TimelineStrip } from './TimelineStrip';

interface CommandCenterViewProps {
  workspace: WorkspacePayload;
  onReviewItem: (item: ReviewQueueItem) => void;
  onNavigate: (tab: string) => void;
  onInspectEvidence: (evidenceId: string) => void;
}

const AGENT_STATUS_COLOR: Record<AgentStatus, string> = {
  Completed: 'text-[#22D399]',
  Running: 'text-[#8B7BF6]',
  Queued: 'text-[#F2B84B]',
  Idle: 'text-[#8FA4BE]',
  Approval: 'text-[#E86B78]',
};

export function CommandCenterView({
  workspace,
  onReviewItem,
  onNavigate,
  onInspectEvidence,
}: CommandCenterViewProps) {
  const metrics = computeDashboardMetrics({
    cases: workspace.cases,
    evidence: workspace.evidence,
    agentRunsCount: workspace.agentRuns.length,
    reviews: workspace.reviews,
  });

  const kpis = [
    {
      label: 'ACTIVE CASES',
      value: metrics.activeCases,
      caption: 'Across demo workspace',
      color: 'text-[#1EC3F2]',
      target: 'investigations',
    },
    {
      label: 'EVIDENCE ITEMS',
      value: metrics.evidenceItems,
      caption: 'Hash-verified test files',
      color: 'text-[#22D399]',
      target: 'evidence',
    },
    {
      label: 'AGENT RUNS',
      value: metrics.agentRuns,
      caption: 'Human review enabled',
      color: 'text-[#8B7BF6]',
      target: 'agents',
    },
    {
      label: 'PENDING REVIEWS',
      value: metrics.pendingReviews,
      caption: 'Investigator action needed',
      color: 'text-[#F2B84B]',
      target: 'investigations',
    },
  ];

  const queueItems = workspace.reviews.slice(0, 4);

  return (
    <div className="space-y-4">
      {/* Page Heading matching screenshot */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-white leading-tight">
            Command Center
          </h1>
          <p className="text-[13px] text-[#8FA4BE] mt-0.5">
            Evidence-led case activity and agent execution overview
          </p>
        </div>
      </div>

      {/* 4-column KPI strip */}
      <section aria-label="Workspace metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onNavigate(kpi.target)}
            className="text-left cx-glass hover:bg-white/[0.08] rounded-xl px-5 py-4 transition-colors flex flex-col justify-between min-h-[104px]"
          >
            <span className="text-[11px] font-semibold tracking-[0.06em] text-[#B8CAE0]">
              {kpi.label}
            </span>
            <span className={`text-[32px] font-bold leading-none mt-1.5 tabular-nums ${kpi.color}`}>
              {kpi.value}
            </span>
            <span className="text-[11px] text-[#8FA4BE] mt-2">{kpi.caption}</span>
          </button>
        ))}
      </section>

      {/* Middle 2-column row: AI Agent Monitor + Investigation Review Queue */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-6 rounded-xl bg-[#0E1B2D] border border-[#20334D] p-5 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-3">
            <div>
              <h2 className="text-[15px] font-bold tracking-[0.02em] text-white">
                AI AGENT MONITOR
              </h2>
              <p className="text-[11px] text-[#8FA4BE] mt-0.5">
                Restricted, traceable agent activity
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('agents')}
              className="text-xs font-medium text-[#1EC3F2] hover:underline whitespace-nowrap shrink-0 mt-0.5"
            >
              Open monitor
            </button>
          </div>

          <div className="divide-y divide-[#18273C]">
            {workspace.agents.map((agent) => (
              <div
                key={agent.id}
                className="flex flex-col gap-0.5 py-[7px] text-xs sm:grid sm:grid-cols-12 sm:items-center sm:gap-3"
              >
                <div className="flex items-center justify-between gap-2 sm:contents">
                  <div className="flex items-center gap-2.5 min-w-0 sm:col-span-6">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: agent.color }}
                      aria-hidden="true"
                    />
                    <span className="font-mono text-[#9BB0C9] shrink-0">{agent.id}</span>
                    <span className="text-[#E2ECF7] font-medium truncate">{agent.name}</span>
                  </div>
                  <div className={`font-medium whitespace-nowrap shrink-0 sm:col-span-2 ${AGENT_STATUS_COLOR[agent.status]}`}>
                    {agent.status}
                  </div>
                </div>
                <div className="pl-5 text-[11px] text-[#8FA4BE] sm:pl-0 sm:text-xs sm:col-span-4 sm:truncate">
                  {agent.summary}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="xl:col-span-6 rounded-xl bg-[#0E1B2D] border border-[#20334D] p-5 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-2">
            <div>
              <h2 className="text-[15px] font-bold tracking-[0.02em] text-white">
                INVESTIGATION REVIEW QUEUE
              </h2>
              <p className="text-[11px] text-[#8FA4BE] mt-0.5">
                Synthetic cyber-fraud scenario
              </p>
            </div>
          </div>

          <div className="divide-y divide-[#1C3048] flex-1">
            {queueItems.map((item) => {
              const resolved = item.status !== 'pending';
              return (
                <div
                  key={item.id}
                  className="grid grid-cols-12 items-center gap-3 py-3 text-xs"
                >
                  <div className="col-span-4 sm:col-span-3 font-mono text-[#DCE8F5] whitespace-nowrap">
                    {item.caseId}
                  </div>
                  <div className="col-span-5 sm:col-span-6 min-w-0">
                    <p className="text-[13px] font-medium text-white truncate">{item.title}</p>
                    <p className="text-[11px] text-[#8FA4BE] truncate mt-0.5">
                      {resolved
                        ? `${item.status.replace('_', ' ')} by ${item.decisionBy ?? 'Reviewer'}`
                        : item.subtitle}
                    </p>
                  </div>
                  <div className="col-span-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => onReviewItem(item)}
                      className={`px-3.5 py-1.5 rounded-md text-[11px] font-semibold tracking-[0.04em] transition-colors whitespace-nowrap ${
                        item.status === 'approved'
                          ? 'bg-[#12322D] text-[#22D399] hover:bg-[#17413A]'
                          : item.status === 'rejected'
                            ? 'bg-[#331B24] text-[#F08896] hover:bg-[#41222E]'
                            : item.status === 'follow_up'
                              ? 'bg-[#312817] text-[#F2B84B] hover:bg-[#3F341E]'
                              : 'bg-[#1A2F48] hover:bg-[#234063] text-[#F2B84B]'
                      }`}
                      aria-label={`Review ${item.caseId} ${item.title}`}
                    >
                      {item.status === 'pending'
                        ? 'REVIEW'
                        : item.status === 'approved'
                          ? 'APPROVED'
                          : item.status === 'rejected'
                            ? 'REJECTED'
                            : 'FOLLOW-UP'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom 2-column row: Entity Relationship Graph + Investigation Timeline */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-6 rounded-xl bg-[#0E1B2D] border border-[#20334D] p-5 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-1">
            <div>
              <h2 className="text-[15px] font-bold tracking-[0.02em] text-white">
                ENTITY RELATIONSHIP GRAPH
              </h2>
              <p className="text-[11px] text-[#8FA4BE] mt-0.5">
                Illustrative links; each edge must cite evidence
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('graph')}
              className="text-xs font-medium text-[#1EC3F2] hover:underline whitespace-nowrap shrink-0 mt-0.5"
            >
              Expand graph
            </button>
          </div>
          <EntityGraphCanvas
            entities={workspace.entities}
            edges={workspace.edges}
            evidence={workspace.evidence}
            compact
            onInspectEvidence={onInspectEvidence}
          />
        </div>

        <div className="xl:col-span-6 rounded-xl bg-[#0E1B2D] border border-[#20334D] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-4 mb-2">
              <div>
                <h2 className="text-[15px] font-bold tracking-[0.02em] text-white">
                  INVESTIGATION TIMELINE
                </h2>
                <p className="text-[11px] text-[#8FA4BE] mt-0.5">
                  Extracted events awaiting investigator validation
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('timeline')}
                className="text-xs font-medium text-[#1EC3F2] hover:underline whitespace-nowrap shrink-0 mt-0.5"
              >
                Full timeline
              </button>
            </div>
            <TimelineStrip
              events={workspace.timeline}
              evidence={workspace.evidence}
              compact
              onInspectEvidence={onInspectEvidence}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
