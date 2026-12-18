import React, { useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { PLAYER_AVATARS, PLAYER_COLORS } from '../../../shared/protocol.ts';
import { isValidRoomCode, normalizeRoomCode } from '../../../shared/roomCode.ts';
import {
  getActiveRoomCode,
  getSavedProfile,
  saveProfile,
  type SavedProfile
} from '../../lib/storage.ts';
import { triggerHaptic } from '../../lib/pwa.ts';

interface JoinScreenProps {
  initialCode?: string;
  onJoin: (roomCode: string, profile: SavedProfile) => void;
  onBack: () => void;
}

export const JoinScreen: React.FC<JoinScreenProps> = ({
  initialCode,
  onJoin,
  onBack
}) => {
  const saved = getSavedProfile();
  const lastRoom = getActiveRoomCode();

  const [code, setCode] = useState<string>(() =>
    normalizeRoomCode(initialCode || lastRoom || '')
  );
  const [name, setName] = useState<string>(saved.name);
  const [avatar, setAvatar] = useState<string>(saved.avatar);
  const [color, setColor] = useState<string>(saved.color);
  const [checking, setChecking] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeRoomCode(code);
    const cleanName = name.trim();
    if (!isValidRoomCode(cleanCode)) {
      setErr('Enter a valid 4-letter room code.');
      return;
    }
    if (!cleanName) {
      setErr('Pick a nickname first.');
      return;
    }

    setChecking(true);
    setErr(null);
    triggerHaptic('tap');

    try {
      const res = await fetch(`/api/rooms/${cleanCode}`);
      const data = (await res.json()) as { active?: boolean };
      if (!data.active) {
        setErr(`No active room found for code "${cleanCode}". Check the TV!`);
        setChecking(false);
        return;
      }
      const profile = { name: cleanName.slice(0, 18), avatar, color };
      saveProfile(profile);
      onJoin(cleanCode, profile);
    } catch {
      setErr('Could not reach Party Hub server.');
      setChecking(false);
    }
  };

  return (
    <div className="stage-bg safe-bottom flex min-h-screen flex-col justify-between p-5">
      <div className="mx-auto w-full max-w-md">
        <button
          onClick={onBack}
          className="text-sm font-semibold text-slate-400 hover:text-white"
        >
          ← Back
        </button>

        <div className="mt-4 flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-cyan-400" />
          <h1 className="font-display text-2xl font-bold text-white">
            Join Room
          </h1>
        </div>
        <p className="mt-1 text-sm text-slate-400">
          No account needed. Enter the 4-letter TV code and pick your vibe.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          {/* Room Code */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Room Code
            </label>
            <input
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              maxLength={4}
              value={code}
              onChange={(e) => setCode(normalizeRoomCode(e.target.value))}
              placeholder="ABCD"
              className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3.5 text-center font-mono text-3xl font-extrabold tracking-[0.35em] text-white placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          {/* Nickname */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Nickname
            </label>
            <input
              type="text"
              maxLength={18}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name..."
              className="w-full rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3.5 font-display text-lg font-semibold text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          {/* Avatar Picker */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Avatar
            </label>
            <div className="grid grid-cols-8 gap-2">
              {PLAYER_AVATARS.map((emo) => (
                <button
                  type="button"
                  key={emo}
                  onClick={() => {
                    triggerHaptic('tap');
                    setAvatar(emo);
                  }}
                  className={`flex h-11 items-center justify-center rounded-xl border text-xl transition-transform ${
                    avatar === emo
                      ? 'scale-105 border-cyan-400 bg-cyan-400/20'
                      : 'border-slate-800 bg-slate-900/80'
                  }`}
                >
                  {emo}
                </button>
              ))}
            </div>
          </div>

          {/* Color Picker */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Player Color
            </label>
            <div className="grid grid-cols-5 gap-2.5">
              {PLAYER_COLORS.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => {
                    triggerHaptic('tap');
                    setColor(c.hex);
                  }}
                  className={`flex h-10 items-center justify-center rounded-xl border-2 transition-transform ${
                    color === c.hex ? 'scale-105 border-white' : 'border-transparent opacity-75'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  aria-label={c.label}
                />
              ))}
            </div>
          </div>

          {err && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-sm text-rose-200">
              {err}
            </div>
          )}

          <button
            type="submit"
            disabled={checking}
            className="tactile-btn flex w-full items-center justify-center gap-2 rounded-2xl bg-cyan-400 py-4 font-display text-lg font-bold text-slate-950 shadow-neon hover:bg-cyan-300 disabled:opacity-60"
          >
            {checking ? 'Connecting...' : 'Enter Room'}
            <ArrowRight className="h-5 w-5" />
          </button>
        </form>
      </div>
    </div>
  );
};
