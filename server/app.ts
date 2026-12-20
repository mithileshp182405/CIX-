import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import type {
  AgentId,
  CasePriority,
  CaseRecord,
  EvidenceRecord,
  ReviewDecision,
  UserRole,
  WorkspacePayload,
} from '../src/types/domain.ts';
import {
  buildReportRecord,
  computeIntegrityState,
  extractEntitiesFromText,
  extractSnippetsFromText,
  generateNextCaseId,
  inferEvidenceFileType,
  runRestrictedAgentAnalysis,
  validateAuthRegistration,
  validateCaseInput,
  validateClearancePin,
  validateEmail,
  validateEvidenceUpload,
} from '../src/lib/forensics.ts';
import {
  computeExpectedDeviceProof,
  computeSha256,
  computeTotpCode,
  createPendingFlow,
  createSessionToken,
  deletePendingFlow,
  generateRecoveryCodes,
  generateTotpSecret,
  getPendingFlow,
  hashPassword,
  hashSecret,
  revokeSessionToken,
  sanitizePlainText,
  timingSafeHexMatch,
  verifyPassword,
  verifySecret,
  verifySessionToken,
  verifyTotpCode,
} from './security.ts';
import type { SessionClaims } from './security.ts';
import { workspaceStore } from './store.ts';
import type { StoredUser } from './store.ts';

interface AuthedRequest extends Request {
  user?: StoredUser;
  authToken?: string;
  sessionClaims?: SessionClaims;
}

// Basic in-memory route rate limiter (per server/lambda instance)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, max = 30): boolean {
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || now > existing.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (existing.count >= max) {
    return false;
  }
  existing.count += 1;
  return true;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 10 ? token : null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Complete the 5-level security barrier to sign in.' });
    return;
  }
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: 'Session expired, revoked, or insufficient clearance level.' });
    return;
  }
  // Enforce device fingerprint binding if client sends header
  const deviceHeader = req.headers['x-device-binding'];
  if (typeof deviceHeader === 'string' && deviceHeader.length > 0) {
    if (!timingSafeHexMatch(deviceHeader, claims.deviceHash)) {
      workspaceStore.state.failedAttemptsBlocked += 1;
      workspaceStore.appendAudit({
        actor: claims.email,
        actorRole: claims.role,
        action: 'TOKEN_BINDING_REJECTED',
        target: req.path,
        outcome: 'Denied',
        details: 'Session token rejected due to mismatched device binding signature.',
      });
      res.status(401).json({ error: 'Device binding check failed. Please re-authenticate.' });
      return;
    }
  }
  const user = workspaceStore.findUserById(claims.sub);
  if (!user) {
    res.status(401).json({ error: 'User account not found.' });
    return;
  }
  req.user = user;
  req.authToken = token;
  req.sessionClaims = claims;
  next();
}

