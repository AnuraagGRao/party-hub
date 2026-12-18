import React, { useEffect, useState } from 'react';
import { Tv, Smartphone, RotateCcw, Clock } from 'lucide-react';
import { normalizeRoomCode } from '../shared/roomCode.ts';
import { GAME_CATALOG } from '../shared/serverRegistry.ts';
import { COMING_SOON_GAMES, getGameCoverUrl } from '../shared/comingSoon.ts';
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
import { JoinScreen } from './components/controller/JoinScreen.tsx';
import { ControllerShell } from './components/controller/ControllerShell.tsx';

type AppMode =
  | { view: 'LANDING' }
  | { view: 'JOIN'; initialCode?: string }
  | { view: 'HOST'; code: string; hostToken: string }
  | { view: 'CONTROLLER'; code: string; profile: SavedProfile };

export const App: React.FC = () => {
  const [creatingHost, setCreatingHost] = useState(false);
  const [hostErr, setHostErr] = useState<string | null>(null);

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
    return () => {
      stopDpad();
      stopWatch();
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

  return (
    <div className="stage-bg flex min-h-screen flex-col items-center justify-center p-6">
      <div className="w-full max-w-5xl">
        <div className="text-center">
          <h1 className="mt-4 font-display text-5xl font-extrabold tracking-tight text-white sm:text-6xl">
            Party<span className="text-cyan-400">Hub</span>
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base text-slate-400 sm:text-lg">
            Play party games on your TV. Join from a phone with a four-letter room code.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <button
            data-tv-focus
            autoFocus
            disabled={creatingHost}
            onClick={startHostRoom}
            className="tactile-btn group flex flex-col items-start justify-between rounded-3xl border border-cyan-500/40 bg-slate-900 p-7 text-left shadow-card hover:border-cyan-400"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-400/15 text-cyan-300">
              <Tv className="h-8 w-8" />
            </div>
            <div className="mt-6">
              <h2 className="font-display text-2xl font-bold text-white">
                {creatingHost ? 'Opening room…' : 'Host on TV or computer'}
              </h2>
              <p className="mt-1.5 text-sm text-slate-400">
                Start a room on this screen. Players can join with the code or QR.
              </p>
            </div>
          </button>

          <button
            data-tv-focus
            onClick={() => setMode({ view: 'JOIN' })}
            className="tactile-btn group flex flex-col items-start justify-between rounded-3xl border border-slate-700 bg-slate-900 p-7 text-left shadow-card hover:border-cyan-400"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-400/15 text-cyan-300">
              <Smartphone className="h-8 w-8" />
            </div>
            <div className="mt-6">
              <h2 className="font-display text-2xl font-bold text-white">
                Join on your phone
              </h2>
              <p className="mt-1.5 text-sm text-slate-400">
                Enter a room code to play, vote, draw, and manage your cards.
              </p>
            </div>
          </button>
        </div>

        {savedHost && (
          <div className="mt-6 flex justify-center">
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
              className="inline-flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900/80 px-5 py-2.5 text-sm font-semibold text-slate-300 hover:border-cyan-400 hover:text-white"
            >
              <RotateCcw className="h-4 w-4 text-cyan-400" />
              Resume Host Room {savedHost.code}
            </button>
          </div>
        )}

        {hostErr && (
          <p className="mt-4 text-center text-sm text-rose-400">{hostErr}</p>
        )}

        {/* Game Lineup Showcase */}
        <div className="mt-12 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-2 px-1">
            <div>
              <h2 className="font-display text-xl font-extrabold text-white">
                {GAME_CATALOG.length} Games Ready to Play
              </h2>
              <p className="text-xs text-slate-400">
                Plus {COMING_SOON_GAMES.length} upcoming titles in the pipeline
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {GAME_CATALOG.map((game) => (
              <div
                key={game.id}
                className="group relative aspect-[16/10] overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-card"
              >
                <img
                  src={getGameCoverUrl(game.id)}
                  alt={game.name}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/35 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-display text-xs font-extrabold text-white drop-shadow">
                      {game.name}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-slate-300">
                      {game.minPlayers}–{game.maxPlayers}P
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {COMING_SOON_GAMES.map((game) => (
              <div
                key={game.id}
                className="relative aspect-[16/9] overflow-hidden rounded-2xl border border-dashed border-slate-700/80 bg-slate-950 opacity-85"
              >
                <img
                  src={game.coverUrl}
                  alt={game.name}
                  loading="lazy"
                  className="h-full w-full object-cover opacity-50 saturate-75"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-slate-950/25" />
                <div className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md border border-slate-500/40 bg-slate-950/85 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-amber-200">
                  <Clock className="h-2.5 w-2.5 text-amber-300" />
                  Coming Soon
                </div>
                <div className="absolute inset-x-0 bottom-0 p-2.5">
                  <div className="truncate font-display text-xs font-bold text-white">
                    {game.name}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default App;
