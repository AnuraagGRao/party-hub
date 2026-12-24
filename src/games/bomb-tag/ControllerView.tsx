import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Bomb, Move, Shield, Skull, Zap } from 'lucide-react';
import {
  DASH_COOLDOWN_STEPS,
  type BombTagAction,
  type BombTagPhase,
  type BombTagPrivateView,
  type BombTagPublicView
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
const DASH_RING_RADIUS = 46;
const DASH_RING_CIRC = 2 * Math.PI * DASH_RING_RADIUS;

type ControllerPopupTone = 'rose' | 'cyan' | 'slate';

interface ControllerPopup {
  id: number;
  text: string;
  sub?: string;
  tone: ControllerPopupTone;
}

const POPUP_TONE: Record<ControllerPopupTone, string> = {
  rose: 'text-rose-300',
  cyan: 'text-cyan-300',
  slate: 'text-slate-200'
};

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
  const [popup, setPopup] = useState<ControllerPopup | null>(null);
  const [dashFlash, setDashFlash] = useState(0);

  const popupIdRef = useRef(0);
  const popupTimerRef = useRef<number | null>(null);
  const prevHolderIdRef = useRef<string | null>(null);
  const prevLocalAliveRef = useRef(false);
  const prevLocalHasBombRef = useRef(false);
  const popupInitRef = useRef(false);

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

  // Transient TAGGED / ESCAPED / ELIMINATED flash popup when holder changes.
  useEffect(() => {
    if (!publicState || !privateState) return;

    const nowAlive = Boolean(privateState.alive);
    const nowHasBomb = Boolean(privateState.hasBomb) && nowAlive;
    const holderId = publicState.bombHolderId ?? null;

    if (!popupInitRef.current) {
      popupInitRef.current = true;
      prevHolderIdRef.current = holderId;
      prevLocalAliveRef.current = nowAlive;
      prevLocalHasBombRef.current = nowHasBomb;
      return;
    }

    const holderChanged = holderId !== prevHolderIdRef.current;
    const playing = publicState.phase === 'PLAYING';
    let next: ControllerPopup | null = null;

    if (prevLocalAliveRef.current && !nowAlive) {
      next = {
        id: ++popupIdRef.current,
        text: 'ELIMINATED',
        sub: 'Spectating',
        tone: 'slate'
      };
      triggerHaptic('alert');
    } else if (playing && nowAlive && holderChanged) {
      if (nowHasBomb) {
        next = {
          id: ++popupIdRef.current,
          text: 'TAGGED!',
          sub: 'PASS IT NOW!',
          tone: 'rose'
        };
      } else if (prevLocalHasBombRef.current) {
        next = {
          id: ++popupIdRef.current,
          text: 'ESCAPED!',
          sub: 'RUN!',
          tone: 'cyan'
        };
      }
    }

    if (next) {
      setPopup(next);
      if (popupTimerRef.current !== null) window.clearTimeout(popupTimerRef.current);
      popupTimerRef.current = window.setTimeout(() => {
        setPopup(null);
        popupTimerRef.current = null;
      }, 1150);
    }

    prevHolderIdRef.current = holderId;
    prevLocalAliveRef.current = nowAlive;
    prevLocalHasBombRef.current = nowHasBomb;
  }, [publicState, privateState]);

  useEffect(
    () => () => {
      if (popupTimerRef.current !== null) window.clearTimeout(popupTimerRef.current);
    },
    []
  );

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

      {/* Full-screen pulsing crimson edge vignette when YOU hold the bomb */}
      {hasBomb && (
        <>
          <motion.div
            aria-hidden="true"
            animate={{ opacity: lowFuse ? [0.5, 1, 0.5] : [0.3, 0.85, 0.3] }}
            transition={{
              duration: lowFuse
                ? Math.max(0.18, publicState.bombTicksLeft * 0.085)
                : 0.8,
              repeat: Infinity,
              ease: 'easeInOut'
            }}
            className="pointer-events-none absolute inset-0 z-0 border-[6px] border-rose-500"
            style={{
              boxShadow:
                'inset 0 0 120px 22px rgba(244,63,94,0.95), inset 0 0 36px 8px rgba(225,29,72,0.92)'
            }}
          />
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0"
            animate={{ opacity: lowFuse ? [0.22, 0.66, 0.22] : [0.14, 0.42, 0.14] }}
            transition={{
              duration: lowFuse
                ? Math.max(0.18, publicState.bombTicksLeft * 0.085)
                : 0.95,
              repeat: Infinity,
              ease: 'easeInOut'
            }}
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(244,63,94,0.12) 0%, rgba(225,29,72,0.34) 70%, rgba(159,18,57,0.68) 100%)'
            }}
          />
        </>
      )}

      {/* Cool electric cyan SAFE aura when clean */}
      {alive && !hasBomb && (
        <>
          <motion.div
            aria-hidden="true"
            animate={{ opacity: [0.35, 0.85, 0.35] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute inset-0 z-0 border-[3px] border-cyan-400/60"
            style={{
              boxShadow:
                'inset 0 0 100px 14px rgba(34,211,238,0.5), inset 0 0 30px 4px rgba(56,189,248,0.4)'
            }}
          />
          <motion.div
            aria-hidden="true"
            animate={{ opacity: [0.5, 0.9, 0.5] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute inset-0 z-0"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(34,211,238,0.16) 0%, rgba(8,145,178,0.1) 45%, rgba(34,211,238,0.34) 100%)'
            }}
          />
        </>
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
        ) : hasBomb ? (
          <div className="flex max-w-[320px] flex-col items-center">
            <motion.div
              animate={{ scale: [1, 1.08, 1], rotate: [-1.5, 1.5, -1.5] }}
              transition={{
                duration: lowFuse
                  ? Math.max(0.2, publicState.bombTicksLeft * 0.09)
                  : 0.6,
                repeat: Infinity,
                ease: 'easeInOut'
              }}
              className="font-display text-[clamp(2.4rem,13vh,4.4rem)] font-black italic uppercase leading-[0.9] tracking-tight text-rose-50"
              style={{
                WebkitTextStroke: '2px rgba(76,5,25,0.95)',
                paintOrder: 'stroke fill',
                textShadow:
                  '0 6px 0 rgba(76,5,25,0.9), 0 0 36px rgba(244,63,94,0.95)'
              }}
            >
              PASS IT!
            </motion.div>

            <motion.div
              animate={{
                x: lowFuse ? [-4, 4, -4, 3, -3, 4, -4] : [-1.5, 1.5, -1.5],
                rotate: lowFuse ? [-3, 3, -3] : [-1, 1, -1]
              }}
              transition={{
                duration: lowFuse
                  ? Math.max(0.16, publicState.bombTicksLeft * 0.07)
                  : 0.18,
                repeat: Infinity,
                ease: 'linear'
              }}
              className="relative mt-3 flex aspect-square h-[clamp(6rem,24vh,9rem)] w-[clamp(6rem,24vh,9rem)] items-center justify-center rounded-full border-4 border-rose-100 bg-slate-950/85"
              style={{
                boxShadow:
                  '0 0 36px 8px rgba(244,63,94,0.85), inset 0 0 28px rgba(244,63,94,0.55)'
              }}
            >
              <svg
                viewBox="0 0 100 100"
                className="pointer-events-none absolute inset-0 h-full w-full -rotate-90 overflow-visible"
              >
                <circle
                  cx="50"
                  cy="50"
                  r="44"
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="7"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="44"
                  fill="none"
                  stroke={lowFuse ? '#fb7185' : '#fbbf24'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 44}
                  strokeDashoffset={2 * Math.PI * 44 * (1 - fusePct / 100)}
                  style={{
                    transition: 'stroke-dashoffset 300ms linear, stroke 300ms ease',
                    filter: `drop-shadow(0 0 6px ${lowFuse ? '#f43f5e' : '#f59e0b'})`
                  }}
                />
              </svg>
              <div className="flex flex-col items-center leading-none">
                <span
                  className={`font-mono text-[clamp(2.2rem,9.5vh,3.6rem)] font-black tabular-nums ${
                    lowFuse ? 'text-rose-200' : 'text-amber-200'
                  }`}
                  style={{
                    textShadow: lowFuse
                      ? '0 0 22px rgba(244,63,94,0.95)'
                      : '0 0 18px rgba(245,158,11,0.8)'
                  }}
                >
                  {publicState.bombTicksLeft}
                </span>
                <span className="mt-1 font-mono text-[9px] font-black uppercase tracking-[0.25em] text-white/70">
                  Fuse
                </span>
              </div>
            </motion.div>

            <div className="mt-3 rounded-full border-2 border-rose-300/60 bg-rose-950/80 px-4 py-1 font-display text-xs font-black uppercase tracking-[0.18em] text-rose-100 shadow-[0_0_20px_rgba(244,63,94,0.5)] sm:text-sm">
              Bump a rival to pass it
            </div>
          </div>
        ) : (
          <div className="flex max-w-[320px] flex-col items-center">
            <motion.div
              animate={{
                scale: [1, 1.06, 1],
                opacity: [0.9, 1, 0.9]
              }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
              className="font-display text-[clamp(2rem,10.5vh,3.6rem)] font-black italic uppercase leading-[0.92] tracking-tight text-cyan-100"
              style={{
                WebkitTextStroke: '2px rgba(8,51,68,0.95)',
                paintOrder: 'stroke fill',
                textShadow:
                  '0 5px 0 rgba(8,51,68,0.9), 0 0 32px rgba(34,211,238,0.85)'
              }}
            >
              SAFE — RUN!
            </motion.div>
            <div className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full border-2 border-cyan-300/50 bg-slate-950/80 px-3.5 py-1.5 font-display text-xs font-black uppercase tracking-wide text-cyan-100 shadow-[0_0_20px_rgba(34,211,238,0.4)] sm:text-sm">
              <Bomb className="h-4 w-4 shrink-0 text-rose-300" />
              <span className="truncate">
                {holder?.avatar ?? ''} {holderName} has the bomb
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-cyan-300" />
            </div>
            <div className="mt-2 hidden font-mono text-[10px] font-bold uppercase tracking-widest text-cyan-200/70 md:block">
              {keyActive ? 'KEYS ACTIVE • SPACE TO DASH' : 'WASD / Arrows • SPACE to dash'}
            </div>
          </div>
        )}
      </div>

      {/* Transient TAGGED! / ESCAPED! / ELIMINATED flash popup */}
      {popup && (
        <div className="pointer-events-none absolute inset-x-0 top-[16%] z-40 flex justify-center px-4">
          <motion.div
            key={popup.id}
            initial={{ scale: 0.35, opacity: 0, rotate: -8, y: 10 }}
            animate={{
              scale: [0.35, 1.18, 1, 1.03],
              opacity: [0, 1, 1, 0],
              rotate: [-8, 3, -1, 0],
              y: [10, 0, -6, -18]
            }}
            transition={{ duration: 1.1, times: [0, 0.18, 0.72, 1], ease: 'easeOut' }}
            className="flex flex-col items-center whitespace-nowrap"
          >
            <span
              className={`font-display text-[clamp(2rem,11vw,3.6rem)] font-black italic uppercase leading-none tracking-tight ${POPUP_TONE[popup.tone]}`}
              style={{
                WebkitTextStroke: '2px rgba(2,6,23,0.92)',
                paintOrder: 'stroke fill',
                textShadow: '0 5px 0 rgba(2,6,23,0.85), 0 0 28px currentColor'
              }}
            >
              {popup.text}
            </span>
            {popup.sub && (
              <span className="mt-1 rounded-full border border-white/25 bg-slate-950/90 px-3 py-0.5 font-mono text-[10px] font-black uppercase tracking-widest text-white">
                {popup.sub}
              </span>
            )}
          </motion.div>
        </div>
      )}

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

      {/* Big thumb-friendly DASH button with cooldown ring — anchored bottom-right */}
      <div className="absolute safe-bottom-right z-20 flex flex-col items-center">
        <div className="relative h-32 w-32 sm:h-36 sm:w-36">
          {dashFlash > 0 && (
            <motion.div
              key={`dash-burst-${dashFlash}`}
              aria-hidden="true"
              initial={{ scale: 0.9, opacity: 0.85 }}
              animate={{ scale: 1.55, opacity: 0 }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
              className={`pointer-events-none absolute inset-0 rounded-full border-4 ${
                hasBomb ? 'border-amber-200' : 'border-cyan-200'
              }`}
            />
          )}
          <svg
            viewBox="0 0 100 100"
            className="pointer-events-none absolute inset-0 h-full w-full -rotate-90 overflow-visible"
          >
            <circle
              cx="50"
              cy="50"
              r={DASH_RING_RADIUS}
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="6"
            />
            <circle
              cx="50"
              cy="50"
              r={DASH_RING_RADIUS}
              fill="none"
              stroke={
                !alive
                  ? '#64748b'
                  : canDash
                    ? hasBomb
                      ? '#fde68a'
                      : '#67e8f9'
                    : '#fb7185'
              }
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={DASH_RING_CIRC}
              strokeDashoffset={
                DASH_RING_CIRC *
                (1 -
                  (canDash
                    ? 1
                    : Math.max(0, 1 - dashCooldown / Math.max(1, DASH_COOLDOWN_STEPS))))
              }
              style={{
                transition: 'stroke-dashoffset 220ms linear, stroke 220ms ease',
                filter: `drop-shadow(0 0 6px ${
                  canDash ? (hasBomb ? '#fbbf24' : '#22d3ee') : '#fb7185'
                })`
              }}
            />
          </svg>
          <motion.button
            type="button"
            whileTap={canDash ? { scale: 0.88 } : undefined}
            disabled={!canDash}
            onPointerDown={(e) => {
              e.preventDefault();
              if (canDash) setDashFlash((k) => k + 1);
              flushMove(true);
            }}
            onContextMenu={(e) => e.preventDefault()}
            className={`tactile-btn absolute inset-[7%] flex touch-none select-none flex-col items-center justify-center gap-0.5 rounded-full border-2 transition-colors ${dashButtonTone}`}
          >
            <Zap className={`h-8 w-8 sm:h-9 sm:w-9 ${canDash ? 'fill-current' : ''}`} />
            <span className="font-display text-xl font-black uppercase leading-none tracking-wider sm:text-2xl">
              {!alive ? 'OUT' : canDash ? (dragging ? 'DASH!' : 'DASH') : dashCooldown}
            </span>
            {alive && !canDash && (
              <span className="font-mono text-[9px] font-bold uppercase tracking-widest opacity-80">
                recharge
              </span>
            )}
            {alive && canDash && (
              <span className="font-mono text-[9px] font-bold uppercase tracking-widest opacity-75">
                READY!
              </span>
            )}
          </motion.button>
        </div>
      </div>
    </div>
  );
};

export default BombTagControllerView;