function buildWorkspacePayload(user: StoredUser, claims?: SessionClaims): WorkspacePayload {
  const s = workspaceStore.state;
  return {
    user: workspaceStore.toPublicUser(user),
    cases: s.cases,
    evidence: s.evidence,
    entities: s.entities,
    edges: s.edges,
    timeline: s.timeline,
    agents: s.agents,
    agentRuns: s.agentRuns,
    reviews: s.reviews,
    reports: s.reports,
    auditLogs: s.auditLogs,
    registeredUsersCount: s.users.length,
    environmentLabel: 'DEMO ENVIRONMENT',
    securitySummary: {
      activeBarrierLevel: claims?.clearanceLevel ?? 5,
      sessionDeviceBound: Boolean(claims?.deviceHash),
      totpVerified: true,
      pinVerified: true,
      policyAttestedAt: claims?.policyAttestedAt ?? new Date().toISOString(),
      trustedDevices: (user.trustedDevices ?? []).map((d) => ({
        id: d.id,
        label: d.label,
        lastSeenAt: d.lastSeenAt,
      })),
      failedAttemptsBlocked: s.failedAttemptsBlocked,
    },
  };
}

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'cyberintelligence-x',
      version: '0.2.0',
      securityBarrierLevels: 5,
      runtime: process.env.VERCEL === '1' ? 'vercel-serverless' : 'node',
    });
  });

  app.get('/api/auth/status', (_req, res) => {
    res.json({
      hasUsers: workspaceStore.state.users.length > 0,
      registeredCount: workspaceStore.state.users.length,
      environmentLabel: 'DEMO ENVIRONMENT',
    });
  });

  // ==========================================================
  // 5-LEVEL SECURITY BARRIER AUTHENTICATION PIPELINE
  // ==========================================================

  // Level 1: Identity & Credentials (scrypt + brute-force lockout)
  app.post('/api/auth/barrier/l1', (req, res) => {
    const clientKey = `${req.ip ?? 'unknown'}:l1`;
    if (!checkRateLimit(clientKey, 25)) {
      res.status(429).json({ error: 'Too many attempts. Please wait a minute.' });
      return;
    }

    const mode = req.body?.mode === 'register' ? 'register' : 'login';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (mode === 'register') {
      const name = typeof req.body?.name === 'string' ? sanitizePlainText(req.body.name, 80) : '';
      const requestedRole = typeof req.body?.role === 'string' ? req.body.role : 'investigator';
      const check = validateAuthRegistration({ name, email, password });
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      if (workspaceStore.findUserByEmail(email)) {
        res.status(409).json({ error: 'An account with this email already exists. Switch to Sign In.' });
        return;
      }

      const isFirstUser = workspaceStore.state.users.length === 0;
      const allowedSelfRoles: UserRole[] = ['investigator', 'analyst', 'supervisor'];
      const role: UserRole = isFirstUser
        ? 'admin'
        : allowedSelfRoles.includes(requestedRole as UserRole)
          ? (requestedRole as UserRole)
          : 'investigator';

      const totpSecret = generateTotpSecret();
      const recoveryCodes = generateRecoveryCodes(4);
      const recoveryHashes = recoveryCodes.map((c) => hashSecret(c.replaceAll('-', '').toUpperCase()));

      const flow = createPendingFlow({
        mode: 'register',
        draftUser: {
          name,
          email,
          passwordHash: hashPassword(password),
          role,
          totpSecret,
          recoveryHashes,
        },
        currentLevel: 2,
        completedLevels: [1],
      });

      res.status(200).json({
        flowId: flow.flowId,
        mode: 'register',
        currentLevel: 2,
        completedLevels: [1],
        assignedRole: role,
        totpEnrollment: {
          secret: totpSecret,
          issuer: 'CYBERINTELLIGENCE X',
          account: email,
          otpauthUri: `otpauth://totp/CYBERINTELLIGENCE%20X:${encodeURIComponent(email)}?secret=${totpSecret}&issuer=CYBERINTELLIGENCE%20X`,
          // Provided strictly during first-time enrollment so users without an external authenticator app can complete setup cleanly.
          enrollmentPreviewCode: computeTotpCode(totpSecret),
          recoveryCodes,
        },
      });
      return;
    }

    // Login path
    if (!validateEmail(email) || !password) {
      res.status(400).json({ error: 'Enter both a valid email address and password.' });
      return;
    }

    const user = workspaceStore.findUserByEmail(email);
    if (user?.lockedUntil && Date.now() < user.lockedUntil) {
      const waitSec = Math.ceil((user.lockedUntil - Date.now()) / 1000);
      workspaceStore.state.failedAttemptsBlocked += 1;
      workspaceStore.appendAudit({
        actor: email,
        actorRole: user.role,
        action: 'LOCKOUT_BLOCKED',
        target: user.badgeId,
        outcome: 'Denied',
        details: `Login attempt blocked by Level 1 lockout (${waitSec}s remaining).`,
      });
      res.status(423).json({
        error: `Account temporarily locked after repeated failures. Try again in ${waitSec}s.`,
      });
      return;
    }

    const valid = user ? verifyPassword(password, user.passwordHash) : false;
    if (!user || !valid) {
      workspaceStore.state.failedAttemptsBlocked += 1;
      if (user) {
        user.failedAttempts = (user.failedAttempts ?? 0) + 1;
        if (user.failedAttempts >= 5) {
          user.lockedUntil = Date.now() + 60_000;
          user.failedAttempts = 0;
        }
        workspaceStore.save();
      }
      workspaceStore.appendAudit({
        actor: email || 'Unknown',
        actorRole: 'system',
        action: 'BARRIER_L1_FAILED',
        target: '/api/auth/barrier/l1',
        outcome: 'Denied',
        details: 'Level 1 credential verification failed.',
      });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    user.failedAttempts = 0;
    user.lockedUntil = null;
    workspaceStore.save();

    const flow = createPendingFlow({
      mode: 'login',
      userId: user.id,
      currentLevel: 2,
      completedLevels: [1],
    });

    workspaceStore.appendAudit({
      actor: user.name,
      actorRole: user.role,
      action: 'BARRIER_L1_PASSED',
      target: user.badgeId,
      outcome: 'Success',
      details: 'Level 1 identity and scrypt password verification passed.',
    });

    res.json({
      flowId: flow.flowId,
      mode: 'login',
      currentLevel: 2,
      completedLevels: [1],
      recoveryCodesRemaining: user.recoveryHashes.length,
    });
  });

  // Level 2: RFC 6238 TOTP 2FA OR single-use recovery code
  app.post('/api/auth/barrier/l2', (req, res) => {
    const flowId = typeof req.body?.flowId === 'string' ? req.body.flowId : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const useRecovery = Boolean(req.body?.useRecovery);

    const flow = getPendingFlow(flowId);
    if (!flow || !flow.completedLevels.includes(1)) {
      res.status(401).json({ error: 'Security session expired. Please restart at Level 1.' });
      return;
    }

    let verified = false;
    let methodLabel = 'TOTP 6-digit code';

    if (flow.mode === 'register' && flow.draftUser) {
      verified = verifyTotpCode(flow.draftUser.totpSecret, code);
    } else if (flow.mode === 'login' && flow.userId) {
      const user = workspaceStore.findUserById(flow.userId);
      if (!user) {
        res.status(401).json({ error: 'Account unavailable.' });
        return;
      }
      if (useRecovery) {
        methodLabel = 'Single-use recovery code';
        const normalized = code.replaceAll('-', '').replace(/\s+/g, '').toUpperCase();
        const matchIndex = user.recoveryHashes.findIndex((h) => verifySecret(normalized, h));
        if (matchIndex !== -1) {
          user.recoveryHashes.splice(matchIndex, 1);
          workspaceStore.save();
          verified = true;
        }
      } else {
        verified = verifyTotpCode(user.totpSecret, code);
      }
    }

    if (!verified) {
      workspaceStore.state.failedAttemptsBlocked += 1;
      workspaceStore.appendAudit({
        actor: flow.draftUser?.email ?? flow.userId ?? 'Unknown',
        actorRole: 'system',
        action: 'BARRIER_L2_FAILED',
        target: '/api/auth/barrier/l2',
        outcome: 'Denied',
        details: `Level 2 verification failed (${methodLabel}).`,
      });
      res.status(401).json({
        error: useRecovery
          ? 'Invalid or already-used recovery code.'
          : 'Invalid 6-digit authenticator code. Check your clock or try a recovery code.',
      });
      return;
    }

    if (!flow.completedLevels.includes(2)) {
      flow.completedLevels.push(2);
    }
    flow.currentLevel = 3;

    res.json({
      flowId: flow.flowId,
      currentLevel: 3,
      completedLevels: flow.completedLevels,
      challengeNonce: flow.nonce,
    });
  });

  // Level 3: Device Fingerprint & Cryptographic Challenge-Response
  app.post('/api/auth/barrier/l3', (req, res) => {
    const flowId = typeof req.body?.flowId === 'string' ? req.body.flowId : '';
    const fingerprintSeed = typeof req.body?.fingerprintSeed === 'string' ? sanitizePlainText(req.body.fingerprintSeed, 240) : '';
    const proof = typeof req.body?.proof === 'string' ? req.body.proof.trim() : '';
    const deviceLabel = typeof req.body?.deviceLabel === 'string'
      ? sanitizePlainText(req.body.deviceLabel, 80)
      : 'Browser Workstation';
    const trustDevice = Boolean(req.body?.trustDevice);

    const flow = getPendingFlow(flowId);
    if (!flow || !flow.completedLevels.includes(2)) {
      res.status(401).json({ error: 'Complete Level 2 verification before device trust.' });
      return;
    }
    if (!fingerprintSeed || !proof) {
      res.status(400).json({ error: 'Device cryptographic challenge response is required.' });
      return;
    }

    const expectedProof = computeExpectedDeviceProof(flow.nonce, fingerprintSeed);
    if (!timingSafeHexMatch(proof, expectedProof)) {
      workspaceStore.state.failedAttemptsBlocked += 1;
      res.status(401).json({ error: 'Device cryptographic signature check failed.' });
      return;
    }

    const deviceHash = computeSha256(fingerprintSeed);
    flow.deviceHash = deviceHash;
    flow.deviceLabel = deviceLabel;
    flow.trustDevice = trustDevice;
    if (!flow.completedLevels.includes(3)) {
      flow.completedLevels.push(3);
    }
    flow.currentLevel = 4;

    let recognizedDevice = false;
    if (flow.mode === 'login' && flow.userId) {
      const user = workspaceStore.findUserById(flow.userId);
      recognizedDevice = Boolean(
        user?.trustedDevices?.some((d) => timingSafeHexMatch(d.deviceHash, deviceHash)),
      );
    }

    res.json({
      flowId: flow.flowId,
      currentLevel: 4,
      completedLevels: flow.completedLevels,
      recognizedDevice,
      deviceFingerprintPreview: deviceHash.slice(0, 12).toUpperCase(),
    });
  });

  // Level 4: Independent Investigator Clearance PIN (scrypt hashed)
  app.post('/api/auth/barrier/l4', (req, res) => {
    const flowId = typeof req.body?.flowId === 'string' ? req.body.flowId : '';
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';

    const flow = getPendingFlow(flowId);
    if (!flow || !flow.completedLevels.includes(3)) {
      res.status(401).json({ error: 'Complete Level 3 device verification before Clearance PIN.' });
      return;
    }

    if (flow.mode === 'register' && flow.draftUser) {
      const pinCheck = validateClearancePin(pin);
      if (!pinCheck.valid) {
        res.status(400).json({ error: pinCheck.error });
        return;
      }
      flow.draftUser.pinHash = hashSecret(pin);
    } else if (flow.mode === 'login' && flow.userId) {
      const user = workspaceStore.findUserById(flow.userId);
      if (!user || !verifySecret(pin, user.pinHash)) {
        workspaceStore.state.failedAttemptsBlocked += 1;
        workspaceStore.appendAudit({
          actor: user?.name ?? 'Unknown',
          actorRole: user?.role ?? 'system',
          action: 'BARRIER_L4_FAILED',
          target: user?.badgeId ?? '/api/auth/barrier/l4',
          outcome: 'Denied',
          details: 'Level 4 Clearance PIN verification failed.',
        });
        res.status(401).json({ error: 'Incorrect Clearance PIN.' });
        return;
      }
    }

    if (!flow.completedLevels.includes(4)) {
      flow.completedLevels.push(4);
    }
    flow.currentLevel = 5;

    res.json({
      flowId: flow.flowId,
      currentLevel: 5,
      completedLevels: flow.completedLevels,
      attestationChecks: [
        'Level 1: Salted scrypt credential verified',
        'Level 2: RFC 6238 TOTP / recovery challenge cleared',
        'Level 3: Cryptographic device binding confirmed',
        'Level 4: Independent Clearance PIN unlocked',
      ],
    });
  });

  // Level 5: Active Integrity Attestation, Policy Gate & Token Issuance
  app.post('/api/auth/barrier/l5', (req, res) => {
    const flowId = typeof req.body?.flowId === 'string' ? req.body.flowId : '';
    const acceptPolicy = Boolean(req.body?.acceptPolicy);

    const flow = getPendingFlow(flowId);
    if (!flow) {
      res.status(401).json({ error: 'Security handshake expired. Please restart at Level 1.' });
      return;
    }

    const requiredLevels = [1, 2, 3, 4];
    if (!requiredLevels.every((lvl) => flow.completedLevels.includes(lvl)) || !flow.deviceHash) {
      res.status(403).json({ error: 'Cannot mint session: all 4 prior security barriers must pass first.' });
      return;
    }

    if (!acceptPolicy) {
      res.status(400).json({ error: 'Confirm the synthetic-data & authorized-use attestation to proceed.' });
      return;
    }

    const now = new Date().toISOString();
    const deviceRecord = {
      id: `DEV-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      label: flow.deviceLabel ?? 'Browser Workstation',
      deviceHash: flow.deviceHash,
      lastSeenAt: now,
    };

    let user: StoredUser;
    if (flow.mode === 'register' && flow.draftUser && flow.draftUser.pinHash) {
      if (workspaceStore.findUserByEmail(flow.draftUser.email)) {
        deletePendingFlow(flowId);
        res.status(409).json({ error: 'Account was already registered.' });
        return;
      }
      user = workspaceStore.createUser({
        name: flow.draftUser.name,
        email: flow.draftUser.email,
        passwordHash: flow.draftUser.passwordHash,
        role: flow.draftUser.role,
        totpSecret: flow.draftUser.totpSecret,
        pinHash: flow.draftUser.pinHash,
        recoveryHashes: flow.draftUser.recoveryHashes,
        initialDevice: deviceRecord,
      });
    } else if (flow.mode === 'login' && flow.userId) {
      const existing = workspaceStore.findUserById(flow.userId);
      if (!existing) {
        deletePendingFlow(flowId);
        res.status(401).json({ error: 'Account not found.' });
        return;
      }
      user = existing;
      const foundDevice = user.trustedDevices.find((d) =>
        timingSafeHexMatch(d.deviceHash, flow.deviceHash!),
      );
      if (foundDevice) {
        foundDevice.lastSeenAt = now;
      } else if (flow.trustDevice) {
        user.trustedDevices.unshift(deviceRecord);
        if (user.trustedDevices.length > 5) user.trustedDevices.length = 5;
      }
      workspaceStore.save();
    } else {
      deletePendingFlow(flowId);
      res.status(400).json({ error: 'Incomplete barrier state.' });
      return;
    }

    deletePendingFlow(flowId);

    const { token, policyAttestedAt } = createSessionToken({
      id: user.id,
      email: user.email,
      role: user.role,
      deviceHash: flow.deviceHash,
    });

    workspaceStore.appendAudit({
      actor: user.name,
      actorRole: user.role,
      action: flow.mode === 'register' ? 'BARRIER_L5_REGISTERED' : 'BARRIER_L5_ATTESTED',
      target: `${user.badgeId} · L5`,
      outcome: 'Success',
      details: `All 5 security barriers verified; device-bound token issued (${flow.deviceHash.slice(0, 10).toUpperCase()}).`,
    });

    res.status(flow.mode === 'register' ? 201 : 200).json({
      token,
      deviceBinding: flow.deviceHash,
      policyAttestedAt,
      user: workspaceStore.toPublicUser(user),
    });
  });

  // Step-Up Clearance PIN verification for sensitive actions
  app.post('/api/auth/step-up', requireAuth, (req: AuthedRequest, res) => {
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    const ok = verifySecret(pin, req.user!.pinHash);
    if (!ok) {
      workspaceStore.state.failedAttemptsBlocked += 1;
      workspaceStore.appendAudit({
        actor: req.user!.name,
        actorRole: req.user!.role,
        action: 'STEP_UP_DENIED',
        target: req.user!.badgeId,
        outcome: 'Denied',
        details: 'Step-up Clearance PIN verification failed.',
      });
      res.status(401).json({ error: 'Incorrect Clearance PIN.' });
      return;
    }

    workspaceStore.appendAudit({
      actor: req.user!.name,
      actorRole: req.user!.role,
      action: 'STEP_UP_VERIFIED',
      target: req.user!.badgeId,
      outcome: 'Success',
      details: 'Level 4 Clearance PIN re-verified for privileged workspace action.',
    });
    res.json({ verified: true });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.authToken) {
      revokeSessionToken(req.authToken);
    }
    if (req.user) {
      workspaceStore.appendAudit({
        actor: req.user.name,
        actorRole: req.user.role,
        action: 'SIGN_OUT',
        target: req.user.badgeId,
        outcome: 'Success',
        details: 'Level 5 device-bound session token revoked on server.',
      });
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: workspaceStore.toPublicUser(req.user!) });
  });

  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res) => {
    res.json(buildWorkspacePayload(req.user!, req.sessionClaims));
  });

  app.post('/api/cases', requireAuth, (req: AuthedRequest, res) => {
    const title = typeof req.body?.title === 'string' ? sanitizePlainText(req.body.title, 100) : '';
    const type = typeof req.body?.type === 'string' ? sanitizePlainText(req.body.type, 50) : '';
    const priority = (req.body?.priority ?? 'Medium') as CasePriority;
    const summary = typeof req.body?.summary === 'string' ? sanitizePlainText(req.body.summary, 1000) : '';

    const check = validateCaseInput({ title, type, priority, summary });
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const now = new Date().toISOString();
    const id = generateNextCaseId(workspaceStore.state.cases);
    const record: CaseRecord = {
      id,
      title,
      type,
      priority,
      status: 'Open',
      summary,
      assignedLead: req.user!.name,
      team: [req.user!.name],
      createdBy: req.user!.name,
      createdAt: now,
      updatedAt: now,
      synthetic: true,
      tasks: [
        {
          id: `t-${crypto.randomUUID().slice(0, 6)}`,
          title: 'Upload initial synthetic evidence and record SHA-256 hash',
          assignee: req.user!.name,
          done: false,
        },
      ],
    };

    workspaceStore.state.cases.unshift(record);
    workspaceStore.appendAudit({
      actor: req.user!.name,
      actorRole: req.user!.role,
      action: 'CASE_CREATED',
      target: id,
      outcome: 'Success',
      details: `Created synthetic investigation case "${title}" (${priority}).`,
    });

    res.status(201).json({ caseRecord: record, workspace: buildWorkspacePayload(req.user!, req.sessionClaims) });
  });

  app.patch('/api/cases/:caseId/tasks/:taskId', requireAuth, (req: AuthedRequest, res) => {
    const c = workspaceStore.state.cases.find((item) => item.id === req.params.caseId);
    if (!c) {
      res.status(404).json({ error: 'Case not found.' });
      return;
    }
    const task = c.tasks.find((t) => t.id === req.params.taskId);
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    task.done = Boolean(req.body?.done);
    c.updatedAt = new Date().toISOString();
    workspaceStore.save();
    res.json({ workspace: buildWorkspacePayload(req.user!, req.sessionClaims) });
  });

  app.post('/api/evidence', requireAuth, (req: AuthedRequest, res) => {
    const caseId = typeof req.body?.caseId === 'string' ? req.body.caseId.trim() : '';
    const fileName = typeof req.body?.fileName === 'string' ? sanitizePlainText(req.body.fileName, 120) : '';
    const content = typeof req.body?.content === 'string' ? req.body.content : '';
    const sizeBytes = Buffer.byteLength(content, 'utf8');

    const targetCase = workspaceStore.state.cases.find((c) => c.id === caseId);
    if (!targetCase) {
      res.status(404).json({ error: 'Target case not found.' });
      return;
    }

    const validation = validateEvidenceUpload({ fileName, sizeBytes, content });
    if (!validation.valid) {
      workspaceStore.appendAudit({
        actor: req.user!.name,
        actorRole: req.user!.role,
        action: 'EVIDENCE_REJECTED',
        target: caseId,
        outcome: 'Warning',
        details: `Upload rejected for "${fileName || 'unnamed'}": ${validation.error}`,
      });
      res.status(400).json({ error: validation.error });
      return;
    }

    const fileType = inferEvidenceFileType(fileName)!;
    const now = new Date().toISOString();
    const id = `EV-2026-${String(workspaceStore.state.evidence.length + 101).padStart(3, '0')}`;
    const sha256 = computeSha256(content);
    const mimeByType: Record<string, string> = {
      PDF: 'application/pdf',
      TXT: 'text/plain',
      CSV: 'text/csv',
      JSON: 'application/json',
      LOG: 'text/plain',
      PNG: 'image/png',
      JPG: 'image/jpeg',
    };

    const record: EvidenceRecord = {
      id,
      caseId,
      fileName,
      fileType,
      mimeType: mimeByType[fileType] || 'application/octet-stream',
      sizeBytes,
      sha256,
      lastVerifiedAt: now,
      integrityStatus: 'Verified',
      uploadedBy: req.user!.name,
      uploadedAt: now,
      content,
      extractedSnippets: extractSnippetsFromText(content, fileType),
      custodyHistory: [
        {
          id: `CUS-${crypto.randomUUID().slice(0, 6)}`,
          action: 'Uploaded',
          actor: req.user!.name,
          timestamp: now,
          notes: 'File extension, path safety, and size checks passed.',
        },
        {
          id: `CUS-${crypto.randomUUID().slice(0, 6)}`,
          action: 'Verified',
          actor: 'Integrity Service',
          timestamp: now,
          notes: `SHA-256 digest computed (${sha256.slice(0, 12)}...).`,
        },
      ],
    };

    workspaceStore.state.evidence.unshift(record);

    const extracted = extractEntitiesFromText(content, fileType);
    extracted.slice(0, 4).forEach((candidate, idx) => {
      const existing = workspaceStore.state.entities.find(
        (e) => e.caseId === caseId && e.value.toLowerCase() === candidate.value.toLowerCase(),
      );
      if (!existing) {
        workspaceStore.state.entities.push({
          id: `ENT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
          caseId,
          kind: candidate.kind,
          label: candidate.kind,
          value: candidate.value,
          sourceEvidenceId: id,
          sourceLocation: candidate.sourceLocation,
          x: 160 + ((workspaceStore.state.entities.length + idx) % 4) * 140,
          y: 90 + (((workspaceStore.state.entities.length + idx) % 2) * 120),
          verified: false,
        });
      }
    });

    const dt = new Date(now);
    const timeLabel = `${String(dt.getUTCHours()).padStart(2, '0')}:${String(dt.getUTCMinutes()).padStart(2, '0')}`;
    workspaceStore.state.timeline.push({
      id: `TL-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      caseId,
      timeLabel,
      isoTimestamp: now,
      timezoneNote: 'UTC platform intake clock',
      title: 'Intake',
      detail: `${fileName} added and SHA-256 verified (${extracted.length} candidate mention(s) extracted).`,
      category: 'Intake',
      evidenceId: id,
      sourceLocation: 'Intake record',
      verified: true,
    });

    workspaceStore.appendAudit({
      actor: req.user!.name,
      actorRole: req.user!.role,
      action: 'EVIDENCE_UPLOADED',
      target: id,
      outcome: 'Success',
      details: `Added ${fileName} to ${caseId} with SHA-256 ${sha256.slice(0, 16)}...`,
    });

    res.status(201).json({ evidenceRecord: record, workspace: buildWorkspacePayload(req.user!, req.sessionClaims) });
  });

  app.post('/api/evidence/:evidenceId/verify', requireAuth, (req: AuthedRequest, res) => {
    const ev = workspaceStore.state.evidence.find((item) => item.id === req.params.evidenceId);
    if (!ev) {
      res.status(404).json({ error: 'Evidence item not found.' });
      return;
    }

    const candidateContent = typeof req.body?.content === 'string' ? req.body.content : ev.content;
    const recomputed = computeSha256(candidateContent);
    const state = computeIntegrityState(ev.sha256, recomputed);
    const now = new Date().toISOString();

    ev.integrityStatus = state;
    ev.lastVerifiedAt = now;
    ev.custodyHistory.unshift({
      id: `CUS-${crypto.randomUUID().slice(0, 6)}`,
      action: 'Tamper Check',
      actor: req.user!.name,
      timestamp: now,
      notes:
        state === 'Verified'
          ? 'Recomputed SHA-256 matches original intake digest.'
          : `Digest mismatch detected! Candidate SHA-256 (${recomputed.slice(0, 12)}...) differs from intake.`,
    });

    workspaceStore.appendAudit({
      actor: req.user!.name,
      actorRole: req.user!.role,
      action: state === 'Verified' ? 'INTEGRITY_VERIFIED' : 'INTEGRITY_MISMATCH',
      target: ev.id,
      outcome: state === 'Verified' ? 'Success' : 'Warning',
      details:
        state === 'Verified'
          ? `Integrity check passed for ${ev.fileName}.`
          : `Tamper simulation detected byte-level change on ${ev.fileName}.`,
    });

    res.json({ integrityStatus: state, recomputedSha256: recomputed, workspace: buildWorkspacePayload(req.user!, req.sessionClaims) });
  });

  app.post('/api/agents/run', requireAuth, (req: AuthedRequest, res) => {
    const agentId = req.body?.agentId as AgentId;
    const caseId = typeof req.body?.caseId === 'string' ? req.body.caseId.trim() : '';
    const query = typeof req.body?.query === 'string' ? sanitizePlainText(req.body.query, 400) : undefined;

    const agent = workspaceStore.state.agents.find((a) => a.id === agentId);
    if (!agent) {
      res.status(400).json({ error: 'Unknown agent ID.' });
      return;
    }
    const targetCase = workspaceStore.state.cases.find((c) => c.id === caseId);
    if (!targetCase) {
      res.status(404).json({ error: 'Selected case not found.' });
      return;
    }

    const caseEvidence = workspaceStore.state.evidence.filter((e) => e.caseId === caseId);
    const result = runRestrictedAgentAnalysis({
      agentId,
      caseRecord: targetCase,
      caseEvidence,
      query,
    });

    const now = new Date().toISOString();
    const runRecord = {
      id: `RUN-2026-${String(workspaceStore.state.agentRuns.length + 34).padStart(3, '0')}`,
      agentId,
      agentName: agent.name,
      caseId,
      query,
      status: result.status,
      uncertaintyLabel: result.uncertaintyLabel,
      outputSummary: result.outputSummary,
      findings: result.findings,
      citations: result.citations,
      limitations: result.limitations,
      runBy: req.user!.name,
      createdAt: now,
    };

    workspaceStore.state.agentRuns.unshift(runRecord);
    agent.lastRunAt = now;
    agent.status = result.status === 'Awaiting Approval' ? 'Approval' : 'Completed';
    agent.summary = result.status === 'Abstained' ? 'Abstained (insufficient source)' : result.outputSummary.slice(0, 44);

    if (agentId === 'AG07') {
      const caseReviews = workspaceStore.state.reviews.filter((r) => r.caseId === caseId);
      const report = buildReportRecord({
        id: `RPT-2026-${String(workspaceStore.state.reports.length + 10).padStart(3, '0')}`,
        caseRecord: targetCase,
        caseEvidence,
        caseReviews,
        generatedBy: req.user!.name,
        generatedAt: now,
      });
      workspaceStore.state.reports.unshift(report);
    }

    workspaceStore.appendAudit({
      actor: req.user!.name,
      actorRole: req.user!.role,
      action: 'AGENT_EXECUTED',
      target: `${agentId} · ${caseId}`,
      outcome: 'Success',
      details: `${agent.name} completed with status "${result.status}" (${result.uncertaintyLabel}).`,
    });

    res.status(201).json({ run: runRecord, workspace: buildWorkspacePayload(req.user!, req.sessionClaims) });
  });

  app.post('/api/reviews/:reviewId/decide', requireAuth, (req: AuthedRequest, res) => {
    const item = workspaceStore.state.reviews.find((r) => r.id === req.params.reviewId);
    if (!item) {
      res.status(404).json({ error: 'Review queue item not found.' });
      return;
    }

    const decision = req.body?.decision as ReviewDecision;
    const note = typeof req.body?.note === 'string' ? sanitizePlainText(req.body.note, 500) : '';
    const allowed: ReviewDecision[] = ['approved', 'rejected', 'follow_up'];
    if (!allowed.includes(decision)) {
      res.status(400).json({ error: 'Select a valid review decision (approved, rejected, or follow_up).' });
      return;
    }

    if (item.category === 'Report Draft' && decision === 'approved') {
      if (req.user!.role !== 'admin' && req.user!.role !== 'supervisor') {
        workspaceStore.appendAudit({
          actor: req.user!.name,
          actorRole: req.user!.role,
          action: 'APPROVAL_DENIED',
          target: item.id,
          outcome: 'Denied',
          details: 'Supervisor or Admin role required to approve report drafts.',
        });
        res.status(403).json({
          error: 'Only a Supervisor or Workspace Admin can approve formal report drafts.',
        });
        return;
      }
    }

    const now = new Date().toISOString();
    item.status = decision;
    item.decisionBy = req.user!.name;
    item.decisionAt = now;
    item.decisionNote = note || `Marked as ${decision.replace('_', ' ')} during human review.`;

    if (item.category === 'Report Draft') {
      const report = workspaceStore.state.reports.find((r) => r.caseId === item.caseId);
      if (report) {
        report.reviewState =
          decision === 'approved'
            ? 'Approved for Export'
            : decision === 'rejected'
              ? 'Returned for Revision'
              : 'Draft — Pending Supervisor Approval';
      }
    }

    workspaceStore.appendAudit({
      actor: req.user!.name,
      actorRole: req.user!.role,
      action: `REVIEW_${decision.toUpperCase()}`,
      target: `${item.caseId} · ${item.id}`,
      outcome: 'Success',
      details: `${item.title} marked ${decision.replace('_', ' ')}. ${note}`.trim(),
    });

    res.json({ review: item, workspace: buildWorkspacePayload(req.user!, req.sessionClaims) });
  });

  app.post('/api/reports/generate', requireAuth, (req: AuthedRequest, res) => {
    const caseId = typeof req.body?.caseId === 'string' ? req.body.caseId.trim() : '';
    const targetCase = workspaceStore.state.cases.find((c) => c.id === caseId);
    if (!targetCase) {
      res.status(404).json({ error: 'Selected case not found.' });
      return;
    }

    const caseEvidence = workspaceStore.state.evidence.filter((e) => e.caseId === caseId);
    const caseReviews = workspaceStore.state.reviews.filter((r) => r.caseId === caseId);
    const report = buildReportRecord({
      id: `RPT-2026-${String(workspaceStore.state.reports.length + 10).padStart(3, '0')}`,
      caseRecord: targetCase,
      caseEvidence,
      caseReviews,
      generatedBy: req.user!.name,
      generatedAt: new Date().toISOString(),
    });

    workspaceStore.state.reports.unshift(report);
    workspaceStore.appendAudit({
      actor: req.user!.name,
      actorRole: req.user!.role,
      action: 'REPORT_GENERATED',
      target: report.id,
      outcome: 'Success',
      details: `Generated draft dossier for ${caseId} (${report.reviewState}).`,
    });

    res.status(201).json({ report, workspace: buildWorkspacePayload(req.user!, req.sessionClaims) });
  });

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}
