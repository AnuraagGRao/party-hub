import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Bomb, Move, Shield, Skull, Zap } from 'lucide-react';
import type {
  BombTagAction,
  BombTagPhase,
  BombTagPrivateView,
  BombTagPublicView
} from '../../../shared/games/bomb-tag/types.ts';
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
const MOVE_INTERVAL_MS = 135;
const MOVE_THROTTLE_MS = 95;
const DASH_LOCK_MS = 420;
const STICK_TRAVEL_PX = 36;
const STICK_DEADZONE = 0.16;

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

export const BombTagControllerView: React.FC<
  ControllerGameViewProps<BombTagPublicView, BombTagPrivateView, BombTagAction>
> = ({ publicState, privateState, players, winners, isVip, dispatch, onReturnToLobby }) => {
  const [stick, setStick] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [keyActive, setKeyActive] = useState(false);

  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const dragDirRef = useRef({ x: 0, y: 0 });
  const wasDragActiveRef = useRef(false);
  const keysRef = useRef<Set<string>>(new Set());
  const lastDirRef = useRef({ x: 1, y: 0 });
  const lastSentAtRef = useRef(0);
  const lastDashAtRef = useRef(0);
  const dispatchRef = useRef(dispatch);
  const liveRef = useRef<{
    alive: boolean;
    canDash: boolean;
    phase: BombTagPhase;
  }>({ alive: false, canDash: false, phase: 'PLAYING' });

  const alive = Boolean(privateState?.alive);
  const hasBomb = Boolean(privateState?.hasBomb) && alive;
  const canDash =
    Boolean(privateState?.canDash) && alive && publicState?.phase === 'PLAYING';
  dispatchRef.current = dispatch;
  liveRef.current = {
    alive,
    canDash,
    phase: (publicState?.phase ?? 'PLAYING') as BombTagPhase
  };

  const flushMove = useCallback((dashRequest = false) => {
    const live = liveRef.current;
    if (live.phase !== 'PLAYING' || !live.alive) return;

    const keyDir = directionFromKeys(keysRef.current);
    const dragDir = dragDirRef.current;
    let dir =
      keyDir.x !== 0 || keyDir.y !== 0
        ? keyDir
        : { x: dragDir.x, y: dragDir.y };

    if (dir.x === 0 && dir.y === 0) {
      if (!dashRequest) return;
      dir = lastDirRef.current;
    }

    const now = Date.now();
    if (dashRequest) {
      if (!live.canDash || now - lastDashAtRef.current < DASH_LOCK_MS) return;
      lastDashAtRef.current = now;
      lastSentAtRef.current = now;
      lastDirRef.current = dir;
      triggerHaptic('tap');
      dispatchRef.current({ type: 'MOVE', dx: dir.x, dy: dir.y, dash: true });
      return;
    }

    if (now - lastSentAtRef.current < MOVE_THROTTLE_MS) return;
    lastSentAtRef.current = now;
    lastDirRef.current = dir;
    dispatchRef.current({ type: 'MOVE', dx: dir.x, dy: dir.y });
  }, []);

  // Continuous movement while a direction is held on the pad or keyboard.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (liveRef.current.phase !== 'PLAYING' || !liveRef.current.alive) return;
      const keyDir = directionFromKeys(keysRef.current);
      const dragDir = dragDirRef.current;
      const hasInput =
        keyDir.x !== 0 ||
        keyDir.y !== 0 ||
        dragDir.x !== 0 ||
        dragDir.y !== 0;
      if (hasInput) flushMove(false);
    }, MOVE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [flushMove]);

  // Keyboard: WASD / arrows steer, Space dashes.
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
        if (!e.repeat) flushMove(true);
        return;
      }
      if (!MOVE_KEYS.has(e.code)) return;
      e.preventDefault();
      keysRef.current.add(e.code);
      setKeyActive(true);
      if (!e.repeat) flushMove(false);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!MOVE_KEYS.has(e.code)) return;
      keysRef.current.delete(e.code);
      setKeyActive(keysRef.current.size > 0);
    };

    const onBlur = () => {
      keysRef.current.clear();
      setKeyActive(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [flushMove]);

  // Haptics for receiving the core, explosions, and winning.
  const prevHasBombRef = useRef(false);
  const prevExplosionsRef = useRef(publicState?.explosions ?? 0);
  useEffect(() => {
    if (alive && hasBomb && !prevHasBombRef.current) {
      triggerHaptic('alert');
    }
    prevHasBombRef.current = hasBomb;
  }, [hasBomb, alive]);

  useEffect(() => {
    const explosions = publicState?.explosions ?? 0;
    if (explosions > prevExplosionsRef.current) {
      triggerHaptic('alert');
    }
    prevExplosionsRef.current = explosions;
  }, [publicState?.explosions]);

  if (!publicState || !privateState) return null;

  if (publicState.phase === 'FINISHED' && winners && winners.length > 0) {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <ResultPodium
          winners={winners}
          players={players}
          summary={publicState.lastEventText}
          onReturnToLobby={isVip ? onReturnToLobby : undefined}
        />
      </div>
    );
  }

  const holder = players.find((p) => p.id === publicState.bombHolderId);
  const holderName = holder?.name ?? 'Someone';
  const survivors = publicState.playerOrder.filter(
    (id) => publicState.players[id]?.alive
  ).length;
  const fusePct = Math.max(
    0,
    Math.min(100, (publicState.bombTicksLeft / Math.max(1, publicState.fuseSteps)) * 100)
  );
  const lowFuse = publicState.bombTicksLeft <= 5;
  const dashCooldown = privateState.dashCooldown ?? 0;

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

    if (active && !wasDragActiveRef.current) {
      flushMove(false);
    }
    wasDragActiveRef.current = active;
  };

  const endDrag = (pointerId?: number) => {
    if (pointerId !== undefined && activePointerRef.current !== pointerId) return;
    activePointerRef.current = null;
    dragDirRef.current = { x: 0, y: 0 };
    wasDragActiveRef.current = false;
    setStick({ x: 0, y: 0 });
    setDragging(false);
  };

  const bannerClasses = !alive
    ? 'border-slate-700 bg-gradient-to-br from-slate-900 via-slate-900 to-rose-950/60 text-slate-200'
    : hasBomb
      ? 'border-amber-200 bg-gradient-to-br from-rose-600 via-orange-500 to-amber-400 text-slate-950'
      : 'border-cyan-300/60 bg-gradient-to-br from-cyan-950 via-slate-900 to-sky-950 text-cyan-50';

  const padTone = !alive
    ? 'border-slate-700 bg-slate-950/80'
    : hasBomb
      ? 'border-rose-400/85 bg-[radial-gradient(circle,rgba(239,68,68,0.24),rgba(15,23,42,0.96)_70%)] shadow-[0_0_38px_rgba(249,115,22,0.3)]'
      : 'border-cyan-400/75 bg-[radial-gradient(circle,rgba(34,211,238,0.18),rgba(15,23,42,0.96)_70%)] shadow-[0_0_38px_rgba(34,211,238,0.22)]';

  return (
    <div className="flex h-full flex-col gap-3 p-3.5">
      {/* Big warning / safe banner */}
      <motion.div
        animate={
          hasBomb
            ? {
                boxShadow: [
                  '0 0 0 rgba(249,115,22,0)',
                  '0 0 30px rgba(249,115,22,0.65)',
                  '0 0 0 rgba(249,115,22,0)'
                ]
              }
            : { boxShadow: '0 0 0 rgba(0,0,0,0)' }
        }
        transition={
          hasBomb
            ? { duration: 0.95, repeat: Infinity, ease: 'easeInOut' }
            : { duration: 0.2 }
        }
        className={`relative overflow-hidden rounded-3xl border-2 px-4 py-3.5 ${bannerClasses}`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              !alive
                ? 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/40'
                : hasBomb
                  ? 'bg-slate-950/15 text-slate-950 ring-1 ring-slate-950/25'
                  : 'bg-cyan-400/15 text-cyan-300 ring-1 ring-cyan-300/35'
            }`}
          >
            {!alive ? (
              <Skull className="h-7 w-7" />
            ) : hasBomb ? (
              <Bomb className="h-7 w-7 animate-pulse" />
            ) : (
              <Shield className="h-7 w-7" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="font-display text-lg font-black uppercase leading-tight tracking-wide">
              {!alive
                ? 'VAPORIZED'
                : hasBomb
                  ? 'YOU HOLD THE CORE!'
                  : 'SAFE — KEEP AWAY'}
            </div>
            <div
              className={`mt-0.5 truncate text-xs font-semibold ${
                !alive
                  ? 'text-slate-400'
                  : hasBomb
                    ? 'text-slate-900/80'
                    : 'text-cyan-100/75'
              }`}
            >
              {!alive
                ? `Spectating • ${survivors} survivors left`
                : hasBomb
                  ? 'Run into a rival to pass it before it blows!'
                  : `Stay clear — ${holder?.avatar ?? ''} ${holderName} has the core!`}
            </div>
          </div>

          <div className="shrink-0 text-right">
            <motion.div
              animate={
                lowFuse && alive
                  ? { scale: [1, 1.14, 1] }
                  : { scale: 1 }
              }
              transition={
                lowFuse && alive
                  ? { duration: 0.45, repeat: Infinity, ease: 'easeInOut' }
                  : { duration: 0.2 }
              }
              className={`font-mono text-4xl font-black leading-none ${
                !alive
                  ? 'text-slate-400'
                  : hasBomb
                    ? 'text-slate-950'
                    : 'text-cyan-200'
              }`}
            >
              {publicState.bombTicksLeft}
            </motion.div>
            <div className="font-mono text-[9px] font-bold uppercase tracking-widest opacity-70">
              ticks
            </div>
          </div>
        </div>

        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-950/25">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              !alive
                ? 'bg-slate-500'
                : hasBomb
                  ? 'bg-slate-950/85'
                  : lowFuse
                    ? 'bg-rose-400'
                    : 'bg-cyan-300'
            }`}
            style={{ width: `${fusePct}%` }}
          />
        </div>
      </motion.div>

      {/* Drag steering pad */}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2">
        <div className="flex w-full max-w-[280px] items-center justify-between font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
          <span>Drag to steer</span>
          <span className={keyActive ? 'text-cyan-300' : 'text-slate-500'}>
            {keyActive ? 'KEYS ACTIVE' : 'WASD READY'}
          </span>
        </div>

        <div
          ref={padRef}
          onPointerDown={(e) => {
            if (!alive) return;
            e.preventDefault();
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
            activePointerRef.current = e.pointerId;
            setDragging(true);
            updateDrag(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (activePointerRef.current !== e.pointerId) return;
            updateDrag(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => endDrag(e.pointerId)}
          onPointerCancel={(e) => endDrag(e.pointerId)}
          onLostPointerCapture={(e) => endDrag(e.pointerId)}
          onContextMenu={(e) => e.preventDefault()}
          className={`relative h-40 w-40 touch-none select-none rounded-full border-2 transition-colors ${padTone} ${
            !alive ? 'pointer-events-none opacity-50' : ''
          } ${keyActive ? 'ring-2 ring-white/55' : ''}`}
        >
          <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-white/15" />
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-px w-3/4 -translate-x-1/2 -translate-y-1/2 bg-white/10" />
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-3/4 w-px -translate-x-1/2 -translate-y-1/2 bg-white/10" />
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[10px] font-bold uppercase tracking-widest text-white/25">
            DRAG
          </span>

          <div
            className={`pointer-events-none absolute left-1/2 top-1/2 flex h-16 w-16 items-center justify-center rounded-full border-2 shadow-[0_10px_24px_rgba(0,0,0,0.55)] ${
              hasBomb
                ? 'border-rose-100 bg-gradient-to-br from-rose-400 to-amber-400'
                : 'border-cyan-100 bg-gradient-to-br from-cyan-300 to-sky-500'
            }`}
            style={{
              transform: `translate(calc(-50% + ${stick.x * STICK_TRAVEL_PX}px), calc(-50% + ${
                stick.y * STICK_TRAVEL_PX
              }px))`
            }}
          >
            <Move
              className={`h-6 w-6 ${hasBomb ? 'text-rose-950' : 'text-cyan-950'}`}
            />
          </div>

          {!alive && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center rounded-full bg-slate-950/75 text-center">
              <Skull className="h-7 w-7 text-rose-400" />
              <span className="mt-1 font-mono text-[9px] font-bold uppercase tracking-widest text-rose-200">
                Eliminated
              </span>
            </div>
          )}
        </div>

        <div className="text-center font-mono text-[10px] text-slate-500">
          WASD / Arrows to move • SPACE to dash
        </div>
      </div>

      {/* DASH button + live event ticker */}
      <div className="space-y-2">
        <motion.button
          type="button"
          whileTap={canDash ? { scale: 0.96 } : undefined}
          disabled={!canDash}
          onPointerDown={(e) => {
            e.preventDefault();
            flushMove(true);
          }}
          className={`tactile-btn flex w-full items-center justify-center gap-2 rounded-3xl border-2 py-4 font-display text-xl font-black uppercase tracking-wider transition-all ${
            canDash
              ? hasBomb
                ? 'border-amber-200 bg-gradient-to-r from-rose-500 via-orange-500 to-amber-400 text-slate-950 shadow-[0_0_28px_rgba(249,115,22,0.55)]'
                : 'border-cyan-200 bg-gradient-to-r from-cyan-400 to-sky-500 text-slate-950 shadow-[0_0_28px_rgba(34,211,238,0.45)]'
              : 'border-slate-700 bg-slate-900 text-slate-500'
          }`}
        >
          <Zap className="h-5 w-5" />
          {!alive
            ? 'ELIMINATED'
            : canDash
              ? dragging
                ? 'DASH!'
                : 'DASH'
              : `DASH • ${dashCooldown} TICKS`}
        </motion.button>
        <div className="truncate text-center text-[11px] text-slate-400">
          {publicState.lastEventText}
        </div>
      </div>
    </div>
  );
};

export default BombTagControllerView;
