import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AgentDefinition,
  AgentExecutionRecord,
  AuditLogEntry,
  AuthUser,
  CaseRecord,
  EntityEdge,
  EntityNode,
  EvidenceRecord,
  ReportRecord,
  ReviewQueueItem,
  TimelineEvent,
  UserRole,
} from '../src/types/domain.ts';
import { createSeedDataset } from './seed.ts';

export interface TrustedDevice {
  id: string;
  label: string;
  deviceHash: string;
  lastSeenAt: string;
}

export interface StoredUser extends Omit<AuthUser, 'trustedDevicesCount' | 'recoveryCodesRemaining'> {
  passwordHash: string;
  totpSecret: string;
  pinHash: string;
  recoveryHashes: string[];
  trustedDevices: TrustedDevice[];
  failedAttempts: number;
  lockedUntil: number | null;
}

export interface PersistedStore {
  users: StoredUser[];
  failedAttemptsBlocked: number;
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
}

const isServerless =
  process.env.VERCEL === '1' || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = isServerless
  ? path.join(os.tmpdir(), 'cyberintelligence-x-data')
  : path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function loadInitialStore(): PersistedStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as PersistedStore;
      if (Array.isArray(parsed.users) && Array.isArray(parsed.cases)) {
        return {
          ...parsed,
          failedAttemptsBlocked: parsed.failedAttemptsBlocked ?? 0,
        };
      }
    }
  } catch {
    // Fall back to fresh synthetic seed if store file is unreadable or corrupt.
  }

  const seed = createSeedDataset();
  return {
    users: [],
    failedAttemptsBlocked: 0,
    ...seed,
  };
}

class WorkspaceStore {
  private data: PersistedStore;

  constructor() {
    this.data = loadInitialStore();
  }

  private persist(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      }
      const tempPath = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(this.data, null, 2), { mode: 0o600 });
      fs.renameSync(tempPath, STORE_PATH);
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

  get state(): PersistedStore {
    return this.data;
  }

  save(): void {
    this.persist();
  }

  toPublicUser(user: StoredUser): AuthUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      badgeId: user.badgeId,
      createdAt: user.createdAt,
      clearanceLevel: user.clearanceLevel ?? 5,
      totpEnabled: Boolean(user.totpSecret),
      trustedDevicesCount: (user.trustedDevices ?? []).length,
      recoveryCodesRemaining: (user.recoveryHashes ?? []).length,
    };
  }

  findUserByEmail(email: string): StoredUser | undefined {
    const normalized = email.trim().toLowerCase();
    return this.data.users.find((u) => u.email.toLowerCase() === normalized);
  }

  findUserById(id: string): StoredUser | undefined {
    return this.data.users.find((u) => u.id === id);
  }

  createUser(input: {
    name: string;
    email: string;
    passwordHash: string;
    role: UserRole;
    totpSecret: string;
    pinHash: string;
    recoveryHashes: string[];
    initialDevice?: TrustedDevice;
  }): StoredUser {
    const user: StoredUser = {
      id: `USR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      passwordHash: input.passwordHash,
      role: input.role,
      badgeId: `INV-${String(this.data.users.length + 101)}`,
      createdAt: new Date().toISOString(),
      clearanceLevel: 5,
      totpEnabled: true,
      totpSecret: input.totpSecret,
      pinHash: input.pinHash,
      recoveryHashes: input.recoveryHashes,
      trustedDevices: input.initialDevice ? [input.initialDevice] : [],
      failedAttempts: 0,
      lockedUntil: null,
    };
    this.data.users.push(user);
    this.persist();
    return user;
  }

  appendAudit(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
    const record: AuditLogEntry = {
      id: `AUD-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.data.auditLogs.unshift(record);
    if (this.data.auditLogs.length > 250) {
      this.data.auditLogs.length = 250;
    }
    this.persist();
    return record;
  }
}

export const workspaceStore = new WorkspaceStore();
