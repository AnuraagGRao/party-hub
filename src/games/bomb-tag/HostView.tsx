import React from 'react';
import { motion } from 'framer-motion';
import { Bomb, Move, Skull, Users, Zap } from 'lucide-react';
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

export const BombTagHostView: React.FC<HostGameViewProps<BombTagPublicView>> = ({
  state,
  players,
  winners,
  onExitToLobby
}) => {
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
  const lowFuse = state.bombTicksLeft <= 5;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-orange-400/60 bg-orange-500/15 text-orange-300 shadow-[0_0_22px_rgba(249,115,22,0.35)]">
              <Bomb className="h-5 w-5" />
            </span>
            <h1 className="truncate font-display text-2xl font-black tracking-wide text-white sm:text-3xl">
              BOMB TAG <span className="text-orange-400">// OVERCLOCKED</span>
            </h1>
          </div>
          <p className="mt-1.5 truncate text-xs text-cyan-100/85 sm:text-sm">
            {state.lastEventText}
          </p>
        </div>

        <div className="w-full min-w-[240px] max-w-md rounded-2xl border border-cyan-400/25 bg-slate-900/80 px-4 py-2.5 shadow-[0_0_26px_rgba(34,211,238,0.08)]">
          <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-200 sm:text-[11px]">
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" /> Survivors
            </span>
            <span>
              {survivors.length}/{state.playerOrder.length}
            </span>
          </div>
          <div className="mt-2 flex h-2.5 gap-1.5">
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
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <div className="relative aspect-[5/3] w-full max-w-[min(100%,calc(68vh*1.6667))] overflow-hidden rounded-[2rem] border-2 border-orange-400/40 bg-slate-950 shadow-[0_24px_70px_rgba(0,0,0,0.85),0_0_46px_rgba(249,115,22,0.18),inset_0_0_70px_rgba(34,211,238,0.08)]">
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

          {/* Plasma core holder aura + tag danger ring + all living players */}
          {state.playerOrder.map((id) => {
            const p = state.players[id];
            if (!p || !p.alive) return null;
            const player = players.find((pl) => pl.id === id);
            const isHolder = id === state.bombHolderId;
            const nearTop = p.y < 12;
            const nearBottom = p.y > ARENA_HEIGHT - 9;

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
                {isHolder && (
                  <>
                    {/* Dashed danger ring shows the tag radius */}
                    <div
                      className="absolute left-1/2 top-1/2 aspect-square -translate-x-1/2 -translate-y-1/2"
                      style={{ width: `${DANGER_RING_SCALE * 100}%` }}
                    >
                      <motion.div
                        animate={{ rotate: 360 }}
                        transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
                        className="h-full w-full rounded-full border-2 border-dashed border-rose-400/80 shadow-[0_0_26px_rgba(244,63,94,0.35)]"
                      />
                    </div>
                    {/* Big pulsing plasma aura */}
                    <div className="absolute left-1/2 top-1/2 aspect-square w-[310%] -translate-x-1/2 -translate-y-1/2">
                      <motion.div
                        animate={{ scale: [0.82, 1.16, 0.82], opacity: [0.65, 1, 0.65] }}
                        transition={{ duration: 1.05, repeat: Infinity, ease: 'easeInOut' }}
                        className="h-full w-full rounded-full bg-[radial-gradient(circle,rgba(251,146,60,0.72)_0%,rgba(239,68,68,0.36)_34%,rgba(249,115,22,0.08)_58%,transparent_72%)]"
                      />
                    </div>
                    <div className="absolute left-1/2 top-1/2 aspect-square w-[150%] -translate-x-1/2 -translate-y-1/2">
                      <motion.div
                        animate={{ scale: [1, 1.17, 1], opacity: [0.7, 1, 0.7] }}
                        transition={{ duration: 0.8, repeat: Infinity, ease: 'easeInOut' }}
                        className="h-full w-full rounded-full border-2 border-orange-300/85 shadow-[0_0_28px_rgba(249,115,22,0.85)]"
                      />
                    </div>
                  </>
                )}

                <div
                  className={`relative flex h-full w-full items-center justify-center rounded-full border-2 shadow-[0_8px_22px_rgba(0,0,0,0.78)] ${
                    isHolder ? 'border-amber-100 ring-2 ring-orange-400/80' : 'border-white/90'
                  }`}
                  style={{ backgroundColor: player?.color ?? p.color }}
                >
                  <span className="text-[clamp(0.7rem,1.6vw,1.5rem)] drop-shadow">
                    {player?.avatar ?? '??'}
                  </span>
                  {isHolder && (
                    <span className="absolute -bottom-1 -right-1 flex h-[40%] w-[40%] items-center justify-center rounded-full border border-white/70 bg-slate-950 text-orange-300 shadow-[0_0_14px_rgba(249,115,22,0.75)]">
                      <Bomb className="h-1/2 w-1/2" />
                    </span>
                  )}
                </div>

                {isHolder ? (
                  <div
                    className={`absolute left-1/2 z-20 -translate-x-1/2 ${
                      nearTop ? 'top-full mt-1.5' : 'bottom-full mb-1.5'
                    }`}
                  >
                    <div
                      className={`flex items-center gap-1.5 whitespace-nowrap rounded-2xl border-2 px-2 py-0.5 shadow-[0_0_24px_rgba(244,63,94,0.65)] ${
                        lowFuse
                          ? 'border-rose-300 bg-rose-950/95'
                          : 'border-orange-300/90 bg-slate-950/95'
                      }`}
                    >
                      <span className="max-w-[7rem] truncate text-[10px] font-bold text-white sm:text-xs">
                        {player?.name ?? id}
                      </span>
                      <motion.span
                        animate={{ scale: lowFuse ? [1, 1.22, 1] : [1, 1.08, 1] }}
                        transition={{
                          duration: lowFuse ? 0.45 : 0.85,
                          repeat: Infinity,
                          ease: 'easeInOut'
                        }}
                        className={`inline-block font-mono text-2xl font-black leading-none sm:text-3xl ${
                          lowFuse ? 'text-rose-300' : 'text-amber-300'
                        }`}
                      >
                        {state.bombTicksLeft}
                      </motion.span>
                    </div>
                  </div>
                ) : (
                  <div
                    className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-950/85 px-2 py-0.5 text-[9px] font-bold text-white ring-1 ring-white/15 sm:text-[11px] ${
                      nearBottom ? 'bottom-full mb-1' : 'top-full mt-1'
                    }`}
                  >
                    {player?.name ?? id}
                  </div>
                )}
              </motion.div>
            );
          })}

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
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-slate-300 sm:text-[11px]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1">
            <Move className="h-3.5 w-3.5 text-cyan-300" /> Drag / WASD to steer
          </span>
          <span className="inline-flex items-center gap-1">
            <Zap className="h-3.5 w-3.5 text-amber-300" /> DASH bursts
          </span>
          <span className="inline-flex items-center gap-1 text-orange-300">
            <Bomb className="h-3.5 w-3.5" /> Fuse {state.fuseSteps} • Tag range{' '}
            {TAG_DISTANCE}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {eliminated.length === 0 ? (
            <span className="uppercase tracking-widest text-slate-400">
              No eliminations yet
            </span>
          ) : (
            eliminated.map((id) => {
              const player = players.find((pl) => pl.id === id);
              return (
                <span
                  key={id}
                  className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-950/40 px-2 py-0.5 text-rose-200"
                >
                  <Skull className="h-3 w-3 text-rose-400" />
                  {player?.avatar} {player?.name ?? id}
                </span>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default BombTagHostView;
