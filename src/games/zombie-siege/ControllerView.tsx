import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Crosshair,
  Flame,
  Package,
  RefreshCw,
  Shield,
  Sparkles,
  Target,
  Timer,
  Wrench,
  Zap
} from 'lucide-react';
import {
  DRAFT_TIMER_MS,
  LANE_LABELS,
  PERK_INFO,
  WEAPONS,
  ZOMBIE_INFO,
  type AimMode,
  type SiegeAction,
  type SiegePrivateView,
  type SiegePublicView
} from '../../../shared/games/zombie-siege/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

export const ZombieSiegeControllerView: React.FC<
  ControllerGameViewProps<SiegePublicView, SiegePrivateView, SiegeAction>
> = ({
  publicState,
  privateState,
  me,
  players,
  winners,
  isVip,
  alarmAt,
  dispatch,
  onReturnToLobby
}) => {
  const [selectedZombieId, setSelectedZombieId] = useState<string | null>(null);
  const [selectedLane, setSelectedLane] = useState<number | null>(null);
  const [aim, setAim] = useState<AimMode>('head');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!alarmAt) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [alarmAt]);

  if (!publicState || !privateState) return null;

  const podiumWinners =
    winners && winners.length > 0
      ? winners
      : publicState.phase === 'FINISHED'
      ? publicState.winners ?? []
      : null;

  if (publicState.phase === 'FINISHED' && podiumWinners) {
    return (
      <div className="safe-immersive flex h-full w-full overflow-hidden">
        <div className="flex h-full w-full items-center justify-center overflow-y-auto p-4 pt-12">
          <ResultPodium
            winners={podiumWinners}
            players={players}
            summary={publicState.lastEventText}
            onReturnToLobby={isVip ? onReturnToLobby : undefined}
          />
        </div>
      </div>
    );
  }

  const meState = privateState.me;
  const secondsLeft = alarmAt ? Math.max(0, Math.ceil((alarmAt - now) / 1000)) : null;
  const barPct = Math.max(
    0,
    Math.min(100, (publicState.barricade / Math.max(1, publicState.maxBarricade)) * 100)
  );
  const barColor = barPct > 60 ? '#84cc16' : barPct > 30 ? '#f59e0b' : '#ef4444';

  // ---- DRAFT: dramatic 3-card roguelite perk selector ----
  if (publicState.phase === 'DRAFT') {
    const pickedPerk = publicState.draftPicks[me.id] ?? null;
    const options = privateState.myDraftOptions;
    const draftSeconds =
      secondsLeft ?? Math.ceil(DRAFT_TIMER_MS / 1000);

    return (
      <div className="safe-immersive flex h-full w-full overflow-hidden text-stone-100">
        <div className="flex h-full w-full flex-col gap-2.5 overflow-y-auto p-3 landscape:gap-2 landscape:overflow-hidden landscape:p-2.5">
          <div className="shrink-0 rounded-2xl border-2 border-fuchsia-400/60 bg-gradient-to-b from-fuchsia-500/20 to-stone-950/95 p-3 pr-12 text-center shadow-[0_0_30px_rgba(217,70,239,0.25)] landscape:flex landscape:items-center landscape:justify-between landscape:px-3 landscape:py-1.5 landscape:pr-12 landscape:text-left">
            <div className="font-mono text-[10px] font-black uppercase tracking-[0.3em] text-fuchsia-300">
              Wave {publicState.wave} Cleared
            </div>
            <div className="mt-0.5 flex items-center justify-center gap-2 font-display text-2xl font-black uppercase text-white landscape:mt-0 landscape:text-lg">
              <Sparkles className="h-5 w-5 text-fuchsia-300 landscape:h-4 landscape:w-4" />
              Perk Draft
              <span className="rounded-full border border-fuchsia-400/50 bg-black/40 px-2 py-0.5 font-mono text-xs font-black text-fuchsia-200">
                {draftSeconds}s
              </span>
            </div>
          </div>

          {pickedPerk ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 landscape:min-h-0 landscape:flex-row landscape:items-stretch landscape:gap-3">
              <motion.div
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="flex w-full max-w-sm flex-col items-center justify-center rounded-3xl border-2 p-5 text-center landscape:max-w-xs landscape:p-3.5"
                style={{
                  borderColor: PERK_INFO[pickedPerk].accent,
                  backgroundColor: `${PERK_INFO[pickedPerk].accent}18`,
                  boxShadow: `0 0 30px ${PERK_INFO[pickedPerk].accent}44`
                }}
              >
                <div className="text-5xl landscape:text-4xl">{PERK_INFO[pickedPerk].glyph}</div>
                <div className="mt-2 font-display text-2xl font-black uppercase text-white landscape:mt-1.5 landscape:text-xl">
                  {PERK_INFO[pickedPerk].label}
                </div>
                <div className="mt-1 text-sm text-stone-300 landscape:text-xs">
                  {PERK_INFO[pickedPerk].description}
                </div>
                <div className="mt-3 font-mono text-[10px] font-black uppercase tracking-widest text-lime-300 landscape:mt-2">
                  Perk locked — waiting on squad
                </div>
              </motion.div>
              <div className="w-full max-w-sm space-y-1.5 overflow-y-auto landscape:flex landscape:max-w-none landscape:flex-1 landscape:flex-col landscape:justify-center">
                {publicState.playerOrder.map((id) => {
                  const pl = players.find((p) => p.id === id);
                  const pick = publicState.draftPicks[id];
                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-stone-950/80 px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                    >
                      <span className="truncate text-stone-300">
                        {pl?.avatar ?? '🧟'} {pl?.name ?? id}
                      </span>
                      <span className={pick ? 'text-lime-300' : 'animate-pulse text-amber-300'}>
                        {pick ? `${PERK_INFO[pick].glyph} ${PERK_INFO[pick].label}` : 'DRAFTING…'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col gap-2.5 landscape:min-h-0 landscape:gap-2">
              <div className="shrink-0 text-center font-mono text-[10px] font-black uppercase tracking-[0.22em] text-stone-400">
                Tap one of 3 random perks to lock it in
              </div>
              <div className="grid flex-1 grid-cols-1 gap-2.5 landscape:min-h-0 landscape:grid-cols-3 landscape:gap-2.5">
                {options.map((perk, idx) => {
                  const info = PERK_INFO[perk];
                  return (
                    <motion.button
                      key={perk}
                      type="button"
                      initial={{ opacity: 0, y: 24, rotate: idx === 0 ? -2 : idx === 2 ? 2 : 0 }}
                      animate={{ opacity: 1, y: 0, rotate: 0 }}
                      transition={{ delay: idx * 0.08, type: 'spring', stiffness: 280, damping: 20 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => dispatch({ type: 'PICK_PERK', perkId: perk })}
                      className="relative flex items-center gap-3 rounded-2xl border-2 p-4 text-left active:brightness-125 landscape:min-h-0 landscape:flex-col landscape:justify-center landscape:gap-2 landscape:p-3 landscape:text-center"
                      style={{
                        borderColor: `${info.accent}cc`,
                        backgroundColor: `${info.accent}16`,
                        boxShadow: `0 0 24px ${info.accent}33`
                      }}
                    >
                      <span
                        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border text-3xl landscape:h-12 landscape:w-12 landscape:text-2xl"
                        style={{ borderColor: info.accent, backgroundColor: `${info.accent}22` }}
                      >
                        {info.glyph}
                      </span>
                      <span className="min-w-0 flex-1 landscape:flex-none">
                        <span className="block font-display text-lg font-black uppercase leading-tight text-white landscape:text-base">
                          {info.label}
                        </span>
                        <span className="mt-0.5 block text-xs leading-snug text-stone-300 landscape:text-[11px]">
                          {info.description}
                        </span>
                      </span>
                      <span
                        className="shrink-0 rounded-lg px-2 py-1 font-mono text-[9px] font-black uppercase text-stone-950 landscape:px-3"
                        style={{ backgroundColor: info.accent }}
                      >
                        PICK
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---- WAVE ----
  const zombies = publicState.zombies;
  const selectedZombie = zombies.find((z) => z.id === selectedZombieId) ?? null;
  const targetLane = selectedZombie ? selectedZombie.lane : selectedLane ?? privateState.myLane;
  const laneZombies = zombies
    .filter((z) => z.lane === targetLane)
    .sort((a, b) => a.dist - b.dist);
  const targetZombie = selectedZombie ?? laneZombies[0] ?? null;
  const canFire = Boolean(meState && meState.ammo > 0 && targetZombie);
  const sortedZombies = [...zombies].sort((a, b) => {
    if (a.lane !== b.lane) return a.lane - b.lane;
    return a.dist - b.dist;
  });

  const mePlayer = players.find((p) => p.id === me.id);
  const meColor = mePlayer?.color ?? '#84cc16';
  const gun = meState ? WEAPONS[meState.weapon] : privateState.weaponInfo;
  const paidRepair = Boolean(meState && meState.points >= 25);
  const repairBase = paidRepair ? 18 : 12;
  const repairHeal = meState?.perks.includes('welder')
    ? Math.round(repairBase * 1.5)
    : repairBase;
  const barricadeFull = publicState.barricade >= publicState.maxBarricade;

  const aimMultiplier = aim === 'head' ? '1.45×' : '0.9×';

  const handleFire = () => {
    if (!meState || meState.ammo <= 0) return;
    if (selectedZombie) {
      dispatch({ type: 'SHOOT', zombieId: selectedZombie.id, aim });
      return;
    }
    if (laneZombies.length > 0) {
      dispatch({ type: 'SHOOT', lane: targetLane, aim });
    }
  };

  return (
    <div className="safe-immersive flex h-full w-full overflow-hidden text-stone-100">
      <div className="flex h-full w-full flex-col gap-2.5 overflow-y-auto p-3 landscape:flex-row landscape:gap-2.5 landscape:overflow-hidden landscape:p-2.5">
        {/* Left column in landscape: HUD + Zombie lane target area */}
        <div className="flex flex-col gap-2.5 landscape:min-h-0 landscape:flex-1 landscape:gap-2 landscape:overflow-hidden">
          {/* HUD */}
          <div
            className="shrink-0 rounded-2xl border-2 bg-gradient-to-b from-stone-900/95 to-stone-950/95 p-3 landscape:p-2"
            style={{ borderColor: `${meColor}88`, boxShadow: `0 0 22px ${meColor}22` }}
          >
            <div className="flex items-center justify-between gap-2 pr-12 landscape:pr-0">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-xl landscape:h-8 landscape:w-8 landscape:text-lg"
                  style={{ borderColor: meColor, backgroundColor: `${meColor}22` }}
                >
                  {mePlayer?.avatar ?? '🧟'}
                </span>
                <div className="min-w-0">
                  <div className="truncate font-display text-sm font-black uppercase text-white landscape:text-xs">
                    {mePlayer?.name ?? me.name ?? 'Survivor'}
                  </div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-lime-300 landscape:text-[9px]">
                    {gun.glyph} {gun.label} • Lv.{meState?.gunLevel ?? 0}/4
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono text-xl font-black leading-none text-lime-300 landscape:text-lg">
                  {meState?.points ?? 0}
                </div>
                <div className="font-mono text-[9px] font-black uppercase tracking-wider text-stone-500">
                  POINTS
                </div>
              </div>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-2 landscape:mt-1.5 landscape:gap-1.5">
              <div
                className={`rounded-xl border px-2 py-1.5 text-center font-mono landscape:py-1 ${
                  (meState?.ammo ?? 0) <= 0
                    ? 'border-rose-500/70 bg-rose-500/15 text-rose-200'
                    : 'border-white/10 bg-black/35 text-stone-100'
                }`}
              >
                <div className="text-[9px] font-black uppercase tracking-wider text-stone-400">Ammo</div>
                <div className="text-lg font-black leading-none landscape:text-base">
                  {meState?.ammo ?? 0}
                  <span className="text-xs text-stone-400"> / {privateState.effectiveMag}</span>
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/35 px-2 py-1.5 text-center font-mono landscape:py-1">
                <div className="text-[9px] font-black uppercase tracking-wider text-stone-400">
                  Wave
                </div>
                <div className="text-lg font-black leading-none text-white landscape:text-base">
                  {publicState.wave}
                </div>
              </div>
              <div
                className="rounded-xl border px-2 py-1.5 text-center font-mono landscape:py-1"
                style={{ borderColor: `${barColor}66`, backgroundColor: `${barColor}14` }}
              >
                <div className="text-[9px] font-black uppercase tracking-wider text-stone-400">
                  Wall
                </div>
                <div
                  className="text-lg font-black leading-none landscape:text-base"
                  style={{ color: barColor }}
                >
                  {Math.ceil(publicState.barricade)}
                </div>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 font-mono text-[9px] font-bold uppercase landscape:mt-1.5">
              <span className="rounded-md border border-white/10 bg-black/30 px-2 py-0.5 text-stone-300">
                🏗 {publicState.layout.coverTheme} • ⛩ Altar{' '}
                {LANE_LABELS[publicState.layout.altarLane]} • 🎁 Box{' '}
                {LANE_LABELS[publicState.layout.boxLane]}
              </span>
              <span className="flex items-center gap-1 text-stone-400">
                {secondsLeft !== null && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-lime-400/30 bg-lime-500/10 px-1.5 py-0.5 text-lime-200">
                    <Timer className="h-3 w-3" /> {secondsLeft}s
                  </span>
                )}
                {meState?.perks.map((perk, idx) => (
                  <span key={`${perk}-${idx}`} title={PERK_INFO[perk].label}>
                    {PERK_INFO[perk].glyph}
                  </span>
                ))}
              </span>
            </div>
          </div>

          {/* Live target picker */}
          <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-white/10 bg-stone-950/75 p-2.5 landscape:p-2">
            <div className="mb-2 flex shrink-0 items-center justify-between landscape:mb-1.5">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-black uppercase tracking-[0.2em] text-lime-300">
                <Crosshair className="h-3.5 w-3.5" /> Target Picker
              </div>
              <span className="font-mono text-[9px] font-bold uppercase text-stone-500">
                {zombies.length} hostiles
              </span>
            </div>

            {/* Lane buttons */}
            <div className="grid shrink-0 grid-cols-3 gap-1.5">
              {([0, 1, 2] as const).map((lane) => {
                const count = zombies.filter((z) => z.lane === lane).length;
                const active = targetLane === lane && !selectedZombie;
                const isAltar = publicState.layout.altarLane === lane;
                const isBox = publicState.layout.boxLane === lane;
                return (
                  <button
                    key={lane}
                    type="button"
                    onClick={() => {
                      setSelectedLane(lane);
                      setSelectedZombieId(null);
                    }}
                    className={`relative rounded-xl border-2 px-2 py-1.5 text-center transition-all landscape:py-1 ${
                      active
                        ? 'border-lime-400 bg-lime-500/20 text-lime-100 shadow-[0_0_16px_rgba(132,204,22,0.3)]'
                        : count > 0
                        ? 'border-white/15 bg-black/40 text-stone-200 active:bg-white/10'
                        : 'border-white/5 bg-black/20 text-stone-600'
                    }`}
                  >
                    <div className="font-display text-xs font-black uppercase">
                      {LANE_LABELS[lane]}
                    </div>
                    <div className="font-mono text-[9px] font-bold uppercase">
                      {count} {count === 1 ? 'ZOMBIE' : 'ZOMBIES'}
                    </div>
                    {(isAltar || isBox) && (
                      <div className="mt-0.5 font-mono text-[8px] font-black uppercase tracking-wider">
                        {isAltar && <span className="text-lime-300">⛩ ALTAR</span>}
                        {isAltar && isBox && ' • '}
                        {isBox && <span className="text-amber-300">🎁 BOX</span>}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Zombie cards */}
            <div className="mt-2 flex max-h-44 min-h-0 flex-col gap-1.5 overflow-y-auto pr-0.5 landscape:max-h-none landscape:flex-1">
              {sortedZombies.length === 0 && (
                <div className="rounded-xl border border-dashed border-white/10 py-3 text-center font-mono text-[10px] font-bold uppercase tracking-wider text-stone-600">
                  No zombies visible
                </div>
              )}
              {sortedZombies.map((z) => {
                const info = ZOMBIE_INFO[z.kind];
                const hpPct = Math.max(0, Math.min(100, (z.hp / Math.max(1, z.maxHp)) * 100));
                const isSelected = selectedZombie?.id === z.id;
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => {
                      setSelectedZombieId(z.id);
                      setSelectedLane(z.lane);
                    }}
                    className={`flex w-full items-center gap-2 rounded-xl border-2 px-2.5 py-1.5 text-left transition-all ${
                      isSelected
                        ? 'border-lime-400 bg-lime-500/15 shadow-[0_0_16px_rgba(132,204,22,0.28)]'
                        : 'border-white/10 bg-black/35 active:bg-white/10'
                    }`}
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-xl"
                      style={{
                        borderColor: `${info.color}aa`,
                        backgroundColor: `${info.color}1f`,
                        filter: z.crippled ? 'grayscale(0.5)' : undefined
                      }}
                    >
                      {info.emoji}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-1 font-mono text-[10px] font-black uppercase">
                        <span style={{ color: info.color }}>
                          {info.label}
                          <span className="ml-1.5 text-stone-500">
                            {LANE_LABELS[z.lane]} • D{Math.round(z.dist)}
                          </span>
                        </span>
                        <span className="text-stone-300">{Math.ceil(z.hp)} HP</span>
                      </span>
                      <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <span
                          className="block h-full rounded-full"
                          style={{ width: `${hpPct}%`, backgroundColor: info.color }}
                        />
                      </span>
                      <span className="mt-1 flex items-center gap-1">
                        <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase text-stone-300">
                          {info.tag}
                        </span>
                        {z.kind === 'juggernaut' && (
                          <span className="rounded bg-red-500/80 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase text-stone-950">
                            MINI-BOSS
                          </span>
                        )}
                        {z.crippled && (
                          <span className="rounded bg-amber-400/80 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase text-stone-950">
                            CRAWLING
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right column in landscape: compact thumb controls */}
        <div className="flex shrink-0 flex-col gap-2 landscape:w-[40%] landscape:max-w-[280px] landscape:min-w-[220px] landscape:justify-between landscape:overflow-y-auto landscape:pt-9">
          {/* Aim toggle */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAim('head')}
              className={`flex flex-col items-center rounded-xl border-2 px-2 py-2 transition-all landscape:py-1.5 ${
                aim === 'head'
                  ? 'border-rose-400 bg-rose-500/20 text-rose-100 shadow-[0_0_18px_rgba(244,63,94,0.25)]'
                  : 'border-white/10 bg-black/35 text-stone-400'
              }`}
            >
              <span className="flex items-center gap-1.5 font-display text-sm font-black uppercase landscape:text-xs">
                <Target className="h-4 w-4 landscape:h-3.5 landscape:w-3.5" /> HEAD
              </span>
              <span className="font-mono text-[10px] font-bold text-rose-200 landscape:text-[9px]">
                1.45× DAMAGE
              </span>
            </button>
            <button
              type="button"
              onClick={() => setAim('legs')}
              className={`flex flex-col items-center rounded-xl border-2 px-2 py-2 transition-all landscape:py-1.5 ${
                aim === 'legs'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.25)]'
                  : 'border-white/10 bg-black/35 text-stone-400'
              }`}
            >
              <span className="flex items-center gap-1.5 font-display text-sm font-black uppercase landscape:text-xs">
                <Flame className="h-4 w-4 landscape:h-3.5 landscape:w-3.5" /> LEGS
              </span>
              <span className="font-mono text-[10px] font-bold text-amber-200 landscape:text-[9px]">
                0.9× • CRIPPLE
              </span>
            </button>
          </div>

          {/* Giant FIRE button */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            disabled={!canFire}
            onClick={handleFire}
            className={`relative flex h-20 w-full flex-col items-center justify-center rounded-2xl border-4 font-display font-black uppercase tracking-wider transition-all landscape:min-h-[84px] landscape:flex-1 ${
              canFire
                ? 'border-lime-300 bg-gradient-to-b from-lime-400 to-lime-600 text-stone-950 shadow-[0_0_32px_rgba(132,204,22,0.45)] active:brightness-110'
                : 'border-stone-700 bg-stone-900/80 text-stone-600'
            }`}
          >
            <span className="flex items-center gap-2 text-3xl landscape:text-2xl">
              <Zap className="h-7 w-7 landscape:h-6 landscape:w-6" /> FIRE
            </span>
            <span className="mt-0.5 font-mono text-[10px] font-black tracking-[0.18em] landscape:text-[9px]">
              {!meState || meState.ammo <= 0
                ? 'RELOAD NEEDED'
                : !targetZombie
                ? 'NO TARGET IN LANE'
                : `${aim.toUpperCase()} ${aimMultiplier} • ${LANE_LABELS[targetLane]}${
                    selectedZombie ? ' • LOCKED' : ''
                  }`}
            </span>
          </motion.button>

          {/* Spend / support buttons */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => dispatch({ type: 'RELOAD' })}
              disabled={!meState || meState.ammo >= privateState.effectiveMag}
              className={`flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 font-display text-sm font-black uppercase transition-all landscape:px-2 landscape:py-2 landscape:text-xs ${
                meState && meState.ammo < privateState.effectiveMag
                  ? 'border-sky-400/70 bg-sky-500/15 text-sky-100 active:bg-sky-500/30'
                  : 'border-white/10 bg-black/25 text-stone-600'
              }`}
            >
              <RefreshCw className="h-4 w-4 landscape:h-3.5 landscape:w-3.5" /> RELOAD
            </button>
            <button
              type="button"
              onClick={() => dispatch({ type: 'REPAIR_BARRICADE' })}
              disabled={barricadeFull}
              className={`flex flex-col items-center justify-center rounded-xl border-2 px-2 py-2 font-display text-sm font-black uppercase transition-all landscape:py-1.5 landscape:text-xs ${
                !barricadeFull
                  ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-100 active:bg-emerald-500/30'
                  : 'border-white/10 bg-black/25 text-stone-600'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Wrench className="h-4 w-4 landscape:h-3.5 landscape:w-3.5" /> REPAIR
              </span>
              <span className="font-mono text-[9px] font-bold landscape:text-[8px]">
                {paidRepair ? `-25 PTS` : 'FREE'} • +{repairHeal} WALL
              </span>
            </button>
            <button
              type="button"
              onClick={() => dispatch({ type: 'ASCEND_GUN' })}
              disabled={!meState || privateState.ascendMaxed || !privateState.canAffordAscend}
              className={`flex flex-col items-center justify-center rounded-xl border-2 px-2 py-2.5 font-display text-sm font-black uppercase transition-all landscape:py-1.5 landscape:text-xs ${
                meState && !privateState.ascendMaxed && privateState.canAffordAscend
                  ? 'border-lime-400/80 bg-lime-500/15 text-lime-100 shadow-[0_0_14px_rgba(132,204,22,0.2)] active:bg-lime-500/30'
                  : 'border-white/10 bg-black/25 text-stone-600'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 landscape:h-3.5 landscape:w-3.5" /> ASCEND
              </span>
              <span className="font-mono text-[9px] font-bold landscape:text-[8px]">
                {privateState.ascendMaxed
                  ? 'MAX Lv.4'
                  : `${privateState.ascendCost ?? 120} PTS • +35% DMG`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => dispatch({ type: 'MYSTERY_BOX' })}
              disabled={!privateState.canAffordBox}
              className={`flex flex-col items-center justify-center rounded-xl border-2 px-2 py-2.5 font-display text-sm font-black uppercase transition-all landscape:py-1.5 landscape:text-xs ${
                privateState.canAffordBox
                  ? 'border-amber-400/80 bg-amber-500/15 text-amber-100 shadow-[0_0_14px_rgba(245,158,11,0.2)] active:bg-amber-500/30'
                  : 'border-white/10 bg-black/25 text-stone-600'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Package className="h-4 w-4 landscape:h-3.5 landscape:w-3.5" /> BOX
              </span>
              <span className="font-mono text-[9px] font-bold landscape:text-[8px]">
                100 PTS • RANDOM GUN
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
