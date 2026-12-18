import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, Crosshair, Shield, Skull, Timer, Users } from 'lucide-react';
import type { Player } from '../../../shared/protocol.ts';
import {
  PERK_INFO,
  WEAPONS,
  ZOMBIE_INFO,
  type FeedTone,
  type SiegePublicView,
  type ZombieState
} from '../../../shared/games/zombie-siege/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

const TONE_STYLE: Record<FeedTone, string> = {
  hit: 'border-lime-400/40 bg-lime-500/10 text-lime-100',
  kill: 'border-rose-400/50 bg-rose-500/15 text-rose-100',
  turret: 'border-cyan-400/50 bg-cyan-500/10 text-cyan-100',
  repair: 'border-amber-400/50 bg-amber-500/10 text-amber-100',
  barricade: 'border-red-500/60 bg-red-600/20 text-red-100',
  system: 'border-white/15 bg-white/5 text-stone-300',
  draft: 'border-fuchsia-400/50 bg-fuchsia-500/10 text-fuchsia-100'
};

const COVER_SUBTITLE: Record<string, string> = {
  Bunker: 'REINFORCED CONCRETE // SECTOR 09',
  Foundry: 'MOLTEN SLAG // BLAST FURNACE',
  Subway: 'DERELICT LINE // TUNNEL MOUTH',
  Courtyard: 'BRUTALIST PLAZA // RAZOR WIRE'
};

function barricadeColor(pct: number): string {
  if (pct > 60) return '#84cc16';
  if (pct > 30) return '#f59e0b';
  return '#ef4444';
}

interface ZombieTokenProps {
  zombie: ZombieState;
  index: number;
}

