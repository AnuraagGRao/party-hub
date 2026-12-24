import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useAnimationControls } from 'framer-motion';
import { Bomb, Flame, Skull, Users } from 'lucide-react';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BUMPER_PILLARS,
  BUMPER_RADIUS,
  PLAYER_RADIUS,
  TAG_DISTANCE,
  type BombTagPublicView
} from '../../../shared/games/bomb-tag/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

const pctX = (x: number) => `${(x / ARENA_WIDTH) * 100}%`;
const pctY = (y: number) => `${(y / ARENA_HEIGHT) * 100}%`;
const widthPct = (units: number) => `${(units / ARENA_WIDTH) * 100}%`;

const MARKER_WIDTH = widthPct(PLAYER_RADIUS * 2 * 1.15);
const PILLAR_WIDTH = widthPct(BUMPER_RADIUS * 2);
const DANGER_RING_SCALE = (TAG_DISTANCE * 2) / (PLAYER_RADIUS * 2 * 1.15);

const FUSE_RING_RADIUS = 42;
const FUSE_RING_CIRC = 2 * Math.PI * FUSE_RING_RADIUS;

type PopupTone = 'rose' | 'amber' | 'cyan';

interface HostPopup {
  id: number;
  text: string;
  sub?: string;
  tone: PopupTone;
  x: number;
  y: number;
}

interface Shockwave {
  id: number;
  x: number;
  y: number;
  color: string;
  big: boolean;
}

const POPUP_TONE: Record<PopupTone, string> = {
  rose: 'text-rose-400',
  amber: 'text-amber-300',
  cyan: 'text-cyan-300'
};

