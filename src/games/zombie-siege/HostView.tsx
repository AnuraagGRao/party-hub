import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useAnimationControls } from 'framer-motion';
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
import { PERK_VISUAL } from './perkStyle.ts';

const CRITICAL_PCT = 40;
const LANE_WARN_DIST = 26;
const LANE_DANGER_DIST = 11;

const HOST_CSS = `
@keyframes zs-hazard-slide { from { background-position: 0 0; } to { background-position: 22.63px 0; } }
.zs-hazard {
  background-image: repeating-linear-gradient(-45deg, rgba(250,204,21,0.92) 0 8px, rgba(0,0,0,0.88) 8px 16px);
  background-size: 22.63px 100%;
  animation: zs-hazard-slide 1.1s linear infinite;
}
@keyframes zs-wall-critical {
  0%, 100% { box-shadow: 0 0 0 0 rgba(239,68,68,0), inset 0 0 22px rgba(239,68,68,0.12); }
  50% { box-shadow: 0 0 28px 3px rgba(239,68,68,0.55), inset 0 0 36px rgba(239,68,68,0.42); }
}
.zs-wall-critical { animation: zs-wall-critical 0.85s ease-in-out infinite; }
@keyframes zs-boss-throb {
  0%, 100% { box-shadow: 0 0 20px rgba(239,68,68,0.55), inset 0 0 10px rgba(239,68,68,0.35); }
  50% { box-shadow: 0 0 42px rgba(239,68,68,0.98), inset 0 0 16px rgba(239,68,68,0.6); }
}
.zs-boss-throb { animation: zs-boss-throb 0.8s ease-in-out infinite; }
@keyframes zs-siren { 0%, 100% { opacity: 0.4; } 50% { opacity: 1; } }
.zs-siren { animation: zs-siren 0.65s ease-in-out infinite; }
.zs-scanlines { background-image: repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0 1px, transparent 1px 3px); }
@media (prefers-reduced-motion: reduce) {
  .zs-hazard, .zs-wall-critical, .zs-boss-throb, .zs-siren { animation: none; }
}
`;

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

type BannerKind = 'wave' | 'cleared' | 'boss' | 'breach';

interface BannerState {
  id: number;
  kind: BannerKind;
  title: string;
  sub: string;
}

const BANNER_STYLE: Record<
  BannerKind,
  { background: string; border: string; text: string; glow: string; accent: string }
> = {
  wave: {
    background:
      'linear-gradient(90deg, rgba(9,9,11,0.15) 0%, rgba(18,24,9,0.94) 26%, rgba(18,24,9,0.94) 74%, rgba(9,9,11,0.15) 100%)',
    border: 'rgba(163,230,53,0.85)',
    text: '#bef264',
    glow: '0 0 30px rgba(132,204,22,0.8), 0 6px 0 rgba(0,0,0,0.9)',
    accent: '#a3e635'
  },
  cleared: {
    background:
      'linear-gradient(90deg, rgba(9,9,11,0.15) 0%, rgba(30,12,34,0.94) 26%, rgba(30,12,34,0.94) 74%, rgba(9,9,11,0.15) 100%)',
    border: 'rgba(232,121,249,0.85)',
    text: '#f5d0fe',
    glow: '0 0 30px rgba(217,70,239,0.75), 0 6px 0 rgba(0,0,0,0.9)',
    accent: '#e879f9'
  },
  boss: {
    background:
      'linear-gradient(90deg, rgba(9,9,11,0.15) 0%, rgba(56,8,8,0.95) 26%, rgba(56,8,8,0.95) 74%, rgba(9,9,11,0.15) 100%)',
    border: 'rgba(248,113,113,0.95)',
    text: '#fca5a5',
    glow: '0 0 36px rgba(239,68,68,0.95), 0 6px 0 rgba(0,0,0,0.92)',
    accent: '#ef4444'
  },
  breach: {
    background:
      'linear-gradient(90deg, rgba(9,9,11,0.15) 0%, rgba(82,7,7,0.96) 26%, rgba(82,7,7,0.96) 74%, rgba(9,9,11,0.15) 100%)',
    border: 'rgba(252,165,165,0.95)',
    text: '#fee2e2',
    glow: '0 0 36px rgba(239,68,68,1), 0 6px 0 rgba(0,0,0,0.92)',
    accent: '#f87171'
  }
};

interface PrevSnapshot {
  phase: SiegePublicView['phase'];
  wave: number;
  barricade: number;
  killTotal: number;
  pointsById: Record<string, number>;
  juggIds: string[];
  lastShotId: number | null;
}

interface HitPop {
  id: number;
  lane: number;
  dist: number;
  text: string;
  sub: string;
  killed: boolean;
  color: string;
  jitter: number;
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
  const isBoss = zombie.kind === 'juggernaut';
  const nearWall = zombie.dist <= LANE_WARN_DIST;
  const atWall = zombie.dist <= LANE_DANGER_DIST;
  const sizeClass = isBoss
    ? 'h-16 w-16 text-4xl'
    : zombie.kind === 'skitter'
    ? 'h-10 w-10 text-2xl'
    : zombie.kind === 'lope'
    ? 'h-12 w-12 text-2xl'
    : 'h-11 w-11 text-2xl';
  const kindStyle = isBoss
    ? 'border-red-400 bg-red-950/90 zs-boss-throb'
    : zombie.kind === 'skitter'
    ? 'border-yellow-400/90 bg-yellow-950/80 shadow-[0_0_18px_rgba(250,204,21,0.3)]'
    : zombie.kind === 'lope'
    ? 'border-orange-400/90 bg-orange-950/80 shadow-[0_0_18px_rgba(251,146,60,0.3)]'
    : 'border-lime-500/80 bg-stone-900/90 shadow-[0_0_16px_rgba(132,204,22,0.22)]';

