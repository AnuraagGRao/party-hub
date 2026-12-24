import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { pickUniqueColor, PLAYER_AVATARS, PLAYER_COLORS } from '../../../shared/protocol.ts';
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
  const [takenColors, setTakenColors] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Check already-taken player colors as soon as a valid 4-letter room code is typed
  useEffect(() => {
    const cleanCode = normalizeRoomCode(code);
    if (!isValidRoomCode(cleanCode)) {
      setTakenColors([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/rooms/${cleanCode}`)
      .then((res) => res.json() as Promise<{ active?: boolean; takenColors?: string[] }>)
      .then((data) => {
        if (cancelled) return;
        const taken = data.active && Array.isArray(data.takenColors) ? data.takenColors : [];
        setTakenColors(taken);
        if (taken.length > 0) {
          setColor((prev) => pickUniqueColor(prev, taken));
        }
      })
      .catch(() => {
        if (!cancelled) setTakenColors([]);
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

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
      const data = (await res.json()) as { active?: boolean; takenColors?: string[] };
      if (!data.active) {
        setErr(`No active room found for code "${cleanCode}". Check the TV!`);
        setChecking(false);
        return;
      }
      const latestTaken = Array.isArray(data.takenColors) ? data.takenColors : [];
      const finalColor = pickUniqueColor(color, latestTaken);
      setTakenColors(latestTaken);
      setColor(finalColor);
      const profile = { name: cleanName.slice(0, 18), avatar, color: finalColor };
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
          <span className="inline-flex items-center gap-1">
            <ArrowLeft className="h-4 w-4" />
            Back
          </span>
        </button>

        <div className="mt-4 flex items-center gap-2">
          <h1 className="font-display text-2xl font-bold text-white">
            Join Room
          </h1>
        </div>
        <p className="mt-1 text-sm text-slate-400">
          Enter the room code, then choose a name and avatar.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          {/* Room Code */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-300">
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
            <label className="mb-1.5 block text-sm font-medium text-slate-300">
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
            <label className="mb-2 block text-sm font-medium text-slate-300">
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
            <div className="mb-2 flex items-center justify-between">
              <label className="block text-sm font-medium text-slate-300">
                Player Color
              </label>
              {takenColors.length > 0 && (
                <span className="font-mono text-[11px] text-slate-400">
                  {takenColors.length} taken
                </span>
              )}
            </div>
            <div className="grid grid-cols-6 gap-2.5">
              {PLAYER_COLORS.map((c) => {
                const isTaken = takenColors.some(
                  (t) => t.toLowerCase() === c.hex.toLowerCase()
                );
                const isSelected = color.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    type="button"
                    key={c.id}
                    disabled={isTaken}
                    onClick={() => {
                      if (isTaken) return;
                      triggerHaptic('tap');
                      setColor(c.hex);
                    }}
                    className={`relative flex h-10 items-center justify-center rounded-xl border-2 transition-transform touch-manipulation ${
                      isTaken
                        ? 'cursor-not-allowed border-slate-700 opacity-30'
                        : isSelected
                        ? 'scale-105 border-white shadow-[0_0_14px_rgba(255,255,255,0.45)]'
                        : 'border-transparent opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c.hex }}
                    aria-label={isTaken ? `${c.label} (taken)` : c.label}
                    title={isTaken ? `${c.label} is already taken` : c.label}
                  >
                    {isTaken && <X className="h-4 w-4 stroke-[3] text-slate-950" />}
                  </button>
                );
              })}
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
