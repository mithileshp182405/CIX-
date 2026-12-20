import React, { useMemo, useState } from 'react';
import type { EntityEdge, EntityKind, EntityNode, EvidenceRecord } from '../types/domain';

interface EntityGraphCanvasProps {
  entities: EntityNode[];
  edges: EntityEdge[];
  evidence: EvidenceRecord[];
  compact?: boolean;
  onInspectEvidence?: (evidenceId: string) => void;
}

const KIND_COLORS: Record<EntityKind, string> = {
  Account: '#1EC3F2',
  Email: '#8B7BF6',
  Device: '#22D399',
  Transaction: '#F2B84B',
  IP: '#E86B78',
  Domain: '#94A3B8',
};

export function EntityGraphCanvas({
  entities,
  edges,
  evidence,
  compact = false,
  onInspectEvidence,
}: EntityGraphCanvasProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(compact ? null : entities[0]?.id ?? null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<string>('All');

  const visibleEntities = useMemo(() => {
    const base = compact ? entities.filter((e) => e.caseId === 'CASE-2026-014').slice(0, 4) : entities;
    if (kindFilter === 'All') return base;
    return base.filter((e) => e.kind === kindFilter);
  }, [entities, compact, kindFilter]);

  const visibleIds = useMemo(() => new Set(visibleEntities.map((e) => e.id)), [visibleEntities]);

  const visibleEdges = useMemo(
    () => edges.filter((edge) => visibleIds.has(edge.sourceId) && visibleIds.has(edge.targetId)),
    [edges, visibleIds],
  );

  const selectedNode = visibleEntities.find((e) => e.id === selectedNodeId) ?? null;
  const selectedEdge = visibleEdges.find((e) => e.id === selectedEdgeId) ?? null;

  const activeEvidenceId = selectedEdge?.evidenceId ?? selectedNode?.sourceEvidenceId ?? null;
  const activeEvidence = activeEvidenceId ? evidence.find((ev) => ev.id === activeEvidenceId) ?? null : null;

  const viewBox = compact ? '95 28 485 262' : '40 20 680 270';

  return (
    <div className="space-y-4">
      {!compact && (
        <div className="flex flex-wrap items-center gap-2">
          {['All', 'Account', 'Email', 'Device', 'Transaction', 'IP'].map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => {
                setKindFilter(kind);
                setSelectedEdgeId(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                kindFilter === kind
                  ? 'bg-[#12314A] text-[#22C3F0] border border-[#23567D]'
                  : 'bg-[#081322] text-[#8FA4BE] border border-[#1B2D45] hover:text-white'
              }`}
            >
              {kind}
            </button>
          ))}
        </div>
      )}

      <div className={compact ? 'relative' : 'grid grid-cols-1 xl:grid-cols-12 gap-5 items-start'}>
        <div
          className={
            compact
              ? 'w-full'
              : 'xl:col-span-8 rounded-lg bg-[#081322] border border-[#1A2A40] p-3 overflow-x-auto'
          }
        >
          <svg
            viewBox={viewBox}
            className={compact ? 'w-full h-[148px] select-none' : 'w-full h-[360px] min-w-[520px] select-none'}
            role="img"
            aria-label="Entity relationship graph showing linked accounts, emails, devices, and transactions"
            data-testid="entity-relationship-graph"
          >
            {/* Edges */}
            {visibleEdges.map((edge) => {
              const source = visibleEntities.find((n) => n.id === edge.sourceId);
              const target = visibleEntities.find((n) => n.id === edge.targetId);
              if (!source || !target) return null;
              const isSelected = selectedEdgeId === edge.id;
              return (
                <g key={edge.id}>
                  <line
                    x1={source.x}
                    y1={source.y}
                    x2={target.x}
                    y2={target.y}
                    stroke={isSelected ? '#1EC3F2' : '#4E627A'}
                    strokeWidth={isSelected ? 3.2 : 2.1}
                    strokeLinecap="round"
                  />
                  {!compact && (
                    <line
                      x1={source.x}
                      y1={source.y}
                      x2={target.x}
                      y2={target.y}
                      stroke="transparent"
                      strokeWidth={16}
                      className="cursor-pointer"
                      onClick={() => {
                        setSelectedEdgeId(edge.id);
                        setSelectedNodeId(null);
                      }}
                    />
                  )}
                </g>
              );
            })}

            {/* Hollow ring nodes matching reference visual */}
            {visibleEntities.map((node) => {
              const stroke = KIND_COLORS[node.kind] || '#8FA4BE';
              const isSelected = selectedNodeId === node.id;
              const radius = compact ? 27 : 26;
              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${node.label}: ${node.value}`}
                  className="cursor-pointer focus:outline-none"
                  onClick={() => {
                    setSelectedNodeId(node.id);
                    setSelectedEdgeId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedNodeId(node.id);
                      setSelectedEdgeId(null);
                    }
                  }}
                >
                  {isSelected && (
                    <circle r={radius + 6} fill="none" stroke={stroke} strokeOpacity="0.35" strokeWidth="2" />
                  )}
                  <circle
                    r={radius}
                    fill="#0E1B2D"
                    stroke={stroke}
                    strokeWidth={isSelected ? 3.5 : 2.6}
                  />
                  <text
                    x={0}
                    y={radius + 20}
                    textAnchor="middle"
                    fill="#E2ECF7"
                    fontSize={compact ? '12.5' : '12'}
                    fontWeight="500"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {node.label}
                  </text>
                  {!compact && (
                    <text
                      x={0}
                      y={radius + 35}
                      textAnchor="middle"
                      fill="#7D95B2"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {node.value.length > 22 ? `${node.value.slice(0, 20)}…` : node.value}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {compact && (selectedNode || selectedEdge) && (
            <div className="mt-2 rounded-lg bg-[#081322] border border-[#1E334D] px-3 py-2 text-xs text-[#C5D5E8] flex items-center justify-between gap-2">
              <div className="min-w-0 truncate">
                <span className="font-semibold text-white">
                  {selectedNode ? `${selectedNode.label}: ${selectedNode.value}` : selectedEdge?.relation}
                </span>
                {activeEvidence && (
                  <span className="text-[#8FA4BE]"> · {activeEvidence.fileName}</span>
                )}
              </div>
              {activeEvidence && onInspectEvidence && (
                <button
                  type="button"
                  onClick={() => onInspectEvidence(activeEvidence.id)}
                  className="text-[#22C3F0] hover:underline whitespace-nowrap shrink-0 font-medium"
                >
                  Open source
                </button>
              )}
            </div>
          )}
        </div>

        {!compact && (
          <aside className="xl:col-span-4 rounded-lg bg-[#081322] border border-[#1A2A40] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Source Provenance Inspector</h3>
            {selectedNode ? (
              <div className="space-y-3 text-xs">
                <div>
                  <span className="text-[#70859F] block mb-0.5">Selected Entity</span>
                  <span className="text-base font-semibold text-white font-mono">{selectedNode.value}</span>
                </div>
                <div className="flex items-center gap-2 text-[#9BB0C9]">
                  <span>{selectedNode.kind}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedNode.caseId}</span>
                  <span aria-hidden="true">·</span>
                  <span className={selectedNode.verified ? 'text-[#22D399]' : 'text-[#F2B84B]'}>
                    {selectedNode.verified ? 'Verified' : 'Candidate Lead'}
                  </span>
                </div>
                <div className="pt-3 border-t border-[#18273C] space-y-1.5">
                  <span className="text-[#70859F] block">Cited Evidence Source</span>
                  <p className="text-[#DCE8F5] font-mono">
                    {activeEvidence?.fileName ?? selectedNode.sourceEvidenceId}
                  </p>
                  <p className="text-[#8FA4BE]">Location: {selectedNode.sourceLocation}</p>
                </div>
                {activeEvidence && onInspectEvidence && (
                  <button
                    type="button"
                    onClick={() => onInspectEvidence(activeEvidence.id)}
                    className="w-full py-2 px-3 rounded-md bg-[#12314A] hover:bg-[#194263] text-[#22C3F0] text-xs font-medium transition-colors"
                  >
                    Inspect Source Evidence
                  </button>
                )}
              </div>
            ) : selectedEdge ? (
              <div className="space-y-3 text-xs">
                <div>
                  <span className="text-[#70859F] block mb-0.5">Candidate Relationship</span>
                  <span className="text-sm font-semibold text-white">{selectedEdge.relation}</span>
                </div>
                <div className="flex items-center gap-2 text-[#9BB0C9]">
                  <span>Confidence: {selectedEdge.confidence}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedEdge.caseId}</span>
                </div>
                <div className="pt-3 border-t border-[#18273C] space-y-1.5">
                  <span className="text-[#70859F] block">Supporting Citation</span>
                  <p className="text-[#DCE8F5] font-mono">
                    {activeEvidence?.fileName ?? selectedEdge.evidenceId}
                  </p>
                  <p className="text-[#8FA4BE]">Location: {selectedEdge.sourceLocation}</p>
                </div>
                {activeEvidence && onInspectEvidence && (
                  <button
                    type="button"
                    onClick={() => onInspectEvidence(activeEvidence.id)}
                    className="w-full py-2 px-3 rounded-md bg-[#12314A] hover:bg-[#194263] text-[#22C3F0] text-xs font-medium transition-colors"
                  >
                    Inspect Source Evidence
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#8FA4BE] leading-relaxed">
                Select any node or connecting edge on the graph to verify its source evidence file,
                row/line coordinate, and verification status.
              </p>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
