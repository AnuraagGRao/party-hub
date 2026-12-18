import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Crown, Heart, Lock, Shield, Swords, Timer, Wind, Zap } from 'lucide-react';
import type { Player } from '../../../shared/protocol.ts';
import {
  BLADE_STANCES,
  STANCE_INFO,
  type BladeFighterPublic,
  type BladePublicView,
  type BladeStance,
  type ClashOutcome
} from '../../../shared/games/blade-clash/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

const OUTCOME_LABEL: Record<ClashOutcome, string> = {
  interrupt: 'INTERRUPT!',
  guard_break: 'GUARD BREAK!',
  counter: 'PARRY COUNTER!',
  dodge_counter: 'DASH COUNTER!',
  dodge: 'EVADED!',
  trade: 'CLASH TRADE!',
  standoff: 'STANDOFF'
};

const OUTCOME_STYLE: Record<ClashOutcome, string> = {
  interrupt: 'from-sky-500/30 to-cyan-400/10 border-sky-400/70 text-sky-200',
  guard_break: 'from-orange-500/30 to-amber-400/10 border-orange-400/70 text-orange-200',
  counter: 'from-emerald-500/30 to-teal-400/10 border-emerald-400/70 text-emerald-200',
  dodge_counter: 'from-fuchsia-500/30 to-purple-400/10 border-fuchsia-400/70 text-fuchsia-200',
  dodge: 'from-violet-500/30 to-indigo-400/10 border-violet-400/70 text-violet-200',
  trade: 'from-rose-500/30 to-pink-400/10 border-rose-400/70 text-rose-200',
  standoff: 'from-slate-500/30 to-slate-400/10 border-slate-400/60 text-slate-200'
};

const STANCE_ICON: Record<BladeStance, React.ReactNode> = {
  light: <Zap className="h-4 w-4" />,
  heavy: <Swords className="h-4 w-4" />,
  parry: <Shield className="h-4 w-4" />,
  dash: <Wind className="h-4 w-4" />
};

const STANCE_CHIP_STYLE: Record<BladeStance, string> = {
  light: 'border-sky-400/60 bg-sky-500/15 text-sky-200',
  heavy: 'border-orange-400/60 bg-orange-500/15 text-orange-200',
  parry: 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200',
  dash: 'border-fuchsia-400/60 bg-fuchsia-500/15 text-fuchsia-200'
};

interface FighterPanelProps {
  side: 'left' | 'right';
  fighter: BladeFighterPublic | undefined;
  player: Player | undefined;
  maxHp: number;
  kosToWin: number;
  isChampion: boolean;
}

