import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Tv, Smartphone, RotateCcw, Sparkles } from 'lucide-react';
import { normalizeRoomCode } from '../shared/roomCode.ts';
import { GAME_CATALOG } from '../shared/catalog.ts';
import { getGameCoverUrl } from '../shared/comingSoon.ts';
import {
  getActiveRoomCode,
  getSavedHostSession,
  getSavedProfile,
  saveHostSession,
  setActiveRoomCode,
  type SavedProfile
} from './lib/storage.ts';
import { hostAudio } from './lib/audio.ts';
import { startVersionWatch, triggerSafeReload } from './lib/autoReload.ts';
import { installTVDpadNavigation } from './lib/dpad.ts';
import { HostShell } from './components/host/HostShell.tsx';
import { FLAGSHIP_GAME_IDS } from './components/host/HostLobby.tsx';
import { JoinScreen } from './components/controller/JoinScreen.tsx';
import { ControllerShell } from './components/controller/ControllerShell.tsx';

type AppMode =
  | { view: 'LANDING' }
  | { view: 'JOIN'; initialCode?: string }
  | { view: 'HOST'; code: string; hostToken: string }
  | { view: 'CONTROLLER'; code: string; profile: SavedProfile };

const SPOTLIGHT_GAMES = FLAGSHIP_GAME_IDS.map((id) =>
  GAME_CATALOG.find((g) => g.id === id)
).filter((g): g is NonNullable<typeof g> => Boolean(g));

