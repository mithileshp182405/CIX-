import React, { useState } from 'react';
import { Fingerprint, X } from 'lucide-react';
import { verifyStepUpPin } from '../api/client';

interface StepUpPinModalProps {
  open: boolean;
  actionLabel: string;
  onClose: () => void;
  onVerified: () => void;
}

export function StepUpPinModal({
  open,
  actionLabel,
  onClose,
  onVerified,
}: StepUpPinModalProps) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\d{4,6}$/.test(pin.trim())) {
      setError('Enter your 4–6 digit Clearance PIN.');
      return;
    }
    setBusy(true);
    try {
      await verifyStepUpPin(pin.trim());
      setPin('');
      onVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect Clearance PIN.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="step-up-pin-title"
    >
      <div className="w-full max-w-sm cx-glass rounded-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#16D2FF]/15 text-[#16D2FF] flex items-center justify-center shrink-0">
              <Fingerprint className="w-5 h-5" />
            </span>
            <div>
              <h2 id="step-up-pin-title" className="text-base font-semibold text-white">
                Step-Up Clearance Check
              </h2>
              <p className="text-xs text-[#9BB5D2] mt-0.5">{actionLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PIN verification dialog"
            className="w-8 h-8 flex items-center justify-center rounded-md text-[#9BB5D2] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="Clearance PIN"
            aria-label="Clearance PIN"
            className="w-full h-12 px-4 rounded-xl cx-glass-input text-center font-mono text-xl tracking-[0.4em] text-white placeholder-[#5B7491] focus:outline-none"
            required
          />

          {error && (
            <div role="alert" className="rounded-lg bg-[#2F1521]/85 border border-[#E86B78]/45 px-3 py-2 text-xs text-[#FBC0C8]">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-[#C5D8EC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg cx-primary-btn text-xs font-semibold disabled:opacity-60"
            >
              {busy ? 'Checking...' : 'Verify PIN'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
