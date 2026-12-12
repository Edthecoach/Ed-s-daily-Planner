import React, { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { hashCoachingPin } from './coachingUtils';

interface CoachingPinGateProps {
  uid: string;
  pinEnabled: boolean;
  pinHash: string | null;
  unlocked: boolean;
  onUnlock: () => void;
  onOpenSettings: () => void;
  title?: string;
  description?: string;
  unlockLabel?: string;
  children: React.ReactNode;
}

export const CoachingPinGate: React.FC<CoachingPinGateProps> = ({
  uid,
  pinEnabled,
  pinHash,
  unlocked,
  onUnlock,
  onOpenSettings,
  title = 'Coaching area is locked',
  description = 'Enter your PIN to access private client profiles, session notes, and follow-ups.',
  unlockLabel = 'Unlock Coaching',
  children,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  if (!pinEnabled || !pinHash || unlocked) {
    return <>{children}</>;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (cleaned.length < 4 || verifying) return;

    setVerifying(true);
    setError(null);
    try {
      const candidateHash = await hashCoachingPin(uid, cleaned);
      if (candidateHash === pinHash) {
        setPinInput('');
        onUnlock();
      } else {
        setError('Incorrect PIN. Please try again.');
        setPinInput('');
      }
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-12 px-4">
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-7 text-center">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 flex items-center justify-center mb-4">
          <Lock className="w-5 h-5" />
        </div>

        <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {title}
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          {description}
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-3">
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 8));
              setError(null);
            }}
            placeholder="Enter PIN"
            autoFocus
            className="w-full min-h-[48px] px-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-center text-lg font-semibold tracking-[0.35em] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 tabular-nums"
          />

          {error && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={pinInput.length < 4 || verifying}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 disabled:opacity-40 inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <ShieldCheck className="w-4 h-4" />
            {verifying ? 'Verifying...' : unlockLabel}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onOpenSettings}
            className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          >
            Manage PIN lock in Settings
          </button>
        </div>
      </div>
    </div>
  );
};
