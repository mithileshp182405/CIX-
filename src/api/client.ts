import type {
  AgentExecutionRecord,
  AgentId,
  AuthUser,
  CasePriority,
  EvidenceRecord,
  ReportRecord,
  ReviewDecision,
  ReviewQueueItem,
  UserRole,
  WorkspacePayload,
} from '../types/domain';

// Session token & device binding hash stay strictly in JS memory.
let memoryToken: string | null = null;
let memoryDeviceBinding: string | null = null;

export function setAuthSession(token: string | null, deviceBinding: string | null = null): void {
  memoryToken = token;
  memoryDeviceBinding = deviceBinding;
}

export function setAuthToken(token: string | null): void {
  memoryToken = token;
  if (!token) {
    memoryDeviceBinding = null;
  }
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  if (memoryDeviceBinding) {
    headers['X-Device-Binding'] = memoryDeviceBinding;
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    throw new ApiError(data.error || `Request failed (${response.status}).`, response.status);
  }
  return data;
}

export async function sha256HexClient(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function buildDeviceProfile(): { seed: string; label: string } {
  const ua = navigator.userAgent || 'Browser';
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const dims = `${window.screen?.width ?? 1440}x${window.screen?.height ?? 900}`;
  const isMobile = /Mobile|Android|iPhone/i.test(ua);
  const browser = ua.includes('Edg')
    ? 'Edge'
    : ua.includes('Chrome')
      ? 'Chrome'
      : ua.includes('Firefox')
        ? 'Firefox'
        : ua.includes('Safari')
          ? 'Safari'
          : 'Browser';
  const platform = ua.includes('Windows')
    ? 'Windows'
    : ua.includes('Mac')
      ? 'macOS'
      : ua.includes('Linux')
        ? 'Linux'
        : isMobile
          ? 'Mobile'
          : 'Workstation';

  return {
    seed: `${browser}|${platform}|${tz}|${dims}`,
    label: `${browser} on ${platform} (${tz})`,
  };
}

export async function fetchAuthStatus(): Promise<{
  hasUsers: boolean;
  registeredCount: number;
  environmentLabel: string;
}> {
  return request('/api/auth/status');
}

export interface BarrierL1Response {
  flowId: string;
  mode: 'register' | 'login';
  currentLevel: 2;
  completedLevels: number[];
  assignedRole?: UserRole;
  recoveryCodesRemaining?: number;
  totpEnrollment?: {
    secret: string;
    issuer: string;
    account: string;
    otpauthUri: string;
    enrollmentPreviewCode: string;
    recoveryCodes: string[];
  };
}

export async function submitBarrierL1(input: {
  mode: 'register' | 'login';
  name?: string;
  email: string;
  password: string;
  role?: UserRole;
}): Promise<BarrierL1Response> {
  return request('/api/auth/barrier/l1', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function submitBarrierL2(input: {
  flowId: string;
  code: string;
  useRecovery: boolean;
}): Promise<{
  flowId: string;
  currentLevel: 3;
  completedLevels: number[];
  challengeNonce: string;
}> {
  return request('/api/auth/barrier/l2', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function submitBarrierL3(input: {
  flowId: string;
  challengeNonce: string;
  trustDevice: boolean;
}): Promise<{
  flowId: string;
  currentLevel: 4;
  completedLevels: number[];
  recognizedDevice: boolean;
  deviceFingerprintPreview: string;
}> {
  const profile = buildDeviceProfile();
  const proof = await sha256HexClient(`${input.challengeNonce}:${profile.seed}`);
  return request('/api/auth/barrier/l3', {
    method: 'POST',
    body: JSON.stringify({
      flowId: input.flowId,
      fingerprintSeed: profile.seed,
      proof,
      deviceLabel: profile.label,
      trustDevice: input.trustDevice,
    }),
  });
}

export async function submitBarrierL4(input: {
  flowId: string;
  pin: string;
}): Promise<{
  flowId: string;
  currentLevel: 5;
  completedLevels: number[];
  attestationChecks: string[];
}> {
  return request('/api/auth/barrier/l4', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function submitBarrierL5(input: {
  flowId: string;
  acceptPolicy: boolean;
}): Promise<{
  token: string;
  deviceBinding: string;
  policyAttestedAt: string;
  user: AuthUser;
}> {
  const res = await request<{
    token: string;
    deviceBinding: string;
    policyAttestedAt: string;
    user: AuthUser;
  }>('/api/auth/barrier/l5', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  setAuthSession(res.token, res.deviceBinding);
  return res;
}

export async function verifyStepUpPin(pin: string): Promise<{ verified: boolean }> {
  return request('/api/auth/step-up', {
    method: 'POST',
    body: JSON.stringify({ pin }),
  });
}

export async function logoutUser(): Promise<void> {
  try {
    if (memoryToken) {
      await request('/api/auth/logout', { method: 'POST' });
    }
  } finally {
    setAuthSession(null, null);
  }
}

export async function fetchWorkspace(): Promise<WorkspacePayload> {
  return request<WorkspacePayload>('/api/workspace');
}

export async function createCaseApi(input: {
  title: string;
  type: string;
  priority: CasePriority;
  summary: string;
}): Promise<{ workspace: WorkspacePayload }> {
  return request('/api/cases', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function toggleCaseTaskApi(
  caseId: string,
  taskId: string,
  done: boolean,
): Promise<{ workspace: WorkspacePayload }> {
  return request(`/api/cases/${encodeURIComponent(caseId)}/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ done }),
  });
}

export async function uploadEvidenceApi(input: {
  caseId: string;
  fileName: string;
  content: string;
}): Promise<{ evidenceRecord: EvidenceRecord; workspace: WorkspacePayload }> {
  return request('/api/evidence', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function verifyEvidenceApi(
  evidenceId: string,
  content?: string,
): Promise<{ integrityStatus: 'Verified' | 'Mismatch'; recomputedSha256: string; workspace: WorkspacePayload }> {
  return request(`/api/evidence/${encodeURIComponent(evidenceId)}/verify`, {
    method: 'POST',
    body: JSON.stringify(content !== undefined ? { content } : {}),
  });
}

export async function runAgentApi(input: {
  agentId: AgentId;
  caseId: string;
  query?: string;
}): Promise<{ run: AgentExecutionRecord; workspace: WorkspacePayload }> {
  return request('/api/agents/run', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function decideReviewApi(
  reviewId: string,
  input: { decision: ReviewDecision; note: string },
): Promise<{ review: ReviewQueueItem; workspace: WorkspacePayload }> {
  return request(`/api/reviews/${encodeURIComponent(reviewId)}/decide`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function generateReportApi(caseId: string): Promise<{ report: ReportRecord; workspace: WorkspacePayload }> {
  return request('/api/reports/generate', {
    method: 'POST',
    body: JSON.stringify({ caseId }),
  });
}