const ZombieToken: React.FC<ZombieTokenProps> = ({ zombie, index }) => {
  const info = ZOMBIE_INFO[zombie.kind];
  const hpPct = Math.max(0, Math.min(100, (zombie.hp / Math.max(1, zombie.maxHp)) * 100));
  const left = Math.max(6, Math.min(88, zombie.dist));
  const top = 46 + (index % 3 === 1 ? -18 : index % 3 === 2 ? 18 : 0);
  const sizeClass =
    zombie.kind === 'juggernaut'
      ? 'h-16 w-16 text-4xl'
      : zombie.kind === 'skitter'
      ? 'h-10 w-10 text-2xl'
      : zombie.kind === 'lope'
      ? 'h-12 w-12 text-2xl'
      : 'h-11 w-11 text-2xl';

  return (
    <motion.div
      layout
      initial={false}
      animate={{ left: `${left}%`, top: `${top}%` }}
      transition={{ type: 'spring', stiffness: 170, damping: 22 }}
      className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
    >
      <div className="flex w-[108px] flex-col items-center gap-1">
        <div
          className={`relative flex items-center justify-center rounded-xl border-2 shadow-[0_8px_24px_rgba(0,0,0,0.65)] ${sizeClass} ${
            zombie.kind === 'juggernaut'
              ? 'border-red-400 bg-red-950/90 shadow-[0_0_28px_rgba(239,68,68,0.55)]'
              : zombie.kind === 'skitter'
              ? 'border-yellow-400/90 bg-yellow-950/80'
              : zombie.kind === 'lope'
              ? 'border-orange-400/90 bg-orange-950/80'
              : 'border-lime-500/80 bg-stone-900/90'
          }`}
          style={{
            filter: zombie.crippled ? 'grayscale(0.55) brightness(0.85)' : undefined
          }}
        >
          <span>{info.emoji}</span>
          {zombie.crippled && (
            <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-stone-950 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/70">
              CRAWLING
            </span>
          )}
          {zombie.kind === 'juggernaut' && (
            <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded bg-red-500 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase text-stone-950">
              BOSS
            </span>
          )}
        </div>
        <div className="w-full rounded-md border border-white/10 bg-stone-950/90 px-1.5 py-1">
          <div className="flex items-center justify-between gap-1 font-mono text-[9px] font-black uppercase leading-none">
            <span style={{ color: info.color }}>{info.label}</span>
            <span className="text-stone-300">{Math.ceil(zombie.hp)}</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{ width: `${hpPct}%`, backgroundColor: info.color }}
            />
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export const ZombieSiegeHostView: React.FC<HostGameViewProps<SiegePublicView>> = ({
  state,
  players,
  winners,
  alarmAt,
  onExitToLobby
}) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!alarmAt) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [alarmAt]);

  if (!state) return null;

  const podiumWinners =
    winners && winners.length > 0
      ? winners
      : state.phase === 'FINISHED'
      ? state.winners ?? []
      : null;

  if (state.phase === 'FINISHED' && podiumWinners) {
    return (
      <div className="flex h-full items-center justify-center py-8">
        <ResultPodium
          winners={podiumWinners}
          players={players}
          summary={state.lastEventText}
          onReturnToLobby={onExitToLobby}
          isHost
        />
      </div>
    );
  }

  const playerById = (id: string): Player | undefined => players.find((p) => p.id === id);
  const barPct = Math.max(0, Math.min(100, (state.barricade / Math.max(1, state.maxBarricade)) * 100));
  const barColor = barricadeColor(barPct);
  const secondsLeft = alarmAt ? Math.max(0, Math.ceil((alarmAt - now) / 1000)) : null;
  const totalHp = state.zombies.reduce((sum, z) => sum + Math.max(0, z.hp), 0);
  const juggernauts = state.zombies.filter((z) => z.kind === 'juggernaut').length;
  const laneLabels = state.layout.lanes;

  return (
    <div className="flex h-full flex-col gap-3 text-stone-100">
      {/* Top command bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-lime-500/30 bg-[#11130e]/90 px-4 py-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-lime-400/70 bg-lime-500/15 text-lime-300 shadow-[0_0_22px_rgba(132,204,22,0.3)]">
            <Skull className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl font-black uppercase tracking-wide text-white">
              Zombie Siege <span className="text-lime-400">// Mortuus</span>
            </h1>
            <p className="truncate font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-stone-400">
              {state.layout.coverTheme} • {COVER_SUBTITLE[state.layout.coverTheme] ?? 'BRUTALIST SIEGE'} • SEED{' '}
              {state.layout.layoutSeed.toString(16).toUpperCase().slice(0, 6)}
            </p>
          </div>
        </div>

        <div className="mx-auto flex items-center gap-2">
          <motion.div
            key={state.wave}
            initial={{ scale: 1.14 }}
            animate={{ scale: 1 }}
            className="rounded-xl border-2 border-lime-400/50 bg-lime-500/10 px-4 py-1.5 text-center"
          >
            <div className="font-mono text-[9px] font-black uppercase tracking-[0.25em] text-lime-300">
              Current Wave
            </div>
            <div className="font-display text-2xl font-black leading-none text-white">
              WAVE {state.wave}
            </div>
          </motion.div>
          <div className="hidden rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 text-center sm:block">
            <div className="font-mono text-[9px] font-bold uppercase tracking-wider text-stone-400">
              Best Wave
            </div>
            <div className="font-display text-lg font-black text-stone-100">{state.bestWave}</div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-black ${
              secondsLeft !== null && secondsLeft <= 5
                ? 'animate-pulse border-rose-400/70 bg-rose-500/20 text-rose-200'
                : 'border-lime-400/40 bg-black/30 text-lime-200'
            }`}
          >
            <Timer className="h-3.5 w-3.5" />
            {state.phase === 'DRAFT' ? `DRAFT ${secondsLeft !== null ? `${secondsLeft}s` : ''}` : secondsLeft !== null ? `${secondsLeft}s` : '—'}
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/30 px-3 py-1 font-mono text-xs font-bold text-stone-300">
            <Users className="h-3.5 w-3.5 text-lime-400" />
            {state.playerOrder.length} SURVIVORS
          </div>
        </div>
      </div>

      {/* Barricade wall meter + wave banner */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="rounded-2xl border-2 border-stone-600/60 bg-[linear-gradient(135deg,#1c1917,#292524_45%,#11100e)] p-3 shadow-inner">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-[11px] font-black uppercase tracking-[0.2em] text-stone-300">
              <Shield className="h-4 w-4" style={{ color: barColor }} />
              Barricade Integrity
              {barPct <= 30 && (
                <span className="animate-pulse rounded bg-red-500 px-2 py-0.5 text-[9px] font-black text-stone-950">
                  CRITICAL
                </span>
              )}
            </div>
            <div className="font-mono text-sm font-black" style={{ color: barColor }}>
              {nextBarricadeLabel(state)}
            </div>
          </div>
          <div className="mt-2 flex h-5 gap-1 overflow-hidden rounded-md border border-black/60 bg-black/50 p-1">
            {Array.from({ length: 24 }).map((_, i) => {
              const filled = (i + 0.5) / 24 <= barPct / 100;
              return (
                <div
                  key={i}
                  className="flex-1 rounded-sm transition-all duration-300"
                  style={{
                    backgroundColor: filled ? barColor : 'rgba(255,255,255,0.07)',
                    boxShadow: filled ? `0 0 8px ${barColor}88` : undefined,
                    transform: barPct < 35 && i % 3 === 0 ? 'rotate(2deg)' : undefined
                  }}
                />
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-stone-700/60 bg-stone-950/70 px-4 py-3">
          <div className="min-w-0">
            <div className="font-mono text-[10px] font-black uppercase tracking-[0.2em] text-lime-300">
              {state.phase === 'DRAFT' ? 'PERK DRAFT' : 'SIEGE STATUS'}
            </div>
            <div className="mt-0.5 truncate font-display text-base font-bold text-stone-100">
              {state.lastEventText}
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <div className="rounded-xl border border-lime-500/30 bg-lime-500/10 px-3 py-1.5 text-center">
              <div className="font-mono text-[9px] uppercase text-lime-300">Hostiles</div>
              <div className="font-display text-lg font-black leading-none text-white">
                {state.zombies.length}
              </div>
            </div>
            {juggernauts > 0 && (
              <div className="rounded-xl border border-red-500/50 bg-red-500/15 px-3 py-1.5 text-center">
                <div className="font-mono text-[9px] uppercase text-red-300">Juggernaut</div>
                <div className="font-display text-lg font-black leading-none text-red-200">
                  {juggernauts}
                </div>
              </div>
            )}
            <div className="hidden rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 text-center md:block">
              <div className="font-mono text-[9px] uppercase text-stone-400">Enemy HP</div>
              <div className="font-display text-lg font-black leading-none text-stone-200">
                {totalHp}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main field + feed */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
        {state.phase === 'DRAFT' ? (
          <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border-2 border-fuchsia-500/40 bg-[radial-gradient(circle_at_50%_0%,rgba(217,70,239,0.16),rgba(12,10,9,0.96)_60%)] p-4">
            <div className="text-center">
              <div className="font-mono text-[10px] font-black uppercase tracking-[0.3em] text-fuchsia-300">
                Wave {state.wave} Cleared
              </div>
              <h2 className="mt-1 font-display text-3xl font-black uppercase tracking-wide text-white">
                Roguelite Perk Draft
              </h2>
              <p className="mt-1 text-sm text-stone-400">
                Each survivor locks 1 of 3 random perks — next wave spawns when the squad is ready.
              </p>
            </div>
            <div className="mt-4 grid flex-1 content-start gap-3 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
              {state.playerOrder.map((id) => {
                const p = state.players[id];
                const pl = playerById(id);
                const picked = state.draftPicks[id];
                const options = state.draftOptions[id] ?? [];
                const color = pl?.color ?? '#84cc16';
                return (
                  <div
                    key={id}
                    className="rounded-2xl border-2 bg-stone-950/75 p-3"
                    style={{
                      borderColor: picked ? `${color}aa` : 'rgba(255,255,255,0.1)',
                      boxShadow: picked ? `0 0 22px ${color}33` : undefined
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="flex h-9 w-9 items-center justify-center rounded-xl border text-xl"
                        style={{ borderColor: color, backgroundColor: `${color}22` }}
                      >
                        {pl?.avatar ?? '🧟'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-display text-sm font-black uppercase text-white">
                          {pl?.name ?? id}
                        </div>
                        <div className="font-mono text-[9px] uppercase tracking-wider text-stone-400">
                          {picked ? 'PERK LOCKED' : 'CHOOSING…'}
                        </div>
                      </div>
                    </div>
                    {picked ? (
                      <div
                        className="mt-3 flex items-center gap-2 rounded-xl border px-2.5 py-2"
                        style={{
                          borderColor: `${PERK_INFO[picked].accent}88`,
                          backgroundColor: `${PERK_INFO[picked].accent}1a`
                        }}
                      >
                        <span className="text-xl">{PERK_INFO[picked].glyph}</span>
                        <div className="min-w-0">
                          <div className="truncate font-display text-sm font-black text-white">
                            {PERK_INFO[picked].label}
                          </div>
                          <div className="truncate text-[10px] text-stone-400">
                            {PERK_INFO[picked].description}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3 grid grid-cols-3 gap-1.5">
                        {options.map((perk) => (
                          <div
                            key={perk}
                            className="rounded-lg border border-white/10 bg-black/30 px-1.5 py-1.5 text-center"
                          >
                            <div className="text-lg">{PERK_INFO[perk].glyph}</div>
                            <div className="truncate font-mono text-[8px] font-bold uppercase text-stone-300">
                              {PERK_INFO[perk].label}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-col gap-2 overflow-hidden rounded-2xl border-2 border-stone-700/70 bg-[linear-gradient(90deg,#0c0b0a_0%,#171512_55%,#0e0d0b_100%)] p-2.5 shadow-[0_24px_60px_rgba(0,0,0,0.7)]">
            {([0, 1, 2] as const).map((lane) => {
              const laneZombies = state.zombies
                .filter((z) => z.lane === lane)
                .sort((a, b) => b.dist - a.dist);
              const isAltar = state.layout.altarLane === lane;
              const isBox = state.layout.boxLane === lane;
              return (
                <div
                  key={lane}
                  className="grid min-h-0 flex-1 grid-cols-[112px_minmax(0,1fr)] gap-2"
                >
                  {/* Lane header / barricade seam */}
                  <div
                    className={`relative flex flex-col justify-center rounded-xl border-2 px-2.5 py-1.5 ${
                      isAltar
                        ? 'border-lime-400/70 bg-lime-500/10'
                        : isBox
                        ? 'border-amber-400/70 bg-amber-500/10'
                        : 'border-stone-700 bg-stone-900/80'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[9px] font-black uppercase tracking-widest text-stone-400">
                        Lane {lane + 1}
                      </span>
                      <span className="font-mono text-[10px] font-black text-white">
                        {laneZombies.length}
                      </span>
                    </div>
                    <div className="font-display text-base font-black uppercase leading-tight text-white">
                      {laneLabels[lane]}
                    </div>
                    <div className="mt-1 flex flex-col gap-1">
                      {isAltar && (
                        <span className="inline-flex items-center gap-1 rounded border border-lime-400/60 bg-lime-500/20 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase tracking-wider text-lime-200">
                          ⛩ ALTAR
                        </span>
                      )}
                      {isBox && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase tracking-wider text-amber-200">
                          🎁 BOX
                        </span>
                      )}
                      {!isAltar && !isBox && (
                        <span className="font-mono text-[8px] uppercase tracking-wider text-stone-600">
                          BARRICADE EDGE
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Lane track: barricade left, spawn right */}
                  <div className="relative min-h-[104px] overflow-hidden rounded-xl border-2 border-stone-800 bg-[linear-gradient(90deg,rgba(132,204,22,0.07)_0%,rgba(0,0,0,0)_18%,rgba(0,0,0,0.35)_100%)]">
                    {/* Concrete seam + road markings */}
                    <div className="pointer-events-none absolute inset-y-0 left-0 w-2 border-r-2 border-stone-600 bg-[repeating-linear-gradient(0deg,#292524_0px,#292524_8px,#1c1917_8px,#1c1917_16px)]" />
                    <div
                      className="pointer-events-none absolute inset-y-0 left-0 w-16"
                      style={{
                        background: `linear-gradient(90deg, ${barColor}22, transparent)`
                      }}
                    />
                    <div className="pointer-events-none absolute inset-x-6 top-1/2 h-px -translate-y-1/2 bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.16)_0px,rgba(255,255,255,0.16)_14px,transparent_14px,transparent_28px)]" />
                    <div className="pointer-events-none absolute right-2 top-1.5 font-mono text-[8px] font-black uppercase tracking-[0.25em] text-stone-600">
                      SPAWN →
                    </div>
                    <div className="pointer-events-none absolute bottom-1.5 left-3 font-mono text-[8px] font-black uppercase tracking-[0.2em] text-stone-500">
                      ← BARRICADE
                    </div>

                    {/* Altar / Mystery Box glowing lane markers */}
                    {isAltar && (
                      <motion.div
                        animate={{ opacity: [0.55, 1, 0.55], scale: [0.96, 1.04, 0.96] }}
                        transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                        className="pointer-events-none absolute bottom-2 left-[11%] z-10 flex items-center gap-1 rounded-lg border border-lime-400/70 bg-lime-500/15 px-2 py-1 font-mono text-[8px] font-black uppercase tracking-wider text-lime-200 shadow-[0_0_20px_rgba(132,204,22,0.45)]"
                      >
                        ⛩ ASCENSION ALTAR
                      </motion.div>
                    )}
                    {isBox && (
                      <motion.div
                        animate={{ opacity: [0.55, 1, 0.55], scale: [0.96, 1.04, 0.96] }}
                        transition={{
                          duration: 2.4,
                          repeat: Infinity,
                          ease: 'easeInOut',
                          delay: 0.5
                        }}
                        className="pointer-events-none absolute top-2 left-[11%] z-10 flex items-center gap-1 rounded-lg border border-amber-400/70 bg-amber-500/15 px-2 py-1 font-mono text-[8px] font-black uppercase tracking-wider text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.45)]"
                      >
                        🎁 MYSTERY BOX
                      </motion.div>
                    )}

                    {/* Zombies approaching down the lane */}
                    {laneZombies.map((z, idx) => (
                      <ZombieToken key={z.id} zombie={z} index={idx} />
                    ))}

                    {/* Hit tracer + gore burst */}
                    {state.lastShot && state.lastShot.lane === lane && (
                      <motion.div
                        key={state.lastShot.id}
                        initial={{ opacity: 1 }}
                        animate={{ opacity: 0 }}
                        transition={{ duration: 0.7 }}
                        className="pointer-events-none absolute inset-y-0 left-0 z-30"
                        style={{ width: `${Math.max(8, Math.min(90, state.lastShot.dist))}%` }}
                      >
                        <div className="absolute left-0 right-0 top-1/2 h-[2px] -translate-y-1/2 bg-gradient-to-r from-lime-300 via-lime-200 to-rose-500" />
                        <div className="absolute right-0 top-1/2 flex h-9 w-9 -translate-y-1/2 translate-x-1/2 items-center justify-center rounded-full border-2 border-rose-300 bg-rose-600/70 text-base shadow-[0_0_24px_rgba(244,63,94,0.95)]">
                          {state.lastShot.killed ? '💀' : '🩸'}
                        </div>
                      </motion.div>
                    )}

                    {laneZombies.length === 0 && state.phase === 'WAVE' && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[10px] font-bold uppercase tracking-[0.25em] text-stone-600">
                        LANE CLEAR
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Combat feed */}
        <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border-2 border-stone-700/70 bg-[#0e0d0b]/90">
          <div className="flex items-center gap-2 border-b border-stone-700/70 px-3 py-2 font-mono text-[10px] font-black uppercase tracking-[0.22em] text-lime-300">
            <Activity className="h-3.5 w-3.5" /> Combat Feed
          </div>
          <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto p-2">
            {[...state.feed].reverse().map((event) => (
              <div
                key={event.id}
                className={`rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-bold leading-snug ${
                  TONE_STYLE[event.tone]
                }`}
              >
                {event.text}
              </div>
            ))}
          </div>
          <div className="border-t border-stone-800 px-3 py-2 font-mono text-[9px] uppercase tracking-wider text-stone-500">
            <Crosshair className="mr-1 inline h-3 w-3 text-lime-500" />
            Head 1.45× • Legs 0.9× + cripple
          </div>
        </div>
      </div>

      {/* Survivor strip */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {state.playerOrder.map((id) => {
          const p = state.players[id];
          const pl = playerById(id);
          if (!p) return null;
          const color = pl?.color ?? '#84cc16';
          const weapon = WEAPONS[p.weapon];
          const lane = state.playerOrder.indexOf(id) % 3;
          return (
            <div
              key={id}
              className="rounded-2xl border-2 bg-stone-950/80 px-3 py-2"
              style={{ borderColor: `${color}66` }}
            >
              <div className="flex items-center gap-2">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-lg"
                  style={{ borderColor: color, backgroundColor: `${color}22` }}
                >
                  {pl?.avatar ?? '🧟'}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-display text-sm font-black uppercase text-white">
                    {pl?.name ?? id}
                  </div>
                  <div className="font-mono text-[9px] font-bold uppercase tracking-wider text-stone-400">
                    {weapon.glyph} {weapon.label} • Lv.{p.gunLevel}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-sm font-black text-lime-300">{p.points}</div>
                  <div className="font-mono text-[8px] uppercase text-stone-500">PTS</div>
                </div>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[9px] font-bold uppercase">
                <span className="text-stone-400">
                  Lane {lane + 1} • {p.kills} KILLS
                </span>
                <div className="flex gap-1">
                  {p.perks.map((perk, idx) => (
                    <span
                      key={`${perk}-${idx}`}
                      title={PERK_INFO[perk].label}
                      className="text-xs"
                    >
                      {PERK_INFO[perk].glyph}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

function nextBarricadeLabel(state: SiegePublicView): string {
  return `${Math.ceil(state.barricade)} / ${state.maxBarricade} HP`;
}