const FighterPanel: React.FC<FighterPanelProps> = ({
  side,
  fighter,
  player,
  maxHp,
  kosToWin,
  isChampion
}) => {
  const reverse = side === 'right';
  const hp = fighter?.hp ?? 0;
  const hpPct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));
  const stamPct = Math.max(0, Math.min(100, fighter?.stamina ?? 0));
  const color = player?.color ?? '#a855f7';
  const accent = side === 'left' ? '#f472b6' : '#22d3ee';

  return (
    <div
      className={`relative flex flex-col gap-3 rounded-3xl border-2 bg-slate-950/80 p-4 backdrop-blur ${
        isChampion ? 'border-amber-400' : 'border-white/10'
      }`}
      style={{ boxShadow: `0 0 42px ${color}22, inset 0 0 40px ${color}12` }}
    >
      <div className={`flex items-center gap-3 ${reverse ? 'flex-row-reverse' : ''}`}>
        <motion.div
          animate={{ y: [0, -4, 0] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 text-3xl"
          style={{
            borderColor: accent,
            backgroundColor: `${color}26`,
            boxShadow: `0 0 26px ${accent}66`
          }}
        >
          {player?.avatar ?? '⚔️'}
          {fighter?.locked && (
            <span className="absolute -bottom-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-fuchsia-400 text-slate-950 ring-2 ring-slate-950">
              <Lock className="h-3.5 w-3.5" />
            </span>
          )}
          {isChampion && (
            <span className="absolute -left-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-slate-950 ring-2 ring-slate-950">
              <Crown className="h-3.5 w-3.5" />
            </span>
          )}
        </motion.div>

        <div className={`flex min-w-0 flex-1 flex-col ${reverse ? 'items-end text-right' : ''}`}>
          <div className="truncate font-display text-xl font-black uppercase tracking-wide text-white">
            {player?.name ?? 'Fighter'}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            {Array.from({ length: kosToWin }).map((_, i) => (
              <span
                key={i}
                className={`h-3.5 w-7 rounded-full ring-1 ring-white/10 ${
                  i < (fighter?.koCount ?? 0)
                    ? 'bg-gradient-to-r from-amber-300 to-yellow-500 shadow-[0_0_10px_rgba(251,191,36,0.8)]'
                    : 'bg-white/10'
                }`}
              />
            ))}
            <span className="ml-1 font-mono text-[10px] font-black uppercase tracking-wider text-amber-200">
              {fighter?.koCount ?? 0}/{kosToWin} KO
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between font-mono text-[11px] font-bold uppercase tracking-wider text-slate-300">
          <span className="inline-flex items-center gap-1">
            <Heart className="h-3.5 w-3.5 text-rose-400" /> HP
          </span>
          <span className="text-white">
            {hp}/{maxHp}
          </span>
        </div>
        <div className="h-4 overflow-hidden rounded-full bg-slate-800/90 ring-1 ring-white/10">
          <motion.div
            animate={{ width: `${hpPct}%` }}
            transition={{ type: 'spring', stiffness: 180, damping: 22 }}
            className={`h-full rounded-full ${
              hpPct <= 25
                ? 'bg-gradient-to-r from-rose-600 to-red-400'
                : hpPct <= 55
                ? 'bg-gradient-to-r from-amber-500 to-orange-400'
                : 'bg-gradient-to-r from-emerald-500 to-lime-400'
            }`}
            style={reverse ? { marginLeft: 'auto' } : undefined}
          />
        </div>

        <div className="flex items-center justify-between font-mono text-[11px] font-bold uppercase tracking-wider text-slate-300">
          <span className="inline-flex items-center gap-1">
            <Zap className="h-3.5 w-3.5 text-amber-300" /> Stamina
          </span>
          <span className="text-amber-200">{Math.round(fighter?.stamina ?? 0)}/100</span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-slate-800/90 ring-1 ring-white/10">
          <motion.div
            animate={{ width: `${stamPct}%` }}
            transition={{ type: 'spring', stiffness: 180, damping: 22 }}
            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-200"
            style={reverse ? { marginLeft: 'auto' } : undefined}
          />
        </div>
      </div>

      <div className={`flex flex-wrap items-center gap-1.5 ${reverse ? 'justify-end' : ''}`}>
        <span
          className={`rounded-lg border px-2 py-0.5 font-mono text-[10px] font-black uppercase ${
            (fighter?.combo ?? 0) > 0
              ? 'border-fuchsia-400/70 bg-fuchsia-500/20 text-fuchsia-200'
              : 'border-white/10 bg-white/5 text-slate-400'
          }`}
        >
          Combo ×{fighter?.combo ?? 0}
        </span>
        {fighter?.lastStance && (
          <span
            className={`rounded-lg border px-2 py-0.5 font-mono text-[10px] font-black uppercase ${
              STANCE_CHIP_STYLE[fighter.lastStance]
            }`}
          >
            {STANCE_INFO[fighter.lastStance].label}
          </span>
        )}
        {fighter?.locked && (
          <span className="rounded-lg border border-fuchsia-400/50 bg-fuchsia-500/15 px-2 py-0.5 font-mono text-[10px] font-black uppercase text-fuchsia-200">
            {fighter.exhausted ? 'Winded' : 'Locked In'}
          </span>
        )}
      </div>
    </div>
  );
};

export const BladeClashHostView: React.FC<HostGameViewProps<BladePublicView>> = ({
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
    winners && winners.length > 0 ? winners : state.phase === 'FINISHED' ? state.winners : null;
  if (state.phase === 'FINISHED' && podiumWinners && podiumWinners.length > 0) {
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

  const activeIds = state.activeIds;
  if (!activeIds) return null;

  const [aId, bId] = activeIds;
  const playerById = (id: string) => players.find((p) => p.id === id);
  const aPlayer = playerById(aId);
  const bPlayer = playerById(bId);
  const aFighter = state.fighters[aId];
  const bFighter = state.fighters[bId];
  const lastClash = state.lastClash;
  const secondsLeft = alarmAt ? Math.max(0, Math.ceil((alarmAt - now) / 1000)) : null;

  return (
    <div className="flex h-full flex-col gap-4">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-400/50 bg-fuchsia-500/15 px-3 py-1 font-mono text-xs font-black uppercase tracking-widest text-fuchsia-200">
            <Swords className="h-3.5 w-3.5" /> Clash #{state.clashNumber + 1}
          </span>
          <span className="rounded-full border border-white/10 bg-slate-900/80 px-3 py-1 font-mono text-xs font-bold uppercase tracking-wider text-slate-300">
            First to {state.kosToWin} KOs
          </span>
        </div>
        <div className="min-w-0 flex-1 truncate text-center font-display text-base font-bold text-purple-100 lg:text-lg">
          {state.lastEventText}
        </div>
        <div
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-black ${
            secondsLeft !== null && secondsLeft <= 3
              ? 'animate-pulse border-rose-400/60 bg-rose-500/20 text-rose-200'
              : 'border-amber-400/40 bg-slate-900/80 text-amber-200'
          }`}
        >
          <Timer className="h-3.5 w-3.5" />
          {secondsLeft !== null ? `${secondsLeft}s` : '—'}
        </div>
      </div>

      {/* Arena */}
      <div className="relative flex-1 overflow-hidden rounded-[2rem] border-4 border-purple-500/40 bg-[radial-gradient(circle_at_50%_45%,rgba(168,85,247,0.28),rgba(15,23,42,0.96)_58%,rgba(2,6,23,1))] p-4 shadow-[0_24px_60px_rgba(0,0,0,0.85)] lg:p-6">
        {/* Decorative rings */}
        <div className="pointer-events-none absolute inset-0 opacity-60">
          <div className="absolute left-1/2 top-1/2 h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-fuchsia-500/20" />
          <div className="absolute left-1/2 top-1/2 h-[380px] w-[380px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-400/20" />
          <div className="absolute left-1/2 top-1/2 h-[230px] w-[230px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-purple-300/25" />
        </div>

        <div className="relative grid h-full grid-cols-1 items-center gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.9fr)_minmax(0,1fr)]">
          <FighterPanel
            side="left"
            fighter={aFighter}
            player={aPlayer}
            maxHp={state.settings.startHp}
            kosToWin={state.kosToWin}
            isChampion={Boolean(lastClash?.ko && lastClash.koWinnerId === aId)}
          />

          {/* Center clash reveal */}
          <div className="flex flex-col items-center gap-3">
            {lastClash ? (
              <motion.div
                key={lastClash.clashId}
                initial={{ scale: 1.18, opacity: 0 }}
                animate={{ scale: 1, opacity: 1, x: [0, -12, 12, -7, 7, 0] }}
                transition={{ type: 'spring', stiffness: 320, damping: 16 }}
                className={`w-full rounded-3xl border-2 bg-gradient-to-b p-4 text-center shadow-[0_0_40px_rgba(168,85,247,0.35)] ${
                  OUTCOME_STYLE[lastClash.outcome]
                }`}
              >
                <div className="font-display text-2xl font-black uppercase tracking-wider lg:text-3xl">
                  {OUTCOME_LABEL[lastClash.outcome]}
                </div>
                <div className="mt-2 flex items-center justify-center gap-2 font-mono text-[11px] font-black uppercase">
                  <span
                    className={`rounded-lg border px-2 py-1 ${
                      STANCE_CHIP_STYLE[lastClash.aStance]
                    }`}
                  >
                    {STANCE_INFO[lastClash.aStance].label}
                  </span>
                  <span className="text-white/60">VS</span>
                  <span
                    className={`rounded-lg border px-2 py-1 ${
                      STANCE_CHIP_STYLE[lastClash.bStance]
                    }`}
                  >
                    {STANCE_INFO[lastClash.bStance].label}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-center gap-3 font-mono text-xs font-bold">
                  <span className="text-rose-200">-{lastClash.damageToA} HP</span>
                  <span className="text-white/40">|</span>
                  <span className="text-cyan-200">-{lastClash.damageToB} HP</span>
                </div>
                <div className="mt-2 text-xs font-semibold leading-snug text-white/85">
                  {lastClash.text}
                </div>
              </motion.div>
            ) : (
              <div className="flex w-full flex-col items-center gap-2 rounded-3xl border border-white/10 bg-slate-950/60 p-5 text-center">
                <motion.div
                  animate={{ scale: [1, 1.08, 1] }}
                  transition={{ duration: 1.6, repeat: Infinity }}
                >
                  <Swords className="h-12 w-12 text-fuchsia-300 drop-shadow-[0_0_18px_rgba(232,121,249,0.8)]" />
                </motion.div>
                <div className="font-display text-2xl font-black uppercase tracking-widest text-white">
                  Lock In!
                </div>
                <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  Both fighters pick a stance in secret
                </div>
              </div>
            )}

            <div className="grid w-full grid-cols-2 gap-2">
              {[
                { id: aId, f: aFighter, p: aPlayer },
                { id: bId, f: bFighter, p: bPlayer }
              ].map(({ id, f, p }) => (
                <div
                  key={id}
                  className={`flex items-center justify-center gap-1.5 rounded-2xl border px-2 py-2 font-mono text-[10px] font-black uppercase tracking-wider ${
                    f?.locked
                      ? 'border-fuchsia-400/60 bg-fuchsia-500/20 text-fuchsia-100'
                      : 'border-white/10 bg-slate-950/60 text-slate-400'
                  }`}
                >
                  {f?.locked ? (
                    <Lock className="h-3 w-3 shrink-0" />
                  ) : (
                    <motion.span
                      animate={{ opacity: [0.3, 1, 0.3] }}
                      transition={{ duration: 1.2, repeat: Infinity }}
                      className="h-2 w-2 shrink-0 rounded-full bg-amber-300"
                    />
                  )}
                  <span className="truncate">
                    {p?.name ?? 'Fighter'} ·{' '}
                    {f?.locked ? (f.exhausted ? 'WINDED' : 'LOCKED') : 'THINKING'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <FighterPanel
            side="right"
            fighter={bFighter}
            player={bPlayer}
            maxHp={state.settings.startHp}
            kosToWin={state.kosToWin}
            isChampion={Boolean(lastClash?.ko && lastClash.koWinnerId === bId)}
          />
        </div>
      </div>

      {/* Stance legend */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {BLADE_STANCES.map((stance) => {
          const info = STANCE_INFO[stance];
          const staminaTag =
            info.cost > 0
              ? `-${info.cost} STAM`
              : stance === 'parry'
              ? '+10 STAM'
              : '+30 STAM';
          return (
            <div
              key={stance}
              className={`flex items-center gap-2 rounded-2xl border px-3 py-2 ${
                STANCE_CHIP_STYLE[stance]
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-950/60">
                {STANCE_ICON[stance]}
              </span>
              <div className="min-w-0">
                <div className="truncate font-display text-sm font-black uppercase tracking-wide">
                  {info.label} {info.damage} DMG · {staminaTag}
                </div>
                <div className="truncate font-mono text-[10px] text-white/70">{info.hint}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* On-deck roster */}
      {state.queue.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="font-mono text-[11px] font-black uppercase tracking-widest text-slate-400">
            On Deck:
          </span>
          {state.queue.map((id, idx) => {
            const p = playerById(id);
            const f = state.fighters[id];
            return (
              <div
                key={id}
                className={`inline-flex items-center gap-2 rounded-2xl border px-3 py-1.5 ${
                  idx === 0
                    ? 'border-fuchsia-400/60 bg-fuchsia-500/15 text-white'
                    : 'border-white/10 bg-slate-900/80 text-slate-300'
                }`}
              >
                <span className="text-lg">{p?.avatar ?? '⚔️'}</span>
                <span className="font-display text-sm font-bold">{p?.name ?? 'Fighter'}</span>
                <span className="font-mono text-[10px] font-bold text-amber-300">
                  {f?.koCount ?? 0} KO
                </span>
                {idx === 0 && (
                  <span className="rounded-full bg-fuchsia-400 px-1.5 py-0.5 font-mono text-[9px] font-black text-slate-950">
                    NEXT
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default BladeClashHostView;
