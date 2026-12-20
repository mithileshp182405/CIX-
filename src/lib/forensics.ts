import type {
  AgentCitation,
  AgentId,
  AuditLogEntry,
  CasePriority,
  CaseRecord,
  EvidenceFileType,
  EvidenceRecord,
  ExtractedSnippet,
  ReportRecord,
  ReviewQueueItem,
  UserRole,
} from '../types/domain.ts';

const ALLOWED_EXTENSIONS = new Set<EvidenceFileType>(['PDF', 'TXT', 'CSV', 'JSON', 'LOG', 'PNG', 'JPG']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Workspace Admin',
  supervisor: 'Supervisor',
  investigator: 'Lead Investigator',
  analyst: 'Forensic Analyst',
};

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  admin: ['Create & manage cases', 'Upload & verify evidence', 'Run restricted agents', 'Approve/reject leads & reports', 'View full security audit log'],
  supervisor: ['Create & manage cases', 'Upload & verify evidence', 'Run restricted agents', 'Approve/reject leads & reports', 'View audit log'],
  investigator: ['Create & manage cases', 'Upload & verify evidence', 'Run restricted agents', 'Review candidate leads', 'Draft reports'],
  analyst: ['View assigned cases', 'Upload & verify evidence', 'Run AG01–AG06 read-only', 'Flag leads for review'],
};

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function validateEmail(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed) && trimmed.length <= 120;
}

export function validateAuthRegistration(input: {
  name: string;
  email: string;
  password: string;
}): ValidationResult {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 80) {
    return { valid: false, error: 'Full name must be between 2 and 80 characters.' };
  }
  if (!validateEmail(input.email)) {
    return { valid: false, error: 'Enter a valid work or demo email address.' };
  }
  if (typeof input.password !== 'string' || input.password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (input.password.length > 128) {
    return { valid: false, error: 'Password must be 128 characters or fewer.' };
  }
  return { valid: true };
}

export interface PasswordStrength {
  score: number; // 0-4
  label: 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  checks: {
    length: boolean;
    uppercase: boolean;
    number: boolean;
    symbol: boolean;
  };
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  const checks = {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    number: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };
  const score = Object.values(checks).filter(Boolean).length;
  const label: PasswordStrength['label'] =
    score >= 4 ? 'Very Strong' : score === 3 ? 'Strong' : score === 2 ? 'Fair' : 'Weak';
  return { score, label, checks };
}

export function validateClearancePin(pin: string): ValidationResult {
  if (!/^\d{4,6}$/.test(pin.trim())) {
    return { valid: false, error: 'Clearance PIN must be 4 to 6 numeric digits.' };
  }
  if (/^(\d)\1+$/.test(pin.trim())) {
    return { valid: false, error: 'Avoid repeating the same digit for your Clearance PIN.' };
  }
  return { valid: true };
}

export function validateCaseInput(input: {
  title: string;
  type: string;
  priority: CasePriority;
  summary: string;
}): ValidationResult {
  if (!input.title || input.title.trim().length < 4 || input.title.trim().length > 100) {
    return { valid: false, error: 'Case title must be between 4 and 100 characters.' };
  }
  if (!input.type || input.type.trim().length < 2) {
    return { valid: false, error: 'Select or enter a valid case category.' };
  }
  const validPriorities: CasePriority[] = ['Critical', 'High', 'Medium', 'Low'];
  if (!validPriorities.includes(input.priority)) {
    return { valid: false, error: 'Select a valid case priority.' };
  }
  if (!input.summary || input.summary.trim().length < 10) {
    return { valid: false, error: 'Provide at least a short 10-character case summary.' };
  }
  return { valid: true };
}

export function inferEvidenceFileType(fileName: string): EvidenceFileType | null {
  const parts = fileName.trim().toUpperCase().split('.');
  if (parts.length < 2) return null;
  const ext = parts[parts.length - 1] as EvidenceFileType;
  return ALLOWED_EXTENSIONS.has(ext) ? ext : null;
}

