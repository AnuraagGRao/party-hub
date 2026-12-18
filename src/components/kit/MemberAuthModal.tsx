import React, { useState } from 'react';
import { Flame, Lock, LogOut, ShieldCheck, Tv, X } from 'lucide-react';
import type { ArtTier } from '../../../shared/games/exploding-babes/types.ts';
import type { MemberSession } from '../../lib/auth.ts';

interface MemberAuthModalProps {
  open: boolean;
  session: MemberSession;
  artTier: ArtTier;
  onClose: () => void;
  onSignIn: (
    username: string,
    passcode: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSignOut: () => Promise<void>;
  onSelectTier: (tier: ArtTier) => void;
  onSyncToTv?: () => Promise<boolean>;
}

export const MemberAuthModal: React.FC<MemberAuthModalProps> = ({
  open,
  session,
  artTier,
  onClose,
  onSignIn,
  onSignOut,
  onSelectTier,
  onSyncToTv
}) => {
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [tvSynced, setTvSynced] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim();
    if (cleanUser.length < 2) {
      setErr('Enter a username (at least 2 characters).');
      return;
    }
    if (!passcode.trim()) {
      setErr('Enter the member passcode.');
      return;
    }
    setBusy(true);
    setErr(null);
    const res = await onSignIn(cleanUser, passcode.trim());
    setBusy(false);
    if (!res.ok) {
      setErr(res.error || 'Sign-in failed.');
      return;
    }
    setPasscode('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4">
      <div className="w-full max-w-sm rounded-3xl border border-pink-400/50 bg-slate-900 p-5 shadow-card">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-display text-lg font-extrabold text-white">
            {session.authenticated ? (
              <Flame className="h-5 w-5 text-pink-400" />
            ) : (
              <Lock className="h-5 w-5 text-pink-400" />
            )}
            {session.authenticated ? 'After-Hours Art Tier' : 'Member Login'}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-800 p-2 text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {session.authenticated ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                Signed in as <strong>{session.username}</strong>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onSelectTier('standard');
                  onClose();
                }}
                className={`rounded-2xl border p-3 text-left transition-all ${
                  artTier === 'standard'
                    ? 'border-cyan-400 bg-cyan-500/15 text-white'
                    : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                <div className="font-display text-sm font-bold">Standard 18+</div>
                <div className="mt-0.5 text-[11px] opacity-80">Pin-up arcade deck</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSelectTier('unclad');
                  onClose();
                }}
                className={`rounded-2xl border p-3 text-left transition-all ${
                  artTier === 'unclad'
                    ? 'border-pink-400 bg-pink-500/20 text-white'
                    : 'border-slate-700 bg-slate-950 text-slate-400'
                }`}
              >
                <div className="font-display text-sm font-bold">Unclad Mode</div>
                <div className="mt-0.5 text-[11px] opacity-80">Alternate 18+ folder</div>
              </button>
            </div>

            {onSyncToTv && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await onSyncToTv();
                  if (ok) {
                    setTvSynced(true);
                    window.setTimeout(() => setTvSynced(false), 2500);
                  }
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-pink-400/50 bg-pink-500/15 py-2.5 text-xs font-bold text-pink-200 hover:bg-pink-500/25"
              >
                <Tv className="h-4 w-4" />
                {tvSynced ? 'Synced to TV!' : 'Sync Unclad Art to TV'}
              </button>
            )}

            <button
              type="button"
              onClick={async () => {
                await onSignOut();
                onClose();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-950 py-2.5 text-xs font-semibold text-slate-300 hover:border-rose-400 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out &amp; Lock Unclad
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <p className="text-xs leading-relaxed text-slate-400">
              Sign in as a verified member to unlock the in-game{' '}
              <strong className="text-pink-300">Unclad</strong> card art toggle on your device.
            </p>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-300">
                Username
              </label>
              <input
                type="text"
                maxLength={24}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Radi"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-pink-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-300">
                Member Passcode
              </label>
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-pink-400 focus:outline-none"
              />
            </div>

            {err && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-200">
                {err}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="tactile-btn w-full rounded-2xl bg-cyan-400 py-3 font-display text-sm font-bold text-slate-950 disabled:opacity-50"
            >
              {busy ? 'Unlocking…' : 'Unlock member art'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
