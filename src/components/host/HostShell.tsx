import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HelpCircle, LogOut, Maximize2, Minimize2, Pause, Play, RotateCcw, SkipForward, Volume2, VolumeX, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import type { SfxCue } from '../../../shared/protocol.ts';
import { hostAudio } from '../../lib/audio.ts';
import { redeemTvGrantToken } from '../../lib/auth.ts';
import { installTVDpadNavigation } from '../../lib/dpad.ts';
import { useRoomSocket, type ReactionPayload, type StrokePreviewPayload } from '../../lib/wsClient.ts';
import { getGameUI, preloadGameUI } from '../../games/registry.ts';
import { startVersionWatch, triggerSafeReload } from '../../lib/autoReload.ts';
import { CountdownRing } from '../kit/CountdownRing.tsx';
import { ErrorBoundary } from '../kit/ErrorBoundary.tsx';
import { HostLobby } from './HostLobby.tsx';
import { HowToPlayModal } from './HowToPlayModal.tsx';

interface HostShellProps {
  roomCode: string;
  hostToken: string;
  onLeaveHost: () => void;
}

export const HostShell: React.FC<HostShellProps> = ({
  roomCode,
  hostToken,
  onLeaveHost
}) => {
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() =>
    hostAudio.isUnlocked()
  );
  const [muted, setMuted] = useState<boolean>(() => hostAudio.isMuted());
  const [volume, setVolume] = useState<number>(() => hostAudio.getVolume());
  const [audioMenuOpen, setAudioMenuOpen] = useState(false);
  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [strokePreview, setStrokePreview] = useState<StrokePreviewPayload | null>(null);
  const [tvSyncBanner, setTvSyncBanner] = useState<string | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reactions, setReactions] = useState<(ReactionPayload & { xPct: number })[]>([]);
  const pauseModalRef = useRef<HTMLDivElement | null>(null);
  const activeGameIdRef = useRef<string | undefined>(undefined);
  const roomStatusRef = useRef<string | undefined>(undefined);

  const joinMessage = useMemo(
    () => ({ type: 'JOIN_HOST' as const, hostToken }),
    [hostToken]
  );

  const handleSfx = useCallback((cues: SfxCue[]) => {
    for (const cue of cues) {
      hostAudio.play(cue, activeGameIdRef.current);
    }
  }, []);

  const { status, sync, error, send, clearError } = useRoomSocket({
    roomCode,
    joinMessage,
    onSfx: handleSfx,
    onStrokePreview: (preview) => setStrokePreview(preview),
    onTvArtGrant: async ({ grantToken, fromName }) => {
      const ok = await redeemTvGrantToken(grantToken);
      if (ok) {
        setTvSyncBanner(`Unclad art synced from ${fromName}`);
        window.setTimeout(() => setTvSyncBanner(null), 4000);
      }
    },
    onReaction: (payload) => {
      const xPct = 15 + Math.random() * 70;
      setReactions((prev) => [...prev.slice(-8), { ...payload, xPct }]);
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== payload.id));
      }, 2600);
    }
  });

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // ignore unsupported fullscreen contexts
    }
  };

  // Clear live stroke preview whenever authoritative game state sync arrives
  useEffect(() => {
    setStrokePreview(null);
  }, [sync?.publicState]);

  // Track status & auto-reload TV seamlessly when a new deploy lands outside gameplay
  useEffect(() => {
    roomStatusRef.current = sync?.meta.status;
    if (updateReady && (!sync || sync.meta.status === 'LOBBY')) {
      triggerSafeReload('new_deploy_lobby');
    }
  }, [sync, updateReady]);

  useEffect(() => {
    return startVersionWatch(() => {
      if (!roomStatusRef.current || roomStatusRef.current === 'LOBBY') {
        triggerSafeReload('new_deploy_tv');
      } else {
        setUpdateReady(true);
      }
    });
  }, []);

  // Auto-refresh TV if stuck on "Connecting to room" for >14s (excluding terminal errors like expired room)
  useEffect(() => {
    if (sync || status === 'closed') return;
    const t = window.setTimeout(() => {
      triggerSafeReload('tv_connect_timeout');
    }, 14_000);
    return () => window.clearTimeout(t);
  }, [sync, status]);

  // Speculatively preload selected game's HostView chunk while in lobby
  useEffect(() => {
    activeGameIdRef.current = sync?.meta.selectedGameId;
    if (sync?.meta.selectedGameId) {
      preloadGameUI(sync.meta.selectedGameId, 'host');
    }
  }, [sync?.meta.selectedGameId]);

  const handleUnlockAudio = useCallback(async () => {
    const ok = await hostAudio.unlock();
    setAudioUnlocked(ok);
  }, []);

  useEffect(() => {
    const unlockOnAnyKey = () => {
      hostAudio.unlock().then((ok) => {
        if (ok) setAudioUnlocked(true);
      });
    };
    window.addEventListener('pointerdown', unlockOnAnyKey, { once: true });
    window.addEventListener('keydown', unlockOnAnyKey, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnAnyKey);
      window.removeEventListener('keydown', unlockOnAnyKey);
    };
  }, []);

  // Intercept Android TV browser Back / popstate so remote Back doesn't kill the Host tab
  useEffect(() => {
    window.history.pushState({ phHostGuard: true }, '', window.location.href);
    const handlePopState = () => {
      window.history.pushState({ phHostGuard: true }, '', window.location.href);
      setPauseMenuOpen((open) => !open);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setRulesOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  useEffect(() => {
    return installTVDpadNavigation(() => {
      if (rulesOpen) {
        setRulesOpen(false);
        return;
      }
      setPauseMenuOpen((open) => !open);
    });
  }, [rulesOpen]);

  useEffect(() => {
    if (pauseMenuOpen) {
      const firstBtn = pauseModalRef.current?.querySelector<HTMLElement>('[data-tv-focus]');
      firstBtn?.focus();
    }
  }, [pauseMenuOpen]);

  if (!sync) {
    return (
      <div className="stage-bg flex min-h-screen flex-col items-center justify-center p-8 text-center">
        <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-8 shadow-card">
          <p className="text-sm font-semibold text-cyan-300">
            {status === 'closed' ? 'Room closed' : 'Connecting to room'}
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold text-white">
            Room {roomCode}
          </h1>
          {error && <p className="mt-3 text-rose-400">{error}</p>}
          <button
            data-tv-focus
            onClick={onLeaveHost}
            className="tactile-btn mt-6 rounded-2xl border border-slate-700 bg-slate-800 px-6 py-3 font-semibold text-slate-200 hover:border-cyan-400"
          >
            Back Home
          </button>
        </div>
      </div>
    );
  }

  const gameUI = getGameUI(sync.meta.selectedGameId);
  const HostGameView = gameUI.HostView;

  return (
    <div className="stage-bg flex min-h-screen flex-col justify-between p-6 sm:p-8">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 px-5 py-3">
        <div className="flex items-center gap-4">
          <span className="font-display text-xl font-bold tracking-tight text-white">
            Party<span className="text-cyan-400">Hub</span>
          </span>
          <span className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1 font-mono text-lg font-extrabold tracking-widest text-cyan-300">
            {sync.meta.code}
          </span>
          {sync.meta.status !== 'LOBBY' && (
            <span
              className="rounded-lg px-2.5 py-0.5 text-xs font-bold text-slate-950"
              style={{ backgroundColor: gameUI.accentColor }}
            >
              {gameUI.name}
            </span>
          )}
          <CountdownRing alarmAt={sync.meta.alarmAt} />
        </div>

        <div className="flex items-center gap-2.5">
          {status === 'reconnecting' && (
            <span className="rounded-full bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-300">
              Reconnecting…
            </span>
          )}
          {updateReady && (
            <button
              type="button"
              onClick={() => triggerSafeReload('manual_update_pill')}
              className="rounded-full border border-emerald-400/50 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
            >
              Update ready • Refresh
            </button>
          )}

          {sync.meta.status === 'IN_GAME' && (
            <>
              <button
                data-tv-focus
                onClick={() => send({ type: 'SKIP_TURN' })}
                className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-sm font-semibold text-slate-200 hover:border-amber-400"
                title="Skip stalled turn"
              >
                <SkipForward className="h-4 w-4 text-amber-400" />
                Skip Turn
              </button>
              <button
                data-tv-focus
                onClick={() => send({ type: 'RETURN_TO_LOBBY' })}
                className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-sm font-semibold text-slate-200 hover:border-cyan-400"
              >
                <RotateCcw className="h-4 w-4 text-cyan-400" />
                Lobby
              </button>
            </>
          )}

          <button
            data-tv-focus
            onClick={() => setRulesOpen(true)}
            className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-sm font-semibold text-cyan-200 hover:border-cyan-400 hover:bg-cyan-500/20"
            title="How to Play (H)"
          >
            <HelpCircle className="h-4 w-4" />
            <span className="hidden sm:inline">How to Play</span>
          </button>

          <div className="relative">
            <button
              data-tv-focus
              onClick={async () => {
                await handleUnlockAudio();
                setAudioMenuOpen((v) => !v);
              }}
              className="tactile-btn rounded-xl border border-slate-700 bg-slate-800/80 p-2 text-slate-200 hover:border-cyan-400"
              title="Audio Controls"
            >
              {muted || volume === 0 ? (
                <VolumeX className="h-5 w-5 text-rose-400" />
              ) : (
                <Volume2 className="h-5 w-5 text-cyan-300" />
              )}
            </button>

            {audioMenuOpen && (
              <div className="absolute right-0 top-12 z-40 w-60 space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold uppercase text-slate-300">
                    TV Audio ({muted ? 'Muted' : `${Math.round(volume * 100)}%`})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !muted;
                      hostAudio.setMuted(next);
                      setMuted(next);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-cyan-300 hover:border-cyan-400"
                  >
                    {muted ? 'Unmute' : 'Mute'}
                  </button>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={muted ? 0 : Math.round(volume * 100)}
                  onChange={(e) => {
                    const nextVol = Number(e.target.value) / 100;
                    hostAudio.setVolume(nextVol);
                    setVolume(nextVol);
                    if (nextVol > 0 && muted) {
                      hostAudio.setMuted(false);
                      setMuted(false);
                    }
                  }}
                  className="h-2 w-full cursor-pointer accent-cyan-400"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => hostAudio.testSound(sync.meta.selectedGameId)}
                    className="tactile-btn flex-1 rounded-xl bg-cyan-400/20 border border-cyan-400/50 py-1.5 font-mono text-xs font-bold text-cyan-200 hover:bg-cyan-400/30"
                  >
                    Test SFX
                  </button>
                  <button
                    type="button"
                    onClick={() => setAudioMenuOpen(false)}
                    className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 font-mono text-xs text-slate-300"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            data-tv-focus
            onClick={toggleFullscreen}
            className="tactile-btn hidden sm:inline-flex rounded-xl border border-slate-700 bg-slate-800/80 p-2 text-slate-200 hover:border-cyan-400"
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen TV Mode'}
          >
            {isFullscreen ? (
              <Minimize2 className="h-5 w-5 text-cyan-300" />
            ) : (
              <Maximize2 className="h-5 w-5 text-slate-300" />
            )}
          </button>

          <button
            data-tv-focus
            onClick={() => setPauseMenuOpen(true)}
            className="tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-sm font-semibold text-slate-300 hover:border-cyan-400 hover:text-white"
          >
            <Pause className="h-4 w-4" />
            Menu
          </button>
        </div>
      </header>

      {tvSyncBanner && (
        <div className="mb-3 rounded-2xl border border-pink-400/50 bg-pink-500/15 px-5 py-2.5 text-center font-mono text-xs font-bold uppercase tracking-wider text-pink-200">
          {tvSyncBanner}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-3 flex items-center justify-between rounded-2xl border border-rose-500/50 bg-rose-500/15 px-5 py-3 text-sm font-medium text-rose-200"
        >
          <span>{error}</span>
          <button
            type="button"
            data-tv-focus
            onClick={clearError}
            aria-label="Dismiss error"
            className="rounded-lg p-1 text-rose-200 hover:bg-rose-500/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Stage */}
      <main className="flex-1">
        {sync.meta.status === 'LOBBY' ? (
          <HostLobby
            meta={sync.meta}
            players={sync.players}
            send={send}
            audioUnlocked={audioUnlocked}
            onUnlockAudio={handleUnlockAudio}
          />
        ) : (
          <ErrorBoundary label={gameUI.name}>
            <Suspense
              fallback={
                <div className="flex h-full min-h-[360px] items-center justify-center">
                  <div className="rounded-2xl border border-slate-800 bg-slate-900 px-6 py-4 text-sm text-cyan-300">
                    Loading {gameUI.name}…
                  </div>
                </div>
              }
            >
              <HostGameView
                state={sync.publicState}
                players={sync.players}
                winners={sync.winners}
                alarmAt={sync.meta.alarmAt}
                strokePreview={strokePreview}
                onExitToLobby={() => send({ type: 'RETURN_TO_LOBBY' })}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </main>

      {/* D-Pad Scoped Pause / Back Guard Modal */}
      {pauseMenuOpen && (
        <div
          ref={pauseModalRef}
          data-tv-focus-scope="active"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-6"
        >
          <div className="w-full max-w-md space-y-3 rounded-3xl border border-slate-700 bg-slate-900 p-7 text-center shadow-card">
            <div className="text-sm font-medium text-slate-400">
              Room {sync.meta.code}
            </div>
            <h2 className="font-display text-2xl font-bold text-white">
              Room menu
            </h2>
            <div className="mt-4 flex flex-col gap-3">
              <button
                data-tv-focus
                onClick={() => setPauseMenuOpen(false)}
                className="tactile-btn rounded-2xl bg-cyan-400 py-3.5 font-display text-lg font-bold text-slate-950"
              >
                Resume
              </button>
              {sync.meta.status === 'IN_GAME' && (
                <>
                  <button
                    data-tv-focus
                    onClick={() => {
                      send({ type: 'SKIP_TURN' });
                      setPauseMenuOpen(false);
                    }}
                    className="tactile-btn flex items-center justify-center gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/15 py-3 font-semibold text-amber-200"
                  >
                    <SkipForward className="h-4 w-4" />
                    Skip Stalled Turn
                  </button>
                  <button
                    data-tv-focus
                    onClick={() => {
                      send({ type: 'RETURN_TO_LOBBY' });
                      setPauseMenuOpen(false);
                    }}
                    className="tactile-btn flex items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-800 py-3 font-semibold text-slate-200"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Return to Lobby
                  </button>
                </>
              )}
              <button
                data-tv-focus
                onClick={() => {
                  setPauseMenuOpen(false);
                  setRulesOpen(true);
                }}
                className="tactile-btn flex items-center justify-center gap-2 rounded-2xl border border-cyan-500/40 bg-cyan-500/15 py-3 font-semibold text-cyan-200"
              >
                <HelpCircle className="h-4 w-4" />
                How to Play ({gameUI.name})
              </button>
              <button
                data-tv-focus
                onClick={() => {
                  setPauseMenuOpen(false);
                  onLeaveHost();
                }}
                className="tactile-btn flex items-center justify-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/15 py-3 font-semibold text-rose-200"
              >
                <LogOut className="h-4 w-4" />
                Close Host TV Room
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Universal 1-Tap Rematch Bar on Game Over */}
      {sync.meta.status === 'GAME_OVER' && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            data-tv-focus
            onClick={() => send({ type: 'PLAY_AGAIN' })}
            className="tactile-btn inline-flex items-center gap-2 rounded-2xl bg-emerald-400 px-7 py-3 font-display text-base font-black text-slate-950 shadow-neon hover:bg-emerald-300"
          >
            <Play className="h-5 w-5 fill-current" />
            Play Again ({gameUI.name})
          </button>
          <button
            type="button"
            data-tv-focus
            onClick={() => send({ type: 'RETURN_TO_LOBBY' })}
            className="tactile-btn inline-flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 px-6 py-3 font-display text-base font-bold text-slate-200 hover:border-cyan-400"
          >
            <RotateCcw className="h-4 w-4" />
            Switch Game
          </button>
        </div>
      )}

      {/* Floating Phone -> TV Emoji Reaction Bursts */}
      <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
        <AnimatePresence>
          {reactions.map((r) => (
            <motion.div
              key={r.id}
              initial={{ opacity: 0, y: 40, scale: 0.5 }}
              animate={{ opacity: [0, 1, 1, 0], y: -260, scale: [0.6, 1.15, 1, 0.9] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 2.4, ease: 'easeOut' }}
              style={{ left: `${r.xPct}%`, bottom: '12%' }}
              className="absolute flex -translate-x-1/2 flex-col items-center"
            >
              <span className="text-5xl drop-shadow-[0_6px_12px_rgba(0,0,0,0.85)]">
                {r.emoji}
              </span>
              <span
                className="mt-1 rounded-full bg-slate-950/90 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white border"
                style={{ borderColor: r.color }}
              >
                {r.fromName}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <HowToPlayModal
        gameId={sync.meta.selectedGameId}
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
      />
    </div>
  );
};