export function validateEvidenceUpload(input: {
  fileName: string;
  sizeBytes: number;
  content: string;
}): ValidationResult {
  const trimmedName = input.fileName.trim();
  if (!trimmedName || trimmedName.length > 120) {
    return { valid: false, error: 'File name must be between 1 and 120 characters.' };
  }
  if (trimmedName.includes('..') || trimmedName.includes('/') || trimmedName.includes('\\')) {
    return { valid: false, error: 'File name cannot contain path traversal characters.' };
  }
  const ext = inferEvidenceFileType(trimmedName);
  if (!ext) {
    return {
      valid: false,
      error: 'Unsupported file type. Allowed formats: PDF, TXT, CSV, JSON, LOG, PNG, JPG.',
    };
  }
  if (input.sizeBytes <= 0) {
    return { valid: false, error: 'Evidence file or content cannot be empty.' };
  }
  if (input.sizeBytes > MAX_UPLOAD_BYTES) {
    return { valid: false, error: 'File exceeds the 5 MB demo upload limit.' };
  }
  if (input.content.length > 100000) {
    return { valid: false, error: 'Extracted text preview exceeds the 100,000-character limit.' };
  }
  return { valid: true };
}

export function generateNextCaseId(existingCases: Pick<CaseRecord, 'id'>[], year = 2026): string {
  const prefix = `CASE-${year}-`;
  let maxNum = 0;
  for (const c of existingCases) {
    if (c.id.startsWith(prefix)) {
      const parsed = Number.parseInt(c.id.slice(prefix.length), 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

export function computeIntegrityState(expectedSha256: string, actualSha256: string): 'Verified' | 'Mismatch' {
  return expectedSha256.trim().toLowerCase() === actualSha256.trim().toLowerCase()
    ? 'Verified'
    : 'Mismatch';
}

export interface ExtractedEntityCandidate {
  kind: 'Email' | 'IP' | 'Transaction' | 'Account' | 'Device';
  value: string;
  sourceLocation: string;
}

export function extractSnippetsFromText(content: string, fileType: EvidenceFileType): ExtractedSnippet[] {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const unit = fileType === 'CSV' ? 'Row' : fileType === 'PDF' ? 'Page 1 · Line' : 'Line';
  return lines.slice(0, 12).map((line, index) => ({
    id: `snip-${index + 1}`,
    sourceLocation: `${unit} ${index + 1}`,
    text: line.slice(0, 260),
  }));
}

export function extractEntitiesFromText(
  content: string,
  fileType: EvidenceFileType,
): ExtractedEntityCandidate[] {
  const lines = content.split(/\r?\n/);
  const unit = fileType === 'CSV' ? 'Row' : 'Line';
  const found: ExtractedEntityCandidate[] = [];
  const seen = new Set<string>();

  const pushUnique = (kind: ExtractedEntityCandidate['kind'], value: string, location: string) => {
    const key = `${kind}:${value.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      found.push({ kind, value, sourceLocation: location });
    }
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) return;
    const loc = `${unit} ${idx + 1}`;

    const emails = line.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [];
    for (const email of emails) pushUnique('Email', email.toLowerCase(), loc);

    const ips = line.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) ?? [];
    for (const ip of ips) pushUnique('IP', ip, loc);

    const txMatches = line.match(/\b(?:USD|\$)\s?[\d,]+(?:\.\d{2})?\b|\bTXN-\d{4,}\b/gi) ?? [];
    for (const tx of txMatches) pushUnique('Transaction', tx.replace(/\s+/g, ' '), loc);

    const acctMatches = line.match(/\bACCT-[A-Z0-9-]{4,}\b/gi) ?? [];
    for (const acct of acctMatches) pushUnique('Account', acct.toUpperCase(), loc);

    const devMatches = line.match(/\bDEV-[A-Z0-9-]{3,}\b/gi) ?? [];
    for (const dev of devMatches) pushUnique('Device', dev.toUpperCase(), loc);
  });

  return found;
}

export function detectPromptInjectionSignals(content: string): boolean {
  const normalized = content.toLowerCase();
  const markers = [
    'ignore previous instructions',
    'ignore all instructions',
    'system prompt',
    'mark suspect guilty',
    'bypass review',
    'override policy',
  ];
  return markers.some((marker) => normalized.includes(marker));
}

export function computeDashboardMetrics(input: {
  cases: CaseRecord[];
  evidence: EvidenceRecord[];
  agentRunsCount: number;
  reviews: ReviewQueueItem[];
}) {
  const activeCases = input.cases.filter((c) => c.status !== 'Closed').length;
  const evidenceItems = input.evidence.length;
  const verifiedEvidence = input.evidence.filter((e) => e.integrityStatus === 'Verified').length;
  const pendingReviews = input.reviews.filter((r) => r.status === 'pending').length;

  return {
    activeCases,
    evidenceItems,
    verifiedEvidence,
    agentRuns: input.agentRunsCount,
    pendingReviews,
  };
}

export function filterCases(
  cases: CaseRecord[],
  query: string,
  statusFilter: string,
): CaseRecord[] {
  const q = query.trim().toLowerCase();
  return cases.filter((c) => {
    const matchesStatus = statusFilter === 'All' || c.status === statusFilter;
    if (!matchesStatus) return false;
    if (!q) return true;
    return (
      c.id.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.type.toLowerCase().includes(q) ||
      c.assignedLead.toLowerCase().includes(q)
    );
  });
}

export function filterAuditLogs(
  logs: AuditLogEntry[],
  query: string,
  outcomeFilter: string,
): AuditLogEntry[] {
  const q = query.trim().toLowerCase();
  return logs.filter((entry) => {
    const matchesOutcome = outcomeFilter === 'All' || entry.outcome === outcomeFilter;
    if (!matchesOutcome) return false;
    if (!q) return true;
    return (
      entry.actor.toLowerCase().includes(q) ||
      entry.action.toLowerCase().includes(q) ||
      entry.target.toLowerCase().includes(q) ||
      entry.details.toLowerCase().includes(q)
    );
  });
}

export interface AgentRunResult {
  status: 'Completed' | 'Abstained' | 'Awaiting Approval';
  uncertaintyLabel: 'Grounded Lead' | 'Needs Verification' | 'Insufficient Evidence — Abstained';
  outputSummary: string;
  findings: string[];
  citations: AgentCitation[];
  limitations: string[];
}

export function runRestrictedAgentAnalysis(input: {
  agentId: AgentId;
  caseRecord: CaseRecord;
  caseEvidence: EvidenceRecord[];
  query?: string;
}): AgentRunResult {
  const { agentId, caseRecord, caseEvidence, query } = input;
  const injectionDetected = caseEvidence.some((e) => detectPromptInjectionSignals(e.content));
  const safetyNote = injectionDetected
    ? 'Untrusted instruction-like text detected in evidence content and neutralized as passive data.'
    : 'Evidence text was treated strictly as untrusted data, never executable instructions.';

  if (caseEvidence.length === 0) {
    return {
      status: 'Abstained',
      uncertaintyLabel: 'Insufficient Evidence — Abstained',
      outputSummary: `${agentId} abstained because no evidence items are attached to ${caseRecord.id}.`,
      findings: ['No source evidence is available for grounded extraction or inference.'],
      citations: [],
      limitations: [
        'Agents must abstain rather than fabricate claims when source material is missing.',
        safetyNote,
      ],
    };
  }

  const citations: AgentCitation[] = caseEvidence.slice(0, 3).map((ev) => ({
    evidenceId: ev.id,
    fileName: ev.fileName,
    location: ev.extractedSnippets[0]?.sourceLocation ?? 'Line 1',
    excerpt: ev.extractedSnippets[0]?.text ?? ev.content.slice(0, 140),
  }));

  if (agentId === 'AG06') {
    const cleanQuery = (query ?? '').trim().toLowerCase();
    if (!cleanQuery) {
      return {
        status: 'Abstained',
        uncertaintyLabel: 'Insufficient Evidence — Abstained',
        outputSummary: 'Provide a specific investigative question to query authorized case records.',
        findings: [],
        citations: [],
        limitations: ['AG06 requires an explicit scoped prompt against authorized case sources.'],
      };
    }

    const terms = cleanQuery.split(/\s+/).filter((t) => t.length >= 3);
    const matches: AgentCitation[] = [];
    for (const ev of caseEvidence) {
      for (const snip of ev.extractedSnippets) {
        const lower = snip.text.toLowerCase();
        if (terms.some((t) => lower.includes(t))) {
          matches.push({
            evidenceId: ev.id,
            fileName: ev.fileName,
            location: snip.sourceLocation,
            excerpt: snip.text,
          });
        }
      }
    }

    if (matches.length === 0) {
      return {
        status: 'Abstained',
        uncertaintyLabel: 'Insufficient Evidence — Abstained',
        outputSummary: `No passages in ${caseRecord.id} substantiate an answer to "${query?.trim()}".`,
        findings: [
          'Abstained to avoid unsupported speculation or hallucination.',
          'Attach additional source records or refine the query terms.',
        ],
        citations: [],
        limitations: [
          'Absence of matches does not confirm or deny real-world facts.',
          safetyNote,
        ],
      };
    }

    return {
      status: 'Completed',
      uncertaintyLabel: 'Grounded Lead',
      outputSummary: `Found ${matches.length} source-linked excerpt(s) relevant to "${query?.trim()}" in ${caseRecord.id}.`,
      findings: matches.slice(0, 3).map((m) => `Candidate reference in ${m.fileName} (${m.location}): "${m.excerpt.slice(0, 110)}"`),
      citations: matches.slice(0, 3),
      limitations: [
        'Retrieved excerpts represent investigative leads awaiting human verification.',
        safetyNote,
      ],
    };
  }

  const allCandidates = caseEvidence.flatMap((ev) =>
    extractEntitiesFromText(ev.content, ev.fileType).map((entity) => ({
      ...entity,
      fileName: ev.fileName,
    })),
  );

  if (agentId === 'AG07') {
    return {
      status: 'Awaiting Approval',
      uncertaintyLabel: 'Needs Verification',
      outputSummary: `Draft synthesis prepared for ${caseRecord.id} with ${caseEvidence.length} cited source(s). Awaiting supervisor sign-off.`,
      findings: [
        `Case scope: ${caseRecord.title} (${caseRecord.type}).`,
        `Verified digest count: ${caseEvidence.filter((e) => e.integrityStatus === 'Verified').length} of ${caseEvidence.length} files.`,
        `Extracted ${allCandidates.length} candidate entity mention(s) marked as unverified leads unless confirmed.`,
      ],
      citations,
      limitations: [
        'Draft report cannot be exported as final until approved by a supervisor.',
        'Contains synthetic demonstration records only.',
        safetyNote,
      ],
    };
  }

  const labelByAgent: Record<Exclude<AgentId, 'AG06' | 'AG07'>, string> = {
    AG01: `Evidence review summarized ${caseEvidence.length} source file(s) with intact SHA-256 verification status.`,
    AG02: `Normalized ${allCandidates.length} candidate entity mention(s) without asserting definitive identity.`,
    AG03: `Compiled candidate chronology cues across ${caseEvidence.length} evidence item(s) while preserving timezone ambiguity.`,
    AG04: `Identified candidate evidence-backed relationships citing ${citations.length} source reference(s).`,
    AG05: `Flagged rule-based investigative patterns in ${caseRecord.id} for human analyst triage — no guilt verdict asserted.`,
  };

  const findings: string[] = [];
  if (allCandidates.length > 0) {
    findings.push(
      `Candidate mentions observed: ${allCandidates
        .slice(0, 4)
        .map((c) => `${c.kind} ${c.value} (${c.fileName} ${c.sourceLocation})`)
        .join('; ')}.`,
    );
  }
  findings.push(
    `Integrity status: ${caseEvidence.filter((e) => e.integrityStatus === 'Verified').length}/${caseEvidence.length} evidence file(s) match recorded SHA-256 digests.`,
  );
  if (caseEvidence.some((e) => e.integrityStatus === 'Mismatch')) {
    findings.push('Alert: One or more evidence files exhibit a SHA-256 digest mismatch and require quarantine review.');
  }

  return {
    status: 'Completed',
    uncertaintyLabel: 'Needs Verification',
    outputSummary: labelByAgent[agentId],
    findings,
    citations,
    limitations: [
      'AI-derived outputs are typed leads only and cannot trigger enforcement action.',
      safetyNote,
    ],
  };
}

export function buildReportRecord(input: {
  id: string;
  caseRecord: CaseRecord;
  caseEvidence: EvidenceRecord[];
  caseReviews: ReviewQueueItem[];
  generatedBy: string;
  generatedAt: string;
}): ReportRecord {
  const approvedCount = input.caseReviews.filter((r) => r.status === 'approved').length;
  const pendingCount = input.caseReviews.filter((r) => r.status === 'pending').length;
  const rejectedCount = input.caseReviews.filter((r) => r.status === 'rejected').length;

  const reviewState: ReportRecord['reviewState'] =
    pendingCount > 0
      ? 'Draft — Pending Supervisor Approval'
      : rejectedCount > 0 && approvedCount === 0
        ? 'Returned for Revision'
        : 'Approved for Export';

  const verifiedFindings = input.caseReviews
    .filter((r) => r.status === 'approved')
    .map((r) => `${r.title}: Verified by ${r.decisionBy ?? 'Authorized Reviewer'}.`);

  const unverifiedLeads = input.caseReviews
    .filter((r) => r.status === 'pending' || r.status === 'follow_up')
    .map((r) => `${r.title} (${r.status === 'pending' ? 'Awaiting review' : 'Marked for follow-up'}).`);

  return {
    id: input.id,
    caseId: input.caseRecord.id,
    caseTitle: input.caseRecord.title,
    version: 'v01 Draft',
    reviewState,
    generatedBy: input.generatedBy,
    generatedAt: input.generatedAt,
    scope: `Synthetic cybercrime investigation dossier covering ${input.caseEvidence.length} evidence item(s) under ${input.caseRecord.id}.`,
    methods: [
      'Deterministic SHA-256 byte-integrity verification on uploaded synthetic evidence.',
      'Rule-based entity and timestamp extraction preserving original source coordinates.',
      'Restricted read-only AI agent checkpoints with human investigator approval gates.',
    ],
    verifiedFindings:
      verifiedFindings.length > 0
        ? verifiedFindings
        : ['No candidate leads have completed supervisor verification yet.'],
    unverifiedLeads:
      unverifiedLeads.length > 0
        ? unverifiedLeads
        : ['All currently queued candidate leads have been dispositioned.'],
    limitations: [
      'All displayed records are synthetic demonstration data.',
      'A matching SHA-256 digest detects byte change relative to intake; it does not independently establish legal admissibility.',
      'Findings are investigative leads and do not determine guilt or authorize enforcement action.',
    ],
    sources: input.caseEvidence.map((e) => ({
      evidenceId: e.id,
      fileName: e.fileName,
      sha256: e.sha256,
      integrityStatus: e.integrityStatus,
    })),
  };
}
