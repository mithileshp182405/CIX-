import React, { useState } from 'react';
import { X, CheckCircle2, XCircle, Clock } from 'lucide-react';
import type { AuthUser, ReviewDecision, ReviewQueueItem } from '../types/domain';

interface ReviewModalProps {
  item: ReviewQueueItem | null;
  user: AuthUser;
  onClose: () => void;
  onSubmit: (reviewId: string, decision: ReviewDecision, note: string) => Promise<void>;
  onOpenEvidence?: (evidenceId: string) => void;
}

export function ReviewModal({
  item,
  user,
  onClose,
  onSubmit,
  onOpenEvidence,
}: ReviewModalProps) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!item) return null;

  const needsSupervisor = item.category === 'Report Draft';
  const canApproveReport = user.role === 'admin' || user.role === 'supervisor';

  const handleDecision = async (decision: ReviewDecision) => {
    setError(null);
    setBusy(true);
    try {
      await onSubmit(item.id, decision, note);
      setNote('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save review decision.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-modal-title"
    >
      <div className="w-full max-w-lg cx-glass rounded-2xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#8FA4BE] mb-1">
              <span className="font-mono text-[#1EC3F2]">{item.caseId}</span>
              <span aria-hidden="true">·</span>
              <span>{item.category}</span>
            </div>
            <h2 id="review-modal-title" className="text-lg font-semibold text-white">
              {item.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review dialog"
            className="w-9 h-9 flex items-center justify-center rounded-md text-[#8FA4BE] hover:text-white hover:bg-[#172840]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[#C4D3E6] leading-relaxed">{item.detail}</p>

        <div className="rounded-lg bg-[#081322] border border-[#1A2A40] px-4 py-3 text-xs space-y-1">
          <div className="flex justify-between gap-2">
            <span className="text-[#70859F]">Requested by</span>
            <span className="text-[#DCE8F5]">{item.requestedBy}</span>
          </div>
          {item.evidenceId && (
            <div className="flex justify-between gap-2 items-center pt-1">
              <span className="text-[#70859F]">Linked evidence</span>
              {onOpenEvidence ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenEvidence(item.evidenceId!);
                  }}
                  className="font-mono text-[#1EC3F2] hover:underline"
                >
                  {item.evidenceId}
                </button>
              ) : (
                <span className="font-mono text-[#DCE8F5]">{item.evidenceId}</span>
              )}
            </div>
          )}
        </div>

        {needsSupervisor && !canApproveReport && (
          <div className="rounded-lg bg-[#2B2214] border border-[#6E5322] px-3.5 py-2.5 text-xs text-[#F4D08B]">
            Formal approval of a report draft requires a Supervisor or Workspace Admin role. You may
            still reject or mark for follow-up.
          </div>
        )}

        <div>
          <label htmlFor="review-note" className="block text-xs font-medium text-[#B8CAE0] mb-1.5">
            Reviewer Note
          </label>
          <textarea
            id="review-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Document basis for verification, rejection, or follow-up..."
            className="w-full rounded-lg bg-[#081322] border border-[#243954] px-3 py-2 text-sm text-white placeholder-[#566C87] focus:border-[#1EC3F2] focus:outline-none resize-none"
          />
        </div>

        {error && (
          <div role="alert" className="rounded-lg bg-[#2B1620] border border-[#7A3042] px-3.5 py-2.5 text-xs text-[#F5A8B2]">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#18273C]">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDecision('rejected')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#291820] hover:bg-[#3A202B] text-[#F28D9A] border border-[#5D2A37] text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <XCircle className="w-3.5 h-3.5" />
            <span>Reject</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDecision('follow_up')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#292214] hover:bg-[#392F1A] text-[#F2C76E] border border-[#5A4720] text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Follow-Up</span>
          </button>
          <button
            type="button"
            disabled={busy || (needsSupervisor && !canApproveReport)}
            onClick={() => handleDecision('approved')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1BA8D4] hover:bg-[#22BBE8] disabled:opacity-45 text-[#05101D] text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Approve Lead</span>
          </button>
        </div>
      </div>
    </div>
  );
}
