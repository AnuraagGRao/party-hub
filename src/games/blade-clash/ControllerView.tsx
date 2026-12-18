import React from 'react';
import { motion } from 'framer-motion';
import { Crown, Heart, Lock, Shield, Swords, Wind, Zap } from 'lucide-react';
import {
  STANCE_INFO,
  type BladeAction,
  type BladePrivateView,
  type BladePublicView,
  type BladeStance
} from '../../../shared/games/blade-clash/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

interface StanceButtonMeta {
  stance: BladeStance;
  icon: React.ReactNode;
  detail: string;
  hint: string;
  classes: string;
  glow: string;
}

const BUTTONS: StanceButtonMeta[] = [
  {
    stance: 'light',
    icon: <Zap className="h-5 w-5" />,
    detail: '18 DMG · -15 STAM',
    hint: 'Beats HEAVY',
    classes: 'border-sky-400 bg-sky-500/20 text-sky-100 active:bg-sky-500/40',
    glow: 'shadow-[0_0_24px_rgba(56,189,248,0.35)]'
  },
  {
    stance: 'heavy',
    icon: <Swords className="h-5 w-5" />,
    detail: '34 DMG · -30 STAM',
    hint: 'Breaks PARRY',
    classes: 'border-orange-400 bg-orange-500/20 text-orange-100 active:bg-orange-500/40',
    glow: 'shadow-[0_0_24px_rgba(251,146,60,0.35)]'
  },
  {
    stance: 'parry',
    icon: <Shield className="h-5 w-5" />,
    detail: '22 COUNTER · +10 STAM',
    hint: 'Counters LIGHT',
    classes: 'border-emerald-400 bg-emerald-500/20 text-emerald-100 active:bg-emerald-500/40',
    glow: 'shadow-[0_0_24px_rgba(52,211,153,0.35)]'
  },
  {
    stance: 'dash',
    icon: <Wind className="h-5 w-5" />,
    detail: 'EVADE · +30 STAM',
    hint: 'Dodges LIGHT & HEAVY',
    classes: 'border-fuchsia-400 bg-fuchsia-500/20 text-fuchsia-100 active:bg-fuchsia-500/40',
    glow: 'shadow-[0_0_24px_rgba(232,121,249,0.35)]'
  }
];

export const BladeClashControllerView: React.FC<
  ControllerGameViewProps<BladePublicView, BladePrivateView, BladeAction>
