import React, { Suspense, useEffect, useMemo, useState } from 'react';
import {
  Crown,
  LogOut,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Play,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { phoneAudio } from '../../lib/audio.ts';
import { getOrCreatePlayerIdentity, type SavedProfile } from '../../lib/storage.ts';
import { createTvGrantToken } from '../../lib/auth.ts';
import {
  isFullscreenActive,
  requestLandscapeFullscreen,
  requestWakeLock,
  toggleFullscreen,
  triggerHaptic
} from '../../lib/pwa.ts';
import { useRoomSocket } from '../../lib/wsClient.ts';
import { getGameUI, preloadGameUI } from '../../games/registry.ts';
import { CountdownRing } from '../kit/CountdownRing.tsx';
import { VipLobbyPanel } from './VipLobbyPanel.tsx';

interface ControllerShellProps {
  roomCode: string;
  profile: SavedProfile;
  onLeave: () => void;
}

export const ControllerShell: React.FC<ControllerShellProps> = ({
  roomCode,
  profile,
  onLeave
}) => {
  const identity = useMemo(() => getOrCreatePlayerIdentity(), []);
  const [vipMenuOpen, setVipMenuOpen] = useState(false);
  const [immersiveMenuOpen, setImmersiveMenuOpen] = useState(false);
  const [rotateHintDismissed, setRotateHintDismissed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => isFullscreenActive());
  const [isPortraitPhone, setIsPortraitPhone] = useState(() =>
    typeof window !== 'undefined'
      ? window.innerHeight > window.innerWidth && window.innerWidth < 900
      : false
  );
  const [phoneMuted, setPhoneMuted] = useState<boolean>(() => phoneAudio.isMuted());
  const [kickedMsg, setKickedMsg] = useState<string | null>(null);
  const [reactCooldown, setReactCooldown] = useState(false);

  const joinMessage = useMemo(
    () => ({
      type: 'JOIN_PLAYER' as const,
      playerId: identity.playerId,
      playerToken: identity.playerToken,
      name: profile.name,
      avatar: profile.avatar,
      color: profile.color
    }),
    [identity.playerId, identity.playerToken, profile]
  );

  const { status, sync, error, send, clearError } = useRoomSocket({
    roomCode,
    joinMessage,
    onKicked: (reason) => {
      triggerHaptic('alert');
      setKickedMsg(reason);
    }
  });

  // Track viewport orientation & fullscreen changes
  useEffect(() => {
    const updateViewport = () => {
      setIsPortraitPhone(
        window.innerHeight > window.innerWidth && window.innerWidth < 900
      );
      setIsFullscreen(isFullscreenActive());
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    document.addEventListener('fullscreenchange', updateViewport);
    document.addEventListener('webkitfullscreenchange', updateViewport as EventListener);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      document.removeEventListener('fullscreenchange', updateViewport);
      document.removeEventListener('webkitfullscreenchange', updateViewport as EventListener);
    };
  }, []);

  // Reset rotate hint when switching games
  useEffect(() => {
    setRotateHintDismissed(false);
    setImmersiveMenuOpen(false);
  }, [sync?.meta.selectedGameId, sync?.meta.status]);

  // Speculatively preload selected game's ControllerView chunk while in lobby
  useEffect(() => {
    if (sync?.meta.selectedGameId) {
      preloadGameUI(sync.meta.selectedGameId, 'controller');
    }
  }, [sync?.meta.selectedGameId]);

  // Screen Wake Lock so phones stay awake during living-room games
  useEffect(() => {
    let sentinel: WakeLockSentinel | null = null;
    const acquire = async () => {
      sentinel = await requestWakeLock();
    };
    acquire();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      sentinel?.release().catch(() => {});
    };
  }, []);

  if (kickedMsg) {
    return (
      <div className="stage-bg flex min-h-screen flex-col items-center justify-center p-6 text-center">
        <div className="max-w-sm rounded-3xl border border-rose-500/40 bg-slate-900/90 p-6">
          <h2 className="font-display text-2xl font-bold text-white">Removed</h2>
          <p className="mt-2 text-sm text-slate-300">{kickedMsg}</p>
          <button
            onClick={onLeave}
            className="tactile-btn mt-5 w-full rounded-2xl bg-cyan-400 py-3 font-bold text-slate-950"
          >
            Return Home
          </button>
        </div>
      </div>
    );
  }

  if (!sync) {
    return (
      <div className="stage-bg flex min-h-screen flex-col items-center justify-center p-6 text-center">
        <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-slate-900/80 p-6">
          <div className="text-sm font-semibold text-cyan-300">
            {status === 'closed' ? 'Disconnected' : 'Joining room'}
          </div>
          <div className="mt-1 font-mono text-3xl font-extrabold tracking-widest text-white">
            {roomCode}
          </div>
          {error && <p className="mt-3 text-sm text-rose-400">{error}</p>}
          <button
            onClick={onLeave}
            className="mt-5 w-full rounded-2xl border border-slate-700 py-3 text-sm font-semibold text-slate-300"
          >
            Leave
          </button>
        </div>
      </div>
    );
  }

  const me = sync.players.find((p) => p.id === identity.playerId) ?? {
    id: identity.playerId,
    name: profile.name,
    avatar: profile.avatar,
    color: profile.color,
    connected: true,
    seatIndex: 0,
    joinedAt: 0
  };
  const isVip = sync.meta.vipPlayerId === me.id;
  const gameUI = getGameUI(sync.meta.selectedGameId);
  const ControllerGameView = gameUI.ControllerView;
  const isImmersive =
    sync.meta.status === 'IN_GAME' && gameUI.layoutMode === 'immersive';

  const handleToggleFullscreen = async (lockLandscape: boolean) => {
    triggerHaptic('tap');
    const next = await toggleFullscreen(lockLandscape);
    setIsFullscreen(next);
  };

  const handleLandscapeFullscreen = async () => {
    triggerHaptic('tap');
    const ok = await requestLandscapeFullscreen();
    setIsFullscreen(ok);
  };

  // ===== IMMERSIVE FULLSCREEN SHELL (Action Games: 100dvw x 100dvh, zero chrome) =====
  if (isImmersive) {
    return (
      <div className="fixed inset-0 h-[100dvh] w-[100dvw] overflow-hidden bg-slate-950 select-none">
        <Suspense
          fallback={
            <div className="flex h-full w-full items-center justify-center bg-slate-950">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 px-5 py-3 text-xs text-cyan-300">
                Loading {gameUI.name}…
              </div>
            </div>
          }
        >
          <ControllerGameView
            publicState={sync.publicState}
            privateState={sync.privateState}
            me={me}
            players={sync.players}
            winners={sync.winners}
            isVip={isVip}
            alarmAt={sync.meta.alarmAt}
            dispatch={(payload) => send({ type: 'GAME_ACTION', payload })}
            sendStrokePreview={(points) =>
              send({ type: 'STROKE_PREVIEW', points })
            }
            onSyncTvArt={async () => {
              const grantToken = await createTvGrantToken();
              if (!grantToken) return false;
              send({ type: 'SYNC_TV_ART', grantToken });
              return true;
            }}
            onReturnToLobby={() => send({ type: 'RETURN_TO_LOBBY' })}
          />
        </Suspense>

        {/* Soft non-blocking rotate-to-landscape banner on portrait phones */}
        {isPortraitPhone && !rotateHintDismissed && (
          <div className="safe-top-left pointer-events-auto fixed z-40 flex max-w-[calc(100vw-5rem)] items-center gap-2 rounded-full border border-cyan-400/40 bg-slate-950/80 px-3 py-1.5 backdrop-blur-md">
            <Smartphone className="h-3.5 w-3.5 shrink-0 rotate-90 text-cyan-300" />
            <button
              type="button"
              onClick={handleLandscapeFullscreen}
              className="truncate text-[11px] font-bold text-cyan-100"
            >
              Tap for Fullscreen Landscape
            </button>
            <button
              type="button"
              onClick={() => setRotateHintDismissed(true)}
              aria-label="Dismiss rotate prompt"
              className="shrink-0 rounded-full p-0.5 text-slate-400 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {/* Tiny floating corner menu pill (safe-area anchored) */}
        <div className="safe-top-right fixed z-40 flex items-center gap-1.5">
          {status === 'reconnecting' && (
            <span className="rounded-full border border-amber-400/50 bg-slate-950/80 px-2 py-1 font-mono text-[10px] font-bold text-amber-300 backdrop-blur-sm">
              SYNC…
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap');
              setImmersiveMenuOpen((v) => !v);
            }}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-slate-950/45 text-white/90 backdrop-blur-sm transition active:scale-95"
            aria-label="Game menu"
          >
            {immersiveMenuOpen ? (
              <X className="h-4 w-4" />
            ) : (
              <MoreHorizontal className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Floating compact menu popover */}
        {immersiveMenuOpen && (
          <div className="safe-top-right fixed z-50 mt-10 w-52 rounded-2xl border border-slate-700/80 bg-slate-950/92 p-2.5 shadow-2xl backdrop-blur-md">
            <div className="mb-2 flex items-center justify-between border-b border-slate-800 px-1.5 pb-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="text-sm">{me.avatar}</span>
                <span className="truncate text-xs font-bold text-white">{me.name}</span>
                {isVip && <Crown className="h-3 w-3 shrink-0 text-amber-400" />}
              </div>
              <span className="font-mono text-[10px] font-bold text-slate-400">
                {sync.meta.code}
              </span>
            </div>

            <div className="space-y-1">
              <button
                type="button"
                onClick={async () => {
                  await handleToggleFullscreen(true);
                  setImmersiveMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-cyan-200 hover:bg-slate-800/80"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
                {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen + Landscape'}
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !phoneMuted;
                  phoneAudio.setMuted(next);
                  setPhoneMuted(next);
                  if (!next) phoneAudio.unlock().then(() => phoneAudio.playFeedback('tap'));
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-slate-200 hover:bg-slate-800/80"
              >
                {phoneMuted ? (
                  <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
                )}
                {phoneMuted ? 'Unmute Phone Chimes' : 'Mute Phone Chimes'}
              </button>

              {isVip && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      send({ type: 'SKIP_TURN' });
                      setImmersiveMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-amber-200 hover:bg-slate-800/80"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    Skip Turn
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      send({ type: 'RETURN_TO_LOBBY' });
                      setImmersiveMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-cyan-200 hover:bg-slate-800/80"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    End to Lobby
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={onLeave}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-rose-300 hover:bg-rose-500/15"
              >
                <LogOut className="h-3.5 w-3.5" />
                Leave Room
              </button>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="safe-bottom-left fixed z-40 flex max-w-[85vw] items-center gap-2 rounded-xl border border-rose-500/50 bg-slate-950/90 px-3 py-2 text-xs text-rose-200 backdrop-blur-sm"
          >
            <span className="truncate">{error}</span>
            <button
              type="button"
              onClick={clearError}
              className="shrink-0 font-bold text-rose-100"
            >
              ×
            </button>
          </div>
        )}
      </div>
    );
  }

  // ===== STANDARD / WIDE SHELL (All other games + Lobby + Game Over) =====
  return (
    <div className="stage-bg safe-bottom flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-800 bg-slate-950 px-4 py-2.5 landscape:py-1.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-lg landscape:h-8 landscape:w-8 landscape:text-base"
            style={{
              backgroundColor: `${me.color}25`,
              border: `1.5px solid ${me.color}`
            }}
          >
            {me.avatar}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate font-display text-sm font-bold text-white">
                {me.name}
              </span>
              {isVip && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span>{sync.meta.code}</span>
              {status === 'reconnecting' && (
                <span className="text-amber-300">Reconnecting…</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <CountdownRing alarmAt={sync.meta.alarmAt} />
          <button
            type="button"
            onClick={() => handleToggleFullscreen(false)}
            className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:text-cyan-300"
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4 text-cyan-300" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !phoneMuted;
              phoneAudio.setMuted(next);
              setPhoneMuted(next);
              if (!next) phoneAudio.unlock().then(() => phoneAudio.playFeedback('tap'));
            }}
            className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:text-cyan-300"
            aria-label={phoneMuted ? 'Unmute phone chimes' : 'Mute phone chimes'}
            title={phoneMuted ? 'Unmute phone chimes' : 'Mute phone chimes'}
          >
            {phoneMuted ? (
              <VolumeX className="h-4 w-4 text-rose-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-cyan-300" />
            )}
          </button>
          {isVip && sync.meta.status !== 'LOBBY' && (
            <button
              onClick={() => setVipMenuOpen((v) => !v)}
              className="rounded-xl border border-amber-400/40 bg-amber-400/15 p-2 text-amber-300"
              aria-label="VIP Controls"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={onLeave}
            className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-400 hover:text-rose-300"
            aria-label="Leave Room"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* VIP Quick Control Sheet */}
      {isVip && vipMenuOpen && sync.meta.status !== 'LOBBY' && (
        <div className="border-b border-slate-800 bg-slate-900/95 p-4 space-y-2">
          <div className="flex gap-2">
            <button
              onClick={() => {
                send({ type: 'SKIP_TURN' });
                setVipMenuOpen(false);
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 py-2.5 text-xs font-bold text-amber-200"
            >
              <SkipForward className="h-4 w-4" />
              Skip Turn
            </button>
            <button
              onClick={() => {
                send({ type: 'RETURN_TO_LOBBY' });
                setVipMenuOpen(false);
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 py-2.5 text-xs font-bold text-cyan-200"
            >
              <RotateCcw className="h-4 w-4" />
              End to Lobby
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs font-medium text-rose-200"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={clearError}
            className="shrink-0 rounded px-2 py-1 font-semibold text-rose-100 hover:bg-rose-500/20"
          >
            Dismiss
          </button>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col p-4 landscape:max-w-5xl landscape:px-6 landscape:py-3">
        {sync.meta.status === 'LOBBY' ? (
          <VipLobbyPanel
            meta={sync.meta}
            players={sync.players}
            me={me}
            send={send}
          />
        ) : (
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center">
                <div className="rounded-2xl border border-slate-800 bg-slate-900 px-5 py-3 text-xs text-cyan-300">
                  Loading {gameUI.name}…
                </div>
              </div>
            }
          >
            <ControllerGameView
              publicState={sync.publicState}
              privateState={sync.privateState}
              me={me}
              players={sync.players}
              winners={sync.winners}
              isVip={isVip}
              alarmAt={sync.meta.alarmAt}
              dispatch={(payload) => send({ type: 'GAME_ACTION', payload })}
              sendStrokePreview={(points) =>
                send({ type: 'STROKE_PREVIEW', points })
              }
              onSyncTvArt={async () => {
                const grantToken = await createTvGrantToken();
                if (!grantToken) return false;
                send({ type: 'SYNC_TV_ART', grantToken });
                return true;
              }}
              onReturnToLobby={() => send({ type: 'RETURN_TO_LOBBY' })}
            />
          </Suspense>
        )}
      </main>

      {/* Quick Rematch + Floating Emoji Reactions Bar */}
      {sync.meta.status !== 'LOBBY' && (
        <div className="sticky bottom-0 z-20 mx-auto w-full max-w-md border-t border-slate-800/80 bg-slate-950/95 px-3 py-2 backdrop-blur-sm landscape:max-w-5xl">
          {sync.meta.status === 'GAME_OVER' && isVip && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('turn');
                send({ type: 'PLAY_AGAIN' });
              }}
              className="tactile-btn mb-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-400 py-3 font-display text-base font-black text-slate-950"
            >
              <Play className="h-4 w-4 fill-current" />
              Play Again ({gameUI.name})
            </button>
          )}
          <div className="flex items-center justify-around gap-1">
            {['🔥', '😂', '👏', '😱', '💀', '🎉'].map((emoji) => (
              <button
                key={emoji}
                type="button"
                disabled={reactCooldown}
                onClick={() => {
                  triggerHaptic('tap');
                  send({ type: 'SEND_REACTION', emoji });
                  setReactCooldown(true);
                  window.setTimeout(() => setReactCooldown(false), 550);
                }}
                className="tactile-btn flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-xl transition hover:border-cyan-400 disabled:opacity-45"
                title={`Send ${emoji} to TV`}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
