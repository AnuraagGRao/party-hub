import React, { useEffect, useState } from 'react';
import { Tv, Smartphone, Sparkles, RotateCcw } from 'lucide-react';
import { normalizeRoomCode } from '../shared/roomCode.ts';
import {
  getActiveRoomCode,
  getSavedHostSession,
  getSavedProfile,
  saveHostSession,
  setActiveRoomCode,
  type SavedProfile
} from './lib/storage.ts';
import { hostAudio } from './lib/audio.ts';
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
    return installTVDpadNavigation();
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
      <div className="w-full max-w-4xl">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-4 py-1.5 font-mono text-xs font-bold uppercase tracking-widest text-cyan-300">
            <Sparkles className="h-3.5 w-3.5" />
            Living Room Tabletop &amp; Party Arena
          </span>
          <h1 className="mt-4 font-display text-5xl font-extrabold tracking-tight text-white sm:text-6xl">
            Party<span className="text-cyan-400">Hub</span>
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base text-slate-400 sm:text-lg">
            Throw the board onto your TV. Join from any phone with a 4-letter code. Zero accounts, instant rounds.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <button
            data-tv-focus
            autoFocus
            disabled={creatingHost}
            onClick={startHostRoom}
            className="tactile-btn group flex flex-col items-start justify-between rounded-3xl border border-cyan-500/40 bg-slate-900/85 p-7 text-left shadow-card hover:border-cyan-400 hover:shadow-neon"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-400/15 text-cyan-300">
              <Tv className="h-8 w-8" />
            </div>
            <div className="mt-6">
              <h2 className="font-display text-2xl font-bold text-white">
                {creatingHost ? 'Opening Room...' : 'Host a Game (TV / PC)'}
              </h2>
              <p className="mt-1.5 text-sm text-slate-400">
                Launch the 10-foot stage with live room code, QR invite, and shared board audio.
              </p>
            </div>
          </button>

          <button
            data-tv-focus
            onClick={() => setMode({ view: 'JOIN' })}
            className="tactile-btn group flex flex-col items-start justify-between rounded-3xl border border-purple-500/40 bg-slate-900/85 p-7 text-left shadow-card hover:border-purple-400"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-purple-400/15 text-purple-300">
              <Smartphone className="h-8 w-8" />
            </div>
            <div className="mt-6">
              <h2 className="font-display text-2xl font-bold text-white">
                Join a Room (Phone)
              </h2>
              <p className="mt-1.5 text-sm text-slate-400">
                Use your phone as a private controller for dice, secret cards, drawing, and voting.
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
      </div>
    </div>
  );
};

export default App;
