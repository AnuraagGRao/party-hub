import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Crosshair,
  Flame,
  Package,
  RefreshCw,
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
import { MUZZLE_COLOR, PERK_VISUAL } from './perkStyle.ts';

const CRITICAL_PCT = 40;
const RELOAD_MS = 560;
const LANE_WARN_DIST = 26;
const LANE_CARD_WALL_DIST = 12;

const CONTROLLER_CSS = `
@keyframes zs-siren { 0%, 100% { opacity: 0.45; } 50% { opacity: 1; } }
.zs-siren { animation: zs-siren 0.65s ease-in-out infinite; }
@keyframes zs-wall-critical {
  0%, 100% { box-shadow: 0 0 0 0 rgba(239,68,68,0), inset 0 0 18px rgba(239,68,68,0.1); }
  50% { box-shadow: 0 0 20px 2px rgba(239,68,68,0.5), inset 0 0 24px rgba(239,68,68,0.35); }
}
.zs-wall-critical { animation: zs-wall-critical 0.85s ease-in-out infinite; }
@keyframes zs-empty-alert {
  0%, 100% { box-shadow: 0 0 0 0 rgba(239,68,68,0); }
  50% { box-shadow: 0 0 26px 4px rgba(239,68,68,0.68); }
}
.zs-empty-alert { animation: zs-empty-alert 0.7s ease-in-out infinite; }
@keyframes zs-reload-alert {
  0%, 100% { box-shadow: 0 0 0 0 rgba(56,189,248,0); }
  50% { box-shadow: 0 0 22px 3px rgba(56,189,248,0.75); }
}
.zs-reload-alert { animation: zs-reload-alert 0.8s ease-in-out infinite; }
@keyframes zs-perk-shine {
  0% { transform: translateX(-140%) skewX(-18deg); }
  55%, 100% { transform: translateX(280%) skewX(-18deg); }
}
.zs-perk-shine { animation: zs-perk-shine 2.6s ease-in-out infinite; }
@keyframes zs-hazard-slide { from { background-position: 0 0; } to { background-position: 22.63px 0; } }
.zs-hazard {
  background-image: repeating-linear-gradient(-45deg, rgba(250,204,21,0.92) 0 8px, rgba(0,0,0,0.88) 8px 16px);
  background-size: 22.63px 100%;
  animation: zs-hazard-slide 1.1s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  .zs-siren, .zs-wall-critical, .zs-empty-alert, .zs-reload-alert, .zs-perk-shine, .zs-hazard { animation: none; }
}
`;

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

  // Transient juice
  const [confirmFx, setConfirmFx] = useState<{
    id: number;
    kind: 'hit' | 'kill';
    damage: number;
    aim: AimMode;
  } | null>(null);
  const [fireKick, setFireKick] = useState(0);
  const [reloading, setReloading] = useState<{ id: number } | null>(null);
  const [pointsPop, setPointsPop] = useState<{ id: number; delta: number } | null>(null);
  const [wallFlash, setWallFlash] = useState<{ id: number; hit: boolean } | null>(null);

  const mountedRef = useRef(false);
  const lastShotIdRef = useRef<number | null>(null);
  const prevKillsRef = useRef<number | null>(null);
  const prevPointsRef = useRef<number | null>(null);
  const prevBarRef = useRef<number | null>(null);
  const fxSeqRef = useRef(0);
  const timersRef = useRef<number[]>([]);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  }, []);

  useEffect(() => {
    return () => {
      for (const t of timersRef.current) window.clearTimeout(t);
      timersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!alarmAt) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [alarmAt]);

  // ---- Cockpit juice: shot recoil, hit/kill confirm, points pop, wall flash ----
  useEffect(() => {
    if (!publicState || !privateState) {
      mountedRef.current = false;
      return;
    }
    const shot = publicState.lastShot;
    const meNow = privateState.me;
    const bar = publicState.barricade;

    if (!mountedRef.current) {
      mountedRef.current = true;
      lastShotIdRef.current = shot?.id ?? null;
      prevKillsRef.current = meNow?.kills ?? null;
      prevPointsRef.current = meNow?.points ?? null;
      prevBarRef.current = bar;
      return;
    }

    let fxId = fxSeqRef.current;
    let killHandledByShot = false;

    if (shot && shot.id !== lastShotIdRef.current) {
      lastShotIdRef.current = shot.id;
      if (shot.playerId === me.id) {
        const id = ++fxId;
        setFireKick(id);
        setConfirmFx({ id, kind: shot.killed ? 'kill' : 'hit', damage: shot.damage, aim: shot.aim });
        killHandledByShot = shot.killed;
        schedule(() => {
          setConfirmFx((cur) => (cur && cur.id === id ? null : cur));
        }, shot.killed ? 950 : 480);
      }
    }

    if (meNow) {
      const kills = meNow.kills;
      const points = meNow.points;
      if (prevKillsRef.current !== null && kills > prevKillsRef.current && !killHandledByShot) {
        // Auto-turret kill (no lastShot) still earns the kill confirm.
        const id = ++fxId;
        setConfirmFx({ id, kind: 'kill', damage: 0, aim: 'head' });
        schedule(() => {
          setConfirmFx((cur) => (cur && cur.id === id ? null : cur));
        }, 950);
      }
      if (prevPointsRef.current !== null && points !== prevPointsRef.current) {
        const id = ++fxId;
        setPointsPop({ id, delta: points - prevPointsRef.current });
        schedule(() => {
          setPointsPop((cur) => (cur && cur.id === id ? null : cur));
        }, 900);
      }
      prevKillsRef.current = kills;
      prevPointsRef.current = points;
    }

    if (prevBarRef.current !== null && bar !== prevBarRef.current) {
      const id = ++fxId;
      setWallFlash({ id, hit: bar < prevBarRef.current });
      schedule(() => {
        setWallFlash((cur) => (cur && cur.id === id ? null : cur));
      }, 620);
    }
    prevBarRef.current = bar;
    fxSeqRef.current = fxId;
  }, [publicState, privateState, me.id, schedule]);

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
  const isCritical = barPct < CRITICAL_PCT;

  // ---- DRAFT: bold icon-first 3-card roguelite perk selector ----
  if (publicState.phase === 'DRAFT') {
    const pickedPerk = publicState.draftPicks[me.id] ?? null;
    const options = privateState.myDraftOptions;
    const draftSeconds = secondsLeft ?? Math.ceil(DRAFT_TIMER_MS / 1000);

    return (
      <div
        className="safe-immersive relative flex h-full w-full select-none overflow-hidden text-stone-100"
        onContextMenu={(e) => e.preventDefault()}
      >
        <style>{CONTROLLER_CSS}</style>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at 50% 0%, rgba(217,70,239,0.24), transparent 55%), radial-gradient(ellipse at 50% 100%, rgba(132,204,22,0.12), transparent 55%), #09090b'
          }}
        />
        <div className="relative z-10 flex h-full w-full flex-col gap-2.5 overflow-y-auto p-3 landscape:gap-2 landscape:overflow-hidden landscape:p-2.5">
          <div className="relative shrink-0 overflow-hidden rounded-2xl border-2 border-fuchsia-400/70 bg-[linear-gradient(180deg,rgba(217,70,239,0.28),rgba(12,10,9,0.96))] p-3 pr-12 text-center shadow-[0_0_34px_rgba(217,70,239,0.3)] landscape:flex landscape:items-center landscape:justify-between landscape:px-3 landscape:py-1.5 landscape:pr-12 landscape:text-left">
            <div className="zs-hazard pointer-events-none absolute inset-x-0 top-0 h-1 opacity-70" />
            <div className="font-mono text-[10px] font-black uppercase tracking-[0.3em] text-fuchsia-300">
              Wave {publicState.wave} Cleared
            </div>
            <div className="mt-0.5 flex items-center justify-center gap-2 font-display text-2xl font-black uppercase italic text-white landscape:mt-0 landscape:text-lg">
              <Sparkles className="h-5 w-5 text-fuchsia-300 landscape:h-4 landscape:w-4" />
              Perk Draft
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-xs font-black not-italic ${
                  draftSeconds <= 5
                    ? 'animate-pulse border-rose-400/70 bg-rose-500/25 text-rose-100'
                    : 'border-fuchsia-400/50 bg-black/40 text-fuchsia-200'
                }`}
              >
                {draftSeconds}s
              </span>
            </div>
          </div>

          {pickedPerk ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 landscape:min-h-0 landscape:flex-row landscape:items-stretch landscape:gap-3">
              <motion.div
                initial={{ scale: 0.82, opacity: 0, y: 14 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                className="relative flex w-full max-w-sm flex-col items-center justify-center overflow-hidden rounded-3xl border-[3px] p-5 text-center landscape:max-w-xs landscape:p-3.5"
                style={{
                  borderColor: PERK_INFO[pickedPerk].accent,
                  background: `linear-gradient(160deg, ${PERK_INFO[pickedPerk].accent}34, rgba(12,10,9,0.96) 58%)`,
                  boxShadow: `0 0 36px ${PERK_INFO[pickedPerk].accent}55, inset 0 0 28px ${PERK_INFO[pickedPerk].accent}22`
                }}
              >
                <span
                  className="pointer-events-none absolute inset-x-0 top-0 h-1.5"
                  style={{
                    background: `linear-gradient(90deg, transparent, ${PERK_INFO[pickedPerk].accent}, transparent)`
                  }}
                />
                <span
                  className="absolute right-2.5 top-2.5 rounded-md px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-widest text-stone-950"
                  style={{ backgroundColor: PERK_VISUAL[pickedPerk].tierColor }}
                >
                  {PERK_VISUAL[pickedPerk].tier}
                </span>
                <motion.div
                  initial={{ scale: 0.5, rotate: -12 }}
                  animate={{ scale: [0.5, 1.18, 1], rotate: [-12, 4, 0] }}
                  transition={{ duration: 0.45, ease: 'easeOut' }}
                  className="flex h-20 w-20 items-center justify-center rounded-3xl border-2 text-5xl landscape:h-16 landscape:w-16 landscape:text-4xl"
                  style={{
                    borderColor: PERK_INFO[pickedPerk].accent,
                    backgroundColor: `${PERK_INFO[pickedPerk].accent}26`,
                    boxShadow: `0 0 28px ${PERK_INFO[pickedPerk].accent}66`
                  }}
                >
                  {PERK_INFO[pickedPerk].glyph}
                </motion.div>
                <div className="mt-2.5 font-display text-2xl font-black uppercase italic leading-none text-white landscape:mt-2 landscape:text-xl">
                  {PERK_INFO[pickedPerk].label}
                </div>
                <div
                  className="mt-1.5 font-mono text-base font-black uppercase tracking-wide landscape:text-sm"
                  style={{ color: PERK_INFO[pickedPerk].accent }}
                >
                  {PERK_VISUAL[pickedPerk].power}
                </div>
                <div className="mt-1 text-xs leading-snug text-stone-400 landscape:hidden">
                  {PERK_INFO[pickedPerk].description}
                </div>
                <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-lime-400/60 bg-lime-500/15 px-3 py-1 font-mono text-[10px] font-black uppercase tracking-widest text-lime-300 landscape:mt-2">
                  ✓ Perk locked — waiting on squad
                </div>
              </motion.div>
              <div className="w-full max-w-sm space-y-1.5 overflow-y-auto landscape:flex landscape:max-w-none landscape:flex-1 landscape:flex-col landscape:justify-center">
                {publicState.playerOrder.map((id) => {
                  const pl = players.find((p) => p.id === id);
                  const pick = publicState.draftPicks[id];
                  const pColor = pl?.color ?? '#a1a1aa';
                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between gap-2 rounded-xl border-2 bg-stone-950/85 px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                      style={{ borderColor: pick ? `${pColor}99` : 'rgba(255,255,255,0.08)' }}
                    >
                      <span className="flex min-w-0 items-center gap-1.5 text-stone-200">
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border text-sm"
                          style={{ borderColor: pColor, backgroundColor: `${pColor}22` }}
                        >
                          {pl?.avatar ?? '🧟'}
                        </span>
                        <span className="truncate">{pl?.name ?? id}</span>
                      </span>
                      {pick ? (
                        <span
                          className="flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 font-black text-white"
                          style={{
                            borderColor: PERK_INFO[pick].accent,
                            backgroundColor: `${PERK_INFO[pick].accent}26`
                          }}
                        >
                          {PERK_INFO[pick].glyph} {PERK_INFO[pick].label}
                        </span>
                      ) : (
                        <span className="zs-siren shrink-0 text-amber-300">DRAFTING…</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col gap-2 landscape:min-h-0 landscape:gap-1.5">
              <div className="shrink-0 text-center font-mono text-[10px] font-black uppercase tracking-[0.22em] text-stone-300">
                Tap one of 3 random perks to lock it in
              </div>
              <div className="grid flex-1 grid-cols-1 gap-2.5 landscape:min-h-0 landscape:grid-cols-3 landscape:gap-2.5">
                {options.map((perk, idx) => {
                  const info = PERK_INFO[perk];
                  const visual = PERK_VISUAL[perk];
                  return (
                    <motion.button
                      key={perk}
                      type="button"
                      initial={{ opacity: 0, y: 28, scale: 0.92, rotate: idx === 0 ? -2 : idx === 2 ? 2 : 0 }}
                      animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
                      transition={{ delay: idx * 0.07, type: 'spring', stiffness: 300, damping: 21 }}
                      whileTap={{ scale: 0.96 }}
                      onPointerDown={(e) => {
                        try {
                          e.currentTarget.setPointerCapture(e.pointerId);
                        } catch {}
                      }}
                      onContextMenu={(e) => e.preventDefault()}
                      onClick={() => dispatch({ type: 'PICK_PERK', perkId: perk })}
                      className="relative flex touch-none select-none items-center gap-3 overflow-hidden rounded-2xl border-[3px] p-3.5 text-left transition-[filter] active:brightness-125 landscape:min-h-0 landscape:flex-col landscape:justify-center landscape:gap-1.5 landscape:p-3 landscape:text-center"
                      style={{
                        borderColor: info.accent,
                        background: `linear-gradient(155deg, ${info.accent}36 0%, rgba(12,10,9,0.96) 46%, rgba(12,10,9,0.98) 100%)`,
                        boxShadow: `0 0 0 1px ${info.accent}55, 0 0 28px ${info.accent}44, inset 0 0 34px ${info.accent}1f`
                      }}
                    >
                      {/* moving shine */}
                      <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
                        <span
                          className="zs-perk-shine absolute inset-y-0 left-0 w-1/3 bg-white/10"
                          style={{ animationDelay: `${idx * 0.5}s` }}
                        />
                      </span>
                      {/* accent top bar */}
                      <span
                        className="pointer-events-none absolute inset-x-0 top-0 h-1.5"
                        style={{ background: `linear-gradient(90deg, transparent, ${info.accent}, transparent)` }}
                      />
                      {/* huge index watermark */}
                      <span className="pointer-events-none absolute -bottom-4 -left-1 font-display text-[84px] font-black leading-none text-white/[0.05] landscape:bottom-auto landscape:left-1.5 landscape:top-0">
                        {idx + 1}
                      </span>
                      {/* rarity ribbon */}
                      <span
                        className="absolute right-2 top-2 z-10 rounded-md px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-widest text-stone-950 shadow-[0_2px_0_rgba(0,0,0,0.35)]"
                        style={{ backgroundColor: visual.tierColor }}
                      >
                        {visual.tier}
                      </span>

                      <span
                        className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 text-4xl landscape:h-14 landscape:w-14 landscape:text-3xl"
                        style={{
                          borderColor: info.accent,
                          backgroundColor: `${info.accent}26`,
                          boxShadow: `0 0 24px ${info.accent}66, inset 0 0 18px ${info.accent}33`
                        }}
                      >
                        <motion.span
                          animate={{ y: [0, -2, 0], scale: [1, 1.05, 1] }}
                          transition={{
                            duration: 1.8 + idx * 0.25,
                            repeat: Infinity,
                            ease: 'easeInOut'
                          }}
                          className="drop-shadow-[0_4px_4px_rgba(0,0,0,0.7)]"
                        >
                          {info.glyph}
                        </motion.span>
                      </span>

                      <span className="relative min-w-0 flex-1 pr-16 landscape:flex-none landscape:pr-0">
                        <span className="block font-display text-xl font-black uppercase italic leading-none tracking-tight text-white landscape:text-base">
                          {info.label}
                        </span>
                        <span
                          className="mt-1 block font-mono text-sm font-black uppercase tracking-wide landscape:text-xs"
                          style={{ color: info.accent }}
                        >
                          {visual.power}
                        </span>
                        <span className="mt-1 line-clamp-2 block text-[11px] leading-snug text-stone-400 landscape:text-[10px]">
                          {info.description}
                        </span>
                        <span className="mt-1.5 hidden font-mono text-[9px] font-black uppercase tracking-[0.18em] text-stone-300 landscape:block">
                          TAP TO LOCK IN
                        </span>
                      </span>

                      <span
                        className="relative shrink-0 rounded-xl px-3 py-1.5 font-display text-xs font-black uppercase tracking-wider text-stone-950 shadow-[0_3px_0_rgba(0,0,0,0.45)] landscape:hidden"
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
  const sortedZombies = [...zombies].sort((a, b) => {
    if (a.lane !== b.lane) return a.lane - b.lane;
    return a.dist - b.dist;
  });

  const mePlayer = players.find((p) => p.id === me.id);
  const meColor = mePlayer?.color ?? '#84cc16';
  const gun = meState ? WEAPONS[meState.weapon] : privateState.weaponInfo;
  const ammo = meState?.ammo ?? 0;
  const mag = Math.max(1, privateState.effectiveMag);
  const ammoPct = Math.max(0, Math.min(100, (ammo / mag) * 100));
  const empty = ammo <= 0;
  const lowAmmo = ammo > 0 && ammoPct <= 25;
  const isReloading = Boolean(reloading);
  const canFire = Boolean(meState && ammo > 0 && targetZombie) && !isReloading;
  const canReload = Boolean(meState && ammo < mag) && !isReloading;

  const paidRepair = Boolean(meState && meState.points >= 25);
  const repairBase = paidRepair ? 18 : 12;
  const repairHeal = meState?.perks.includes('welder')
    ? Math.round(repairBase * 1.5)
    : repairBase;
  const barricadeFull = publicState.barricade >= publicState.maxBarricade;

  const aimMultiplier = aim === 'head' ? '1.45×' : '0.9×';
  const muzzleColor = MUZZLE_COLOR[gun.id] ?? '#fde047';

  const statusText = isReloading
    ? 'CHAMBERING ROUNDS…'
    : empty
    ? 'TAP RELOAD TO REFILL'
    : !targetZombie
    ? 'NO TARGET IN LANE'
    : `${aim === 'head' ? 'HEAD' : 'LEGS'} ${aimMultiplier} • ${LANE_LABELS[targetLane].toUpperCase()}${
        selectedZombie ? ' • LOCKED' : ''
      }`;

  const handleFire = () => {
    if (!meState || meState.ammo <= 0 || isReloading) return;
    if (selectedZombie) {
      dispatch({ type: 'SHOOT', zombieId: selectedZombie.id, aim });
      return;
    }
    if (laneZombies.length > 0) {
      dispatch({ type: 'SHOOT', lane: targetLane, aim });
    }
  };

  const handleReload = () => {
    if (!meState || meState.ammo >= privateState.effectiveMag || reloading) return;
    const id = ++fxSeqRef.current;
    setReloading({ id });
    dispatch({ type: 'RELOAD' });
    schedule(() => {
      setReloading((cur) => (cur && cur.id === id ? null : cur));
    }, RELOAD_MS);
  };

  return (
    <div
      className="safe-immersive relative flex h-full w-full select-none overflow-hidden text-stone-100"
      onContextMenu={(e) => e.preventDefault()}
    >
      <style>{CONTROLLER_CSS}</style>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at 50% 0%, ${meColor}1f, transparent 45%), radial-gradient(ellipse at 50% 100%, ${barColor}1a, transparent 55%), #09090b`
        }}
      />

      {/* Pulsing crimson danger edge when the barricade is critical */}
      {isCritical && (
        <motion.div
          aria-hidden
          initial={{ opacity: 0.5 }}
          animate={{ opacity: [0.5, 1, 0.5] }}
          transition={{ duration: 0.95, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute inset-0 z-50"
          style={{
            boxShadow: 'inset 0 0 0 4px rgba(239,68,68,0.92), inset 0 0 64px 12px rgba(220,38,38,0.5)',
            background: 'radial-gradient(ellipse at center, transparent 52%, rgba(220,38,38,0.24) 100%)'
          }}
        />
      )}

      <div className="relative z-10 flex h-full w-full flex-col gap-2.5 overflow-y-auto p-3 landscape:flex-row landscape:gap-2.5 landscape:overflow-hidden landscape:p-2.5">
        {/* Left column in landscape: HUD + Zombie lane target area */}
        <div className="flex flex-col gap-2.5 landscape:min-h-0 landscape:flex-1 landscape:gap-2 landscape:overflow-hidden">
          {/* HUD */}
          <div
            className="relative shrink-0 overflow-hidden rounded-2xl border-2 bg-gradient-to-b from-stone-900/95 to-stone-950/95 p-3 landscape:p-2"
            style={{
              borderColor: `${meColor}99`,
              boxShadow: `0 0 24px ${meColor}2a, inset 0 0 22px ${meColor}14`
            }}
          >
            <div
              className="pointer-events-none absolute inset-0"
              style={{ background: `radial-gradient(circle at 0% 0%, ${meColor}26, transparent 55%)` }}
            />
            <div className="relative flex items-center justify-between gap-2 pr-12 landscape:pr-0">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 text-xl landscape:h-8 landscape:w-8 landscape:text-lg"
                  style={{
                    borderColor: meColor,
                    backgroundColor: `${meColor}26`,
                    boxShadow: `0 0 14px ${meColor}55`
                  }}
                >
                  {mePlayer?.avatar ?? '🧟'}
                </span>
                <div className="min-w-0">
                  <div className="truncate font-display text-sm font-black uppercase text-white landscape:text-xs">
                    {mePlayer?.name ?? me.name ?? 'Survivor'}
                  </div>
                  <div className="truncate font-mono text-[10px] font-bold uppercase tracking-wider text-lime-300 landscape:text-[9px]">
                    {gun.glyph} {gun.label} • Lv.{meState?.gunLevel ?? 0}/4
                  </div>
                </div>
              </div>
              <div className="relative shrink-0 text-right">
                <motion.div
                  key={meState?.points ?? 0}
                  initial={{ scale: 1.3, color: '#ffffff' }}
                  animate={{ scale: 1, color: '#bef264' }}
                  transition={{ type: 'spring', stiffness: 380, damping: 18 }}
                  className="font-mono text-xl font-black leading-none text-lime-300 landscape:text-lg"
                >
                  {meState?.points ?? 0}
                </motion.div>
                <div className="font-mono text-[9px] font-black uppercase tracking-wider text-stone-500">
                  POINTS
                </div>
                <AnimatePresence>
                  {pointsPop && (
                    <motion.span
                      key={pointsPop.id}
                      initial={{ opacity: 0, y: 4, scale: 0.8 }}
                      animate={{ opacity: [0, 1, 1, 0], y: -16, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.85, ease: 'easeOut' }}
                      className={`pointer-events-none absolute -top-2 right-0 z-10 font-mono text-xs font-black ${
                        pointsPop.delta >= 0 ? 'text-lime-300' : 'text-amber-300'
                      }`}
                      style={{
                        textShadow:
                          pointsPop.delta >= 0
                            ? '0 0 10px rgba(163,230,53,0.9)'
                            : '0 0 10px rgba(245,158,11,0.9)'
                      }}
                    >
                      {pointsPop.delta >= 0 ? '+' : ''}
                      {pointsPop.delta}
                    </motion.span>
                  )}
                </AnimatePresence>
              </div>
            </div>

            <div className="relative mt-2 grid grid-cols-3 gap-2 landscape:mt-1.5 landscape:gap-1.5">
              <div
                className={`relative overflow-hidden rounded-xl border px-2 py-1.5 text-center font-mono landscape:py-1 ${
                  empty
                    ? 'zs-empty-alert border-rose-500/80 bg-rose-500/15 text-rose-200'
                    : lowAmmo
                    ? 'border-amber-400/60 bg-amber-500/10 text-amber-100'
                    : 'border-white/10 bg-black/35 text-stone-100'
                }`}
              >
                <div className="text-[9px] font-black uppercase tracking-wider text-stone-400">
                  Ammo
                </div>
                <div className="text-lg font-black leading-none landscape:text-base">
                  {ammo}
                  <span className="text-xs text-stone-400"> / {mag}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/60">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${ammoPct}%`,
                      backgroundColor: empty ? '#ef4444' : lowAmmo ? '#f59e0b' : '#a3e635',
                      boxShadow: `0 0 8px ${empty ? 'rgba(239,68,68,0.8)' : lowAmmo ? 'rgba(245,158,11,0.8)' : 'rgba(163,230,53,0.8)'}`
                    }}
                  />
                </div>
              </div>
              <div className="relative overflow-hidden rounded-xl border border-white/10 bg-black/35 px-2 py-1.5 text-center font-mono landscape:py-1">
                <div className="text-[9px] font-black uppercase tracking-wider text-stone-400">
                  Wave
                </div>
                <div className="text-lg font-black leading-none text-white landscape:text-base">
                  {publicState.wave}
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/60">
                  <div
                    className="h-full rounded-full bg-lime-400/70"
                    style={{ width: `${Math.min(100, (publicState.wave / Math.max(1, publicState.bestWave)) * 100)}%` }}
                  />
                </div>
              </div>
              <div
                className={`relative overflow-hidden rounded-xl border px-2 py-1.5 text-center font-mono landscape:py-1 ${
                  isCritical ? 'zs-wall-critical border-red-500/80' : ''
                }`}
                style={
                  isCritical
                    ? { backgroundColor: 'rgba(239,68,68,0.16)' }
                    : { borderColor: `${barColor}66`, backgroundColor: `${barColor}14` }
                }
              >
                <div className="text-[9px] font-black uppercase tracking-wider text-stone-400">
                  Wall
                </div>
                <div
                  className="text-lg font-black leading-none landscape:text-base"
                  style={{ color: isCritical ? '#fca5a5' : barColor }}
                >
                  {Math.ceil(publicState.barricade)}
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/60">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${barPct}%`,
                      backgroundColor: isCritical ? '#ef4444' : barColor,
                      boxShadow: `0 0 8px ${isCritical ? 'rgba(239,68,68,0.9)' : `${barColor}cc`}`
                    }}
                  />
                </div>
                {wallFlash && (
                  <motion.span
                    key={wallFlash.id}
                    initial={{ opacity: 0.9 }}
                    animate={{ opacity: 0 }}
                    transition={{ duration: 0.55, ease: 'easeOut' }}
                    className={`pointer-events-none absolute inset-0 rounded-xl ${
                      wallFlash.hit ? 'bg-red-500/60' : 'bg-emerald-400/50'
                    }`}
                  />
                )}
              </div>
            </div>

            <div className="relative mt-2 flex flex-wrap items-center justify-between gap-1.5 font-mono text-[9px] font-bold uppercase landscape:mt-1.5">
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
                  <span
                    key={`${perk}-${idx}`}
                    title={PERK_INFO[perk].label}
                    className="flex h-5 w-5 items-center justify-center rounded-md border text-[11px] leading-none"
                    style={{
                      borderColor: `${PERK_INFO[perk].accent}99`,
                      backgroundColor: `${PERK_INFO[perk].accent}26`
                    }}
                  >
                    {PERK_INFO[perk].glyph}
                  </span>
                ))}
              </span>
            </div>
          </div>

          {/* Live target picker */}
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border-2 border-white/10 bg-stone-950/80 p-2.5 landscape:p-2">
            <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 0%, rgba(132,204,22,0.08), transparent 55%)' }} />
            <div className="relative mb-2 flex shrink-0 items-center justify-between landscape:mb-1.5">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-black uppercase tracking-[0.2em] text-lime-300">
                <Crosshair className="h-3.5 w-3.5" /> Target Picker
              </div>
              <span className="font-mono text-[9px] font-bold uppercase text-stone-500">
                {zombies.length} hostiles
              </span>
            </div>

            {/* Lane buttons */}
            <div className="relative grid shrink-0 grid-cols-3 gap-1.5">
              {([0, 1, 2] as const).map((lane) => {
                const laneZ = zombies.filter((z) => z.lane === lane);
                const count = laneZ.length;
                const closest = laneZ.reduce((min, z) => Math.min(min, z.dist), Number.POSITIVE_INFINITY);
                const laneWarn = closest <= LANE_WARN_DIST;
                const laneDanger = closest <= LANE_CARD_WALL_DIST;
                const active = targetLane === lane && !selectedZombie;
                const isAltar = publicState.layout.altarLane === lane;
                const isBox = publicState.layout.boxLane === lane;
                return (
                  <button
                    key={lane}
                    type="button"
                    onPointerDown={(e) => {
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {}
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                    onClick={() => {
                      setSelectedLane(lane);
                      setSelectedZombieId(null);
                    }}
                    className={`relative touch-none select-none overflow-hidden rounded-xl border-2 px-2 py-1.5 text-center transition-all landscape:py-1 ${
                      active
                        ? 'border-lime-400 bg-lime-500/20 text-lime-100 shadow-[0_0_16px_rgba(132,204,22,0.3)]'
                        : laneDanger
                        ? 'zs-wall-critical border-rose-500 bg-rose-500/20 text-rose-100'
                        : laneWarn
                        ? 'border-orange-400/80 bg-orange-500/15 text-orange-100'
                        : count > 0
                        ? 'border-white/15 bg-black/40 text-stone-200 active:bg-white/10'
                        : 'border-white/5 bg-black/20 text-stone-600'
                    }`}
                  >
                    <div className="font-display text-xs font-black uppercase">
                      {LANE_LABELS[lane]}
                    </div>
                    <div
                      className={`font-mono text-[9px] font-bold uppercase ${
                        laneWarn && !active ? 'text-rose-200' : ''
                      }`}
                    >
                      {count} {count === 1 ? 'ZOMBIE' : 'ZOMBIES'}
                    </div>
                    {laneWarn ? (
                      <div className="zs-siren mt-0.5 font-mono text-[8px] font-black uppercase tracking-wider text-rose-300">
                        {laneDanger ? '⚠ AT WALL!' : '⚠ CLOSING IN'}
                      </div>
                    ) : (
                      (isAltar || isBox) && (
                        <div className="mt-0.5 font-mono text-[8px] font-black uppercase tracking-wider">
                          {isAltar && <span className="text-lime-300">⛩ ALTAR</span>}
                          {isAltar && isBox && ' • '}
                          {isBox && <span className="text-amber-300">🎁 BOX</span>}
                        </div>
                      )
                    )}
                  </button>
                );
              })}
            </div>

            {/* Zombie cards */}
            <div className="relative mt-2 flex max-h-44 min-h-0 flex-col gap-1.5 overflow-y-auto pr-0.5 landscape:max-h-none landscape:flex-1">
              {sortedZombies.length === 0 && (
                <div className="rounded-xl border border-dashed border-white/10 py-3 text-center font-mono text-[10px] font-bold uppercase tracking-wider text-stone-600">
                  No zombies visible
                </div>
              )}
              {sortedZombies.map((z) => {
                const info = ZOMBIE_INFO[z.kind];
                const hpPct = Math.max(0, Math.min(100, (z.hp / Math.max(1, z.maxHp)) * 100));
                const isSelected = selectedZombie?.id === z.id;
                const atWall = z.dist <= LANE_CARD_WALL_DIST;
                const nearWall = z.dist <= LANE_WARN_DIST;
                return (
                  <button
                    key={z.id}
                    type="button"
                    onPointerDown={(e) => {
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {}
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                    onClick={() => {
                      setSelectedZombieId(z.id);
                      setSelectedLane(z.lane);
                    }}
                    className={`flex w-full touch-none select-none items-center gap-2 rounded-xl border-2 px-2.5 py-1.5 text-left transition-all ${
                      isSelected
                        ? 'border-lime-400 bg-lime-500/15 shadow-[0_0_16px_rgba(132,204,22,0.28)]'
                        : atWall
                        ? 'zs-wall-critical border-rose-500/80 bg-rose-950/50 active:bg-rose-500/20'
                        : nearWall
                        ? 'border-orange-400/60 bg-orange-950/30 active:bg-white/10'
                        : 'border-white/10 bg-black/35 active:bg-white/10'
                    }`}
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-xl"
                      style={{
                        borderColor: `${info.color}aa`,
                        backgroundColor: `${info.color}1f`,
                        boxShadow: `0 0 12px ${info.color}33`,
                        opacity: z.crippled ? 0.65 : 1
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
                          className="block h-full rounded-full transition-all duration-200"
                          style={{
                            width: `${hpPct}%`,
                            background: `linear-gradient(90deg, ${info.color}, #ffffffcc)`,
                            boxShadow: `0 0 8px ${info.color}99`
                          }}
                        />
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase text-stone-300">
                          {info.tag}
                        </span>
                        {z.kind === 'juggernaut' && (
                          <span className="rounded bg-red-500/90 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase text-stone-950">
                            MINI-BOSS
                          </span>
                        )}
                        {z.crippled && (
                          <span className="rounded bg-amber-400/90 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase text-stone-950">
                            CRAWLING
                          </span>
                        )}
                        {atWall && (
                          <span className="zs-siren rounded bg-rose-500 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase text-stone-950">
                            AT WALL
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
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => setAim('head')}
              className={`flex touch-none select-none flex-col items-center rounded-xl border-2 px-2 py-2 transition-all landscape:py-1.5 ${
                aim === 'head'
                  ? 'border-rose-400 bg-rose-500/20 text-rose-100 shadow-[0_0_18px_rgba(244,63,94,0.3)]'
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
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => setAim('legs')}
              className={`flex touch-none select-none flex-col items-center rounded-xl border-2 px-2 py-2 transition-all landscape:py-1.5 ${
                aim === 'legs'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.3)]'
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
            whileTap={canFire && !isReloading ? { scale: 0.95, y: 3 } : undefined}
            disabled={!canFire || isReloading}
            onClick={handleFire}
            onPointerDown={(e) => {
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {}
            }}
            onContextMenu={(e) => e.preventDefault()}
            className={`relative flex h-28 w-full touch-none select-none flex-col items-center justify-center overflow-hidden rounded-2xl border-4 font-display font-black uppercase tracking-wider transition-colors landscape:h-auto landscape:min-h-[86px] landscape:flex-1 ${
              isReloading
                ? 'border-sky-300 bg-[linear-gradient(180deg,#0c4a6e,#082f49)] text-sky-50 shadow-[0_0_26px_rgba(56,189,248,0.45)]'
                : canFire
                ? 'border-lime-300 bg-[linear-gradient(180deg,#a3e635,#65a30d)] text-stone-950 shadow-[0_0_34px_rgba(132,204,22,0.5),inset_0_2px_0_rgba(255,255,255,0.55),inset_0_-6px_0_rgba(0,0,0,0.25)] active:brightness-110'
                : empty
                ? 'zs-empty-alert border-rose-500 bg-[linear-gradient(180deg,#3f0d12,#1c0709)] text-rose-200'
                : 'border-stone-700 bg-stone-900/85 text-stone-400'
            }`}
          >
            {/* ammo fill level rising inside the button */}
            <span
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0 z-0 transition-[height] duration-200 ease-out"
              style={{
                height: `${ammoPct}%`,
                background: canFire
                  ? 'linear-gradient(0deg, rgba(21,128,61,0.5), rgba(163,230,53,0.12))'
                  : empty
                  ? 'rgba(239,68,68,0.1)'
                  : 'rgba(255,255,255,0.05)'
              }}
            />

            {/* muzzle flash burst (keyed per shot) */}
            {fireKick > 0 && (
              <motion.span
                key={fireKick}
                initial={{ opacity: 1, scale: 0.35 }}
                animate={{ opacity: 0, scale: 1.75 }}
                transition={{ duration: 0.24, ease: 'easeOut' }}
                className="pointer-events-none absolute inset-0 z-20 rounded-xl"
                style={{
                  background: `radial-gradient(circle at 50% 92%, #ffffff 0%, ${muzzleColor} 26%, transparent 62%)`
                }}
              />
            )}

            {/* red hit / kill confirm flash */}
            {confirmFx && (
              <motion.span
                key={confirmFx.id}
                initial={{ opacity: 0.95 }}
                animate={{ opacity: 0 }}
                transition={{ duration: confirmFx.kind === 'kill' ? 0.9 : 0.45, ease: 'easeOut' }}
                className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-xl"
                style={{
                  background:
                    confirmFx.kind === 'kill'
                      ? 'radial-gradient(circle, rgba(255,255,255,0.92) 0%, rgba(239,68,68,0.8) 42%, rgba(239,68,68,0.12) 82%)'
                      : 'radial-gradient(circle, rgba(255,255,255,0.55) 0%, rgba(244,63,94,0.52) 52%, transparent 84%)',
                  boxShadow:
                    confirmFx.kind === 'kill' ? 'inset 0 0 42px rgba(255,255,255,0.72)' : undefined
                }}
              >
                <motion.span
                  initial={{ scale: 0.65, y: 8 }}
                  animate={{ scale: [0.65, 1.14, 1], y: -6 }}
                  transition={{ duration: 0.38, ease: 'easeOut' }}
                  className={`px-2 text-center font-display text-2xl font-black uppercase italic leading-none tracking-wide landscape:text-xl ${
                    confirmFx.kind === 'kill'
                      ? 'text-stone-950 drop-shadow-[0_1px_0_rgba(255,255,255,0.65)]'
                      : 'text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.7)]'
                  }`}
                >
                  {confirmFx.kind === 'kill'
                    ? 'KILL CONFIRMED'
                    : confirmFx.damage > 0
                    ? `HIT -${confirmFx.damage}`
                    : 'HIT'}
                </motion.span>
              </motion.span>
            )}

            {/* reload progress sweep */}
            {isReloading && reloading && (
              <motion.span
                key={`reload-${reloading.id}`}
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: RELOAD_MS / 1000, ease: 'linear' }}
                className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-8 bg-sky-400/20"
              />
            )}

            {/* ammo readout badge */}
            <span className="absolute right-2 top-2 z-20 rounded-lg border border-black/40 bg-black/60 px-2 py-0.5 font-mono text-sm font-black leading-none text-white shadow-[0_2px_0_rgba(0,0,0,0.4)]">
              {ammo}
              <span className="text-[10px] text-stone-300">/{mag}</span>
            </span>
            <span className="absolute left-2 top-2 z-20 rounded-md border border-black/30 bg-black/40 px-1.5 py-0.5 font-mono text-[9px] font-black uppercase leading-none text-white/85">
              {gun.glyph} Lv.{meState?.gunLevel ?? 0}
            </span>

            <motion.span
              key={fireKick}
              initial={fireKick > 0 ? { scale: 0.92, y: 5 } : false}
              animate={{ scale: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 520, damping: 17 }}
              className="relative z-10 flex flex-col items-center justify-center px-2 pb-3 pt-1"
            >
              <span
                className={`flex items-center gap-2 text-3xl leading-none landscape:text-2xl ${
                  isReloading ? 'animate-pulse' : ''
                }`}
              >
                {empty && !isReloading ? (
                  <RefreshCw className="h-7 w-7 landscape:h-6 landscape:w-6" />
                ) : (
                  <Zap className="h-7 w-7 landscape:h-6 landscape:w-6" />
                )}
                {isReloading ? 'RELOADING' : empty ? 'EMPTY' : 'FIRE'}
              </span>
              <span
                className={`mt-1 text-center font-mono text-[11px] font-black uppercase tracking-[0.14em] landscape:text-[9px] ${
                  canFire
                    ? 'text-stone-900/80'
                    : empty && !isReloading
                    ? 'text-rose-200'
                    : isReloading
                    ? 'text-sky-200'
                    : 'text-stone-400'
                }`}
              >
                {statusText}
              </span>
            </motion.span>

            {/* ammo fill bar pinned to bottom of FIRE */}
            <span className="absolute inset-x-2 bottom-1.5 z-20 block h-2.5 overflow-hidden rounded-full border border-black/60 bg-black/65">
              <span
                className="block h-full rounded-full transition-all duration-200 ease-out"
                style={{
                  width: `${ammoPct}%`,
                  backgroundColor: empty ? '#ef4444' : lowAmmo ? '#f59e0b' : '#bef264',
                  boxShadow: empty
                    ? '0 0 10px rgba(239,68,68,0.85)'
                    : `0 0 10px ${lowAmmo ? 'rgba(245,158,11,0.85)' : 'rgba(190,242,100,0.85)'}`
                }}
              />
            </span>
          </motion.button>

          {/* Spend / support buttons */}
          <div className="grid grid-cols-2 gap-2">
            <motion.button
              type="button"
              whileTap={canReload ? { scale: 0.96, y: 2 } : undefined}
              onPointerDown={(e) => {
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {}
              }}
              onContextMenu={(e) => e.preventDefault()}
              onClick={handleReload}
              disabled={!canReload}
              className={`relative flex touch-none select-none flex-col items-center justify-center gap-0.5 overflow-hidden rounded-xl border-2 px-3 py-2 font-display text-sm font-black uppercase transition-all landscape:px-2 landscape:py-1.5 landscape:text-xs ${
                isReloading
                  ? 'border-sky-300 bg-sky-500/30 text-sky-50'
                  : canReload
                  ? `border-sky-400/80 bg-sky-500/15 text-sky-100 active:bg-sky-500/30 ${
                      empty ? 'zs-reload-alert' : ''
                    }`
                  : 'border-white/10 bg-black/25 text-stone-600'
              }`}
            >
              <span className="relative z-10 flex items-center gap-1.5">
                <RefreshCw
                  className={`h-4 w-4 landscape:h-3.5 landscape:w-3.5 ${isReloading ? 'animate-spin' : ''}`}
                />
                {isReloading ? 'RELOADING' : empty && canReload ? 'RELOAD NOW' : 'RELOAD'}
              </span>
              <span
                className={`relative z-10 font-mono text-[9px] font-bold uppercase landscape:text-[8px] ${
                  empty && !isReloading ? 'text-rose-200' : 'text-sky-200/80'
                }`}
              >
                {empty ? `0 / ${mag} — MAG EMPTY` : `${ammo} / ${mag} ROUNDS`}
              </span>
              {isReloading && reloading && (
                <motion.span
                  key={`reload-btn-${reloading.id}`}
                  initial={{ width: '0%' }}
                  animate={{ width: '100%' }}
                  transition={{ duration: RELOAD_MS / 1000, ease: 'linear' }}
                  className="absolute inset-x-0 bottom-0 z-20 h-1.5 bg-sky-300 shadow-[0_0_10px_rgba(56,189,248,0.9)]"
                />
              )}
            </motion.button>
            <button
              type="button"
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => dispatch({ type: 'REPAIR_BARRICADE' })}
              disabled={barricadeFull}
              className={`relative flex touch-none select-none flex-col items-center justify-center rounded-xl border-2 px-2 py-2 font-display text-sm font-black uppercase transition-all landscape:py-1.5 landscape:text-xs ${
                !barricadeFull
                  ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-100 active:bg-emerald-500/30'
                  : 'border-white/10 bg-black/25 text-stone-600'
              } ${!barricadeFull && isCritical ? 'zs-reload-alert' : ''}`}
              style={
                !barricadeFull && isCritical
                  ? { borderColor: 'rgba(248,113,113,0.9)', backgroundColor: 'rgba(239,68,68,0.18)' }
                  : undefined
              }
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
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => dispatch({ type: 'ASCEND_GUN' })}
              disabled={!meState || privateState.ascendMaxed || !privateState.canAffordAscend}
              className={`flex touch-none select-none flex-col items-center justify-center rounded-xl border-2 px-2 py-2.5 font-display text-sm font-black uppercase transition-all landscape:py-1.5 landscape:text-xs ${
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
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => dispatch({ type: 'MYSTERY_BOX' })}
              disabled={!privateState.canAffordBox}
              className={`flex touch-none select-none flex-col items-center justify-center rounded-xl border-2 px-2 py-2.5 font-display text-sm font-black uppercase transition-all landscape:py-1.5 landscape:text-xs ${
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