export const App: React.FC = () => {
  const [creatingHost, setCreatingHost] = useState(false);
  const [hostErr, setHostErr] = useState<string | null>(null);
  const [heroIdx, setHeroIdx] = useState(0);

  const [mode, setMode] = useState<AppMode>(() => {
    const params = new URLSearchParams(window.location.search);
    const urlCode = params.get('code');
    if (urlCode) {
      const clean = normalizeRoomCode(urlCode);
      const savedRoom = getActiveRoomCode();
      const profile = getSavedProfile();
      if (savedRoom === clean && profile.name) {
        return { view: 'CONTROLLER', code: clean, profile };
      }
      return { view: 'JOIN', initialCode: clean };
    }

    // Reattach Host TV session if path is /host/XXXX and we have hostToken
    if (window.location.pathname.startsWith('/host/')) {
      const pathCode = normalizeRoomCode(window.location.pathname.replace('/host/', ''));
      const savedHost = getSavedHostSession();
      if (savedHost && savedHost.code === pathCode) {
        return { view: 'HOST', code: savedHost.code, hostToken: savedHost.hostToken };
      }
    }

    // Auto-reconnect controller if activeRoomCode + profile exist
    const savedRoom = getActiveRoomCode();
    const profile = getSavedProfile();
    if (savedRoom && profile.name && !params.has('landing')) {
      return { view: 'CONTROLLER', code: savedRoom, profile };
    }

    return { view: 'LANDING' };
  });

  useEffect(() => {
    if (mode.view !== 'LANDING') return;
    const stopDpad = installTVDpadNavigation();
    const stopWatch = startVersionWatch(() => {
      triggerSafeReload('new_deploy_landing');
    });
    const rot = window.setInterval(() => {
      setHeroIdx((i) => (i + 1) % SPOTLIGHT_GAMES.length);
    }, 4500);
    return () => {
      stopDpad();
      stopWatch();
      window.clearInterval(rot);
    };
  }, [mode.view]);

  const startHostRoom = async () => {
    setCreatingHost(true);
    setHostErr(null);
    await hostAudio.unlock();
    try {
      const res = await fetch('/api/rooms', { method: 'POST' });
      const data = (await res.json()) as {
        code?: string;
        hostToken?: string;
        error?: string;
      };
      if (!res.ok || !data.code || !data.hostToken) {
        throw new Error(data.error || 'Failed to create room');
      }
      saveHostSession({ code: data.code, hostToken: data.hostToken });
      window.history.replaceState({}, '', `/host/${data.code}`);
      setMode({ view: 'HOST', code: data.code, hostToken: data.hostToken });
    } catch (err: any) {
      setHostErr(err?.message || 'Unable to reach Party Hub server.');
    } finally {
      setCreatingHost(false);
    }
  };

  if (mode.view === 'HOST') {
    return (
      <HostShell
        roomCode={mode.code}
        hostToken={mode.hostToken}
        onLeaveHost={() => {
          saveHostSession(null);
          window.history.replaceState({}, '', '/');
          setMode({ view: 'LANDING' });
        }}
      />
    );
  }

  if (mode.view === 'JOIN') {
    return (
      <JoinScreen
        initialCode={mode.initialCode}
        onJoin={(code, profile) => {
          setActiveRoomCode(code);
          window.history.replaceState({}, '', `/?code=${code}`);
          setMode({ view: 'CONTROLLER', code, profile });
        }}
        onBack={() => {
          window.history.replaceState({}, '', '/');
          setMode({ view: 'LANDING' });
        }}
      />
    );
  }

  if (mode.view === 'CONTROLLER') {
    return (
      <ControllerShell
        roomCode={mode.code}
        profile={mode.profile}
        onLeave={() => {
          setActiveRoomCode(null);
          window.history.replaceState({}, '', '/');
          setMode({ view: 'LANDING' });
        }}
      />
    );
  }

  const savedHost = getSavedHostSession();
  const spotlight = SPOTLIGHT_GAMES[heroIdx] ?? GAME_CATALOG[0];

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-between overflow-hidden bg-[#05070e] p-6 sm:p-10">
      {/* Rotating Full-Bleed Console Backdrop */}
      <AnimatePresence mode="sync">
        <motion.div
          key={spotlight.id}
          initial={{ opacity: 0, scale: 1.06 }}
          animate={{ opacity: 1, scale: 1.01 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-0"
        >
          <img
            src={getGameCoverUrl(spotlight.id)}
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover opacity-35 blur-sm"
          />
          <div
            className="absolute inset-0"
            style={{
              background: `radial-gradient(circle at 50% 35%, ${spotlight.accentColor}40 0%, rgba(5,7,14,0.68) 46%, rgba(5,7,14,0.97) 92%)`
            }}
          />
        </motion.div>
      </AnimatePresence>

      {/* Main Hero */}
      <div className="relative z-10 flex w-full max-w-5xl flex-1 flex-col items-center justify-center text-center">
        <span
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/60 px-4 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.22em] backdrop-blur-md"
          style={{ color: spotlight.accentColor }}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Living Room Party Console • {GAME_CATALOG.length} Games
        </span>

        <h1 className="mt-5 font-display text-6xl font-black tracking-tight text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.85)] sm:text-7xl">
          Party<span style={{ color: spotlight.accentColor }}>Hub</span>
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-base text-slate-200/85 sm:text-lg">
          One screen for the room. Phones become the controllers. Pick a game and play in seconds.
        </p>

        {/* Dual Console Action Cards */}
        <div className="mt-10 grid w-full max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
          <button
            data-tv-focus
            autoFocus
            disabled={creatingHost}
            onClick={startHostRoom}
            className="tactile-btn group flex items-center gap-5 rounded-3xl border-2 bg-slate-950/75 p-6 text-left backdrop-blur-xl transition hover:scale-[1.02]"
            style={{
              borderColor: spotlight.accentColor,
              boxShadow: `0 0 36px ${spotlight.accentColor}40`
            }}
          >
            <div
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-slate-950 shadow-lg"
              style={{ backgroundColor: spotlight.accentColor }}
            >
              <Tv className="h-8 w-8" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-black text-white">
                {creatingHost ? 'Opening…' : 'Host on TV'}
              </h2>
              <p className="mt-0.5 text-sm text-slate-300">
                Create a room &amp; show the QR code.
              </p>
            </div>
          </button>

          <button
            data-tv-focus
            onClick={() => setMode({ view: 'JOIN' })}
            className="tactile-btn group flex items-center gap-5 rounded-3xl border-2 border-white/20 bg-slate-950/75 p-6 text-left backdrop-blur-xl transition hover:scale-[1.02] hover:border-white/55"
          >
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-white">
              <Smartphone className="h-8 w-8" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-black text-white">
                Join Room
              </h2>
              <p className="mt-0.5 text-sm text-slate-300">
                Enter the 4-letter code on your phone.
              </p>
            </div>
          </button>
        </div>

        {savedHost && (
          <button
            data-tv-focus
            onClick={() => {
              window.history.replaceState({}, '', `/host/${savedHost.code}`);
              setMode({
                view: 'HOST',
                code: savedHost.code,
                hostToken: savedHost.hostToken
              });
            }}
            className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-slate-950/70 px-5 py-2 text-sm font-semibold text-slate-200 backdrop-blur-md hover:border-cyan-400 hover:text-white"
          >
            <RotateCcw className="h-4 w-4 text-cyan-400" />
            Resume Room {savedHost.code}
          </button>
        )}

        {hostErr && (
          <p className="mt-4 text-center text-sm text-rose-400">{hostErr}</p>
        )}
      </div>

      {/* Bottom Featured Carousel Strip */}
      <div className="relative z-10 mt-8 w-full max-w-6xl">
        <div className="mb-2.5 flex items-center justify-between px-1">
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-slate-300">
            Featured Tonight
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            + {GAME_CATALOG.length - SPOTLIGHT_GAMES.length} classic &amp; box games inside
          </span>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-2">
          {SPOTLIGHT_GAMES.map((game, idx) => {
            const active = idx === heroIdx;
            return (
              <button
                key={game.id}
                type="button"
                onClick={() => setHeroIdx(idx)}
                className={`group relative aspect-[16/9] w-44 shrink-0 overflow-hidden rounded-2xl border-2 transition-all sm:w-52 ${
                  active ? 'scale-[1.03] opacity-100' : 'border-white/10 opacity-65 hover:opacity-100'
                }`}
                style={{
                  borderColor: active ? game.accentColor : undefined,
                  boxShadow: active ? `0 0 24px ${game.accentColor}55` : undefined
                }}
              >
                <img
                  src={getGameCoverUrl(game.id)}
                  alt={game.name}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/20 to-transparent" />
                <span className="absolute inset-x-2.5 bottom-2 truncate text-left font-display text-xs font-extrabold text-white drop-shadow">
                  {game.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default App;
