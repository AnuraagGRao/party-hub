import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Crosshair, Crown, RotateCw, Skull, Trophy, Zap } from 'lucide-react';
import {
  ARENA_RADIUS,
  MIN_ARENA_RADIUS,
  NEON_PLAYER_RADIUS,
  type NeonDriftAction,
  type NeonDriftPhase,
  type NeonDriftPrivateView,
  type NeonDriftPublicView
} from '../../../shared/games/neon-drift-arena/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

const MOVE_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight'
]);
const STEER_INTERVAL_MS = 100;
const STEER_THROTTLE_MS = 85;
const BOOST_LOCK_MS = 240;
const STICK_DEADZONE = 0.12;
const BOOST_COST_DISPLAY = 35;
const ROUND_OVER_AUTO_TICKS = 25;

function directionFromKeys(keys: Set<string>): { x: number; y: number } {
  let x = 0;
  let y = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
  const mag = Math.hypot(x, y);
  if (mag > 1) {
    x /= mag;
    y /= mag;
  }
  return { x, y };
}

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(min, Math.min(max, value));
}

function ArenaRadar({
  state,
  meId
}: {
  state: NeonDriftPublicView;
  meId: string;
}) {
  const radius = Math.max(1, Math.min(ARENA_RADIUS, state.arenaRadius));
  const danger = state.arenaRadius <= MIN_ARENA_RADIUS + 14;
  return (
    <svg
      viewBox="-114 -114 228 228"
      preserveAspectRatio="xMidYMid meet"
      className="h-full w-full"
      aria-label="Live arena radar"
    >
      <defs>
        <radialGradient id="neon-drift-radar-floor" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0e7490" stopOpacity="0.42" />
          <stop offset="68%" stopColor="#082f49" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#020617" stopOpacity="0.05" />
        </radialGradient>
      </defs>
      <circle
        cx="0"
        cy="0"
        r={ARENA_RADIUS}
        fill="none"
        stroke="#22d3ee"
        strokeOpacity="0.2"
        strokeWidth="1.6"
        strokeDasharray="4 6"
      />
      <circle
        cx="0"
        cy="0"
        r={radius}
        fill="none"
        stroke={danger ? '#fb7185' : '#f43f5e'}
        strokeOpacity="0.35"
        strokeWidth="6"
        className="animate-pulse"
      />
      <circle
        cx="0"
        cy="0"
        r={radius}
        fill="url(#neon-drift-radar-floor)"
        stroke={danger ? '#fda4af' : '#fb7185'}
        strokeWidth="2.5"
      />
      <circle
        cx="0"
        cy="0"
        r={Math.max(1, radius - 5)}
        fill="none"
        stroke="#22d3ee"
        strokeOpacity="0.5"
        strokeWidth="1"
        strokeDasharray="5 5"
      />
      <line x1="-100" y1="0" x2="100" y2="0" stroke="#22d3ee" strokeOpacity="0.1" strokeWidth="1" />
      <line x1="0" y1="-100" x2="0" y2="100" stroke="#22d3ee" strokeOpacity="0.1" strokeWidth="1" />
      {state.playerOrder.map((id) => {
        const p = state.players[id];
        if (!p) return null;
        const isMe = id === meId;
        const px = clampValue(p.x, -104, 104);
        const py = clampValue(p.y, -104, 104);
        return (
          <g key={id} opacity={p.alive ? 1 : 0.22}>
            {p.alive && isMe && (
              <circle
                cx={px}
                cy={py}
                r={NEON_PLAYER_RADIUS + 5.5}
                fill="none"
                stroke="#ffffff"
                strokeOpacity="0.8"
                strokeWidth="1.8"
              />
            )}
            <circle
              cx={px}
              cy={py}
              r={isMe ? NEON_PLAYER_RADIUS + 1 : NEON_PLAYER_RADIUS - 1.5}
              fill={p.color ?? '#06b6d4'}
              stroke={isMe ? '#ffffff' : 'rgba(255,255,255,0.5)'}
              strokeWidth={isMe ? 2.2 : 1.2}
            />
          </g>
        );
      })}
      <circle cx="0" cy="0" r="2.2" fill="#e2e8f0" fillOpacity="0.75" />
    </svg>
  );
}

