export type UserRole = 'admin' | 'supervisor' | 'investigator' | 'analyst';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  badgeId: string;
  createdAt: string;
  clearanceLevel: 1 | 2 | 3 | 4 | 5;
  totpEnabled: boolean;
  trustedDevicesCount: number;
  recoveryCodesRemaining: number;
}

export type CasePriority = 'Critical' | 'High' | 'Medium' | 'Low';
export type CaseStatus = 'Open' | 'Under Review' | 'Evidence Intake' | 'Pending Approval' | 'Closed';

export interface CaseTask {
  id: string;
  title: string;
  assignee: string;
  done: boolean;
}

export interface CaseRecord {
  id: string;
  title: string;
  type: string;
  priority: CasePriority;
  status: CaseStatus;
  summary: string;
  assignedLead: string;
  team: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  synthetic: true;
  tasks: CaseTask[];
}

export type EvidenceFileType = 'PDF' | 'TXT' | 'CSV' | 'JSON' | 'LOG' | 'PNG' | 'JPG';

export interface CustodyEvent {
  id: string;
  action: 'Uploaded' | 'Verified' | 'Extracted' | 'Tamper Check' | 'Reviewed';
  actor: string;
  timestamp: string;
  notes: string;
}

export interface ExtractedSnippet {
  id: string;
  sourceLocation: string;
  text: string;
}

export interface EvidenceRecord {
  id: string;
  caseId: string;
  fileName: string;
  fileType: EvidenceFileType;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  lastVerifiedAt: string;
  integrityStatus: 'Verified' | 'Mismatch' | 'Quarantined';
  uploadedBy: string;
  uploadedAt: string;
  content: string;
  extractedSnippets: ExtractedSnippet[];
  custodyHistory: CustodyEvent[];
}

export type EntityKind = 'Account' | 'Email' | 'Device' | 'Transaction' | 'IP' | 'Domain';

export interface EntityNode {
  id: string;
  caseId: string;
  kind: EntityKind;
  label: string;
  value: string;
  sourceEvidenceId: string;
  sourceLocation: string;
  x: number;
  y: number;
  verified: boolean;
}

export interface EntityEdge {
  id: string;
  caseId: string;
  sourceId: string;
  targetId: string;
  relation: string;
  evidenceId: string;
  sourceLocation: string;
  confidence: 'High' | 'Moderate' | 'Low';
}

export interface TimelineEvent {
  id: string;
  caseId: string;
  timeLabel: string;
  isoTimestamp: string;
  timezoneNote: string;
  title: string;
  detail: string;
  category: 'Complaint' | 'Email' | 'Transfer' | 'Device' | 'Review' | 'Intake';
  evidenceId: string;
  sourceLocation: string;
  verified: boolean;
}

export type AgentId = 'AG01' | 'AG02' | 'AG03' | 'AG04' | 'AG05' | 'AG06' | 'AG07';
export type AgentStatus = 'Completed' | 'Running' | 'Queued' | 'Idle' | 'Approval';

export interface AgentDefinition {
  id: AgentId;
  name: string;
  inputScope: string;
  outputScope: string;
  restriction: string;
  color: string;
  status: AgentStatus;
  summary: string;
  lastRunAt: string | null;
}

export interface AgentCitation {
  evidenceId: string;
  fileName: string;
  location: string;
  excerpt: string;
}

export interface AgentExecutionRecord {
  id: string;
  agentId: AgentId;
  agentName: string;
  caseId: string;
  query?: string;
  status: 'Completed' | 'Abstained' | 'Awaiting Approval';
  uncertaintyLabel: 'Grounded Lead' | 'Needs Verification' | 'Insufficient Evidence — Abstained';
  outputSummary: string;
  findings: string[];
  citations: AgentCitation[];
  limitations: string[];
  runBy: string;
  createdAt: string;
}

export type ReviewDecision = 'pending' | 'approved' | 'rejected' | 'follow_up';

export interface ReviewQueueItem {
  id: string;
  caseId: string;
  title: string;
  subtitle: string;
  category: 'Lead' | 'Entity Match' | 'Report Draft' | 'Evidence Intake';
  status: ReviewDecision;
  requestedBy: string;
  requestedAt: string;
  evidenceId?: string;
  detail: string;
  decisionBy?: string;
  decisionAt?: string;
  decisionNote?: string;
}

export interface ReportRecord {
  id: string;
  caseId: string;
  caseTitle: string;
  version: string;
  reviewState: 'Draft — Pending Supervisor Approval' | 'Approved for Export' | 'Returned for Revision';
  generatedBy: string;
  generatedAt: string;
  scope: string;
  methods: string[];
  verifiedFindings: string[];
  unverifiedLeads: string[];
  limitations: string[];
  sources: Array<{ evidenceId: string; fileName: string; sha256: string; integrityStatus: string }>;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole: UserRole | 'system';
  action: string;
  target: string;
  outcome: 'Success' | 'Denied' | 'Warning';
  details: string;
}

export interface SecurityBarrierSummary {
  activeBarrierLevel: number;
  sessionDeviceBound: boolean;
  totpVerified: boolean;
  pinVerified: boolean;
  policyAttestedAt: string;
  trustedDevices: Array<{ id: string; label: string; lastSeenAt: string }>;
  failedAttemptsBlocked: number;
}

export interface WorkspacePayload {
  user: AuthUser;
  cases: CaseRecord[];
  evidence: EvidenceRecord[];
  entities: EntityNode[];
  edges: EntityEdge[];
  timeline: TimelineEvent[];
  agents: AgentDefinition[];
  agentRuns: AgentExecutionRecord[];
  reviews: ReviewQueueItem[];
  reports: ReportRecord[];
  auditLogs: AuditLogEntry[];
  registeredUsersCount: number;
  environmentLabel: string;
  securitySummary: SecurityBarrierSummary;
}
