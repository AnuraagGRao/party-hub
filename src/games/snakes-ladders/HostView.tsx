import React from 'react';
import { motion } from 'framer-motion';
import { Crown, Flag, Flame, TrendingUp } from 'lucide-react';
import {
  LADDERS,
  SNAKES,
  squareToGridCoord,
  type SnakesLaddersPublicView
} from '../../../shared/games/snakes-ladders/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { DiceWidget } from '../../components/kit/DiceWidget.tsx';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

function squareCenterPx(square: number): { x: number; y: number } {
  const [row, col] = squareToGridCoord(square);
  return {
    x: (col + 0.5) * 100,
    y: (row + 0.5) * 100
  };
}

function buildSnakePath(fromSq: number, toSq: number): {
  d: string;
  head: { x: number; y: number };
  tail: { x: number; y: number };
  angleDeg: number;
} {
  const head = squareCenterPx(fromSq);
  const tail = squareCenterPx(toSq);
  const dx = tail.x - head.x;
  const dy = tail.y - head.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const waves = len > 360 ? 3 : 2;
  const amplitude = Math.min(28, Math.max(16, len * 0.08));
  const steps = 32;

  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const envelope = Math.sin(t * Math.PI);
    const offset = Math.sin(t * Math.PI * waves * 2) * amplitude * envelope;
    const px = head.x + dx * t + nx * offset;
    const py = head.y + dy * t + ny * offset;
    pts.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
  }

  return {
    d: pts.join(' '),
    head,
    tail,
    angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI
  };
}

function buildLadderGeometry(fromSq: number, toSq: number) {
  const start = squareCenterPx(fromSq);
  const end = squareCenterPx(toSq);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * 13;
  const ny = (dx / len) * 13;

  const rail1 = {
    x1: start.x + nx,
    y1: start.y + ny,
    x2: end.x + nx,
    y2: end.y + ny
  };
  const rail2 = {
    x1: start.x - nx,
    y1: start.y - ny,
    x2: end.x - nx,
    y2: end.y - ny
  };

  const rungCount = Math.max(3, Math.floor(len / 42));
  const rungs = Array.from({ length: rungCount - 1 }, (_, idx) => {
    const t = (idx + 1) / rungCount;
    const cx = start.x + dx * t;
    const cy = start.y + dy * t;
    return {
      x1: cx + nx,
      y1: cy + ny,
      x2: cx - nx,
      y2: cy - ny
    };
  });

  return { start, end, rail1, rail2, rungs };
}

export const SnakesLaddersHostView: React.FC<
  HostGameViewProps<SnakesLaddersPublicView>