  return (
    <motion.div
      layout
      initial={false}
      animate={{ left: `${left}%`, top: `${top}%` }}
      transition={{ type: 'spring', stiffness: 170, damping: 22 }}
      className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
      style={{ willChange: 'left, top' }}
    >
      <div className="relative flex w-[108px] flex-col items-center gap-1">
        {/* drop shadow under token */}
        <div className="pointer-events-none absolute left-1/2 top-3 h-5 w-12 -translate-x-1/2 rounded-full bg-black/60 blur-md" />
        <div
          className={`relative flex items-center justify-center rounded-xl border-2 ${sizeClass} ${kindStyle}`}
          style={{ opacity: zombie.crippled ? 0.65 : 1 }}
        >
          {nearWall && !isBoss && (
            <motion.span
              animate={{ opacity: [0.25, 0.9, 0.25], scale: [0.94, 1.14, 0.94] }}
              transition={{ duration: atWall ? 0.55 : 0.9, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute -inset-1.5 rounded-2xl border-2 border-rose-500/90 shadow-[0_0_16px_rgba(244,63,94,0.6)]"
            />
          )}
          <motion.span
            animate={isBoss ? { scale: [1, 1.12, 1] } : { y: [0, -1.5, 0] }}
            transition={{
              duration: isBoss ? 0.65 : 1.2 + (index % 3) * 0.25,
              repeat: Infinity,
              ease: 'easeInOut'
            }}
            className="relative z-10 drop-shadow-[0_3px_2px_rgba(0,0,0,0.85)]"
          >
            {info.emoji}
          </motion.span>
          {zombie.crippled && (
            <span className="absolute -bottom-2 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded bg-stone-950 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/70">
              CRAWLING
            </span>
          )}
          {isBoss && (
            <span className="absolute -top-2.5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded bg-red-500 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase text-stone-950 shadow-[0_0_12px_rgba(239,68,68,0.9)]">
              <Skull className="h-2.5 w-2.5" /> BOSS
            </span>
          )}
          {atWall && !isBoss && (
            <span className="zs-siren absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded bg-rose-500 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase text-stone-950">
              AT WALL
            </span>
          )}
        </div>
        <div className="w-full rounded-md border border-white/10 bg-stone-950/95 px-1.5 py-1 shadow-[0_6px_14px_rgba(0,0,0,0.6)]">
          <div className="flex items-center justify-between gap-1 font-mono text-[9px] font-black uppercase leading-none">
            <span className="truncate" style={{ color: info.color }}>
              {info.label}
            </span>
            <span className="text-stone-200">{Math.ceil(zombie.hp)}</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{
                width: `${hpPct}%`,
                background: `linear-gradient(90deg, ${info.color}, #ffffffcc)`,
                boxShadow: `0 0 8px ${info.color}aa`
              }}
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
  const [breachFx, setBreachFx] = useState<{ id: number; critical: boolean; amount: number } | null>(
    null
  );
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [pops, setPops] = useState<HitPop[]>([]);
  const [scoreDeltas, setScoreDeltas] = useState<Record<string, { id: number; delta: number }>>({});
  const [killFlash, setKillFlash] = useState<{ id: number; count: number } | null>(null);

  const arenaControls = useAnimationControls();
  const prevRef = useRef<PrevSnapshot | null>(null);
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

  // ---- Juice tracker: wave banners, breach flashes, arena shake, hit/kill pops ----
  useEffect(() => {
    if (!state) {
      prevRef.current = null;
      return;
    }

    const barPct = Math.max(
      0,
      Math.min(100, (state.barricade / Math.max(1, state.maxBarricade)) * 100)
    );
    const pointsById: Record<string, number> = {};
    let killTotal = 0;
    for (const id of state.playerOrder) {
      const p = state.players[id];
      pointsById[id] = p?.points ?? 0;
      killTotal += p?.kills ?? 0;
    }
    const juggIds = state.zombies.filter((z) => z.kind === 'juggernaut').map((z) => z.id);
    const snapshot: PrevSnapshot = {
      phase: state.phase,
      wave: state.wave,
      barricade: state.barricade,
      killTotal,
      pointsById,
      juggIds,
      lastShotId: state.lastShot?.id ?? null
    };
    const prev = prevRef.current;
    prevRef.current = snapshot;

    const showBanner = (kind: BannerKind, title: string, sub: string, holdMs = 2300) => {
      const id = ++fxSeqRef.current;
      setBanner({ id, kind, title, sub });
      schedule(() => {
        setBanner((cur) => (cur && cur.id === id ? null : cur));
      }, holdMs);
    };

    const queueBossBanner = (count: number, delayMs: number) => {
      schedule(() => {
        showBanner(
          'boss',
          'JUGGERNAUT INBOUND!',
          `${count} MINI-BOSS${count > 1 ? 'ES' : ''} SMASHING TOWARD THE WALL`,
          2300
        );
      }, delayMs);
    };

    // Initial mount: kick off with a wave splash instead of sitting silent.
    if (!prev) {
      if (state.phase === 'WAVE') {
        showBanner(
          'wave',
          `WAVE ${state.wave} INCOMING!`,
          `${state.zombies.length} HOSTILES • HOLD THE BARRICADE`
        );
        if (juggIds.length > 0) queueBossBanner(juggIds.length, 1150);
      }
      return;
    }

    const waveChanged = state.wave !== prev.wave;
    const enteredWave = state.phase === 'WAVE' && (prev.phase !== 'WAVE' || waveChanged);
    const enteredDraft = state.phase === 'DRAFT' && prev.phase !== 'DRAFT';
    const freshJuggIds = juggIds.filter((id) => !prev.juggIds.includes(id));

    if (enteredWave) {
      showBanner(
        'wave',
        `WAVE ${state.wave} INCOMING!`,
        `${state.zombies.length} HOSTILES${juggIds.length > 0 ? ` • ${juggIds.length} JUGGERNAUT` : ''} • HOLD THE LINE`
      );
      if (juggIds.length > 0) queueBossBanner(juggIds.length, 1150);
    } else if (enteredDraft) {
      showBanner('cleared', `WAVE ${state.wave} CLEARED!`, 'PERK DRAFT OPEN — LOCK IN YOUR UPGRADE', 2500);
    } else if (freshJuggIds.length > 0) {
      queueBossBanner(freshJuggIds.length, 150);
    }

    // Barricade damage → crimson breach flash + arena recoil.
    const barDelta = state.barricade - prev.barricade;
    if (barDelta < 0 && state.phase !== 'FINISHED') {
      const amount = Math.round(-barDelta);
      const critical = barPct < CRITICAL_PCT;
      const prevPct = (prev.barricade / Math.max(1, state.maxBarricade)) * 100;
      const crossedCritical = critical && prevPct >= CRITICAL_PCT;
      const fxId = ++fxSeqRef.current;
      setBreachFx({ id: fxId, critical: critical || crossedCritical, amount });
      schedule(() => {
        setBreachFx((cur) => (cur && cur.id === fxId ? null : cur));
      }, 800);

      const amp = Math.min(15, 4 + amount * 0.5) + (crossedCritical ? 8 : 0);
      arenaControls.start(
        {
          x: [0, -amp, amp * 0.82, -amp * 0.52, amp * 0.32, -amp * 0.12, 0],
          y: [0, amp * 0.35, -amp * 0.28, amp * 0.2, -amp * 0.1, 0]
        },
        { duration: crossedCritical ? 0.62 : 0.38, ease: [0.36, 0.07, 0.19, 0.97] }
      );

      if (crossedCritical) {
        showBanner('breach', 'BARRICADE CRITICAL!', `WALL AT ${Math.ceil(barPct)}% — REPAIR NOW!`, 1900);
      }
    }

    // Score / kill jumps → per-survivor floating delta + hostile counter pop.
    const nextDeltas: Record<string, { id: number; delta: number }> = {};
    let anyDelta = false;
    for (const id of state.playerOrder) {
      const delta = (pointsById[id] ?? 0) - (prev.pointsById[id] ?? 0);
      if (delta > 0) {
        nextDeltas[id] = { id: ++fxSeqRef.current, delta };
        anyDelta = true;
      }
    }
    if (anyDelta) {
      setScoreDeltas((cur) => ({ ...cur, ...nextDeltas }));
    }
    if (killTotal > prev.killTotal) {
      const flashId = ++fxSeqRef.current;
      setKillFlash({ id: flashId, count: killTotal - prev.killTotal });
      schedule(() => {
        setKillFlash((cur) => (cur && cur.id === flashId ? null : cur));
      }, 700);
    }

    // Fresh shot → floating damage / KILL pop with sparks in the firing lane.
    const shot = state.lastShot;
    if (shot && shot.id !== prev.lastShotId) {
      const shooter = players.find((p) => p.id === shot.playerId);
      const gained = Math.max(0, (pointsById[shot.playerId] ?? 0) - (prev.pointsById[shot.playerId] ?? 0));
      const popId = ++fxSeqRef.current;
      const pop: HitPop = {
        id: popId,
        lane: shot.lane,
        dist: Math.max(9, Math.min(86, shot.dist)),
        text: shot.killed ? 'KILL!' : `-${shot.damage}`,
        sub: shot.killed
          ? `+${gained} PTS`
          : shot.aim === 'head'
          ? 'HEADSHOT'
          : 'CRIPPLED',
        killed: shot.killed,
        color: shooter?.color ?? '#a3e635',
        jitter: ((popId * 37) % 5) - 2
      };
      setPops((cur) => [...cur.slice(-8), pop]);
      schedule(() => {
        setPops((cur) => cur.filter((p) => p.id !== popId));
      }, 1000);
    }
  }, [state, players, arenaControls, schedule]);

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
  const isCritical = barPct < CRITICAL_PCT;
  const secondsLeft = alarmAt ? Math.max(0, Math.ceil((alarmAt - now) / 1000)) : null;
  const totalHp = state.zombies.reduce((sum, z) => sum + Math.max(0, z.hp), 0);
  const juggernauts = state.zombies.filter((z) => z.kind === 'juggernaut').length;
  const laneLabels = state.layout.lanes;
  const shot = state.lastShot;
  const shotColor = shot ? playerById(shot.playerId)?.color ?? '#a3e635' : '#a3e635';

  return (
    <div className="relative flex h-full flex-col overflow-hidden text-stone-100">
      <style>{HOST_CSS}</style>

      {/* Ambient brutalist lighting */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% -10%, rgba(132,204,22,0.12), transparent 55%), radial-gradient(ellipse at 100% 110%, rgba(220,38,38,0.14), transparent 55%), linear-gradient(180deg, #0a0b08, #070706)'
        }}
      />
      <div aria-hidden className="zs-scanlines pointer-events-none absolute inset-0 z-0 opacity-50" />

      {/* Persistent crimson critical vignette */}
      {isCritical && state.phase !== 'FINISHED' && (
        <motion.div
          aria-hidden
          initial={{ opacity: 0.35 }}
          animate={{ opacity: [0.35, 0.85, 0.35] }}
          transition={{ duration: 1.05, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute inset-0 z-40"
          style={{
            background:
              'radial-gradient(ellipse at center, transparent 46%, rgba(220,38,38,0.26) 80%, rgba(127,29,29,0.62) 100%)',
            boxShadow: 'inset 0 0 140px rgba(220,38,38,0.55)'
          }}
        />
      )}

      {/* Transient breach flash on every barricade hit */}
      <AnimatePresence>
        {breachFx && (
          <motion.div
            key={breachFx.id}
            initial={{ opacity: breachFx.critical ? 1 : 0.78 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: breachFx.critical ? 0.75 : 0.5, ease: 'easeOut' }}
            className="pointer-events-none absolute inset-0 z-50 flex items-start justify-center pt-24"
            style={{
              background: breachFx.critical
                ? 'radial-gradient(ellipse at center, rgba(239,68,68,0.06) 22%, rgba(185,28,28,0.55) 84%, rgba(127,29,29,0.88) 100%)'
                : 'radial-gradient(ellipse at center, transparent 34%, rgba(220,38,38,0.4) 90%)',
              boxShadow: `inset 0 0 170px rgba(239,68,68,${breachFx.critical ? 0.85 : 0.62})`
            }}
          >
            <motion.div
              initial={{ scale: 0.7, y: 8 }}
              animate={{ scale: 1.08, y: -10 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className="rounded-xl border-2 border-red-300/80 bg-red-950/90 px-4 py-1.5 font-display text-2xl font-black uppercase italic tracking-wide text-red-100 shadow-[0_0_34px_rgba(239,68,68,0.85)]"
            >
              -{breachFx.amount} WALL HP
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Shaking arena stage */}
      <motion.div
        animate={arenaControls}
        className="relative z-10 flex h-full min-h-0 flex-col gap-3"
      >
        {/* Top command bar */}
        <div className="relative flex flex-wrap items-center gap-3 overflow-hidden rounded-2xl border-2 border-lime-500/30 bg-[linear-gradient(180deg,#181c11,#0c0e09)] px-4 py-2.5 shadow-[0_14px_40px_rgba(0,0,0,0.65)]">
          <div className="zs-hazard pointer-events-none absolute inset-x-0 top-0 h-1 opacity-70" />
          <div className="flex min-w-0 items-center gap-3">
            <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-lime-400/80 bg-lime-500/15 text-lime-300 shadow-[0_0_26px_rgba(132,204,22,0.4)]">
              <Skull className="h-5 w-5" />
              <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.95)]" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate font-display text-2xl font-black uppercase italic tracking-wide text-white">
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
              initial={{ scale: 1.18, rotate: -2 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 16 }}
              className="relative overflow-hidden rounded-xl border-2 border-lime-400/60 bg-lime-500/10 px-4 py-1.5 text-center shadow-[0_0_22px_rgba(132,204,22,0.22)]"
            >
              <div className="zs-hazard absolute inset-x-0 bottom-0 h-0.5 opacity-60" />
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

        {/* Barricade wall meter + siege status */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div
            className={`relative overflow-hidden rounded-2xl border-2 p-3 ${
              isCritical ? 'zs-wall-critical border-red-500/80' : 'border-stone-600/60'
            }`}
            style={{ background: 'linear-gradient(135deg,#1c1917,#292524 45%,#11100e)' }}
          >
            <div
              className="pointer-events-none absolute inset-0 opacity-80"
              style={{ background: `radial-gradient(circle at 0% 50%, ${barColor}26, transparent 55%)` }}
            />
            <div className="relative flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-[11px] font-black uppercase tracking-[0.2em] text-stone-200">
                <span
                  className="flex h-7 w-7 items-center justify-center rounded-lg border-2"
                  style={{
                    borderColor: `${barColor}bb`,
                    backgroundColor: `${barColor}1f`,
                    color: barColor,
                    boxShadow: `0 0 16px ${barColor}55`
                  }}
                >
                  <Shield className="h-4 w-4" />
                </span>
                <span>Barricade Integrity</span>
                {isCritical ? (
                  <span className="zs-siren inline-flex items-center gap-1 rounded-md border border-red-300/80 bg-red-500 px-2 py-0.5 text-[9px] font-black text-stone-950">
                    <Skull className="h-3 w-3" /> CRITICAL
                  </span>
                ) : (
                  <span className="rounded-md border border-white/10 bg-black/30 px-2 py-0.5 text-[9px] font-bold tracking-[0.16em] text-stone-400">
                    HOLD THE LINE
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2">
                <span
                  className="font-mono text-lg font-black leading-none"
                  style={{ color: barColor, textShadow: `0 0 14px ${barColor}88` }}
                >
                  {nextBarricadeLabel(state)}
                </span>
                <span
                  className="rounded-md border border-white/10 bg-black/40 px-1.5 py-0.5 font-mono text-[10px] font-black"
                  style={{ color: barColor }}
                >
                  {Math.round(barPct)}%
                </span>
              </div>
            </div>

            <div className="relative mt-2.5 h-7 overflow-hidden rounded-lg border-2 border-black/80 bg-black/70 p-1 shadow-[inset_0_2px_8px_rgba(0,0,0,0.8)]">
              <div className="relative h-full w-full overflow-hidden rounded">
                {/* trailing ghost chunk */}
                <motion.div
                  initial={false}
                  animate={{ width: `${barPct}%` }}
                  transition={{ duration: 0.6, delay: 0.3, ease: 'easeOut' }}
                  className="absolute inset-y-0 left-0 rounded bg-red-50/85"
                />
                {/* live fill */}
                <div
                  className="absolute inset-y-0 left-0 overflow-hidden rounded transition-[width] duration-300 ease-out"
                  style={{
                    width: `${barPct}%`,
                    background: `linear-gradient(180deg, ${barColor} 0%, ${barColor} 48%, ${barColor}bb 100%)`,
                    boxShadow: `0 0 16px ${barColor}aa, inset 0 1px 0 rgba(255,255,255,0.5)`
                  }}
                >
                  <div className="zs-hazard absolute inset-0 opacity-20" />
                  <div className="absolute inset-x-0 top-0 h-1/2 bg-white/15" />
                </div>
                {/* 24 segment ticks */}
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(90deg, transparent 0, transparent calc(4.1667% - 1px), rgba(0,0,0,0.7) calc(4.1667% - 1px), rgba(0,0,0,0.7) 4.1667%)'
                  }}
                />
                {/* 40% critical threshold marker */}
                <div className="pointer-events-none absolute inset-y-0 left-[40%] w-[2px] -translate-x-1/2 bg-white/70 shadow-[0_0_6px_rgba(255,255,255,0.8)]" />
              </div>
              {isCritical && (
                <motion.div
                  animate={{ opacity: [0.1, 0.42, 0.1] }}
                  transition={{ duration: 0.85, repeat: Infinity, ease: 'easeInOut' }}
                  className="pointer-events-none absolute inset-0 bg-red-600"
                />
              )}
            </div>
            <div className="relative mt-1 flex justify-between font-mono text-[8px] font-black uppercase tracking-widest text-stone-500">
              <span>0%</span>
              <span className="absolute left-[40%] -translate-x-1/2 text-red-400/90">▲ 40% CRITICAL</span>
              <span>100%</span>
            </div>
          </div>

          <div className="relative flex items-center justify-between gap-3 overflow-hidden rounded-2xl border-2 border-stone-700/60 bg-stone-950/70 px-4 py-3">
            <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(circle at 100% 0%, rgba(132,204,22,0.1), transparent 55%)' }} />
            <div className="relative min-w-0">
              <div className="font-mono text-[10px] font-black uppercase tracking-[0.2em] text-lime-300">
                {state.phase === 'DRAFT' ? 'PERK DRAFT' : 'SIEGE STATUS'}
              </div>
              <motion.div
                key={state.lastEventText}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.22 }}
                className="mt-0.5 truncate font-display text-base font-bold text-stone-100"
              >
                {state.lastEventText}
              </motion.div>
            </div>
            <div className="relative flex shrink-0 gap-2">
              <div className="relative rounded-xl border border-lime-500/30 bg-lime-500/10 px-3 py-1.5 text-center">
                <div className="font-mono text-[9px] uppercase text-lime-300">Hostiles</div>
                <div className="font-display text-lg font-black leading-none text-white">
                  {state.zombies.length}
                </div>
                <AnimatePresence>
                  {killFlash && (
                    <motion.div
                      key={killFlash.id}
                      initial={{ opacity: 0, y: 6, scale: 0.7 }}
                      animate={{ opacity: [0, 1, 1, 0], y: -20, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.68, ease: 'easeOut' }}
                      className="pointer-events-none absolute -top-3 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-md border border-lime-200/70 bg-lime-400 px-1.5 py-0.5 font-mono text-[9px] font-black text-stone-950 shadow-[0_0_18px_rgba(163,230,53,0.85)]"
                    >
                      KILL +{killFlash.count}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              {juggernauts > 0 && (
                <div className="zs-wall-critical rounded-xl border border-red-500/60 bg-red-500/15 px-3 py-1.5 text-center">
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
            <div className="relative flex min-h-0 flex-col overflow-hidden rounded-2xl border-2 border-fuchsia-500/50 bg-[radial-gradient(circle_at_50%_0%,rgba(217,70,239,0.2),rgba(12,10,9,0.97)_60%)] p-4">
              <div className="zs-scanlines pointer-events-none absolute inset-0 opacity-40" />
              <div className="relative text-center">
                <div className="font-mono text-[10px] font-black uppercase tracking-[0.3em] text-fuchsia-300">
                  Wave {state.wave} Cleared
                </div>
                <h2 className="mt-1 font-display text-3xl font-black uppercase italic tracking-wide text-white drop-shadow-[0_0_18px_rgba(217,70,239,0.45)]">
                  Roguelite Perk Draft
                </h2>
                <p className="mt-1 text-sm text-stone-400">
                  Each survivor locks 1 of 3 random perks — next wave spawns when the squad is ready.
                </p>
              </div>
              <div className="relative mt-4 grid flex-1 content-start gap-3 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
                {state.playerOrder.map((id) => {
                  const p = state.players[id];
                  const pl = playerById(id);
                  const picked = state.draftPicks[id];
                  const options = state.draftOptions[id] ?? [];
                  const color = pl?.color ?? '#84cc16';
                  return (
                    <div
                      key={id}
                      className="relative overflow-hidden rounded-2xl border-2 bg-stone-950/80 p-3"
                      style={{
                        borderColor: picked ? `${color}cc` : `${color}55`,
                        boxShadow: picked ? `0 0 24px ${color}44, inset 3px 0 0 ${color}` : `inset 3px 0 0 ${color}55`
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="flex h-9 w-9 items-center justify-center rounded-xl border-2 text-xl"
                          style={{
                            borderColor: color,
                            backgroundColor: `${color}22`,
                            boxShadow: `0 0 14px ${color}44`
                          }}
                        >
                          {pl?.avatar ?? '🧟'}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-display text-sm font-black uppercase text-white">
                            {pl?.name ?? id}
                          </div>
                          <div
                            className={`font-mono text-[9px] font-black uppercase tracking-wider ${
                              picked ? 'text-lime-300' : 'animate-pulse text-amber-300'
                            }`}
                          >
                            {picked ? '✓ PERK LOCKED' : 'CHOOSING…'}
                          </div>
                        </div>
                      </div>
                      {picked ? (
                        <div
                          className="mt-3 flex items-center gap-2 rounded-xl border-2 px-2.5 py-2"
                          style={{
                            borderColor: PERK_INFO[picked].accent,
                            background: `linear-gradient(135deg, ${PERK_INFO[picked].accent}2e, rgba(0,0,0,0.35))`
                          }}
                        >
                          <span className="text-2xl drop-shadow-[0_0_10px_rgba(255,255,255,0.35)]">
                            {PERK_INFO[picked].glyph}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-display text-sm font-black uppercase text-white">
                              {PERK_INFO[picked].label}
                            </div>
                            <div
                              className="truncate font-mono text-[9px] font-black uppercase tracking-wide"
                              style={{ color: PERK_INFO[picked].accent }}
                            >
                              {PERK_VISUAL[picked].power}
                            </div>
                          </div>
                          <span
                            className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[8px] font-black uppercase text-stone-950"
                            style={{ backgroundColor: PERK_VISUAL[picked].tierColor }}
                          >
                            {PERK_VISUAL[picked].tier}
                          </span>
                        </div>
                      ) : (
                        <div className="mt-3 grid grid-cols-3 gap-1.5">
                          {options.map((perk) => {
                            const v = PERK_VISUAL[perk];
                            return (
                              <div
                                key={perk}
                                className="relative overflow-hidden rounded-lg border-2 bg-black/40 px-1 py-1.5 text-center"
                                style={{
                                  borderColor: `${PERK_INFO[perk].accent}bb`,
                                  background: `linear-gradient(180deg, ${PERK_INFO[perk].accent}26, rgba(0,0,0,0.45))`
                                }}
                              >
                                <div className="text-xl drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
                                  {PERK_INFO[perk].glyph}
                                </div>
                                <div className="truncate font-mono text-[8px] font-black uppercase text-stone-100">
                                  {PERK_INFO[perk].label}
                                </div>
                                <div
                                  className="truncate font-mono text-[7px] font-black uppercase"
                                  style={{ color: PERK_INFO[perk].accent }}
                                >
                                  {v.power}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="relative flex min-h-0 flex-col overflow-hidden rounded-2xl border-2 border-stone-700/70 bg-[linear-gradient(90deg,#0c0b0a_0%,#171512_55%,#0e0d0b_100%)] p-2.5 shadow-[0_24px_60px_rgba(0,0,0,0.7)]">
              {/* atmospheric lighting + scanlines */}
              <div
                className="pointer-events-none absolute inset-0 z-0"
                style={{
                  background:
                    'radial-gradient(ellipse at 50% 0%, rgba(132,204,22,0.1), transparent 55%), radial-gradient(ellipse at 100% 50%, rgba(239,68,68,0.1), transparent 50%), radial-gradient(ellipse at 0% 50%, rgba(251,146,60,0.08), transparent 45%)'
                }}
              />
              <div className="zs-scanlines pointer-events-none absolute inset-0 z-0 opacity-60" />
              <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-2">
                {([0, 1, 2] as const).map((lane) => {
                  const laneZombies = state.zombies
                    .filter((z) => z.lane === lane)
                    .sort((a, b) => b.dist - a.dist);
                  const isAltar = state.layout.altarLane === lane;
                  const isBox = state.layout.boxLane === lane;
                  const laneMinDist = laneZombies.reduce(
                    (min, z) => Math.min(min, z.dist),
                    Number.POSITIVE_INFINITY
                  );
                  const laneWarn = laneMinDist <= LANE_WARN_DIST;
                  const laneDanger = laneMinDist <= LANE_DANGER_DIST;
                  const lanePops = pops.filter((pop) => pop.lane === lane);
                  return (
                    <div
                      key={lane}
                      className="grid min-h-0 flex-1 grid-cols-[112px_minmax(0,1fr)] gap-2"
                    >
                      {/* Lane header / barricade seam */}
                      <div
                        className={`relative flex flex-col justify-center overflow-hidden rounded-xl border-2 px-2.5 py-1.5 transition-colors ${
                          laneDanger
                            ? 'zs-wall-critical border-rose-500 bg-rose-950/70'
                            : laneWarn
                            ? 'border-orange-400/80 bg-orange-950/40'
                            : isAltar
                            ? 'border-lime-400/70 bg-lime-500/10'
                            : isBox
                            ? 'border-amber-400/70 bg-amber-500/10'
                            : 'border-stone-700 bg-stone-900/80'
                        }`}
                      >
                        {laneWarn && (
                          <motion.div
                            animate={{ opacity: [0.45, 1, 0.45] }}
                            transition={{
                              duration: laneDanger ? 0.45 : 0.9,
                              repeat: Infinity,
                              ease: 'easeInOut'
                            }}
                            className={`mb-0.5 inline-flex items-center gap-1 self-start rounded px-1.5 py-0.5 font-mono text-[8px] font-black uppercase tracking-widest ${
                              laneDanger ? 'bg-rose-500 text-stone-950' : 'bg-orange-400/90 text-stone-950'
                            }`}
                          >
                            ⚠ {laneDanger ? 'BREACH!' : 'CLOSING IN'}
                          </motion.div>
                        )}
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[9px] font-black uppercase tracking-widest text-stone-400">
                            Lane {lane + 1}
                          </span>
                          <span
                            className={`font-mono text-[10px] font-black ${
                              laneWarn ? 'text-rose-300' : 'text-white'
                            }`}
                          >
                            {laneZombies.length}
                          </span>
                        </div>
                        <div className="truncate font-display text-base font-black uppercase leading-tight text-white">
                          {laneLabels[lane]}
                        </div>
                        <div className="mt-1 flex flex-col gap-1">
                          {isAltar && (
                            <span className="inline-flex items-center gap-1 self-start rounded border border-lime-400/60 bg-lime-500/20 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase tracking-wider text-lime-200">
                              ⛩ ALTAR
                            </span>
                          )}
                          {isBox && (
                            <span className="inline-flex items-center gap-1 self-start rounded border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase tracking-wider text-amber-200">
                              🎁 BOX
                            </span>
                          )}
                          {!isAltar && !isBox && !laneWarn && (
                            <span className="font-mono text-[8px] uppercase tracking-wider text-stone-600">
                              BARRICADE EDGE
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Lane track: barricade left, spawn right */}
                      <div
                        className={`relative min-h-[104px] overflow-hidden rounded-xl border-2 ${
                          laneDanger
                            ? 'border-rose-500/80'
                            : laneWarn
                            ? 'border-orange-500/50'
                            : 'border-stone-800'
                        }`}
                        style={{
                          background:
                            'linear-gradient(90deg, rgba(132,204,22,0.07) 0%, rgba(0,0,0,0) 18%, rgba(0,0,0,0.35) 100%)'
                        }}
                      >
                        {/* Concrete seam */}
                        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-2 border-r-2 border-stone-600 bg-[repeating-linear-gradient(0deg,#292524_0px,#292524_8px,#1c1917_8px,#1c1917_16px)]" />
                        {/* Barricade glow */}
                        <div
                          className="pointer-events-none absolute inset-y-0 left-0 w-16"
                          style={{ background: `linear-gradient(90deg, ${barColor}26, transparent)` }}
                        />
                        {/* Road markings */}
                        <div className="pointer-events-none absolute inset-x-6 top-1/2 h-px -translate-y-1/2 bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.16)_0px,rgba(255,255,255,0.16)_14px,transparent_14px,transparent_28px)]" />
                        <div className="pointer-events-none absolute right-2 top-1.5 font-mono text-[8px] font-black uppercase tracking-[0.25em] text-stone-600">
                          SPAWN →
                        </div>
                        <div className="pointer-events-none absolute bottom-1.5 left-3 font-mono text-[8px] font-black uppercase tracking-[0.2em] text-stone-500">
                          ← BARRICADE
                        </div>

                        {/* Threat lane glow + glowing chevrons pointing at the wall */}
                        {laneWarn && (
                          <>
                            <motion.div
                              animate={{ opacity: [0.25, 0.72, 0.25] }}
                              transition={{
                                duration: laneDanger ? 0.5 : 1.1,
                                repeat: Infinity,
                                ease: 'easeInOut'
                              }}
                              className="pointer-events-none absolute inset-y-0 left-0 z-10 w-[32%]"
                              style={{
                                background: laneDanger
                                  ? 'linear-gradient(90deg, rgba(239,68,68,0.58), rgba(239,68,68,0.14) 60%, transparent)'
                                  : 'linear-gradient(90deg, rgba(249,115,22,0.42), rgba(249,115,22,0.08) 60%, transparent)'
                              }}
                            />
                            <motion.div
                              animate={{ x: [-8, 2, -8], opacity: [0.55, 1, 0.55] }}
                              transition={{
                                duration: laneDanger ? 0.5 : 0.9,
                                repeat: Infinity,
                                ease: 'easeInOut'
                              }}
                              className="pointer-events-none absolute inset-y-0 left-[3.5%] z-20 flex items-center"
                            >
                              {[0, 1, 2].map((i) => (
                                <span
                                  key={i}
                                  className={`font-display text-3xl font-black leading-none landscape:text-2xl ${
                                    laneDanger
                                      ? 'text-rose-300 drop-shadow-[0_0_10px_rgba(244,63,94,0.95)]'
                                      : 'text-orange-300 drop-shadow-[0_0_8px_rgba(251,146,60,0.85)]'
                                  }`}
                                  style={{ opacity: 1 - i * 0.24, marginLeft: -4 }}
                                >
                                  ‹
                                </span>
                              ))}
                            </motion.div>
                          </>
                        )}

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

                        {/* Hit tracer + impact burst */}
                        {shot && shot.lane === lane && (
                          <motion.div
                            key={shot.id}
                            initial={{ opacity: 1 }}
                            animate={{ opacity: 0 }}
                            transition={{ duration: 0.75, ease: 'easeOut' }}
                            className="pointer-events-none absolute inset-y-0 left-0 z-30"
                            style={{ width: `${Math.max(8, Math.min(90, shot.dist))}%` }}
                          >
                            <div
                              className="absolute left-0 right-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full"
                              style={{
                                background: `linear-gradient(90deg, #ffffff 0%, ${shotColor} 35%, ${
                                  shot.killed ? '#fb7185' : '#fde68a'
                                } 100%)`,
                                boxShadow: `0 0 14px ${shotColor}, 0 0 4px #ffffff`
                              }}
                            />
                            <motion.div
                              initial={{ scale: 0.3, opacity: 1 }}
                              animate={{ scale: 1.7, opacity: 0 }}
                              transition={{ duration: 0.35, ease: 'easeOut' }}
                              className="absolute left-0 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full"
                              style={{
                                background: `radial-gradient(circle, #ffffff 0%, ${shotColor} 45%, transparent 70%)`
                              }}
                            />
                            {shot.killed && (
                              <motion.div
                                initial={{ scale: 0.3, opacity: 1, rotate: 0 }}
                                animate={{ scale: 2.2, opacity: 0, rotate: 40 }}
                                transition={{ duration: 0.55, ease: 'easeOut' }}
                                className="absolute right-0 top-1/2 h-16 w-16 -translate-y-1/2 translate-x-1/2"
                              >
                                <div className="absolute inset-0 rounded-full border-[3px] border-rose-300 shadow-[0_0_26px_rgba(244,63,94,0.95),inset_0_0_16px_rgba(251,113,133,0.6)]" />
                                <div className="absolute inset-0 flex items-center justify-center text-2xl">
                                  💥
                                </div>
                              </motion.div>
                            )}
                            <div className="absolute right-0 top-1/2 flex h-9 w-9 -translate-y-1/2 translate-x-1/2 items-center justify-center rounded-full border-2 border-rose-200 bg-rose-600/80 text-base shadow-[0_0_26px_rgba(244,63,94,1)]">
                              {shot.killed ? '💀' : '🩸'}
                            </div>
                          </motion.div>
                        )}

                        {/* Floating hit / kill sparks */}
                        <AnimatePresence>
                          {lanePops.map((pop) => (
                            <motion.div
                              key={pop.id}
                              initial={{ opacity: 0, scale: 0.5, y: 8 }}
                              animate={{
                                opacity: [0, 1, 1, 0],
                                scale: [0.5, 1.25, 1, 0.92],
                                y: [8, -14, -30, -48]
                              }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.95, times: [0, 0.2, 0.62, 1], ease: 'easeOut' }}
                              className="pointer-events-none absolute z-40 -translate-x-1/2 -translate-y-1/2"
                              style={{ left: `${pop.dist}%`, top: `${46 + pop.jitter * 9}%` }}
                            >
                              <div className="relative flex flex-col items-center">
                                {pop.killed && (
                                  <>
                                    {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                                      const angle = (i / 8) * Math.PI * 2;
                                      return (
                                        <motion.span
                                          key={i}
                                          initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                                          animate={{
                                            x: Math.cos(angle) * 42,
                                            y: Math.sin(angle) * 30,
                                            opacity: 0,
                                            scale: 0.2
                                          }}
                                          transition={{ duration: 0.55, ease: 'easeOut' }}
                                          className="absolute left-1/2 top-1/2 h-2 w-2 rounded-full"
                                          style={{
                                            backgroundColor: i % 2 === 0 ? '#fde047' : '#fb7185',
                                            boxShadow: '0 0 10px currentColor'
                                          }}
                                        />
                                      );
                                    })}
                                  </>
                                )}
                                <span
                                  className={`relative whitespace-nowrap font-display font-black uppercase italic leading-none ${
                                    pop.killed ? 'text-3xl' : 'text-2xl'
                                  }`}
                                  style={{
                                    color: pop.killed ? '#fef08a' : '#ffffff',
                                    textShadow: pop.killed
                                      ? '0 0 18px rgba(250,204,21,0.95), 0 0 6px rgba(239,68,68,0.95), 0 3px 0 rgba(0,0,0,0.9)'
                                      : `0 0 14px ${pop.color}, 0 3px 0 rgba(0,0,0,0.9)`
                                  }}
                                >
                                  {pop.text}
                                </span>
                                <span
                                  className="relative mt-0.5 whitespace-nowrap rounded border border-white/15 bg-black/75 px-1.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider"
                                  style={{ color: pop.killed ? '#fde047' : pop.color }}
                                >
                                  {pop.sub}
                                </span>
                              </div>
                            </motion.div>
                          ))}
                        </AnimatePresence>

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
            </div>
          )}

          {/* Combat feed */}
          <div className="relative flex min-h-0 flex-col overflow-hidden rounded-2xl border-2 border-stone-700/70 bg-[#0e0d0b]/95">
            <div className="flex items-center gap-2 border-b border-stone-700/70 bg-[linear-gradient(180deg,rgba(132,204,22,0.1),transparent)] px-3 py-2 font-mono text-[10px] font-black uppercase tracking-[0.22em] text-lime-300">
              <motion.span
                animate={{ opacity: [0.45, 1, 0.45] }}
                transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
                className="flex"
              >
                <Activity className="h-3.5 w-3.5" />
              </motion.span>
              Combat Feed
            </div>
            <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto p-2">
              {[...state.feed].reverse().map((event) => (
                <motion.div
                  key={event.id}
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className={`rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-bold leading-snug ${
                    TONE_STYLE[event.tone]
                  }`}
                >
                  {event.text}
                </motion.div>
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
            const delta = scoreDeltas[id];
            return (
              <div
                key={id}
                className="relative overflow-hidden rounded-2xl border-2 bg-[linear-gradient(160deg,#151310,#090808)] px-3 py-2"
                style={{
                  borderColor: `${color}99`,
                  boxShadow: `inset 4px 0 0 ${color}, 0 10px 24px rgba(0,0,0,0.55), 0 0 18px ${color}22`
                }}
              >
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{ background: `radial-gradient(circle at 0% 0%, ${color}30, transparent 58%)` }}
                />
                {delta && (
                  <motion.span
                    key={delta.id}
                    initial={{ opacity: 0, y: 8, scale: 0.8 }}
                    animate={{ opacity: [0, 1, 1, 0], y: -18, scale: 1 }}
                    transition={{ duration: 1.0, times: [0, 0.15, 0.6, 1], ease: 'easeOut' }}
                    className="pointer-events-none absolute right-2 top-0 z-10 font-mono text-xs font-black text-lime-300"
                    style={{ textShadow: '0 0 12px rgba(163,230,53,0.9)' }}
                  >
                    +{delta.delta} PTS
                  </motion.span>
                )}
                <div className="relative flex items-center gap-2">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 text-lg"
                    style={{
                      borderColor: color,
                      backgroundColor: `${color}26`,
                      boxShadow: `0 0 14px ${color}55`
                    }}
                  >
                    {pl?.avatar ?? '🧟'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-sm font-black uppercase leading-tight text-white">
                      {pl?.name ?? id}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span
                        className="inline-flex min-w-0 items-center gap-1 truncate rounded-md border px-1.5 py-0.5 font-mono text-[8px] font-black uppercase leading-none tracking-wide"
                        style={{
                          borderColor: `${color}77`,
                          backgroundColor: `${color}1f`,
                          color
                        }}
                      >
                        <span className="shrink-0">{weapon.glyph}</span>
                        <span className="truncate">{weapon.label}</span>
                      </span>
                    </div>
                  </div>
                  <div className="relative shrink-0 text-right">
                    <motion.div
                      key={p.points}
                      initial={{ scale: 1.28, color: '#ffffff' }}
                      animate={{ scale: 1, color: '#bef264' }}
                      transition={{ type: 'spring', stiffness: 380, damping: 18 }}
                      className="font-mono text-base font-black leading-none text-lime-300"
                    >
                      {p.points}
                    </motion.div>
                    <div className="mt-0.5 font-mono text-[8px] font-black uppercase tracking-wider text-stone-500">
                      PTS
                    </div>
                  </div>
                </div>
                <div className="relative mt-1.5 flex items-center justify-between gap-2 font-mono text-[9px] font-bold uppercase">
                  <span className="flex items-center gap-1.5 text-stone-400">
                    <span className="rounded bg-black/50 px-1 py-0.5 text-stone-300">L{lane + 1}</span>
                    <span className="flex items-center gap-0.5" title={`Gun level ${p.gunLevel}/4`}>
                      {[0, 1, 2, 3].map((i) => (
                        <span
                          key={i}
                          className="h-2 w-1.5 rounded-sm"
                          style={{
                            backgroundColor: i < p.gunLevel ? color : 'rgba(255,255,255,0.12)',
                            boxShadow: i < p.gunLevel ? `0 0 6px ${color}` : undefined
                          }}
                        />
                      ))}
                    </span>
                    <span className="text-stone-400">
                      {p.kills} <span className="text-stone-600">KILLS</span>
                    </span>
                  </span>
                  <div className="flex gap-1">
                    {p.perks.map((perk, idx) => (
                      <span
                        key={`${perk}-${idx}`}
                        title={`${PERK_INFO[perk].label}: ${PERK_INFO[perk].description}`}
                        className="flex h-5 w-5 items-center justify-center rounded-md border text-[11px] leading-none"
                        style={{
                          borderColor: `${PERK_INFO[perk].accent}99`,
                          backgroundColor: `${PERK_INFO[perk].accent}26`
                        }}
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
      </motion.div>

      {/* Dramatic wave / boss / breach banner splash */}
      <AnimatePresence>
        {banner && (
          <motion.div
            key={banner.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.05 }}
            transition={{ duration: 0.22 }}
            className="pointer-events-none absolute inset-0 z-[70] flex items-center justify-center overflow-hidden"
          >
            <motion.div
              initial={{ scaleX: 0.1, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 1 }}
              exit={{ scaleX: 0.55, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 240, damping: 24 }}
              className="relative flex w-full flex-col items-center justify-center border-y-4 py-6 backdrop-blur-[2px]"
              style={{
                background: BANNER_STYLE[banner.kind].background,
                borderColor: BANNER_STYLE[banner.kind].border,
                boxShadow: `0 0 60px ${BANNER_STYLE[banner.kind].accent}55, inset 0 0 40px rgba(0,0,0,0.6)`
              }}
            >
              <div className="zs-hazard absolute inset-x-0 top-0 h-1.5 opacity-85" />
              <div className="zs-hazard absolute inset-x-0 bottom-0 h-1.5 opacity-85" />
              <motion.div
                initial={{ scale: 0.5, rotate: -4, y: 22, opacity: 0 }}
                animate={{ scale: [0.5, 1.14, 1], rotate: [-4, 1.2, 0], y: 0, opacity: 1 }}
                transition={{ duration: 0.5, times: [0, 0.58, 1], ease: [0.22, 1.2, 0.36, 1] }}
                className="px-6 text-center"
              >
                <div
                  className="font-display text-5xl font-black uppercase italic leading-none tracking-tight md:text-7xl"
                  style={{ color: BANNER_STYLE[banner.kind].text, textShadow: BANNER_STYLE[banner.kind].glow }}
                >
                  {banner.title}
                </div>
                <div className="mt-2.5 font-mono text-[11px] font-black uppercase tracking-[0.34em] text-stone-200 md:text-sm">
                  {banner.sub}
                </div>
              </motion.div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

function nextBarricadeLabel(state: SiegePublicView): string {
  return `${Math.ceil(state.barricade)} / ${state.maxBarricade} HP`;
}
