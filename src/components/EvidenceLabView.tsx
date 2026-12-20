import React, { useEffect, useState } from 'react';
import { Upload, ShieldCheck, AlertTriangle, X, FileCheck2 } from 'lucide-react';
import type { WorkspacePayload } from '../types/domain';
import { validateEvidenceUpload } from '../lib/forensics';

interface EvidenceLabViewProps {
  workspace: WorkspacePayload;
  initialCaseFilter?: string;
  initialEvidenceId?: string;
  onUploadEvidence: (input: { caseId: string; fileName: string; content: string }) => Promise<void>;
  onVerifyEvidence: (evidenceId: string, candidateContent?: string) => Promise<{
    integrityStatus: 'Verified' | 'Mismatch';
    recomputedSha256: string;
  }>;
}

export function EvidenceLabView({
  workspace,
  initialCaseFilter = 'All',
  initialEvidenceId,
  onUploadEvidence,
  onVerifyEvidence,
}: EvidenceLabViewProps) {
  const [caseFilter, setCaseFilter] = useState(initialCaseFilter);
  const [selectedId, setSelectedId] = useState(
    initialEvidenceId || workspace.evidence[0]?.id || '',
  );
  const [uploadOpen, setUploadOpen] = useState(false);

  const [targetCaseId, setTargetCaseId] = useState(
    initialCaseFilter !== 'All' ? initialCaseFilter : workspace.cases[0]?.id || 'CASE-2026-014',
  );
  const [fileName, setFileName] = useState('synthetic_transfer_note.txt');
  const [content, setContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (initialEvidenceId) {
      setSelectedId(initialEvidenceId);
      setVerifyFeedback(null);
    }
  }, [initialEvidenceId]);

  const filtered =
    caseFilter === 'All'
      ? workspace.evidence
      : workspace.evidence.filter((e) => e.caseId === caseFilter);

  const active =
    filtered.find((e) => e.id === selectedId) ??
    workspace.evidence.find((e) => e.id === selectedId) ??
    filtered[0] ??
    null;

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    try {
      const text = await file.text();
      setContent(text.slice(0, 50000));
    } catch {
      setError('Could not read file text in browser. Paste synthetic text below instead.');
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const sizeBytes = new Blob([content]).size;
    const check = validateEvidenceUpload({ fileName, sizeBytes, content });
    if (!check.valid) {
      setError(check.error || 'Evidence validation failed.');
      return;
    }
    setSubmitting(true);
    try {
      await onUploadEvidence({ caseId: targetCaseId, fileName, content });
      setContent('');
      setUploadOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload evidence.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (simulateTamper: boolean) => {
    if (!active) return;
    setVerifyFeedback(null);
    const res = await onVerifyEvidence(
      active.id,
      simulateTamper ? `${active.content}\n[modified-byte]` : undefined,
    );
    setVerifyFeedback(
      res.integrityStatus === 'Verified'
        ? `Match confirmed — SHA-256 ${res.recomputedSha256.slice(0, 16)}… matches original intake digest.`
        : `Tamper detected — recomputed SHA-256 ${res.recomputedSha256.slice(0, 16)}… differs from intake record.`,
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-white">Evidence Lab</h1>
          <p className="text-sm text-[#8FA4BE] mt-1">
            Immutable synthetic uploads, SHA-256 integrity checks, custody log, and source snippets
          </p>
        </div>
        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1BA8D4] hover:bg-[#22BBE8] text-[#05101D] text-sm font-semibold transition-colors whitespace-nowrap"
        >
          <Upload className="w-4 h-4" />
          <span>Add Evidence</span>
        </button>
      </div>

      {/* Filter by case */}
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="ev-case-filter" className="text-xs text-[#8FA4BE]">
          Filter by case:
        </label>
        <select
          id="ev-case-filter"
          value={caseFilter}
          onChange={(e) => setCaseFilter(e.target.value)}
          className="h-9 px-3 rounded-md bg-[#0E1B2D] border border-[#20334D] text-xs text-white focus:border-[#1EC3F2] focus:outline-none"
        >
          <option value="All">All Cases ({workspace.evidence.length})</option>
          {workspace.cases.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id} — {c.title}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-6 cx-glass rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1A2D45] text-[11px] font-semibold tracking-[0.05em] text-[#7D95B2]">
                  <th className="py-3 px-4">FILE</th>
                  <th className="py-3 px-4">CASE</th>
                  <th className="py-3 px-4">INTEGRITY</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#18273C] text-xs">
                {filtered.map((ev) => {
                  const selected = active?.id === ev.id;
                  return (
                    <tr
                      key={ev.id}
                      onClick={() => {
                        setSelectedId(ev.id);
                        setVerifyFeedback(null);
                      }}
                      className={`cursor-pointer transition-colors ${
                        selected ? 'bg-[#12263E]' : 'hover:bg-[#112034]'
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <p className="font-mono text-white">{ev.fileName}</p>
                        <p className="text-[11px] text-[#7D95B2] mt-0.5 tabular-nums">
                          {ev.fileType} · {ev.sizeBytes} B · {ev.uploadedBy}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[#1EC3F2] whitespace-nowrap">
                        {ev.caseId}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={
                            ev.integrityStatus === 'Verified'
                              ? 'text-[#22D399] font-medium'
                              : 'text-[#E86B78] font-medium'
                          }
                        >
                          {ev.integrityStatus}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-10 px-4 text-center text-sm text-[#8FA4BE]">
                      No evidence items attached to this case yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Inspector */}
        <aside className="xl:col-span-6 cx-glass rounded-xl p-6 space-y-5">
          {active ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#8FA4BE] mb-1">
                    <span className="font-mono text-[#1EC3F2]">{active.id}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{active.caseId}</span>
                  </div>
                  <h2 className="text-base font-semibold text-white font-mono break-all">
                    {active.fileName}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleVerify(false)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#12322D] hover:bg-[#19453E] text-[#22D399] text-xs font-medium whitespace-nowrap"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Verify SHA-256</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleVerify(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#331B24] hover:bg-[#442430] text-[#F08896] text-xs font-medium whitespace-nowrap"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Test Tamper</span>
                  </button>
                </div>
              </div>

              <div className="rounded-lg bg-[#081322] border border-[#1A2A40] px-3.5 py-2.5 text-xs space-y-1">
                <span className="text-[#70859F] block">Recorded Intake SHA-256</span>
                <code className="font-mono text-[#C5D5E8] break-all block">{active.sha256}</code>
              </div>

              {verifyFeedback && (
                <div
                  role="status"
                  className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                    verifyFeedback.startsWith('Match')
                      ? 'bg-[#0F2A24] border-[#1F5A4C] text-[#66E5BE]'
                      : 'bg-[#2B1620] border-[#7A3042] text-[#F5A8B2]'
                  }`}
                >
                  {verifyFeedback}
                </div>
              )}

              <div className="space-y-2">
                <h3 className="text-xs font-semibold tracking-[0.04em] text-[#B8CAE0]">
                  EXTRACTED CONTENT (WITH SOURCE COORDINATES)
                </h3>
                <div className="rounded-lg bg-[#081322] border border-[#1A2A40] divide-y divide-[#152236] max-h-56 overflow-y-auto">
                  {active.extractedSnippets.map((snip) => (
                    <div key={snip.id} className="px-3.5 py-2 text-xs flex gap-3">
                      <span className="font-mono text-[#1EC3F2] whitespace-nowrap shrink-0">
                        {snip.sourceLocation}
                      </span>
                      <span className="text-[#C5D5E8] break-words">{snip.text}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-[#18273C]">
                <h3 className="text-xs font-semibold tracking-[0.04em] text-[#B8CAE0]">
                  CHAIN OF CUSTODY
                </h3>
                <ul className="space-y-2 text-xs">
                  {active.custodyHistory.map((evt) => (
                    <li key={evt.id} className="flex items-start gap-2.5 text-[#9BB0C9]">
                      <FileCheck2 className="w-3.5 h-3.5 text-[#22D399] shrink-0 mt-0.5" />
                      <div>
                        <span className="text-white font-medium">{evt.action}</span> by {evt.actor}
                        <span className="text-[#70859F] ml-1.5 font-mono tabular-nums">
                          {new Date(evt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <p className="text-[#7D95B2] mt-0.5">{evt.notes}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <p className="text-sm text-[#8FA4BE]">Select an evidence file to inspect its digest and snippets.</p>
          )}
        </aside>
      </div>

      {/* Add Evidence Modal */}
      {uploadOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-evidence-title"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#0E1B2D] border border-[#223854] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 id="add-evidence-title" className="text-lg font-semibold text-white">
                Add Synthetic Evidence
              </h2>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                aria-label="Close evidence upload dialog"
                className="w-9 h-9 flex items-center justify-center rounded-md text-[#8FA4BE] hover:text-white hover:bg-[#172840]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpload} className="space-y-4" noValidate>
              <div>
                <label htmlFor="ev-case" className="block text-xs font-medium text-[#B8CAE0] mb-1.5">
                  Case ID
                </label>
                <select
                  id="ev-case"
                  value={targetCaseId}
                  onChange={(e) => setTargetCaseId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#081322] border border-[#243954] text-sm text-white"
                >
                  {workspace.cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id} — {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="ev-file-picker" className="block text-xs font-medium text-[#B8CAE0] mb-1.5">
                  Load local synthetic file (TXT, CSV, JSON, LOG)
                </label>
                <input
                  id="ev-file-picker"
                  type="file"
                  accept=".txt,.csv,.json,.log,.pdf"
                  onChange={handleFilePick}
                  className="block w-full text-xs text-[#9BB0C9] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-[#1A2F48] file:text-[#1EC3F2] hover:file:bg-[#234063]"
                />
              </div>

              <div>
                <label htmlFor="ev-filename" className="block text-xs font-medium text-[#B8CAE0] mb-1.5">
                  File Name
                </label>
                <input
                  id="ev-filename"
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="email_sample.txt"
                  className="w-full h-10 px-3 rounded-lg bg-[#081322] border border-[#243954] text-sm font-mono text-white"
                  required
                />
              </div>

              <div>
                <label htmlFor="ev-content" className="block text-xs font-medium text-[#B8CAE0] mb-1.5">
                  Synthetic Text / CSV / Log Content
                </label>
                <textarea
                  id="ev-content"
                  rows={5}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="From: ops@demo.example&#10;TXN-9012 USD 6400.00 ACCT-4402 DEV-99K"
                  className="w-full px-3 py-2 rounded-lg bg-[#081322] border border-[#243954] text-xs font-mono text-white focus:border-[#1EC3F2] focus:outline-none resize-none"
                  required
                />
              </div>

              {error && (
                <div role="alert" className="rounded-lg bg-[#2B1620] border border-[#7A3042] px-3 py-2 text-xs text-[#F5A8B2]">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[#16263B] hover:bg-[#1E334E] text-xs font-medium text-[#C5D5E8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-[#1BA8D4] hover:bg-[#22BBE8] disabled:opacity-60 text-[#05101D] text-xs font-semibold"
                >
                  {submitting ? 'Hashing & Saving...' : 'Validate & Hash'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