export const BombTagHostView: React.FC<HostGameViewProps<BombTagPublicView>> = ({
  state,
  players,
  winners,
  onExitToLobby
}) => {
  const shakeControls = useAnimationControls();
  const [popups, setPopups] = useState<HostPopup[]>([]);
  const [shock, setShock] = useState<Shockwave | null>(null);
  const [fusePulse, setFusePulse] = useState(0);
  const [boomFlash, setBoomFlash] = useState(0);

  const idRef = useRef(0);
  const prevInitRef = useRef(false);
  const prevHolderRef = useRef<string | null>(null);
  const prevExplosionsRef = useRef(0);
  const prevTicksRef = useRef(0);
  const prevAliveIdsRef = useRef<Set<string>>(new Set());
  const prevPosRef = useRef<Record<string, { x: number; y: number }>>({});
  const timersRef = useRef<number[]>([]);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const t = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((x) => x !== t);
      fn();
    }, ms);
    timersRef.current.push(t);
  }, []);

  const pushPopup = useCallback(
    (popup: Omit<HostPopup, 'id'>, lifeMs = 1200) => {
      const id = ++idRef.current;
      setPopups((prev) => [...prev.slice(-2), { ...popup, id }]);
      schedule(() => {
        setPopups((prev) => prev.filter((p) => p.id !== id));
      }, lifeMs);
    },
    [schedule]
  );

  const triggerShock = useCallback(
    (x: number, y: number, color: string, big: boolean) => {
      const id = ++idRef.current;
      setShock({ id, x, y, color, big });
      schedule(
        () => {
          setShock((cur) => (cur?.id === id ? null : cur));
        },
        big ? 900 : 650
      );
    },
    [schedule]
  );

  // Clear any pending juice timers on unmount.
  useEffect(
    () => () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current = [];
    },
    []
  );

  // Trigger transient arcade juice on transfers, explosions, eliminations and low-fuse ticks.
  useEffect(() => {
    if (!state) return;

    const aliveIds = new Set(
      state.playerOrder.filter((id) => state.players[id]?.alive)
    );
    const playing = state.phase === 'PLAYING';

    if (!prevInitRef.current) {
      prevInitRef.current = true;
      prevHolderRef.current = state.bombHolderId ?? null;
      prevExplosionsRef.current = state.explosions;
      prevTicksRef.current = state.bombTicksLeft;
      prevAliveIdsRef.current = aliveIds;
      return;
    }

    const prevAlive = prevAliveIdsRef.current;

    if (playing && state.explosions > prevExplosionsRef.current) {
      const x = state.lastExplosion?.x ?? ARENA_WIDTH / 2;
      const y = state.lastExplosion?.y ?? ARENA_HEIGHT / 2;
      const eliminatedIds = [...prevAlive].filter((id) => !aliveIds.has(id));
      const elimId = eliminatedIds[0];
      const elimPlayer = elimId ? players.find((pl) => pl.id === elimId) : undefined;
      const elimName = elimId
        ? elimPlayer?.name ?? state.players[elimId]?.playerId ?? ''
        : '';
      const elimAvatar = elimPlayer?.avatar ?? '💀';

      pushPopup(
        {
          text: 'BOOM!',
          sub: elimId ? `${elimAvatar} ${elimName} is toast` : undefined,
          tone: 'amber',
          x,
          y
        },
        1350
      );
      triggerShock(x, y, '#fb923c', true);
      setBoomFlash((k) => k + 1);
      shakeControls.start({
        x: [0, -22, 20, -16, 12, -8, 4, 0],
        y: [0, 12, -10, 8, -6, 4, -2, 0],
        transition: { duration: 0.55, ease: 'easeOut' }
      });

      if (aliveIds.size === 1 && prevAlive.size > 1) {
        pushPopup({ text: 'LAST MAN!', tone: 'cyan', x: 50, y: 30 }, 1700);
      }
    } else if (
      playing &&
      state.bombHolderId &&
      state.bombHolderId !== prevHolderRef.current
    ) {
      const holderPos = state.players[state.bombHolderId];
      if (holderPos) {
        pushPopup(
          {
            text: 'TAGGED!',
            tone: 'rose',
            x: holderPos.x,
            y: holderPos.y
          },
          1050
        );
        triggerShock(holderPos.x, holderPos.y, '#fb7185', false);
        shakeControls.start({
          x: [0, -10, 9, -7, 5, -3, 0],
          y: [0, 6, -5, 4, -3, 2, 0],
          transition: { duration: 0.4, ease: 'easeOut' }
        });
      }
    }

    if (
      playing &&
      state.bombTicksLeft <= 5 &&
      state.bombTicksLeft > 0 &&
      state.bombTicksLeft < prevTicksRef.current
    ) {
      setFusePulse((k) => k + 1);
      const intensity = Math.max(2, 6 - state.bombTicksLeft);
      shakeControls.start({
        x: [0, -intensity, intensity, -intensity * 0.7, intensity * 0.5, 0],
        y: [0, intensity * 0.5, -intensity * 0.5, intensity * 0.3, -intensity * 0.2, 0],
        transition: { duration: 0.16, ease: 'easeOut' }
      });
    }

    prevHolderRef.current = state.bombHolderId ?? null;
    prevExplosionsRef.current = state.explosions;
    prevTicksRef.current = state.bombTicksLeft;
    prevAliveIdsRef.current = aliveIds;
  }, [state, players, pushPopup, triggerShock, shakeControls]);

  // Remember last-frame positions so we can draw dash speed lines.
  useEffect(() => {
    if (!state) return;
    const next: Record<string, { x: number; y: number }> = {};
    for (const id of state.playerOrder) {
      const p = state.players[id];
      if (p) next[id] = { x: p.x, y: p.y };
    }
    prevPosRef.current = next;
  }, [state]);

  if (!state) return null;

  if (state.phase === 'FINISHED' && winners && winners.length > 0) {
    return (
      <div className="flex h-full items-center justify-center py-8">
        <ResultPodium
          winners={winners}
          players={players}
          summary={state.lastEventText}
          onReturnToLobby={onExitToLobby}
          isHost
        />
      </div>
    );
  }

  const survivors = state.playerOrder.filter((id) => state.players[id]?.alive);
  const eliminated = state.playerOrder.filter(
    (id) => state.players[id] && !state.players[id].alive
  );
  const lowFuse = state.bombTicksLeft <= 5 && state.phase === 'PLAYING';
  const fuseFrac = Math.max(
    0,
    Math.min(1, state.bombTicksLeft / Math.max(1, state.fuseSteps))
  );
  const panicDuration = Math.max(0.24, state.bombTicksLeft * 0.11);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <motion.span
              animate={
                lowFuse
                  ? { scale: [1, 1.14, 1], rotate: [-6, 6, -6] }
                  : { scale: [1, 1.05, 1] }
              }
              transition={{
                duration: lowFuse ? panicDuration : 1.6,
                repeat: Infinity,
                ease: 'easeInOut'
              }}
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-2 ${
                lowFuse
                  ? 'border-rose-300 bg-rose-500/25 text-rose-200 shadow-[0_0_28px_rgba(244,63,94,0.75)]'
                  : 'border-orange-400/70 bg-orange-500/20 text-orange-300 shadow-[0_0_24px_rgba(249,115,22,0.45)]'
              }`}
            >
              <Bomb className="h-6 w-6" />
            </motion.span>
            <h1 className="truncate font-display text-2xl font-black tracking-wide text-white sm:text-3xl">
              BOMB TAG{' '}
              <span
                className={
                  lowFuse
                    ? 'text-rose-400 drop-shadow-[0_0_12px_rgba(244,63,94,0.8)]'
                    : 'text-orange-400'
                }
              >
                // OVERCLOCKED
              </span>
            </h1>
          </div>
          {state.lastEventText && (
            <p className="mt-1.5 truncate text-xs font-bold uppercase tracking-wider text-amber-100/90 sm:text-sm">
              {state.lastEventText}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-stretch gap-2">
          {/* Bold arcade survivors badge */}
          <div className="min-w-[200px] flex-1 rounded-2xl border-2 border-cyan-400/40 bg-slate-900/90 px-4 py-2 shadow-[0_0_26px_rgba(34,211,238,0.16)] sm:min-w-[240px]">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-black uppercase tracking-[0.2em] text-cyan-200 sm:text-[11px]">
                <Users className="h-3.5 w-3.5" /> Survivors
              </span>
              <span className="font-display text-2xl font-black leading-none text-white sm:text-3xl">
                <span
                  className={
                    survivors.length <= 2
                      ? 'text-rose-300 drop-shadow-[0_0_10px_rgba(244,63,94,0.8)]'
                      : 'text-cyan-200'
                  }
                >
                  {survivors.length}
                </span>
                <span className="text-slate-400">/{state.playerOrder.length}</span>
              </span>
            </div>
            <div className="mt-1.5 flex h-3 gap-1.5">
              {state.playerOrder.map((id) => {
                const p = state.players[id];
                const player = players.find((pl) => pl.id === id);
                const alive = Boolean(p?.alive);
                const aliveColor = player?.color ?? p?.color ?? '#f97316';
                return (
                  <div
                    key={id}
                    title={player?.name ?? id}
                    className={`flex-1 rounded-full transition-all duration-300 ${
                      alive ? '' : 'bg-slate-800'
                    }`}
                    style={
                      alive
                        ? {
                            backgroundColor: aliveColor,
                            boxShadow: `0 0 12px ${aliveColor}`
                          }
                        : undefined
                    }
                  />
                );
              })}
            </div>
          </div>

          {/* Bold arcade fuse badge */}
          <motion.div
            animate={
              lowFuse
                ? { scale: [1, 1.07, 1], borderColor: ['#fb7185', '#fecdd3', '#fb7185'] }
                : { scale: 1 }
            }
            transition={
              lowFuse
                ? { duration: panicDuration, repeat: Infinity, ease: 'easeInOut' }
                : { duration: 0.2 }
            }
            className={`flex min-w-[104px] items-center justify-between gap-2 rounded-2xl border-2 px-3.5 py-2 ${
              lowFuse
                ? 'border-rose-400 bg-rose-950/90 shadow-[0_0_32px_rgba(244,63,94,0.65)]'
                : 'border-amber-400/50 bg-slate-900/90 shadow-[0_0_22px_rgba(245,158,11,0.16)]'
            }`}
          >
            <div className="flex flex-col">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-black uppercase tracking-[0.2em] text-amber-200">
                <Flame className="h-3 w-3" /> Fuse
              </span>
              <span className="mt-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                of {state.fuseSteps}
              </span>
            </div>
            <span
              className={`font-display text-3xl font-black leading-none tabular-nums sm:text-4xl ${
                lowFuse
                  ? 'text-rose-200 drop-shadow-[0_0_14px_rgba(244,63,94,0.95)]'
                  : 'text-amber-300 drop-shadow-[0_0_10px_rgba(245,158,11,0.65)]'
              }`}
            >
              {state.bombTicksLeft}
            </span>
          </motion.div>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <motion.div
          animate={shakeControls}
          className="relative aspect-[5/3] w-full max-w-[min(100%,calc(68vh*1.6667))]"
        >
          <div
            className={`relative h-full w-full overflow-hidden rounded-[2rem] border-2 bg-slate-950 transition-colors duration-200 ${
              lowFuse
                ? 'border-rose-500/80 shadow-[0_24px_70px_rgba(0,0,0,0.85),0_0_70px_rgba(244,63,94,0.5),inset_0_0_70px_rgba(244,63,94,0.18)]'
                : 'border-orange-400/40 shadow-[0_24px_70px_rgba(0,0,0,0.85),0_0_46px_rgba(249,115,22,0.18),inset_0_0_70px_rgba(34,211,238,0.08)]'
            }`}
          >
            {/* Cyberpunk arena floor */}
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(249,115,22,0.14),transparent_46%),radial-gradient(circle_at_18%_18%,rgba(34,211,238,0.14),transparent_38%),radial-gradient(circle_at_82%_82%,rgba(168,85,247,0.15),transparent_40%),linear-gradient(135deg,#020617_0%,#0f172a_48%,#1e1b4b_100%)]" />
            <div
              className="absolute inset-0 opacity-25"
              style={{
                backgroundImage:
                  'linear-gradient(rgba(34,211,238,0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,0.4) 1px, transparent 1px)',
                backgroundSize: '5% 8.3333%'
              }}
            />
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_45%,rgba(2,6,23,0.72)_100%)]" />
            <div className="pointer-events-none absolute inset-x-8 top-3 h-px bg-gradient-to-r from-transparent via-cyan-300/50 to-transparent" />
            <div className="pointer-events-none absolute inset-x-8 bottom-3 h-px bg-gradient-to-r from-transparent via-orange-300/50 to-transparent" />

            {/* Escalating panic crimson border pulse when fuse is low */}
            {lowFuse && (
              <motion.div
                key={`fuse-pulse-${fusePulse}`}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-50 rounded-[2rem] border-[6px]"
                initial={{ opacity: 0.9, boxShadow: 'inset 0 0 70px rgba(244,63,94,0.35)' }}
                animate={{
                  opacity: [0.85, 0.35, 1, 0.4, 0.85],
                  boxShadow: [
                    'inset 0 0 60px rgba(244,63,94,0.3)',
                    'inset 0 0 150px rgba(244,63,94,0.85)',
                    'inset 0 0 60px rgba(244,63,94,0.3)'
                  ],
                  borderColor: ['#fb7185', '#fecdd3', '#fb7185']
                }}
                transition={{
                  duration: panicDuration,
                  repeat: Infinity,
                  ease: 'easeInOut'
                }}
              />
            )}

            {/* Four pulsing solid bumper pillars */}
            {BUMPER_PILLARS.map((pillar, idx) => (
              <div
                key={`${pillar.x}-${pillar.y}`}
                className="pointer-events-none absolute z-10 aspect-square -translate-x-1/2 -translate-y-1/2"
                style={{ left: pctX(pillar.x), top: pctY(pillar.y), width: PILLAR_WIDTH }}
              >
                <motion.div
                  animate={{ scale: [1, 1.07, 1], opacity: [0.9, 1, 0.9] }}
                  transition={{
                    duration: 2.3,
                    repeat: Infinity,
                    ease: 'easeInOut',
                    delay: idx * 0.32
                  }}
                  className="relative h-full w-full rounded-full border-2 border-cyan-300/85 bg-[radial-gradient(circle_at_35%_28%,rgba(207,250,254,0.95)_0%,rgba(34,211,238,0.75)_32%,rgba(8,145,178,0.65)_58%,rgba(15,23,42,0.96)_82%)] shadow-[0_0_30px_rgba(34,211,238,0.6),inset_0_0_18px_rgba(255,255,255,0.35)]"
                >
                  <div className="absolute inset-[15%] rounded-full border border-dashed border-white/45" />
                  <div className="absolute inset-[34%] rounded-full bg-cyan-100/30 blur-[2px]" />
                </motion.div>
              </div>
            ))}

            {/* Eliminated roster badges */}
            {eliminated.length > 0 && (
              <div className="pointer-events-none absolute left-3 top-3 z-40 flex max-w-[60%] flex-wrap gap-1.5 sm:left-4 sm:top-4">
                {eliminated.map((id) => {
                  const player = players.find((pl) => pl.id === id);
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1 rounded-full border-2 border-rose-500/50 bg-slate-950/90 px-2 py-0.5 font-mono text-[10px] font-black uppercase tracking-wide text-rose-200 shadow-[0_0_14px_rgba(244,63,94,0.35)] sm:text-xs"
                    >
                      <Skull className="h-3.5 w-3.5 text-rose-400" />
                      {player?.avatar} {player?.name ?? id}
                    </span>
                  );
                })}
              </div>
            )}

            {/* Plasma core holder aura + tag danger ring + all living players */}
            {state.playerOrder.map((id) => {
              const p = state.players[id];
              if (!p || !p.alive) return null;
              const player = players.find((pl) => pl.id === id);
              const isHolder = id === state.bombHolderId;
              const nearTop = p.y < 12;
              const nearBottom = p.y > ARENA_HEIGHT - 9;
              const color = player?.color ?? p.color ?? '#f97316';

              const prev = prevPosRef.current[id];
              const dx = prev ? p.x - prev.x : 0;
              const dy = prev ? p.y - prev.y : 0;
              const moved = Math.hypot(dx, dy);
              const moving = moved > 0.9;
              const angleDeg = moving ? (Math.atan2(dy, dx) * 180) / Math.PI : 0;

              return (
                <motion.div
                  key={id}
                  initial={false}
                  animate={{
                    left: pctX(p.x),
                    top: pctY(p.y),
                    x: '-50%',
                    y: '-50%'
                  }}
                  transition={{ type: 'spring', stiffness: 320, damping: 26, mass: 0.7 }}
                  className={`pointer-events-none absolute aspect-square ${
                    isHolder ? 'z-30' : 'z-20'
                  }`}
                  style={{ width: MARKER_WIDTH }}
                >
                  {/* Dash speed lines / motion trail */}
                  {moving && (
                    <div
                      className="absolute inset-0"
                      style={{ transform: `rotate(${angleDeg}deg)` }}
                    >
                      {[0, 1, 2].map((i) => (
                        <div
                          key={i}
                          className="absolute rounded-full"
                          style={{
                            left: `${-28 - i * 26}%`,
                            top: `${40 + i * 9}%`,
                            width: `${56 + i * 14}%`,
                            height: `${Math.max(4, 9 - i * 2)}%`,
                            background: `linear-gradient(to left, ${color}, transparent)`,
                            opacity: 0.75 - i * 0.2,
                            filter: 'blur(1px)'
                          }}
                        />
                      ))}
                    </div>
                  )}

                  {isHolder && (
                    <>
                      {/* Dashed danger ring shows the tag radius */}
                      <div
                        className="absolute left-1/2 top-1/2 aspect-square -translate-x-1/2 -translate-y-1/2"
                        style={{ width: `${DANGER_RING_SCALE * 100}%` }}
                      >
                        <motion.div
                          animate={{ rotate: 360 }}
                          transition={{
                            duration: lowFuse ? 3.5 : 10,
                            repeat: Infinity,
                            ease: 'linear'
                          }}
                          className="h-full w-full rounded-full border-2 border-dashed border-rose-400/80 shadow-[0_0_26px_rgba(244,63,94,0.35)]"
                        />
                      </div>

                      {/* Big pulsing plasma aura */}
                      <div className="absolute left-1/2 top-1/2 aspect-square w-[340%] -translate-x-1/2 -translate-y-1/2">
                        <motion.div
                          animate={{ scale: [0.82, 1.16, 0.82], opacity: [0.6, 1, 0.6] }}
                          transition={{
                            duration: lowFuse ? panicDuration * 1.3 : 0.95,
                            repeat: Infinity,
                            ease: 'easeInOut'
                          }}
                          className="h-full w-full rounded-full bg-[radial-gradient(circle,rgba(251,146,60,0.72)_0%,rgba(239,68,68,0.4)_34%,rgba(249,115,22,0.1)_58%,transparent_72%)]"
                        />
                      </div>

                      {/* Radar-like fuse countdown ring around the carrier */}
                      <div className="absolute left-1/2 top-1/2 aspect-square w-[240%] -translate-x-1/2 -translate-y-1/2">
                        <motion.div
                          animate={lowFuse ? { scale: [1, 1.08, 1] } : { scale: 1 }}
                          transition={{
                            duration: panicDuration,
                            repeat: lowFuse ? Infinity : 0,
                            ease: 'easeInOut'
                          }}
                          className="h-full w-full"
                        >
                          <svg
                            viewBox="0 0 100 100"
                            className="h-full w-full -rotate-90 overflow-visible"
                          >
                            <circle
                              cx="50"
                              cy="50"
                              r={FUSE_RING_RADIUS}
                              fill="none"
                              stroke="rgba(255,255,255,0.12)"
                              strokeWidth="5"
                            />
                            <circle
                              cx="50"
                              cy="50"
                              r={FUSE_RING_RADIUS}
                              fill="none"
                              stroke={lowFuse ? '#fb7185' : '#fbbf24'}
                              strokeWidth="6"
                              strokeLinecap="round"
                              strokeDasharray={FUSE_RING_CIRC}
                              strokeDashoffset={FUSE_RING_CIRC * (1 - fuseFrac)}
                              style={{
                                transition:
                                  'stroke-dashoffset 300ms linear, stroke 300ms ease',
                                filter: `drop-shadow(0 0 5px ${
                                  lowFuse ? '#f43f5e' : '#f59e0b'
                                })`
                              }}
                            />
                          </svg>
                        </motion.div>
                      </div>

                      {/* Inner pulsing ring */}
                      <div className="absolute left-1/2 top-1/2 aspect-square w-[150%] -translate-x-1/2 -translate-y-1/2">
                        <motion.div
                          animate={{ scale: [1, 1.17, 1], opacity: [0.7, 1, 0.7] }}
                          transition={{
                            duration: lowFuse ? panicDuration : 0.8,
                            repeat: Infinity,
                            ease: 'easeInOut'
                          }}
                          className="h-full w-full rounded-full border-2 border-orange-300/85 shadow-[0_0_28px_rgba(249,115,22,0.85)]"
                        />
                      </div>
                    </>
                  )}

                  {/* Glowing player avatar token */}
                  <motion.div
                    animate={
                      isHolder && lowFuse
                        ? { scale: [1, 1.12, 1] }
                        : { scale: 1 }
                    }
                    transition={
                      isHolder && lowFuse
                        ? { duration: panicDuration, repeat: Infinity, ease: 'easeInOut' }
                        : { duration: 0.2 }
                    }
                    className="relative z-10 flex h-full w-full items-center justify-center rounded-full border-[3px]"
                    style={{
                      background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.8) 0%, ${color} 40%, ${color} 68%, rgba(2,6,23,0.85) 100%)`,
                      borderColor: isHolder ? '#fff7ed' : 'rgba(255,255,255,0.9)',
                      boxShadow: isHolder
                        ? `0 0 0 3px rgba(251,146,60,0.95), 0 0 30px 6px rgba(249,115,22,0.95), 0 0 64px 16px rgba(244,63,94,0.6), 0 10px 22px rgba(0,0,0,0.75)`
                        : `0 0 0 2px ${color}55, 0 0 20px 4px ${color}, 0 8px 20px rgba(0,0,0,0.75)`
                    }}
                  >
                    <span className="text-[clamp(0.7rem,1.6vw,1.5rem)] drop-shadow-[0_2px_2px_rgba(0,0,0,0.6)]">
                      {player?.avatar ?? '??'}
                    </span>
                  </motion.div>

                  {/* Giant unmistakable glowing bomb badge over the carrier */}
                  {isHolder && (
                    <motion.div
                      animate={{
                        y: [-6, -14, -6],
                        rotate: [-10, 10, -10],
                        scale: lowFuse ? [1, 1.16, 1] : [1, 1.06, 1]
                      }}
                      transition={{
                        y: { duration: 0.7, repeat: Infinity, ease: 'easeInOut' },
                        rotate: { duration: 0.9, repeat: Infinity, ease: 'easeInOut' },
                        scale: {
                          duration: lowFuse ? panicDuration : 0.8,
                          repeat: Infinity,
                          ease: 'easeInOut'
                        }
                      }}
                      className={`absolute z-30 flex aspect-square w-[92%] items-center justify-center rounded-full border-[3px] ${
                        lowFuse
                          ? 'border-rose-100 bg-[radial-gradient(circle_at_35%_30%,#fff1f2_0%,#fb7185_38%,#e11d48_72%,#4c0519_100%)]'
                          : 'border-amber-100 bg-[radial-gradient(circle_at_35%_30%,#fef3c7_0%,#fbbf24_38%,#f97316_72%,#7c2d12_100%)]'
                      }`}
                      style={{
                        right: '-30%',
                        top: '-42%',
                        boxShadow: lowFuse
                          ? '0 0 26px 8px rgba(244,63,94,0.95), 0 0 60px 18px rgba(244,63,94,0.55)'
                          : '0 0 22px 6px rgba(249,115,22,0.9), 0 0 52px 14px rgba(251,191,36,0.45)'
                      }}
                    >
                      <Bomb className="h-[62%] w-[62%] text-slate-950 drop-shadow-[0_2px_0_rgba(255,255,255,0.35)]" strokeWidth={2.6} />
                      <motion.span
                        animate={{ opacity: [0.4, 1, 0.4], scale: [0.9, 1.2, 0.9] }}
                        transition={{ duration: 0.5, repeat: Infinity, ease: 'easeInOut' }}
                        className="absolute -right-[12%] -top-[12%] text-[clamp(0.8rem,1.8vw,1.6rem)] drop-shadow-[0_0_8px_rgba(255,255,255,0.9)]"
                      >
                        ✨
                      </motion.span>
                    </motion.div>
                  )}

                  {isHolder ? (
                    <div
                      className={`absolute left-1/2 z-20 -translate-x-1/2 ${
                        nearTop ? 'top-full mt-2' : 'bottom-full mb-2.5'
                      }`}
                    >
                      <div
                        className={`flex items-center gap-1.5 whitespace-nowrap rounded-2xl border-2 px-2.5 py-0.5 shadow-[0_0_24px_rgba(244,63,94,0.65)] ${
                          lowFuse
                            ? 'border-rose-300 bg-rose-950/95'
                            : 'border-orange-300/90 bg-slate-950/95'
                        }`}
                      >
                        <span className="max-w-[7rem] truncate text-[10px] font-black uppercase tracking-wide text-white sm:text-xs">
                          {player?.name ?? id}
                        </span>
                        <motion.span
                          animate={{ scale: lowFuse ? [1, 1.28, 1] : [1, 1.08, 1] }}
                          transition={{
                            duration: lowFuse ? panicDuration : 0.85,
                            repeat: Infinity,
                            ease: 'easeInOut'
                          }}
                          className={`inline-block font-mono text-2xl font-black leading-none tabular-nums sm:text-3xl ${
                            lowFuse ? 'text-rose-300' : 'text-amber-300'
                          }`}
                        >
                          {state.bombTicksLeft}
                        </motion.span>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-950/85 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-white ring-1 ring-white/20 sm:text-[11px] ${
                        nearBottom ? 'bottom-full mb-1' : 'top-full mt-1'
                      }`}
                    >
                      {player?.name ?? id}
                    </div>
                  )}
                </motion.div>
              );
            })}

            {/* Expanding shockwave ring on tags / explosions */}
            {shock && (
              <div
                className="pointer-events-none absolute z-40 -translate-x-1/2 -translate-y-1/2"
                style={{ left: pctX(shock.x), top: pctY(shock.y) }}
              >
                <motion.div
                  key={shock.id}
                  initial={{ scale: 0.15, opacity: 0.95 }}
                  animate={{ scale: shock.big ? 7 : 4.5, opacity: 0 }}
                  transition={{ duration: shock.big ? 0.85 : 0.55, ease: 'easeOut' }}
                  className={`rounded-full border-4 ${
                    shock.big ? 'h-28 w-28' : 'h-20 w-20'
                  }`}
                  style={{
                    borderColor: shock.color,
                    boxShadow: `0 0 40px ${shock.color}, inset 0 0 24px ${shock.color}`
                  }}
                />
              </div>
            )}

            {/* Explosion flash */}
            {state.lastExplosion && (
              <div
                key={state.explosions}
                className="pointer-events-none absolute z-40 -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: pctX(state.lastExplosion.x),
                  top: pctY(state.lastExplosion.y)
                }}
              >
                <motion.div
                  initial={{ opacity: 0.95, scale: 0.2 }}
                  animate={{ opacity: 0, scale: 4 }}
                  transition={{ duration: 0.95, ease: 'easeOut' }}
                  className="h-20 w-20 rounded-full bg-[radial-gradient(circle,#fffbeb_0%,#fbbf24_25%,#f97316_48%,#ef4444_68%,transparent_76%)] shadow-[0_0_60px_rgba(249,115,22,0.9)]"
                />
              </div>
            )}

            {/* Full-arena boom flash */}
            {boomFlash > 0 && (
              <motion.div
                key={`boom-flash-${boomFlash}`}
                aria-hidden="true"
                initial={{ opacity: 0.75 }}
                animate={{ opacity: 0 }}
                transition={{ duration: 0.5, ease: 'easeOut' }}
                className="pointer-events-none absolute inset-0 z-40 bg-[radial-gradient(circle_at_center,rgba(255,251,235,0.95)_0%,rgba(251,146,60,0.7)_35%,rgba(244,63,94,0.4)_65%,transparent_100%)]"
              />
            )}

            {/* Floating comic popups */}
            {popups.map((popup) => (
              <div
                key={popup.id}
                className="pointer-events-none absolute z-[60]"
                style={{ left: pctX(popup.x), top: pctY(popup.y) }}
              >
                <motion.div
                  initial={{ scale: 0.3, opacity: 0, rotate: -10, y: 6 }}
                  animate={{
                    scale: [0.3, 1.22, 1, 1.04],
                    opacity: [0, 1, 1, 0],
                    y: [-4, -16, -28, -46],
                    rotate: [-10, 4, -2, 0]
                  }}
                  transition={{
                    duration: 1.15,
                    times: [0, 0.18, 0.72, 1],
                    ease: 'easeOut'
                  }}
                  className="flex -translate-x-1/2 -translate-y-1/2 flex-col items-center whitespace-nowrap"
                >
                  <span
                    className={`font-display text-[clamp(1.5rem,4.4vw,3.6rem)] font-black italic uppercase leading-none tracking-tight ${POPUP_TONE[popup.tone]}`}
                    style={{
                      WebkitTextStroke: '2px rgba(2,6,23,0.92)',
                      paintOrder: 'stroke fill',
                      textShadow:
                        '0 6px 0 rgba(2,6,23,0.85), 0 0 28px currentColor'
                    }}
                  >
                    {popup.text}
                  </span>
                  {popup.sub && (
                    <span className="mt-1 inline-block rounded-full border border-white/30 bg-slate-950/90 px-3 py-0.5 font-mono text-[10px] font-black uppercase tracking-wider text-white sm:text-sm">
                      {popup.sub}
                    </span>
                  )}
                </motion.div>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </div>
  );
};

export default BombTagHostView;
