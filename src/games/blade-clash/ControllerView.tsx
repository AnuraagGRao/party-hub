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
    icon: <Zap className="h-6 w-6 landscape:h-7 landscape:w-7" />,
    detail: '18 DMG · -15 STAM',
    hint: 'Beats HEAVY',
    classes:
      'border-sky-400/70 bg-gradient-to-b from-sky-400/25 via-sky-500/15 to-slate-950/60 text-sky-50 active:from-sky-400/45 active:to-sky-600/35',
    glow: 'shadow-[0_0_24px_rgba(56,189,248,0.28),inset_0_1px_0_rgba(255,255,255,0.22)]'
  },
  {
    stance: 'heavy',
    icon: <Swords className="h-6 w-6 landscape:h-7 landscape:w-7" />,
    detail: '34 DMG · -30 STAM',
    hint: 'Breaks PARRY',
    classes:
      'border-orange-400/70 bg-gradient-to-b from-orange-400/25 via-orange-500/15 to-slate-950/60 text-orange-50 active:from-orange-400/45 active:to-orange-600/35',
    glow: 'shadow-[0_0_24px_rgba(251,146,60,0.28),inset_0_1px_0_rgba(255,255,255,0.22)]'
  },
  {
    stance: 'parry',
    icon: <Shield className="h-6 w-6 landscape:h-7 landscape:w-7" />,
    detail: '22 COUNTER · +10 STAM',
    hint: 'Counters LIGHT',
    classes:
      'border-emerald-400/70 bg-gradient-to-b from-emerald-400/25 via-emerald-500/15 to-slate-950/60 text-emerald-50 active:from-emerald-400/45 active:to-emerald-600/35',
    glow: 'shadow-[0_0_24px_rgba(52,211,153,0.28),inset_0_1px_0_rgba(255,255,255,0.22)]'
  },
  {
    stance: 'dash',
    icon: <Wind className="h-6 w-6 landscape:h-7 landscape:w-7" />,
    detail: 'EVADE · +30 STAM',
    hint: 'Dodges LIGHT & HEAVY',
    classes:
      'border-fuchsia-400/70 bg-gradient-to-b from-fuchsia-400/25 via-fuchsia-500/15 to-slate-950/60 text-fuchsia-50 active:from-fuchsia-400/45 active:to-fuchsia-600/35',
    glow: 'shadow-[0_0_24px_rgba(232,121,249,0.28),inset_0_1px_0_rgba(255,255,255,0.22)]'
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
      <div className="flex h-full w-full safe-immersive items-center justify-center overflow-y-auto p-3 pr-12 sm:p-4 sm:pr-12">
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
      <div className="flex h-full w-full safe-immersive flex-col justify-between gap-2.5 overflow-y-auto bg-[radial-gradient(ellipse_at_top,rgba(168,85,247,0.16),transparent_60%),#070910] p-3 sm:p-4">
        <div className="pr-12">
          <div className="rounded-3xl border-2 border-fuchsia-400/60 bg-gradient-to-b from-fuchsia-500/25 to-slate-950/90 p-4 text-center shadow-[0_0_36px_rgba(168,85,247,0.35)] backdrop-blur-md landscape:p-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-fuchsia-400 px-3 py-1 font-mono text-[11px] font-black uppercase tracking-widest text-slate-950">
              <Crown className="h-3.5 w-3.5" />
              {pos === 0 ? 'ON DECK — UP NEXT' : pos !== null ? `QUEUE #${pos + 1}` : 'STANDING BY'}
            </div>
            <div className="mt-2 font-display text-2xl font-black text-white landscape:mt-1.5 landscape:text-xl">
              Watching the ring
            </div>
            <p className="mt-1 text-sm text-fuchsia-100/80 landscape:text-xs">
              {pos === 0
                ? 'Stay sharp — you step in the moment this duel ends!'
                : 'Winner stays on. Get ready to challenge the champ!'}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 font-mono text-xs font-bold text-slate-200 landscape:mt-2">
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
        </div>

        <div className="rounded-3xl border border-white/10 bg-slate-950/75 p-3 backdrop-blur-md">
          <div className="mb-2 text-center font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Matchup Cheatsheet
          </div>
          <div className="grid grid-cols-2 gap-2 landscape:grid-cols-4">
            {BUTTONS.map((b) => {
              const info = STANCE_INFO[b.stance];
              return (
                <div key={b.stance} className={`rounded-2xl border px-3 py-2 backdrop-blur-sm ${b.classes}`}>
                  <div className="font-display text-sm font-black uppercase">{info.label}</div>
                  <div className="font-mono text-[10px] font-bold uppercase opacity-80">
                    {b.hint}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="shrink-0 truncate text-center text-xs text-slate-400">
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
    <div className="relative flex h-full w-full safe-immersive flex-col justify-between gap-2.5 overflow-hidden bg-[radial-gradient(ellipse_at_top,rgba(168,85,247,0.16),transparent_58%),radial-gradient(ellipse_at_bottom,rgba(15,23,42,0.85),#070910)] p-3 sm:p-3.5 landscape:gap-2 landscape:p-2.5">
      {/* Compact fighter vitals / HP / stamina / stance header (clears top-right menu pill) */}
      <div className="shrink-0 space-y-2 pr-12">
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-purple-500/35 bg-slate-900/75 px-3 py-2 font-mono text-[11px] backdrop-blur-md sm:text-xs">
          <span className="inline-flex items-center gap-1 font-black text-white">
            <Heart className="h-3.5 w-3.5 shrink-0 text-rose-400" /> {hp}/{publicState.settings.startHp}
            <span className="hidden text-slate-400 sm:inline">HP</span>
          </span>
          <span className="inline-flex items-center gap-1 font-bold text-amber-300">
            <Zap className="h-3.5 w-3.5 shrink-0" /> {Math.round(stamina)}/100
            <span className="hidden text-amber-200/70 sm:inline">STAM</span>
          </span>
          <span className="inline-flex items-center gap-1 font-bold text-fuchsia-300">
            <Crown className="h-3.5 w-3.5 shrink-0" /> {my?.koCount ?? 0}/{privateState.kosToWin} KO
          </span>
        </div>

        {/* HP + stamina gauges */}
        <div className="space-y-1.5">
          <div className="h-2.5 overflow-hidden rounded-full bg-slate-800/90 ring-1 ring-white/10">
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
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-800/90 ring-1 ring-white/10">
            <motion.div
              animate={{ width: `${staminaPct}%` }}
              transition={{ type: 'spring', stiffness: 180, damping: 22 }}
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-200"
            />
          </div>
        </div>

        {/* Duel status banner */}
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-1.5 font-mono text-[11px] font-bold backdrop-blur-md ${
            locked
              ? 'border-fuchsia-400/60 bg-fuchsia-500/15 text-fuchsia-100'
              : winded
              ? 'border-rose-400/60 bg-rose-500/15 text-rose-100'
              : 'border-white/10 bg-slate-950/65 text-slate-300'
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
                  : `LOCKED: ${STANCE_INFO[lockedStance].label} — waiting…`
                : winded
                ? 'WINDED — PARRY or DASH!'
                : 'Pick stance — hidden until both lock!'}
            </span>
          </span>
          <span className="shrink-0 text-right text-[10px] uppercase tracking-wider text-slate-400">
            vs {opponentPlayer?.avatar} {opponentPlayer?.name ?? 'Rival'} ·{' '}
            {opponent?.locked ? 'LOCKED' : '…'}
          </span>
        </div>
      </div>

      {/* Lower deck: 2×2 in portrait, 4-across in landscape */}
      <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-2.5 landscape:grid-cols-4 landscape:grid-rows-1 landscape:gap-2.5">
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
              whileTap={disabled ? undefined : { scale: 0.94 }}
              disabled={disabled}
              onClick={() => pick(b.stance)}
              className={`tactile-btn relative flex min-h-0 touch-manipulation select-none flex-col items-center justify-center gap-1.5 rounded-3xl border-2 px-2 py-3 text-center backdrop-blur-md transition ${b.classes} ${
                b.glow
              } ${isLockedPick ? 'brightness-125 ring-4 ring-fuchsia-300/80' : ''} ${
                disabled ? 'opacity-35 saturate-50' : ''
              }`}
            >
              <span className="flex flex-col items-center justify-center gap-1 font-display text-xl font-black uppercase tracking-wide sm:text-2xl landscape:gap-1.5">
                {b.icon}
                <span>{info.label}</span>
              </span>
              <span className="font-mono text-[10px] font-bold uppercase tracking-wide opacity-90 sm:text-[11px]">
                {b.detail}
              </span>
              <span className="font-mono text-[10px] font-bold uppercase opacity-75">
                {unaffordable ? 'LOW STAMINA' : b.hint}
              </span>
              {isLockedPick && (
                <span className="absolute right-2.5 top-2.5 rounded-full bg-fuchsia-300 px-2 py-0.5 font-mono text-[9px] font-black text-slate-950">
                  LOCKED
                </span>
              )}
            </motion.button>
          );
        })}
      </div>

      {/* Footer */}
      <div className="flex shrink-0 items-center justify-between gap-2">
        <span
          className={`shrink-0 rounded-full border px-2.5 py-1 font-mono text-[10px] font-black uppercase backdrop-blur-sm ${
            (my?.combo ?? 0) > 0
              ? 'border-fuchsia-400/70 bg-fuchsia-500/20 text-fuchsia-200'
              : 'border-white/10 bg-slate-900/70 text-slate-400'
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
