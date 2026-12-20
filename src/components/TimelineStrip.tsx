import React, { useState } from 'react';
import type { EvidenceRecord, TimelineEvent } from '../types/domain';

interface TimelineStripProps {
  events: TimelineEvent[];
  evidence: EvidenceRecord[];
  compact?: boolean;
  onInspectEvidence?: (evidenceId: string) => void;
}

export function TimelineStrip({
  events,
  evidence,
  compact = false,
  onInspectEvidence,
}: TimelineStripProps) {
  const displayEvents = compact
    ? events.filter((e) => e.caseId === 'CASE-2026-014').slice(0, 4)
    : events;
  const [selectedId, setSelectedId] = useState<string | null>(
    compact ? null : displayEvents[0]?.id ?? null,
  );

  const active = displayEvents.find((e) => e.id === selectedId) ?? null;
  const sourceEv = active ? evidence.find((ev) => ev.id === active.evidenceId) ?? null : null;

  return (
    <div className="space-y-2.5">
      <div className={compact ? 'pt-5 pb-1' : 'pt-4 pb-2 overflow-x-auto'}>
        <div className={compact ? 'relative px-2' : 'relative px-4 min-w-[540px]'}>
          {/* Horizontal slate track matching reference PNG */}
          <div
            className="absolute left-2 right-2 top-[9px] h-[3px] bg-[#415975] rounded-full"
            aria-hidden="true"
          />

          <div
            className={
              compact
                ? 'relative grid grid-cols-4 gap-2'
                : 'relative flex items-start justify-between gap-6'
            }
          >
            {displayEvents.map((ev) => {
              const isSelected = active?.id === ev.id;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setSelectedId(isSelected ? null : ev.id)}
                  className="group flex flex-col items-center text-center focus:outline-none min-w-[72px]"
                  aria-label={`${ev.timeLabel} ${ev.title}`}
                >
                  <span
                    className={`w-[20px] h-[20px] rounded-full bg-[#1EC3F2] border-[3px] transition-transform ${
                      isSelected
                        ? 'border-white scale-110'
                        : 'border-[#D9F3FC] group-hover:scale-105'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="mt-3 text-sm font-medium text-[#1EC3F2] font-mono tabular-nums">
                    {ev.timeLabel}
                  </span>
                  <span className="mt-1.5 text-xs text-[#E2ECF7] font-medium whitespace-nowrap">
                    {ev.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {compact ? (
        active ? (
          <div className="rounded-lg bg-[#081322] border border-[#1E334D] px-3 py-2 text-xs text-[#C5D5E8] flex items-center justify-between gap-3">
            <div className="min-w-0 truncate">
              <span className="font-mono text-[#1EC3F2] mr-1.5">{active.timeLabel}</span>
              <span className="text-white font-medium">{active.detail}</span>
            </div>
            {sourceEv && onInspectEvidence && (
              <button
                type="button"
                onClick={() => onInspectEvidence(sourceEv.id)}
                className="text-[#1EC3F2] hover:underline whitespace-nowrap shrink-0 font-medium"
              >
                Source
              </button>
            )}
          </div>
        ) : (
          <p className="text-xs text-[#8FA4BE] pt-3">
            All displayed records are synthetic demo data.
          </p>
        )
      ) : (
        <div className="space-y-2 pt-2 border-t border-[#18273C]">
          {displayEvents.map((ev) => {
            const evFile = evidence.find((f) => f.id === ev.evidenceId);
            const isSelected = active?.id === ev.id;
            return (
              <div
                key={ev.id}
                onClick={() => setSelectedId(ev.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedId(ev.id);
                  }
                }}
                className={`rounded-lg border p-4 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#102438] border-[#25587F]'
                    : 'bg-[#081322] border-[#1A2A40] hover:border-[#29405E]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-mono text-[#1EC3F2] font-semibold tabular-nums">
                      {ev.timeLabel}
                    </span>
                    <span className="text-sm font-semibold text-white">{ev.title}</span>
                    <span className="text-[#70859F]">·</span>
                    <span className="font-mono text-[#8FA4BE]">{ev.caseId}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className={ev.verified ? 'text-[#22D399]' : 'text-[#F2B84B]'}>
                      {ev.verified ? 'Verified' : 'Awaiting Validation'}
                    </span>
                    {evFile && onInspectEvidence && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectEvidence(evFile.id);
                        }}
                        className="text-[#1EC3F2] hover:underline ml-2 whitespace-nowrap"
                      >
                        Open {evFile.fileName}
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-sm text-[#B8CAE0] mt-1.5">{ev.detail}</p>
                <p className="text-xs text-[#70859F] mt-1.5">
                  Source coordinate: {ev.sourceLocation} · Timezone note: {ev.timezoneNote}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