> = ({ state, players, winners, onExitToLobby }) => {
  if (!state) return null;

  if (state.phase === 'FINISHED' && winners && winners.length > 0) {
    return (
      <div className="flex h-full items-center justify-center py-8">
        <ResultPodium
          winners={winners}
          players={players}
          summary={state.lastEventText}
          onReturnToLobby={onExitToLobby}
          isHost
        />
      </div>
    );
  }

  const currentPlayer = players.find((p) => p.id === state.currentPlayerId);

  // Build 10x10 cells in visual CSS grid order (top-left row 0..9, col 0..9)
  const gridCells: { row: number; col: number; square: number }[] = [];
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 10; col++) {
      const bottomRow = 9 - row;
      const posInRow = bottomRow % 2 === 0 ? col : 9 - col;
      const square = bottomRow * 10 + posInRow + 1;
      gridCells.push({ row, col, square });
    }
  }

  // Group players by position so stacked tokens stay cleanly visible
  const posGroups = new Map<number, typeof state.players>();
  for (const sp of state.players) {
    const arr = posGroups.get(sp.position) ?? [];
    arr.push(sp);
    posGroups.set(sp.position, arr);
  }

  const ladderEntries = Object.entries(LADDERS).map(([from, to]) => ({
    from: Number(from),
    to
  }));
  const snakeEntries = Object.entries(SNAKES).map(([from, to]) => ({
    from: Number(from),
    to
  }));

  const sortedStandings = [...state.players].sort(
    (a, b) => b.position - a.position
  );

  return (
    <div className="grid h-full grid-cols-1 items-center gap-6 lg:grid-cols-12">
      {/* Classic 10x10 Snakes & Ladders Board */}
      <div className="flex items-center justify-center lg:col-span-7">
        <div className="relative aspect-square w-full max-w-[min(80vh,680px)] overflow-hidden rounded-3xl border-2 border-slate-800 bg-slate-950 p-2.5 shadow-card">
          <div
            className="relative grid h-full w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-900"
            style={{
              gridTemplateColumns: 'repeat(10, minmax(0, 1fr))',
              gridTemplateRows: 'repeat(10, minmax(0, 1fr))'
            }}
          >
            {/* 100 Board Squares */}
            {gridCells.map(({ row, col, square }) => {
              const isLadderBase = LADDERS[square] !== undefined;
              const isSnakeHead = SNAKES[square] !== undefined;
              const isGoal = square === 100;
              const isStart = square === 1;
              const checkerDark = (row + col) % 2 === 1;

              return (
                <div
                  key={square}
                  className={`relative flex flex-col justify-between border border-slate-800/70 p-1 select-none ${
                    isGoal
                      ? 'bg-amber-500/20'
                      : isLadderBase
                      ? 'bg-emerald-500/15'
                      : isSnakeHead
                      ? 'bg-rose-500/15'
                      : isStart
                      ? 'bg-emerald-950/60'
                      : checkerDark
                      ? 'bg-slate-950/85'
                      : 'bg-slate-900/95'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <span
                      className={`font-mono text-[11px] leading-none font-bold sm:text-xs ${
                        isGoal
                          ? 'text-amber-300'
                          : isLadderBase
                          ? 'text-emerald-300'
                          : isSnakeHead
                          ? 'text-rose-300'
                          : 'text-slate-400'
                      }`}
                    >
                      {square}
                    </span>
                    {isGoal && <Crown className="h-3.5 w-3.5 text-amber-400" />}
                    {isStart && <Flag className="h-3 w-3 text-emerald-400" />}
                  </div>
                </div>
              );
            })}

            {/* SVG Layer: Glowing Emerald Ladders & Crimson Neon Snakes */}
            <svg
              viewBox="0 0 1000 1000"
              className="pointer-events-none absolute inset-0 z-10 h-full w-full"
            >
              <defs>
                <filter
                  id="emerald-glow"
                  x="-30%"
                  y="-30%"
                  width="160%"
                  height="160%"
                >
                  <feGaussianBlur stdDeviation="5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
                <filter
                  id="crimson-glow"
                  x="-30%"
                  y="-30%"
                  width="160%"
                  height="160%"
                >
                  <feGaussianBlur stdDeviation="6" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* Emerald Ladders */}
              {ladderEntries.map(({ from, to }) => {
                const geom = buildLadderGeometry(from, to);
                const isActive =
                  state.lastMove?.kind === 'ladder' &&
                  state.lastMove.rawLanded === from;

                return (
                  <g
                    key={`ladder-${from}-${to}`}
                    filter="url(#emerald-glow)"
                    opacity={isActive ? 1 : 0.88}
                  >
                    {geom.rungs.map((r, idx) => (
                      <line
                        key={idx}
                        x1={r.x1}
                        y1={r.y1}
                        x2={r.x2}
                        y2={r.y2}
                        stroke={isActive ? '#6ee7b7' : '#34d399'}
                        strokeWidth={isActive ? 6 : 4.5}
                        strokeLinecap="round"
                      />
                    ))}
                    <line
                      x1={geom.rail1.x1}
                      y1={geom.rail1.y1}
                      x2={geom.rail1.x2}
                      y2={geom.rail1.y2}
                      stroke={isActive ? '#a7f3d0' : '#10b981'}
                      strokeWidth={isActive ? 7.5 : 6}
                      strokeLinecap="round"
                    />
                    <line
                      x1={geom.rail2.x1}
                      y1={geom.rail2.y1}
                      x2={geom.rail2.x2}
                      y2={geom.rail2.y2}
                      stroke={isActive ? '#a7f3d0' : '#10b981'}
                      strokeWidth={isActive ? 7.5 : 6}
                      strokeLinecap="round"
                    />
                    <circle
                      cx={geom.start.x}
                      cy={geom.start.y}
                      r={7}
                      fill="#10b981"
                      opacity={0.75}
                    />
                  </g>
                );
              })}

              {/* Crimson Neon Snakes */}
              {snakeEntries.map(({ from, to }) => {
                const snake = buildSnakePath(from, to);
                const isActive =
                  state.lastMove?.kind === 'snake' &&
                  state.lastMove.rawLanded === from;

                return (
                  <g
                    key={`snake-${from}-${to}`}
                    filter="url(#crimson-glow)"
                    opacity={isActive ? 1 : 0.9}
                  >
                    {/* Outer neon aura */}
                    <path
                      d={snake.d}
                      fill="none"
                      stroke="#f43f5e"
                      strokeWidth={isActive ? 18 : 14}
                      strokeLinecap="round"
                      opacity={isActive ? 0.45 : 0.28}
                    />
                    {/* Core serpent body */}
                    <path
                      d={snake.d}
                      fill="none"
                      stroke={isActive ? '#fb7185' : '#e11d48'}
                      strokeWidth={isActive ? 10 : 8}
                      strokeLinecap="round"
                    />
                    {/* Scale highlight stripe */}
                    <path
                      d={snake.d}
                      fill="none"
                      stroke="#fecdd3"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeDasharray="6 11"
                      opacity={0.75}
                    />
                    {/* Tail tip */}
                    <circle
                      cx={snake.tail.x}
                      cy={snake.tail.y}
                      r={5}
                      fill="#fb7185"
                    />
                    {/* Serpent head at top square */}
                    <g
                      transform={`translate(${snake.head.x}, ${snake.head.y}) rotate(${snake.angleDeg})`}
                    >
                      <ellipse
                        cx={0}
                        cy={0}
                        rx={14}
                        ry={11}
                        fill="#be123c"
                        stroke="#fda4af"
                        strokeWidth={2.5}
                      />
                      <circle cx={4} cy={-4.5} r={2.4} fill="#fef08a" />
                      <circle cx={4} cy={4.5} r={2.4} fill="#fef08a" />
                    </g>
                  </g>
                );
              })}
            </svg>

            {/* Animated Player Tokens */}
            {Array.from(posGroups.entries()).flatMap(([, group]) =>
              group.map((sp, stackIdx) => {
                const p = players.find((pl) => pl.id === sp.playerId);
                if (!p) return null;
                const [row, col] = squareToGridCoord(sp.position);
                const count = group.length;
                const angle =
                  count > 1 ? (stackIdx / count) * Math.PI * 2 : 0;
                const spread = count > 1 ? 1.85 : 0;
                const offsetX = Math.cos(angle) * spread;
                const offsetY = Math.sin(angle) * spread;

                const leftPct = ((col + 0.5) / 10) * 100 + offsetX;
                const topPct = ((row + 0.5) / 10) * 100 + offsetY;
                const isActive = sp.playerId === state.currentPlayerId;
                const scale = count > 2 ? 0.82 : count === 2 ? 0.9 : 1;

                return (
                  <motion.div
                    key={sp.playerId}
                    animate={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      scale: isActive ? [scale, scale * 1.14, scale] : scale
                    }}
                    transition={{
                      type: 'spring',
                      stiffness: 260,
                      damping: 22,
                      scale: isActive
                        ? { repeat: Infinity, duration: 1.4 }
                        : { duration: 0.2 }
                    }}
                    style={{
                      transform: 'translate(-50%, -50%)',
                      backgroundColor: '#0f172a',
                      borderColor: p.color,
                      boxShadow: isActive
                        ? `0 0 20px ${p.color}, 0 0 0 3px #ffffff`
                        : `0 4px 12px rgba(0,0,0,0.75), 0 0 10px ${p.color}66`
                    }}
                    className={`pointer-events-none absolute flex h-[7.2%] w-[7.2%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[3px] text-lg sm:text-xl ${
                      isActive ? 'z-30' : 'z-20'
                    }`}
                    title={`${p.name} (Square ${sp.position})`}
                  >
                    <span className="leading-none">{p.avatar}</span>
                  </motion.div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Right Side HUD */}
      <div className="flex flex-col gap-4 lg:col-span-5">
        <TurnBanner player={currentPlayer} subtitle={state.lastEventText} />

        {/* Active Dice Card */}
        <div className="flex items-center justify-between rounded-3xl border border-slate-800 bg-slate-900/85 p-5 shadow-card">
          <div className="min-w-0 pr-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {state.bonusRollPending ? 'Bonus Roll Active' : 'Latest Roll'}
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-white">
              {state.lastRoll
                ? `Rolled a ${state.lastRoll}`
                : 'Ready to Roll...'}
            </div>
            {state.bonusRollPending && (
              <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                <Flame className="h-3.5 w-3.5" />
                Six Bonus Roll!
              </div>
            )}
          </div>
          <DiceWidget
            value={state.lastRoll}
            accentColor={currentPlayer?.color ?? '#10b981'}
          />
        </div>

        {/* Standings & Progress */}
        <div className="space-y-2 rounded-3xl border border-slate-800 bg-slate-900/75 p-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span className="flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              Board Standings
            </span>
            <span>Goal: 100</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {sortedStandings.map((sp) => {
              const p = players.find((pl) => pl.id === sp.playerId);
              if (!p) return null;
              const isActive = sp.playerId === state.currentPlayerId;

              return (
                <div
                  key={sp.playerId}
                  className={`rounded-2xl border px-3.5 py-2.5 transition-colors ${
                    isActive
                      ? 'bg-slate-800/90'
                      : 'border-slate-800/80 bg-slate-950/60'
                  }`}
                  style={{ borderColor: isActive ? p.color : undefined }}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xl">{p.avatar}</span>
                      <span className="truncate font-display text-sm font-bold text-white">
                        {p.name}
                      </span>
                    </div>
                    <span className="font-mono text-sm font-extrabold text-emerald-300">
                      {sp.position}/100
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${sp.position}%`,
                        backgroundColor: p.color
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Event Feed */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Recent Events
          </div>
          {state.eventLog.length === 0 ? (
            <p className="text-xs text-slate-500">
              Waiting for the first roll...
            </p>
          ) : (
            <ul className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
              {state.eventLog.slice(0, 5).map((ev) => {
                const badgeClass =
                  ev.kind === 'ladder'
                    ? 'text-emerald-300'
                    : ev.kind === 'snake'
                    ? 'text-rose-300'
                    : ev.kind === 'bounce'
                    ? 'text-amber-300'
                    : 'text-slate-300';
                return (
                  <li
                    key={ev.id}
                    className={`rounded-xl bg-slate-950/70 px-3 py-1.5 text-xs ${badgeClass}`}
                  >
                    {ev.text}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