> = ({
  publicState,
  privateState,
  players,
  winners,
  isVip,
  dispatch,
  onReturnToLobby
}) => {
  if (!publicState || !privateState) return null;

  const podiumWinners =
    winners && winners.length > 0
      ? winners
      : publicState.phase === 'FINISHED'
      ? publicState.winners
      : null;
  if (publicState.phase === 'FINISHED' && podiumWinners && podiumWinners.length > 0) {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <ResultPodium
          winners={podiumWinners}
          players={players}
          summary={publicState.lastEventText}
          onReturnToLobby={isVip ? onReturnToLobby : undefined}
        />
      </div>
    );
  }

  const activeIds = publicState.activeIds;

  // ---- Spectating / waiting on deck ----
  if (!privateState.isActive || !activeIds) {
    const aId = activeIds?.[0];
    const bId = activeIds?.[1];
    const aPlayer = players.find((p) => p.id === aId);
    const bPlayer = players.find((p) => p.id === bId);
    const aFighter = aId ? publicState.fighters[aId] : undefined;
    const bFighter = bId ? publicState.fighters[bId] : undefined;
    const pos = privateState.queuePosition;

    return (
      <div className="flex h-full flex-col justify-between gap-4 p-4">
        <div className="rounded-3xl border-2 border-fuchsia-400/60 bg-gradient-to-b from-fuchsia-500/25 to-slate-950/90 p-5 text-center shadow-[0_0_36px_rgba(168,85,247,0.35)]">
          <div className="inline-flex items-center gap-2 rounded-full bg-fuchsia-400 px-3 py-1 font-mono text-[11px] font-black uppercase tracking-widest text-slate-950">
            <Crown className="h-3.5 w-3.5" />
            {pos === 0 ? 'ON DECK — UP NEXT' : pos !== null ? `QUEUE #${pos + 1}` : 'STANDING BY'}
          </div>
          <div className="mt-3 font-display text-2xl font-black text-white">Watching the ring</div>
          <p className="mt-1 text-sm text-fuchsia-100/80">
            {pos === 0
              ? 'Stay sharp — you step in the moment this duel ends!'
              : 'Winner stays on. Get ready to challenge the champ!'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 font-mono text-xs font-bold text-slate-200">
            <span>
              {aPlayer?.avatar} {aPlayer?.name ?? 'Fighter'}
            </span>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-white">
              {aFighter?.hp ?? 0} HP
            </span>
            <span className="text-fuchsia-300">VS</span>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-white">
              {bFighter?.hp ?? 0} HP
            </span>
            <span>
              {bPlayer?.name ?? 'Fighter'} {bPlayer?.avatar}
            </span>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-800 bg-slate-950/90 p-4">
          <div className="mb-2 text-center font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Matchup Cheatsheet
          </div>
          <div className="grid grid-cols-2 gap-2">
            {BUTTONS.map((b) => {
              const info = STANCE_INFO[b.stance];
              return (
                <div key={b.stance} className={`rounded-2xl border px-3 py-2 ${b.classes}`}>
                  <div className="font-display text-sm font-black uppercase">{info.label}</div>
                  <div className="font-mono text-[10px] font-bold uppercase opacity-80">
                    {b.hint}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="truncate text-center text-xs text-slate-400">
          {publicState.lastEventText}
        </div>
      </div>
    );
  }

  // ---- Active duelist ----
  const my = privateState.me;
  const hp = my?.hp ?? 0;
  const hpPct = Math.max(0, Math.min(100, (hp / Math.max(1, publicState.settings.startHp)) * 100));
  const stamina = my?.stamina ?? 0;
  const staminaPct = Math.max(0, Math.min(100, stamina));
  const lockedStance = privateState.lockedStance;
  const requestedStance = privateState.requestedStance;
  const locked = lockedStance !== null;
  const canAct = privateState.isMyTurn && !locked && publicState.phase === 'DUEL';
  const winded = stamina < STANCE_INFO.light.cost;
  const opponentId = privateState.opponentId;
  const opponent = opponentId ? publicState.fighters[opponentId] : undefined;
  const opponentPlayer = opponentId ? players.find((p) => p.id === opponentId) : undefined;

  const pick = (stance: BladeStance) => {
    if (!canAct) return;
    if (stance === 'light' && stamina < STANCE_INFO.light.cost) return;
    if (stance === 'heavy' && stamina < STANCE_INFO.heavy.cost) return;
    triggerHaptic('tap');
    dispatch({ type: 'LOCK_STANCE', stance });
  };

  return (
    <div className="flex h-full flex-col justify-between gap-3 p-4">
      {/* Vitals bar */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-purple-500/40 bg-slate-900/90 px-4 py-3 font-mono text-xs">
        <span className="inline-flex items-center gap-1 font-black text-white">
          <Heart className="h-4 w-4 text-rose-400" /> {hp}/{publicState.settings.startHp} HP
        </span>
        <span className="inline-flex items-center gap-1 font-bold text-amber-300">
          <Zap className="h-4 w-4" /> {Math.round(stamina)}/100 STAM
        </span>
        <span className="inline-flex items-center gap-1 font-bold text-fuchsia-300">
          <Crown className="h-4 w-4" /> {my?.koCount ?? 0}/{privateState.kosToWin} KO
        </span>
      </div>

      {/* HP + stamina gauges */}
      <div className="space-y-2">
        <div className="h-3 overflow-hidden rounded-full bg-slate-800 ring-1 ring-white/10">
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
          />
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-800 ring-1 ring-white/10">
          <motion.div
            animate={{ width: `${staminaPct}%` }}
            transition={{ type: 'spring', stiffness: 180, damping: 22 }}
            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-200"
          />
        </div>
      </div>

      {/* Duel status banner */}
      <div
        className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 font-mono text-[11px] font-bold ${
          locked
            ? 'border-fuchsia-400/60 bg-fuchsia-500/15 text-fuchsia-100'
            : winded
            ? 'border-rose-400/60 bg-rose-500/15 text-rose-100'
            : 'border-slate-800 bg-slate-950/80 text-slate-300'
        }`}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
          {locked ? (
            <Lock className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Swords className="h-3.5 w-3.5 shrink-0 text-fuchsia-300" />
          )}
          <span className="truncate">
            {locked && lockedStance
              ? privateState.isExhausted && requestedStance
                ? `WINDED! ${STANCE_INFO[requestedStance].label} → PARRY guard`
                : `LOCKED IN: ${STANCE_INFO[lockedStance].label} — waiting for rival…`
              : winded
              ? 'WINDED — recover with PARRY or DASH!'
              : 'Pick your stance — hidden until both lock!'}
          </span>
        </span>
        <span className="shrink-0 text-right text-[10px] uppercase tracking-wider text-slate-400">
          vs {opponentPlayer?.avatar} {opponentPlayer?.name ?? 'Rival'} ·{' '}
          {opponent?.locked ? 'LOCKED' : '…'}
        </span>
      </div>

      {/* 2×2 giant arcade buttons */}
      <div className="grid flex-1 grid-cols-2 grid-rows-2 gap-2.5">
        {BUTTONS.map((b) => {
          const info = STANCE_INFO[b.stance];
          const isLockedPick = locked && lockedStance === b.stance;
          const unaffordable =
            (b.stance === 'light' || b.stance === 'heavy') && stamina < info.cost;
          const disabled = !canAct || unaffordable;
          return (
            <motion.button
              key={b.stance}
              type="button"
              whileTap={disabled ? undefined : { scale: 0.95 }}
              disabled={disabled}
              onClick={() => pick(b.stance)}
              className={`tactile-btn relative flex flex-col items-center justify-center gap-1 rounded-3xl border-2 px-2 py-3 text-center transition ${b.classes} ${
                b.glow
              } ${isLockedPick ? 'brightness-125 ring-4 ring-fuchsia-300/80' : ''} ${
                disabled ? 'opacity-35 saturate-50' : ''
              }`}
            >
              <span className="flex items-center gap-1.5 font-display text-lg font-black uppercase tracking-wide">
                {b.icon}
                {info.label}
              </span>
              <span className="font-mono text-[10px] font-bold uppercase tracking-wide opacity-90">
                {b.detail}
              </span>
              <span className="font-mono text-[10px] font-bold uppercase opacity-75">
                {unaffordable ? 'LOW STAMINA' : b.hint}
              </span>
              {isLockedPick && (
                <span className="absolute right-2 top-2 rounded-full bg-fuchsia-300 px-1.5 py-0.5 font-mono text-[9px] font-black text-slate-950">
                  LOCKED
                </span>
              )}
            </motion.button>
          );
        })}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2">
        <span
          className={`shrink-0 rounded-full border px-2.5 py-1 font-mono text-[10px] font-black uppercase ${
            (my?.combo ?? 0) > 0
              ? 'border-fuchsia-400/70 bg-fuchsia-500/20 text-fuchsia-200'
              : 'border-slate-800 bg-slate-900 text-slate-400'
          }`}
        >
          Combo ×{my?.combo ?? 0}
        </span>
        <div className="min-w-0 flex-1 truncate text-right text-xs text-slate-400">
          {publicState.lastEventText}
        </div>
      </div>
    </div>
  );
};

export default BladeClashControllerView;