export const NeonDriftArenaControllerView: React.FC<
  ControllerGameViewProps<NeonDriftPublicView, NeonDriftPrivateView, NeonDriftAction>
> = ({ publicState, privateState, me, players, winners, isVip, dispatch, onReturnToLobby }) => {
  const [stick, setStick] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [keyActive, setKeyActive] = useState(false);

  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const dragDirRef = useRef({ x: 0, y: 0 });
  const keysRef = useRef<Set<string>>(new Set());
  const lastDirRef = useRef({ x: 0, y: 0 });
  const lastSentAtRef = useRef(0);
  const lastBoostAtRef = useRef(0);
  const dispatchRef = useRef(dispatch);
  const liveRef = useRef<{
    alive: boolean;
    canBoost: boolean;
    phase: NeonDriftPhase;
  }>({ alive: false, canBoost: false, phase: 'PLAYING' });

  const aliveNow = Boolean(privateState?.alive);
  const phaseNow = (publicState?.phase ?? 'PLAYING') as NeonDriftPhase;
  dispatchRef.current = dispatch;
  liveRef.current = {
    alive: aliveNow,
    canBoost: Boolean(privateState?.canBoost) && aliveNow && phaseNow === 'PLAYING',
    phase: phaseNow
  };

  const flushSteer = useCallback((boostRequest = false) => {
    const live = liveRef.current;
    if (live.phase !== 'PLAYING' || !live.alive) return;

    const keyDir = directionFromKeys(keysRef.current);
    const dragDir = dragDirRef.current;
    let dir =
      keyDir.x !== 0 || keyDir.y !== 0
        ? keyDir
        : Math.hypot(dragDir.x, dragDir.y) > 0.001
          ? { x: dragDir.x, y: dragDir.y }
          : { x: 0, y: 0 };

    if (dir.x === 0 && dir.y === 0) {
      if (!boostRequest) return;
      dir = lastDirRef.current;
    }

    const now = Date.now();
    if (boostRequest) {
      if (!live.canBoost || now - lastBoostAtRef.current < BOOST_LOCK_MS) return;
      lastBoostAtRef.current = now;
      lastSentAtRef.current = now;
      lastDirRef.current = dir;
      triggerHaptic('alert');
      dispatchRef.current({ type: 'STEER_INPUT', dx: dir.x, dy: dir.y, boost: true });
      return;
    }

    if (Math.hypot(dir.x, dir.y) < 0.001) return;
    if (now - lastSentAtRef.current < STEER_THROTTLE_MS) return;
    lastSentAtRef.current = now;
    lastDirRef.current = dir;
    dispatchRef.current({ type: 'STEER_INPUT', dx: dir.x, dy: dir.y });
  }, []);

  // Continuous steering while the pad or keyboard direction is held (~10 Hz).
  useEffect(() => {
    const timer = window.setInterval(() => {
      const live = liveRef.current;
      if (live.phase !== 'PLAYING' || !live.alive) return;
      const keyDir = directionFromKeys(keysRef.current);
      const dragDir = dragDirRef.current;
      const hasInput =
        keyDir.x !== 0 ||
        keyDir.y !== 0 ||
        Math.hypot(dragDir.x, dragDir.y) > 0.001;
      if (hasInput) flushSteer(false);
    }, STEER_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [flushSteer]);

  // PC keyboard: WASD / arrows steer, Space triggers BOOST RAM.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) flushSteer(true);
        return;
      }
      if (!MOVE_KEYS.has(e.code)) return;
      e.preventDefault();
      keysRef.current.add(e.code);
      setKeyActive(true);
      if (!e.repeat) flushSteer(false);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!MOVE_KEYS.has(e.code)) return;
      keysRef.current.delete(e.code);
      setKeyActive(keysRef.current.size > 0);
    };

    const onBlur = () => {
      keysRef.current.clear();
      setKeyActive(false);
      activePointerRef.current = null;
      dragDirRef.current = { x: 0, y: 0 };
      setStick({ x: 0, y: 0 });
      setDragging(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [flushSteer]);

  // Tactile feedback when eliminated, winning a round, or winning the match.
  const prevAliveRef = useRef(true);
  useEffect(() => {
    if (!publicState || !privateState) return;
    if (
      prevAliveRef.current &&
      !privateState.alive &&
      publicState.phase === 'PLAYING'
    ) {
      triggerHaptic('alert');
    }
    prevAliveRef.current = privateState.alive;
  }, [privateState?.alive, publicState?.phase]);

  const prevPhaseRef = useRef<NeonDriftPhase | null>(null);
  useEffect(() => {
    const phase = (publicState?.phase ?? null) as NeonDriftPhase | null;
    if (phase === prevPhaseRef.current) return;
    prevPhaseRef.current = phase;
    if (!publicState) return;
    if (phase === 'ROUND_OVER' && publicState.roundWinnerId === me.id) {
      triggerHaptic('turn');
    }
    if (
      phase === 'FINISHED' &&
      (winners?.includes(me.id) || publicState.winners?.includes(me.id))
    ) {
      triggerHaptic('win');
    }
  }, [publicState?.phase, publicState?.roundWinnerId, publicState?.winners, winners, me.id]);

  if (!publicState || !privateState) return null;

  const winningIds = winners && winners.length > 0 ? winners : publicState.winners;
  if (publicState.phase === 'FINISHED' && winningIds && winningIds.length > 0) {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <ResultPodium
          winners={winningIds}
          players={players}
          summary={publicState.lastEventText}
          onReturnToLobby={isVip ? onReturnToLobby : undefined}
        />
      </div>
    );
  }

  const phase = publicState.phase;
  const alive = Boolean(privateState.alive);
  const interactive = alive && phase === 'PLAYING';
  const canBoost = Boolean(privateState.canBoost) && interactive;
  const meState = privateState.me;
  const meColor = meState?.color ?? me.color ?? '#06b6d4';
  const myRounds = meState?.roundsWon ?? 0;
  const roundsToWin = Math.max(1, publicState.roundsToWin);
  const boostEnergy = Math.max(0, Math.min(100, privateState.boostEnergy));
  const padActive = dragging || keyActive;
  const ringDanger = publicState.arenaRadius <= MIN_ARENA_RADIUS + 14;
  const roundOverPct = Math.min(100, (publicState.roundOverTicks / ROUND_OVER_AUTO_TICKS) * 100);
  const secondsToNext = Math.max(
    1,
    Math.ceil((ROUND_OVER_AUTO_TICKS - publicState.roundOverTicks) / 10)
  );

  const updateDrag = (clientX: number, clientY: number) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = Math.max(1, Math.min(rect.width, rect.height) * 0.42);
    const rawX = (clientX - cx) / radius;
    const rawY = (clientY - cy) / radius;
    const rawMag = Math.hypot(rawX, rawY);
    const clamped = Math.min(1, rawMag);
    const ux = rawMag > 1e-6 ? rawX / rawMag : 0;
    const uy = rawMag > 1e-6 ? rawY / rawMag : 0;
    const visual = { x: ux * clamped, y: uy * clamped };
    const active = rawMag >= STICK_DEADZONE;

    dragDirRef.current = active ? visual : { x: 0, y: 0 };
    setStick(visual);
    if (active) flushSteer(false);
  };

  const handlePadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const live = liveRef.current;
    if (live.phase !== 'PLAYING' || !live.alive) return;
    e.preventDefault();
    activePointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture can fail in unusual embedded contexts.
    }
    setDragging(true);
    updateDrag(e.clientX, e.clientY);
  };

  const handlePadMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    updateDrag(e.clientX, e.clientY);
  };

  const handlePadUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    activePointerRef.current = null;
    dragDirRef.current = { x: 0, y: 0 };
    setStick({ x: 0, y: 0 });
    setDragging(false);
  };

  const statusTone =
    phase === 'ROUND_OVER'
      ? 'border-amber-300/45 bg-amber-950/45 text-amber-200'
      : phase === 'FINISHED'
        ? 'border-white/20 bg-slate-900/50 text-slate-300'
        : alive
          ? 'border-emerald-400/40 bg-emerald-950/45 text-emerald-200'
          : 'border-rose-400/45 bg-rose-950/45 text-rose-200';

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-slate-950 select-none"
      style={{
        backgroundImage: `radial-gradient(circle at 50% 50%, ${meColor}18 0%, rgba(2, 6, 23, 0.96) 62%, #020617 100%)`
      }}
    >
      {/* Fullscreen live ArenaRadar stage */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-2 sm:p-4">
        <div
          className="flex h-full w-full max-h-[96%] max-w-[96%] items-center justify-center"
          style={{ filter: `drop-shadow(0 0 28px ${meColor}22)` }}
        >
          <ArenaRadar state={publicState} meId={me.id} />
        </div>
      </div>

      {/* Subtle centered status overlay when eliminated or between rounds */}
      {!interactive && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-6">
          <div className="flex flex-col items-center gap-1 rounded-3xl border border-white/20 bg-slate-950/55 px-6 py-4 text-center backdrop-blur-md">
            {phase === 'ROUND_OVER' ? (
              <Trophy className="h-7 w-7 text-amber-300" />
            ) : phase === 'FINISHED' ? (
              <Crown className="h-7 w-7 text-amber-300" />
            ) : (
              <Skull className="h-7 w-7 text-rose-300" />
            )}
            <span className="font-display text-base font-black uppercase tracking-wider text-white">
              {phase === 'ROUND_OVER'
                ? 'Round Over'
                : phase === 'FINISHED'
                  ? 'Match Over'
                  : 'Eliminated'}
            </span>
            <span className="text-[11px] font-semibold text-slate-300">
              {phase === 'ROUND_OVER'
                ? 'Next round incoming…'
                : phase === 'FINISHED'
                  ? 'Back to lobby'
                  : 'Watching the ring'}
            </span>
          </div>
        </div>
      )}

      {/* Top-left minimal floating HUD pill (leaves clearance on top-right for ControllerShell menu pill) */}
      <div className="safe-top-left pointer-events-none absolute z-20 flex max-w-[calc(100%-7.5rem)] flex-col items-start gap-1.5">
        <div className="flex flex-wrap items-center gap-2 rounded-full border border-white/20 bg-slate-950/40 px-2.5 py-1.5 shadow-[0_6px_24px_rgba(2,6,23,0.45)] backdrop-blur-sm">
          <div
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs"
            style={{
              borderColor: meColor,
              backgroundColor: `${meColor}33`
            }}
          >
            {alive ? me.avatar : '💀'}
          </div>
          <span className="hidden max-w-[7rem] truncate font-display text-xs font-black uppercase tracking-wide text-white sm:inline">
            {me.name}
          </span>
          <span className="rounded-full border border-cyan-300/35 bg-cyan-400/15 px-2 py-0.5 font-mono text-[10px] font-black uppercase tracking-wider text-cyan-200">
            R{publicState.round}
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-black uppercase tracking-wider ${statusTone}`}
          >
            {phase === 'ROUND_OVER'
              ? 'Over'
              : phase === 'FINISHED'
                ? 'End'
                : alive
                  ? 'In Ring'
                  : 'Out'}
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-black text-white">
            <Trophy className="h-3 w-3 text-amber-300" />
            {myRounds}
            <span className="text-slate-400">/{roundsToWin}</span>
          </span>
          <span
            className={`rounded-full bg-slate-950/55 px-1.5 py-0.5 font-mono text-[10px] font-black uppercase tracking-wider ${
              ringDanger ? 'text-rose-300' : 'text-cyan-200/90'
            }`}
          >
            {Math.round(publicState.arenaRadius)}%
          </span>
        </div>

        {/* Compact player win pips + last event ticker */}
        <div className="flex flex-wrap items-center gap-1">
          {publicState.playerOrder.map((pid) => {
            const p = publicState.players[pid];
            if (!p) return null;
            const isMePid = pid === me.id;
            const player = players.find((pl) => pl.id === pid);
            return (
              <span
                key={pid}
                title={`${player?.name ?? pid}: ${p.roundsWon} round win${p.roundsWon === 1 ? '' : 's'}`}
                className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-black backdrop-blur-sm ${
                  isMePid
                    ? 'border-white/55 bg-slate-950/55 text-white'
                    : 'border-white/15 bg-slate-950/35 text-slate-300'
                } ${p.alive ? '' : 'opacity-45'}`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: p.color,
                    boxShadow: p.alive ? `0 0 6px ${p.color}` : undefined
                  }}
                />
                {p.roundsWon}
              </span>
            );
          })}
          {publicState.lastEventText && (
            <span className="max-w-[14rem] truncate rounded-full border border-white/15 bg-slate-950/35 px-2 py-0.5 text-[10px] font-semibold text-slate-200/90 backdrop-blur-sm sm:max-w-[20rem]">
              {publicState.lastEventText}
            </span>
          )}
        </div>
      </div>

      {/* Bottom-left translucent analog steering joystick */}
      <div className="safe-bottom-left pointer-events-auto absolute z-20 flex flex-col items-center">
        <div
          ref={padRef}
          onPointerDown={handlePadDown}
          onPointerMove={handlePadMove}
          onPointerUp={handlePadUp}
          onPointerCancel={handlePadUp}
          onLostPointerCapture={handlePadUp}
          onContextMenu={(e) => e.preventDefault()}
          className={`relative h-[clamp(7rem,30vmin,11.5rem)] w-[clamp(7rem,30vmin,11.5rem)] touch-none select-none rounded-full border-2 bg-slate-950/35 backdrop-blur-sm transition-[border-color,box-shadow,opacity] duration-150 ${
            !interactive
              ? 'border-white/15 opacity-55'
              : padActive
                ? 'border-cyan-200/80'
                : 'border-white/25'
          }`}
          style={{
            boxShadow: interactive
              ? padActive
                ? `0 0 36px ${meColor}55, inset 0 0 28px rgba(6, 182, 212, 0.16)`
                : `0 0 24px ${meColor}26, inset 0 0 22px rgba(6, 182, 212, 0.1)`
              : 'inset 0 0 20px rgba(15, 23, 42, 0.45)'
          }}
        >
          <div className="pointer-events-none absolute inset-[12%] rounded-full border border-white/15" />
          <div className="pointer-events-none absolute inset-[30%] rounded-full border border-dashed border-cyan-300/20" />
          <div className="pointer-events-none absolute inset-[46%] rounded-full border border-fuchsia-300/15" />

          <span className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 text-[9px] text-white/40">
            ▲
          </span>
          <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 text-[9px] text-white/40">
            ▼
          </span>
          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[9px] text-white/40">
            ◀
          </span>
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[9px] text-white/40">
            ▶
          </span>

          {/* Knob */}
          <div
            className="pointer-events-none absolute flex h-[34%] w-[34%] min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-full border-2 border-white/85"
            style={{
              left: `calc(50% + ${stick.x * 30}%)`,
              top: `calc(50% + ${stick.y * 30}%)`,
              transform: 'translate(-50%, -50%)',
              transition: dragging ? 'none' : 'left 100ms ease-out, top 100ms ease-out',
              background: `radial-gradient(circle at 34% 28%, #ffffff 0%, ${meColor} 46%, #0f172a 100%)`,
              boxShadow: `0 0 22px ${meColor}aa, 0 6px 14px rgba(0, 0, 0, 0.55)`
            }}
          >
            <Crosshair className="h-4 w-4 text-slate-950/80 sm:h-5 sm:w-5" />
          </div>
        </div>
      </div>

      {/* Bottom-right translucent boost gauge + BOOST action button */}
      <div className="safe-bottom-right pointer-events-auto absolute z-20 flex flex-col items-end gap-2">
        <div className="w-[clamp(7.5rem,26vmin,10.5rem)] rounded-2xl border border-white/25 bg-slate-950/35 px-2.5 py-1.5 backdrop-blur-sm">
          <div className="flex items-center justify-between font-mono text-[9px] font-black uppercase tracking-widest">
            <span className="inline-flex items-center gap-1 text-cyan-200">
              <Zap className="h-3 w-3" /> Energy
            </span>
            <span className={canBoost ? 'text-cyan-300' : 'text-rose-300'}>
              {Math.round(boostEnergy)}%
            </span>
          </div>
          <div className="relative mt-1 h-2 overflow-hidden rounded-full bg-slate-950/70 ring-1 ring-white/15">
            <motion.div
              initial={false}
              animate={{ width: `${boostEnergy}%` }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="h-full rounded-full"
              style={
                canBoost
                  ? {
                      background: `linear-gradient(90deg, ${meColor}, #f472b6)`,
                      boxShadow: `0 0 12px ${meColor}88`
                    }
                  : { background: 'linear-gradient(90deg, #475569, #64748b)' }
              }
            />
            <div className="pointer-events-none absolute inset-y-0 left-[35%] w-0.5 bg-white/80" />
          </div>
        </div>

        {phase === 'ROUND_OVER' ? (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap');
              dispatch({ type: 'NEXT_ROUND' });
            }}
            className="tactile-btn relative flex h-[clamp(5.75rem,24vmin,8.75rem)] w-[clamp(5.75rem,24vmin,8.75rem)] touch-none select-none flex-col items-center justify-center gap-1 overflow-hidden rounded-full border-2 border-amber-200/80 bg-gradient-to-br from-amber-400/90 via-orange-400/90 to-rose-400/90 font-display text-sm font-black tracking-wide text-slate-950 shadow-[0_0_28px_rgba(251,191,36,0.35)] backdrop-blur-sm"
          >
            <span
              className="pointer-events-none absolute inset-x-0 bottom-0 bg-white/25 transition-all duration-100"
              style={{ height: `${roundOverPct}%` }}
            />
            <RotateCw className="relative h-5 w-5" />
            <span className="relative leading-tight">NEXT</span>
            <span className="relative font-mono text-[10px] font-black text-slate-900/75">
              {secondsToNext}s
            </span>
          </button>
        ) : phase === 'FINISHED' ? (
          <div className="flex h-[clamp(5.75rem,24vmin,8.75rem)] w-[clamp(5.75rem,24vmin,8.75rem)] items-center justify-center rounded-full border-2 border-white/25 bg-slate-950/35 text-center font-display text-xs font-black uppercase tracking-wide text-slate-300 backdrop-blur-sm">
            Match
            <br />
            Over
          </div>
        ) : (
          <motion.button
            type="button"
            disabled={!canBoost}
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return;
              e.preventDefault();
              flushSteer(true);
            }}
            whileTap={canBoost ? { scale: 0.94 } : undefined}
            className={`tactile-btn flex h-[clamp(6rem,26vmin,9.25rem)] w-[clamp(6rem,26vmin,9.25rem)] touch-none select-none flex-col items-center justify-center gap-0.5 rounded-full border-2 font-display text-base font-black tracking-wide backdrop-blur-sm ${
              canBoost
                ? 'border-cyan-100/90 text-slate-950'
                : 'cursor-not-allowed border-white/25 bg-slate-950/35 text-slate-300/60'
            }`}
            style={
              canBoost
                ? {
                    background: `linear-gradient(135deg, ${meColor}, #f0abfc)`,
                    boxShadow: `0 0 32px ${meColor}66, inset 0 1px 0 rgba(255, 255, 255, 0.55)`
                  }
                : undefined
            }
          >
            <Zap className={`h-6 w-6 ${canBoost ? 'animate-pulse' : ''}`} />
            <span>BOOST</span>
            <span
              className={`font-mono text-[10px] font-bold ${
                canBoost ? 'text-slate-900/75' : 'text-slate-400/70'
              }`}
            >
              -{BOOST_COST_DISPLAY}
            </span>
          </motion.button>
        )}
      </div>

      {/* Subtle desktop keyboard legend */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 rounded-full border border-white/15 bg-slate-950/35 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-slate-300/80 backdrop-blur-sm md:block">
        WASD / Arrows steer • Space boost
      </div>
    </div>
  );
};
