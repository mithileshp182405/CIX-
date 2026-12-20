import crypto from 'node:crypto';
import type { UserRole } from '../src/types/domain.ts';

// Ephemeral in-memory fallback ensures no hardcoded secret is ever committed.
const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const CHALLENGE_TTL_MS = 1000 * 60 * 10; // 10 minutes to complete 5-level handshake

const revokedTokenIds = new Set<string>();
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export interface SessionClaims {
  sub: string;
  email: string;
  role: UserRole;
  jti: string;
  iat: number;
  exp: number;
  clearanceLevel: 5;
  deviceHash: string;
  policyAttestedAt: string;
}

export interface PendingAuthFlow {
  flowId: string;
  mode: 'register' | 'login';
  userId?: string;
  // Draft registration fields kept strictly in server memory until all 5 barriers complete
  draftUser?: {
    name: string;
    email: string;
    passwordHash: string;
    role: UserRole;
    totpSecret: string;
    recoveryHashes: string[];
    pinHash?: string;
  };
  currentLevel: 1 | 2 | 3 | 4 | 5;
  completedLevels: number[];
  nonce: string;
  deviceHash?: string;
  deviceLabel?: string;
  trustDevice?: boolean;
  expiresAt: number;
}

const pendingFlows = new Map<string, PendingAuthFlow>();

export function cleanupExpiredFlows(): void {
  const now = Date.now();
  for (const [id, flow] of pendingFlows.entries()) {
    if (now > flow.expiresAt) {
      pendingFlows.delete(id);
    }
  }
}

export function createPendingFlow(
  data: Omit<PendingAuthFlow, 'flowId' | 'nonce' | 'expiresAt'>,
): PendingAuthFlow {
  cleanupExpiredFlows();
  const flow: PendingAuthFlow = {
    ...data,
    flowId: crypto.randomUUID(),
    nonce: crypto.randomBytes(32).toString('hex'),
    expiresAt: Date.now() + CHALLENGE_TTL_MS,
  };
  pendingFlows.set(flow.flowId, flow);
  return flow;
}

export function getPendingFlow(flowId: string): PendingAuthFlow | null {
  cleanupExpiredFlows();
  const flow = pendingFlows.get(flowId);
  if (!flow) return null;
  if (Date.now() > flow.expiresAt) {
    pendingFlows.delete(flowId);
    return null;
  }
  return flow;
}

export function deletePendingFlow(flowId: string): void {
  pendingFlows.delete(flowId);
}

// --- Password & PIN hashing (scrypt + random salt + timing-safe compare) ---
export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export const hashPassword = hashSecret;

export function verifySecret(secret: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, originalHex] = parts;
  if (!salt || !originalHex) return false;

  try {
    const derived = crypto.scryptSync(secret, salt, 64);
    const original = Buffer.from(originalHex, 'hex');
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

export const verifyPassword = verifySecret;

export function computeSha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

// --- RFC 6238 TOTP (HMAC-SHA1, Base32 secret, 30s window, ±1 step drift) ---
export function generateTotpSecret(): string {
  const bytes = crypto.randomBytes(20);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(input: string): Buffer {
  const cleaned = input.toUpperCase().replaceAll('=', '').replaceAll(' ', '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function computeTotpCode(secret: string, timestampMs = Date.now(), stepSeconds = 30): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secret: string, submittedCode: string, timestampMs = Date.now()): boolean {
  const cleaned = submittedCode.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleaned)) return false;

  const submittedBuf = Buffer.from(cleaned, 'utf8');
  for (const offsetSteps of [-1, 0, 1]) {
    const expected = computeTotpCode(secret, timestampMs + offsetSteps * 30_000);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (submittedBuf.length === expectedBuf.length && crypto.timingSafeEqual(submittedBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

// --- Single-use recovery codes ---
export function generateRecoveryCodes(count = 4): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    codes.push(`CIX-${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

// --- Device challenge verification ---
export function computeExpectedDeviceProof(nonce: string, fingerprintSeed: string): string {
  return computeSha256(`${nonce}:${fingerprintSeed}`);
}

export function timingSafeHexMatch(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a.toLowerCase(), 'utf8'), Buffer.from(b.toLowerCase(), 'utf8'));
  } catch {
    return false;
  }
}

// --- Signed Session Tokens (bound to clearance level 5 and device hash) ---
function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): string {
  const normalized = input.replaceAll('-', '+').replaceAll('_', '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64').toString('utf8');
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

export function createSessionToken(user: {
  id: string;
  email: string;
  role: UserRole;
  deviceHash: string;
}): { token: string; policyAttestedAt: string } {
  const now = Date.now();
  const policyAttestedAt = new Date(now).toISOString();
  const claims: SessionClaims = {
    sub: user.id,
    email: user.email,
    role: user.role,
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + SESSION_TTL_MS,
    clearanceLevel: 5,
    deviceHash: user.deviceHash,
    policyAttestedAt,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(claims));
  const signature = signPayload(encodedPayload);
  return { token: `${encodedPayload}.${signature}`, policyAttestedAt };
}

export function verifySessionToken(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = signPayload(encodedPayload);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as SessionClaims;
    if (!parsed.sub || !parsed.jti || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    if (parsed.clearanceLevel !== 5) return null;
    if (revokedTokenIds.has(parsed.jti)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function revokeSessionToken(token: string): void {
  const claims = verifySessionToken(token);
  if (claims) {
    revokedTokenIds.add(claims.jti);
  }
}

export function sanitizePlainText(input: string, maxLength: number): string {
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}
