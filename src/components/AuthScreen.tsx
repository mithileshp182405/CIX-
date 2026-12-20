import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  LogIn,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  UserPlus,
} from 'lucide-react';
import {
  buildDeviceProfile,
  fetchAuthStatus,
  submitBarrierL1,
  submitBarrierL2,
  submitBarrierL3,
  submitBarrierL4,
  submitBarrierL5,
} from '../api/client';
import type { BarrierL1Response } from '../api/client';
import type { AuthUser, UserRole } from '../types/domain';
import {
  evaluatePasswordStrength,
  ROLE_LABELS,
  validateAuthRegistration,
  validateClearancePin,
  validateEmail,
} from '../lib/forensics';

export const CIX_LOGO_URL = '/assets/aistudio/file_00000000fce08211b4e85f26fc02ab60_b32e5403.png';

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser) => void;
}

const BARRIER_STEPS = [
  { level: 1, title: 'Identity & Password', detail: 'Salted scrypt check with lockout guard', icon: Lock },
  { level: 2, title: 'Authenticator (2FA)', detail: '6-digit TOTP or recovery code', icon: KeyRound },
  { level: 3, title: 'Device Proof', detail: 'SHA-256 nonce challenge binding', icon: Smartphone },
  { level: 4, title: 'Clearance PIN', detail: 'Separate 4–6 digit security code', icon: Fingerprint },
  { level: 5, title: 'Policy Attestation', detail: 'Active check before session mint', icon: ShieldCheck },
] as const;

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [hasUsers, setHasUsers] = useState<boolean | null>(null);

  // Handshake state
  const [level, setLevel] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [completed, setCompleted] = useState<number[]>([]);
  const [flowId, setFlowId] = useState<string | null>(null);
  const [challengeNonce, setChallengeNonce] = useState<string | null>(null);
  const [totpEnrollment, setTotpEnrollment] = useState<BarrierL1Response['totpEnrollment'] | null>(null);
  const [attestationChecks, setAttestationChecks] = useState<string[]>([]);
  const [deviceFingerprintPreview, setDeviceFingerprintPreview] = useState<string | null>(null);
  const [recognizedDevice, setRecognizedDevice] = useState<boolean>(false);

  // Form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('investigator');
  const [showPassword, setShowPassword] = useState(false);

  const [totpCode, setTotpCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [trustDevice, setTrustDevice] = useState(true);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [acceptPolicy, setAcceptPolicy] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deviceProfile = buildDeviceProfile();
  const strength = evaluatePasswordStrength(password);

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((status) => {
        if (!active) return;
        setHasUsers(status.hasUsers);
        if (!status.hasUsers) setMode('register');
      })
      .catch(() => {
        if (active) setHasUsers(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const resetFlow = (nextMode?: 'login' | 'register') => {
    setLevel(1);
    setCompleted([]);
    setFlowId(null);
    setChallengeNonce(null);
    setTotpEnrollment(null);
    setAttestationChecks([]);
    setDeviceFingerprintPreview(null);
    setTotpCode('');
    setUseRecovery(false);
    setPin('');
    setConfirmPin('');
    setError(null);
    if (nextMode) setMode(nextMode);
  };

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard unavailable in restricted sandbox
    }
  };

  const handleL1 = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register') {
      const check = validateAuthRegistration({ name, email, password });
      if (!check.valid) {
        setError(check.error || 'Check your account details.');
        return;
      }
    } else if (!validateEmail(email) || !password) {
      setError('Enter both a valid email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitBarrierL1({ mode, name, email, password, role });
      setFlowId(res.flowId);
      setCompleted(res.completedLevels);
      setLevel(res.currentLevel);
      if (res.totpEnrollment) {
        setTotpEnrollment(res.totpEnrollment);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleL2 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flowId) return;
    setError(null);
    if (!totpCode.trim()) {
      setError(useRecovery ? 'Enter one of your single-use recovery codes.' : 'Enter your 6-digit authenticator code.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitBarrierL2({ flowId, code: totpCode, useRecovery });
      setCompleted(res.completedLevels);
      setChallengeNonce(res.challengeNonce);
      setLevel(res.currentLevel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleL3 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flowId || !challengeNonce) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await submitBarrierL3({ flowId, challengeNonce, trustDevice });
      setCompleted(res.completedLevels);
      setRecognizedDevice(res.recognizedDevice);
      setDeviceFingerprintPreview(res.deviceFingerprintPreview);
      setLevel(res.currentLevel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Device verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleL4 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flowId) return;
    setError(null);

    if (mode === 'register') {
      const pinCheck = validateClearancePin(pin);
      if (!pinCheck.valid) {
        setError(pinCheck.error || 'Enter a valid 4–6 digit PIN.');
        return;
      }
      if (pin !== confirmPin) {
        setError('Clearance PIN entries do not match.');
        return;
      }
    } else if (!/^\d{4,6}$/.test(pin.trim())) {
      setError('Enter your 4–6 digit Clearance PIN.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitBarrierL4({ flowId, pin });
      setCompleted(res.completedLevels);
      setAttestationChecks(res.attestationChecks);
      setLevel(res.currentLevel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clearance PIN verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleL5 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flowId) return;
    setError(null);
    if (!acceptPolicy) {
      setError('Confirm the authorized-use attestation to unlock the workspace.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitBarrierL5({ flowId, acceptPolicy });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Policy attestation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen text-[#F1F5F9] flex flex-col">
      {/* Frosted Glass Top Bar */}
      <header className="h-16 border-b cx-glass-bar px-5 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
        <div className="flex items-center gap-3.5 min-w-0">
          <img
            src={CIX_LOGO_URL}
            alt="CyberIntelligence X crest"
            className="w-9 h-9 rounded-full object-cover cx-logo-halo shrink-0"
          />
          <div className="flex items-center gap-4 min-w-0">
            <span className="text-[18px] font-bold tracking-[0.06em] text-white whitespace-nowrap shrink-0">
              CYBERINTELLIGENCE X
            </span>
            <span className="hidden md:inline text-[11px] tracking-[0.12em] text-[#9BB5D2] whitespace-nowrap truncate">
              5-LEVEL SECURED WORKSPACE
            </span>
          </div>
        </div>
        <span className="text-[11px] font-medium tracking-[0.08em] text-[#BFD8F2] px-3.5 py-1.5 rounded-full cx-glass whitespace-nowrap shrink-0">
          DEMO ENVIRONMENT
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8">
        <div className="w-full max-w-[1060px] grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Glass Crest & Live 5-Level Barrier Map */}
          <section className="lg:col-span-5 cx-glass rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="flex items-center gap-4">
                <div className="p-1 rounded-full cx-logo-halo bg-[#061124]/60 shrink-0">
                  <img
                    src={CIX_LOGO_URL}
                    alt="CIX CyberIntelligence X logo"
                    className="w-20 h-20 rounded-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-[0.1em] text-[#16D2FF]">
                    SECURITY CLEARANCE GATE
                  </p>
                  <h1 className="text-xl font-bold text-white leading-snug mt-0.5 [text-wrap:balance]">
                    Five-level verified access
                  </h1>
                  <p className="text-xs text-[#9BB5D2] mt-1">
                    Guided checks keep sign-in effortless while blocking unauthorized entry.
                  </p>
                </div>
              </div>

              <ol className="space-y-2.5 pt-2" aria-label="Five security barrier levels">
                {BARRIER_STEPS.map((step) => {
                  const Icon = step.icon;
                  const done = completed.includes(step.level);
                  const active = level === step.level;
                  return (
                    <li
                      key={step.level}
                      className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 border transition-colors ${
                        done
                          ? 'bg-[#0C2926]/65 border-[#22D399]/35 text-[#E8FDF6]'
                          : active
                            ? 'bg-[#0E2B4A]/70 border-[#16D2FF]/50 text-white'
                            : 'bg-[#061120]/45 border-white/[0.06] text-[#839BB8]'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          done
                            ? 'bg-[#22D399]/20 text-[#22D399]'
                            : active
                              ? 'bg-[#16D2FF]/20 text-[#16D2FF]'
                              : 'bg-white/[0.05] text-[#7088A6]'
                        }`}
                      >
                        {done ? <Check className="w-4 h-4" /> : <Icon className="w-3.5 h-3.5" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold truncate">
                            Level {step.level}: {step.title}
                          </span>
                          <span
                            className={`text-[10px] font-medium shrink-0 ${
                              done
                                ? 'text-[#22D399]'
                                : active
                                  ? 'text-[#16D2FF]'
                                  : 'text-[#6A819E]'
                            }`}
                          >
                            {done ? 'Verified' : active ? 'Active' : 'Pending'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#8BA3C0] truncate">{step.detail}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="pt-4 border-t border-white/[0.08] text-[11px] text-[#839BB8] leading-relaxed">
              Smarter Investigations. A Safer Tomorrow. All workspace records are synthetic demo data.
            </div>
          </section>

          {/* Right Frosted Glass Interactive Barrier Wizard */}
          <section className="lg:col-span-7 cx-glass rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-5">
            <div>
              {/* 5-segment sleek progress bar */}
              <div className="flex items-center gap-2 mb-6" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((n) => (
                  <div
                    key={n}
                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                      completed.includes(n)
                        ? 'bg-[#22D399]'
                        : level === n
                          ? 'bg-gradient-to-r from-[#16D2FF] to-[#7C5CFF]'
                          : 'bg-white/[0.1]'
                    }`}
                  />
                ))}
              </div>

              {/* Level 1: Credentials */}
              {level === 1 && (
                <div className="space-y-5">
                  <div
                    className="flex items-center gap-1 p-1 rounded-xl bg-[#050E1D]/70 border border-white/[0.08]"
                    role="tablist"
                    aria-label="Authentication mode"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'login'}
                      onClick={() => resetFlow('login')}
                      className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                        mode === 'login'
                          ? 'bg-[#123452]/90 text-[#16D2FF]'
                          : 'text-[#93ACC8] hover:text-white'
                      }`}
                    >
                      <LogIn className="w-4 h-4" />
                      <span>Sign In</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'register'}
                      onClick={() => resetFlow('register')}
                      className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                        mode === 'register'
                          ? 'bg-[#123452]/90 text-[#16D2FF]'
                          : 'text-[#93ACC8] hover:text-white'
                      }`}
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>Create Account</span>
                    </button>
                  </div>

                  {hasUsers === false && mode === 'register' && (
                    <div className="rounded-xl bg-[#0F2C47]/70 border border-[#16D2FF]/35 px-4 py-2.5 text-xs text-[#D3EDFF]">
                      First-run setup: your account receives Workspace Admin access and walks through all 5 security checks in under a minute.
                    </div>
                  )}

                  <div>
                    <h2 className="text-xl font-semibold text-white">
                      {mode === 'login' ? 'Level 1 — Verify Credentials' : 'Level 1 — Create Identity'}
                    </h2>
                    <p className="text-xs text-[#9BB5D2] mt-1">
                      Passwords are salted and hashed with scrypt. Repeated failures trigger automatic lockout.
                    </p>
                  </div>

                  <form onSubmit={handleL1} className="space-y-4" noValidate>
                    {mode === 'register' && (
                      <div>
                        <label htmlFor="auth-name" className="block text-xs font-medium text-[#C5D8EC] mb-1.5">
                          Full Name
                        </label>
                        <input
                          id="auth-name"
                          type="text"
                          autoComplete="name"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g. Priya Nair"
                          className="w-full h-11 px-3.5 rounded-xl cx-glass-input text-sm text-white placeholder-[#5B7491] focus:outline-none"
                          required
                        />
                      </div>
                    )}

                    <div>
                      <label htmlFor="auth-email" className="block text-xs font-medium text-[#C5D8EC] mb-1.5">
                        Email Address
                      </label>
                      <input
                        id="auth-email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="investigator@cyberlab.demo"
                        className="w-full h-11 px-3.5 rounded-xl cx-glass-input text-sm text-white placeholder-[#5B7491] focus:outline-none"
                        required
                      />
                    </div>

                    <div>
                      <label htmlFor="auth-password" className="block text-xs font-medium text-[#C5D8EC] mb-1.5">
                        Password
                      </label>
                      <div className="relative">
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={mode === 'login' ? 'Enter password' : 'Minimum 8 characters'}
                          className="w-full h-11 pl-3.5 pr-11 rounded-xl cx-glass-input text-sm text-white placeholder-[#5B7491] focus:outline-none"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[#93ACC8] hover:text-white rounded-md"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>

                      {mode === 'register' && password.length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#8FA8C6]">Password strength</span>
                            <span
                              className={
                                strength.score >= 3
                                  ? 'text-[#22D399] font-medium'
                                  : strength.score === 2
                                    ? 'text-[#F2B84B] font-medium'
                                    : 'text-[#E86B78] font-medium'
                              }
                            >
                              {strength.label}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5">
                            {[1, 2, 3, 4].map((idx) => (
                              <div
                                key={idx}
                                className={`h-1 rounded-full ${
                                  strength.score >= idx
                                    ? strength.score >= 3
                                      ? 'bg-[#22D399]'
                                      : strength.score === 2
                                        ? 'bg-[#F2B84B]'
                                        : 'bg-[#E86B78]'
                                    : 'bg-white/[0.1]'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {mode === 'register' && hasUsers !== false && (
                      <div>
                        <label htmlFor="auth-role" className="block text-xs font-medium text-[#C5D8EC] mb-1.5">
                          Workspace Role
                        </label>
                        <select
                          id="auth-role"
                          value={role}
                          onChange={(e) => setRole(e.target.value as UserRole)}
                          className="w-full h-11 px-3.5 rounded-xl cx-glass-input text-sm text-white focus:outline-none"
                        >
                          <option value="investigator">{ROLE_LABELS.investigator}</option>
                          <option value="supervisor">{ROLE_LABELS.supervisor}</option>
                          <option value="analyst">{ROLE_LABELS.analyst}</option>
                        </select>
                      </div>
                    )}

                    {error && (
                      <div role="alert" className="rounded-xl bg-[#2F1521]/85 border border-[#E86B78]/45 px-3.5 py-2.5 text-xs text-[#FBC0C8]">
                        {error}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full h-11 rounded-xl cx-primary-btn disabled:opacity-60 text-sm font-semibold transition-all flex items-center justify-center gap-2"
                    >
                      <Lock className="w-4 h-4" />
                      <span>{submitting ? 'Verifying...' : 'Continue to Level 2'}</span>
                    </button>
                  </form>
                </div>
              )}

              {/* Level 2: TOTP / 2FA */}
              {level === 2 && (
                <form onSubmit={handleL2} className="space-y-4" noValidate>
                  <div>
                    <h2 className="text-xl font-semibold text-white">Level 2 — Authenticator Check</h2>
                    <p className="text-xs text-[#9BB5D2] mt-1">
                      {mode === 'register'
                        ? 'Save your setup key and recovery codes, then confirm the 6-digit verification code.'
                        : 'Enter the 6-digit code from your authenticator app or use a single-use recovery code.'}
                    </p>
                  </div>

                  {mode === 'register' && totpEnrollment && (
                    <div className="space-y-3 rounded-xl bg-[#050E1D]/70 border border-white/[0.09] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[#9BB5D2]">Authenticator Secret (Base32)</span>
                        <button
                          type="button"
                          onClick={() => void handleCopy('secret', totpEnrollment.secret)}
                          className="inline-flex items-center gap-1 text-[11px] text-[#16D2FF] hover:underline"
                        >
                          <Copy className="w-3 h-3" />
                          <span>{copiedKey === 'secret' ? 'Copied' : 'Copy key'}</span>
                        </button>
                      </div>
                      <code className="block font-mono text-xs text-white break-all bg-[#0A182D] rounded-lg px-3 py-2 border border-white/[0.06]">
                        {totpEnrollment.secret}
                      </code>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
                        <span className="text-[11px] text-[#9BB5D2]">
                          Initial setup code preview:{' '}
                          <strong className="font-mono text-[#22D399] text-sm tracking-widest ml-1" data-testid="enrollment-totp-preview">
                            {totpEnrollment.enrollmentPreviewCode}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setTotpCode(totpEnrollment.enrollmentPreviewCode)}
                          className="text-[11px] font-medium text-[#16D2FF] hover:underline"
                        >
                          Auto-fill code
                        </button>
                      </div>

                      <div className="pt-2 border-t border-white/[0.07] space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#F2B84B] font-medium">
                            Save these 4 single-use recovery codes
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopy('recovery', totpEnrollment.recoveryCodes.join('\n'))}
                            className="inline-flex items-center gap-1 text-[11px] text-[#16D2FF] hover:underline"
                          >
                            <Copy className="w-3 h-3" />
                            <span>{copiedKey === 'recovery' ? 'Copied' : 'Copy all'}</span>
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] text-[#DCE9F8]">
                          {totpEnrollment.recoveryCodes.map((rc) => (
                            <span key={rc} className="bg-[#0A182D] rounded-md px-2.5 py-1 text-center border border-white/[0.06]">
                              {rc}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="auth-totp" className="text-xs font-medium text-[#C5D8EC]">
                        {useRecovery ? 'Single-Use Recovery Code' : '6-Digit Verification Code'}
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setUseRecovery((prev) => !prev);
                            setTotpCode('');
                            setError(null);
                          }}
                          className="text-[11px] text-[#16D2FF] hover:underline"
                        >
                          {useRecovery ? 'Use authenticator code' : 'Use recovery code'}
                        </button>
                      )}
                    </div>
                    <input
                      id="auth-totp"
                      type="text"
                      inputMode={useRecovery ? 'text' : 'numeric'}
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      placeholder={useRecovery ? 'CIX-XXXX-XXXX' : '123456'}
                      className="w-full h-12 px-4 rounded-xl cx-glass-input text-center font-mono text-lg tracking-[0.22em] text-white placeholder-[#536B87] focus:outline-none"
                      required
                    />
                  </div>

                  {error && (
                    <div role="alert" className="rounded-xl bg-[#2F1521]/85 border border-[#E86B78]/45 px-3.5 py-2.5 text-xs text-[#FBC0C8]">
                      {error}
                    </div>
                  )}

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => resetFlow()}
                      className="h-11 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-[#C5D8EC] inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restart</span>
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex-1 h-11 rounded-xl cx-primary-btn disabled:opacity-60 text-sm font-semibold transition-all"
                    >
                      {submitting ? 'Checking code...' : 'Confirm Code & Continue'}
                    </button>
                  </div>
                </form>
              )}

              {/* Level 3: Cryptographic Device Challenge */}
              {level === 3 && (
                <form onSubmit={handleL3} className="space-y-5" noValidate>
                  <div>
                    <h2 className="text-xl font-semibold text-white">Level 3 — Device Binding Proof</h2>
                    <p className="text-xs text-[#9BB5D2] mt-1">
                      Your browser will sign the server’s one-time random nonce with SHA-256 to bind this session to your workstation.
                    </p>
                  </div>

                  <div className="rounded-xl bg-[#050E1D]/70 border border-white/[0.09] p-4 space-y-2.5 text-xs">
                    <div className="flex justify-between gap-3">
                      <span className="text-[#839BB8]">Detected Workstation</span>
                      <span className="text-white font-medium text-right">{deviceProfile.label}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-[#839BB8]">Server Challenge Nonce</span>
                      <span className="font-mono text-[#16D2FF]">
                        {challengeNonce ? `${challengeNonce.slice(0, 14)}…` : 'Issued'}
                      </span>
                    </div>
                  </div>

                  <label className="flex items-start gap-3 rounded-xl bg-[#08172B]/65 border border-white/[0.08] p-3.5 cursor-pointer text-xs text-[#C5D8EC]">
                    <input
                      type="checkbox"
                      checked={trustDevice}
                      onChange={(e) => setTrustDevice(e.target.checked)}
                      className="mt-0.5 accent-[#16D2FF]"
                    />
                    <span>Trust this device in my account’s verified workstation registry.</span>
                  </label>

                  {error && (
                    <div role="alert" className="rounded-xl bg-[#2F1521]/85 border border-[#E86B78]/45 px-3.5 py-2.5 text-xs text-[#FBC0C8]">
                      {error}
                    </div>
                  )}

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => resetFlow()}
                      className="h-11 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-[#C5D8EC]"
                    >
                      Restart
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex-1 h-11 rounded-xl cx-primary-btn disabled:opacity-60 text-sm font-semibold transition-all"
                    >
                      {submitting ? 'Signing challenge...' : 'Verify Device & Continue'}
                    </button>
                  </div>
                </form>
              )}

              {/* Level 4: Independent Investigator Clearance PIN */}
              {level === 4 && (
                <form onSubmit={handleL4} className="space-y-4" noValidate>
                  <div>
                    <h2 className="text-xl font-semibold text-white">
                      {mode === 'register' ? 'Level 4 — Set Clearance PIN' : 'Level 4 — Enter Clearance PIN'}
                    </h2>
                    <p className="text-xs text-[#9BB5D2] mt-1">
                      Separate from your password, this 4–6 digit PIN protects high-privilege step-up actions.
                      {deviceFingerprintPreview && (
                        <span className="block mt-1 text-[#22D399]">
                          Device proof confirmed ({deviceFingerprintPreview}
                          {recognizedDevice ? ' · Recognized workstation' : ' · Verified new workstation'}).
                        </span>
                      )}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="auth-pin" className="block text-xs font-medium text-[#C5D8EC] mb-1.5">
                      Clearance PIN (4–6 digits)
                    </label>
                    <div className="relative">
                      <input
                        id="auth-pin"
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={6}
                        value={pin}
                        onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="e.g. 7492"
                        className="w-full h-12 px-4 rounded-xl cx-glass-input text-center font-mono text-xl tracking-[0.4em] text-white placeholder-[#536B87] focus:outline-none"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((prev) => !prev)}
                        aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[#93ACC8] hover:text-white"
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {mode === 'register' && (
                    <div>
                      <label htmlFor="auth-pin-confirm" className="block text-xs font-medium text-[#C5D8EC] mb-1.5">
                        Confirm Clearance PIN
                      </label>
                      <input
                        id="auth-pin-confirm"
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={6}
                        value={confirmPin}
                        onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Re-enter PIN"
                        className="w-full h-12 px-4 rounded-xl cx-glass-input text-center font-mono text-xl tracking-[0.4em] text-white placeholder-[#536B87] focus:outline-none"
                        required
                      />
                    </div>
                  )}

                  {error && (
                    <div role="alert" className="rounded-xl bg-[#2F1521]/85 border border-[#E86B78]/45 px-3.5 py-2.5 text-xs text-[#FBC0C8]">
                      {error}
                    </div>
                  )}

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => resetFlow()}
                      className="h-11 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-[#C5D8EC]"
                    >
                      Restart
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex-1 h-11 rounded-xl cx-primary-btn disabled:opacity-60 text-sm font-semibold transition-all"
                    >
                      {submitting ? 'Checking PIN...' : 'Unlock Level 5 Gate'}
                    </button>
                  </div>
                </form>
              )}

              {/* Level 5: Final Active Policy Attestation */}
              {level === 5 && (
                <form onSubmit={handleL5} className="space-y-5" noValidate>
                  <div>
                    <h2 className="text-xl font-semibold text-white">Level 5 — Final Policy Attestation</h2>
                    <p className="text-xs text-[#9BB5D2] mt-1">
                      All prior security barriers passed. Confirm the authorized-use boundary to mint your device-bound session token.
                    </p>
                  </div>

                  <ul className="space-y-2 rounded-xl bg-[#07201E]/60 border border-[#22D399]/30 p-4 text-xs text-[#D3F8EB]">
                    {(attestationChecks.length > 0
                      ? attestationChecks
                      : [
                          'Level 1: Salted scrypt credential verified',
                          'Level 2: RFC 6238 TOTP / recovery challenge cleared',
                          'Level 3: Cryptographic device binding confirmed',
                          'Level 4: Independent Clearance PIN unlocked',
                        ]
                    ).map((line) => (
                      <li key={line} className="flex items-center gap-2.5">
                        <Check className="w-4 h-4 text-[#22D399] shrink-0" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>

                  <label className="flex items-start gap-3 rounded-xl bg-[#08172B]/65 border border-white/[0.1] p-3.5 cursor-pointer text-xs text-[#DCE9F8] leading-relaxed">
                    <input
                      type="checkbox"
                      checked={acceptPolicy}
                      onChange={(e) => setAcceptPolicy(e.target.checked)}
                      className="mt-0.5 accent-[#16D2FF]"
                    />
                    <span>
                      I confirm this session is authorized for synthetic investigation review and understand all actions are recorded in the append-only audit log.
                    </span>
                  </label>

                  {error && (
                    <div role="alert" className="rounded-xl bg-[#2F1521]/85 border border-[#E86B78]/45 px-3.5 py-2.5 text-xs text-[#FBC0C8]">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-12 rounded-xl cx-primary-btn disabled:opacity-60 text-sm font-semibold transition-all flex items-center justify-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{submitting ? 'Minting Level 5 Session...' : 'Enter Command Center'}</span>
                  </button>
                </form>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
