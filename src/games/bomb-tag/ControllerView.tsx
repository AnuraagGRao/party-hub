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
  const [dragging, setDragging] = useState(false);
  const [keyActive, setKeyActive] = useState(false);

  const padRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const setKnobPos = useCallback((x: number, y: number, active: boolean) => {
    const el = knobRef.current;
    if (!el) return;
    el.style.transition = active ? 'none' : 'transform 100ms ease-out';
    el.style.transform = `translate3d(calc(-50% + ${x * STICK_TRAVEL_PX}px), calc(-50% + ${
      y * STICK_TRAVEL_PX
    }px), 0) scale(${active ? 1.06 : 1})`;
  }, []);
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
      <div className="flex h-full w-full items-center justify-center overflow-y-auto p-4 safe-immersive">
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
    setKnobPos(visual.x, visual.y, true);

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
    setKnobPos(0, 0, false);
    setDragging(false);
  };

  const padTone = !alive
    ? 'border-slate-600/50 bg-slate-950/75'
    : hasBomb
      ? 'border-rose-300/80 bg-[radial-gradient(circle,rgba(244,63,94,0.32),rgba(15,23,42,0.82)_72%)] shadow-[0_0_28px_rgba(244,63,94,0.3)]'
      : 'border-cyan-300/65 bg-[radial-gradient(circle,rgba(34,211,238,0.22),rgba(15,23,42,0.82)_72%)] shadow-[0_0_24px_rgba(34,211,238,0.22)]';

  const statusPillTone = !alive
    ? 'border-slate-600/50 bg-slate-950/70 text-slate-200'
    : hasBomb
      ? 'border-rose-300/80 bg-rose-600/85 text-white shadow-[0_0_24px_rgba(244,63,94,0.55)]'
      : 'border-cyan-300/45 bg-slate-950/65 text-cyan-100';

  const dashButtonTone = canDash
    ? hasBomb
      ? 'border-amber-200/90 bg-gradient-to-br from-rose-500/85 via-orange-500/80 to-amber-400/85 text-slate-950 shadow-[0_0_36px_rgba(249,115,22,0.55),inset_0_1px_1px_rgba(255,255,255,0.45)]'
      : 'border-cyan-200/85 bg-gradient-to-br from-cyan-400/75 via-sky-400/70 to-sky-500/80 text-slate-950 shadow-[0_0_32px_rgba(34,211,238,0.45),inset_0_1px_1px_rgba(255,255,255,0.4)]'
    : 'border-slate-600/55 bg-slate-900/65 text-slate-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]';

  return (
    <div className="relative h-full w-full overflow-hidden safe-immersive select-none bg-[#070910]">
      {/* Atmospheric full-screen status backdrop */}
      <div
        className={`pointer-events-none absolute inset-0 transition-colors duration-500 ${
          !alive
            ? 'bg-[radial-gradient(ellipse_at_center,rgba(30,41,59,0.55)_0%,rgba(15,23,42,0.92)_58%,rgba(136,19,55,0.28)_100%)]'
            : hasBomb
              ? 'bg-[radial-gradient(ellipse_at_center,rgba(225,29,72,0.34)_0%,rgba(127,29,29,0.52)_52%,rgba(15,10,18,0.96)_100%)]'
              : 'bg-[radial-gradient(ellipse_at_center,rgba(14,116,144,0.26)_0%,rgba(15,23,42,0.92)_58%,rgba(7,9,16,1)_100%)]'
        }`}
      />

      {/* Urgent crimson pulse overlay when holding the bomb */}
      {hasBomb && (
        <motion.div
          aria-hidden="true"
          animate={{ opacity: lowFuse ? [0.22, 0.72, 0.22] : [0.16, 0.48, 0.16] }}
          transition={{
            duration: lowFuse ? 0.5 : 0.95,
            repeat: Infinity,
            ease: 'easeInOut'
          }}
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(244,63,94,0.18)_0%,rgba(225,29,72,0.42)_72%,rgba(159,18,57,0.72)_100%)] shadow-[inset_0_0_90px_rgba(244,63,94,0.85)]"
        />
      )}

      {/* Subtle tactical backdrop rings */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[min(78vw,78vh)] w-[min(78vw,78vh)] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/[0.04]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[min(52vw,52vh)] w-[min(52vw,52vh)] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-white/[0.05]"
      />

      {/* Center atmospheric status + live event ticker (keeps both thumb zones clear) */}
      <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 flex-col items-center justify-center px-4 text-center">
        {!alive ? (
          <div className="rounded-3xl border border-slate-700/70 bg-slate-950/82 px-5 py-3.5">
            <div className="flex items-center justify-center gap-2 text-rose-300">
              <Skull className="h-5 w-5" />
              <span className="font-display text-lg font-black uppercase tracking-wider">
                Vaporized
              </span>
            </div>
            <div className="mt-1 font-mono text-[11px] font-semibold text-slate-300">
              Spectating • {survivors} survivors left
            </div>
          </div>
        ) : (
          <div className="max-w-[260px] sm:max-w-sm">
            <div
              className={`font-display text-xl font-black uppercase tracking-wider sm:text-2xl ${
                hasBomb
                  ? 'text-rose-100 drop-shadow-[0_0_18px_rgba(244,63,94,0.8)]'
                  : 'text-cyan-100/80'
              }`}
            >
              {hasBomb ? 'PASS THE CORE!' : 'STAY CLEAR'}
            </div>
            <div className="mt-1 truncate text-[11px] font-medium text-slate-300/80">
              {hasBomb
                ? 'Bump into a rival before the fuse blows'
                : `${holder?.avatar ?? ''} ${holderName} has the core`}
            </div>
            {publicState.lastEventText && (
              <div className="mt-2 inline-block max-w-full truncate rounded-full border border-white/10 bg-slate-950/75 px-3 py-1 text-[10px] font-medium text-slate-300/90">
                {publicState.lastEventText}
              </div>
            )}
            <div className="mt-2 hidden font-mono text-[10px] font-semibold uppercase tracking-widest text-slate-400/70 md:block">
              {keyActive ? 'KEYS ACTIVE • SPACE TO DASH' : 'WASD / Arrows • SPACE to dash'}
            </div>
          </div>
        )}
      </div>

      {/* Compact floating status pills — top-left (leaves top-right clear for floating menu pill) */}
      <div className="pointer-events-none absolute safe-top-left z-20 flex max-w-[calc(100%-5.5rem)] flex-wrap items-center gap-1.5">
        <div
          className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 transition-colors ${statusPillTone}`}
        >
          {!alive ? (
            <Skull className="h-3.5 w-3.5 text-rose-300" />
          ) : hasBomb ? (
            <Bomb className="h-3.5 w-3.5 animate-pulse text-amber-200" />
          ) : (
            <Shield className="h-3.5 w-3.5 text-cyan-300" />
          )}
          <span className="font-display text-[11px] font-black uppercase tracking-wider leading-none">
            {!alive ? 'OUT' : hasBomb ? 'CORE' : 'SAFE'}
          </span>
        </div>

        <motion.div
          animate={lowFuse && alive ? { scale: [1, 1.08, 1] } : { scale: 1 }}
          transition={
            lowFuse && alive
              ? { duration: 0.45, repeat: Infinity, ease: 'easeInOut' }
              : { duration: 0.2 }
          }
          className={`flex items-center gap-2 rounded-full border px-2.5 py-1.5 ${
            !alive
              ? 'border-slate-600/50 bg-slate-950/65 text-slate-300'
              : lowFuse
                ? 'border-rose-300/80 bg-rose-950/80 text-rose-100'
                : hasBomb
                  ? 'border-amber-200/70 bg-slate-950/75 text-amber-200'
                  : 'border-cyan-300/40 bg-slate-950/65 text-cyan-200'
          }`}
        >
          <span className="font-mono text-sm font-black leading-none tabular-nums">
            {publicState.bombTicksLeft}
          </span>
          <div className="h-1.5 w-12 overflow-hidden rounded-full bg-white/15 sm:w-16">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                !alive
                  ? 'bg-slate-400'
                  : hasBomb
                    ? 'bg-amber-300'
                    : lowFuse
                      ? 'bg-rose-400'
                      : 'bg-cyan-300'
              }`}
              style={{ width: `${fusePct}%` }}
            />
          </div>
        </motion.div>

        <div className="hidden items-center gap-1 rounded-full border border-white/15 bg-slate-950/75 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-200/90 sm:flex">
          <span>{survivors} alive</span>
        </div>
      </div>

      {/* Movement joystick — anchored bottom-left */}
      <div className="absolute safe-bottom-left z-20 flex flex-col items-center">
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
          className={`relative h-36 w-36 touch-none select-none rounded-full border-2 transition-colors sm:h-40 sm:w-40 ${padTone} ${
            !alive ? 'pointer-events-none opacity-45' : ''
          } ${keyActive ? 'ring-2 ring-white/55' : ''}`}
        >
          <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-white/15" />
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-px w-3/4 -translate-x-1/2 -translate-y-1/2 bg-white/10" />
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-3/4 w-px -translate-x-1/2 -translate-y-1/2 bg-white/10" />
          <span className="pointer-events-none absolute inset-x-0 bottom-2.5 text-center font-mono text-[9px] font-bold uppercase tracking-widest text-white/30">
            MOVE
          </span>

          <div
            ref={knobRef}
            className={`pointer-events-none absolute left-1/2 top-1/2 flex h-14 w-14 items-center justify-center rounded-full border-2 shadow-[0_8px_20px_rgba(0,0,0,0.5)] will-change-transform sm:h-16 sm:w-16 ${
              hasBomb
                ? 'border-rose-100 bg-gradient-to-br from-rose-400 to-amber-400'
                : 'border-cyan-100 bg-gradient-to-br from-cyan-300 to-sky-500'
            }`}
            style={{
              transform: 'translate3d(-50%, -50%, 0) scale(1)'
            }}
          >
            <Move
              className={`h-6 w-6 ${hasBomb ? 'text-rose-950' : 'text-cyan-950'}`}
            />
          </div>

          {!alive && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center rounded-full bg-slate-950/70 text-center">
              <Skull className="h-7 w-7 text-rose-400" />
              <span className="mt-1 font-mono text-[9px] font-bold uppercase tracking-widest text-rose-200">
                Out
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Big translucent DASH button — anchored bottom-right */}
      <div className="absolute safe-bottom-right z-20 flex flex-col items-center">
        <motion.button
          type="button"
          whileTap={canDash ? { scale: 0.92 } : undefined}
          disabled={!canDash}
          onPointerDown={(e) => {
            e.preventDefault();
            flushMove(true);
          }}
          className={`tactile-btn flex h-28 w-28 touch-none select-none flex-col items-center justify-center gap-1 rounded-full border-2 transition-colors sm:h-32 sm:w-32 ${dashButtonTone}`}
        >
          <Zap className={`h-7 w-7 sm:h-8 sm:w-8 ${canDash ? 'fill-current' : ''}`} />
          <span className="font-display text-lg font-black uppercase leading-none tracking-wider sm:text-xl">
            {!alive ? 'OUT' : canDash ? (dragging ? 'DASH!' : 'DASH') : dashCooldown}
          </span>
          {alive && !canDash && (
            <span className="font-mono text-[9px] font-bold uppercase tracking-widest opacity-75">
              ticks
            </span>
          )}
        </motion.button>
      </div>
    </div>
  );
};

export default BombTagControllerView;
