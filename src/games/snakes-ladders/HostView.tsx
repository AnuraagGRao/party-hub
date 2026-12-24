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
      <div className="flex h-full min-h-0 min-w-0 items-center justify-center overflow-hidden py-8">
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
    <div className="grid h-full min-h-0 min-w-0 grid-cols-1 items-center gap-6 lg:grid-cols-12">
      {/* Classic 10x10 Snakes & Ladders Board */}
      <div className="flex min-h-0 min-w-0 items-center justify-center lg:col-span-7">
        <div className="relative aspect-square w-full max-w-[min(80vh,680px)] overflow-hidden rounded-[2rem] border-2 border-emerald-900/80 bg-slate-950 p-2.5 shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
          <img
            src="/boards/snakes-bg.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55"
          />
          <div
            className="relative grid h-full w-full overflow-hidden rounded-2xl border border-emerald-800/70 bg-slate-950/60 shadow-inner"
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
                  className={`relative flex flex-col justify-between border border-emerald-950/60 p-1 select-none shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${
                    isGoal
                      ? 'bg-gradient-to-br from-amber-500/40 to-amber-700/25'
                      : isLadderBase
                      ? 'bg-gradient-to-br from-emerald-500/25 to-emerald-900/25'
                      : isSnakeHead
                      ? 'bg-gradient-to-br from-rose-500/25 to-rose-950/35'
                      : isStart
                      ? 'bg-gradient-to-br from-emerald-700/45 to-slate-950/75'
                      : checkerDark
                      ? 'bg-slate-950/65'
                      : 'bg-slate-800/45'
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

              {/* Brass & Timber 3D Ladders */}
              {ladderEntries.map(({ from, to }) => {
                const geom = buildLadderGeometry(from, to);
                const isActive =
                  state.lastMove?.kind === 'ladder' &&
                  state.lastMove.rawLanded === from;

                return (
                  <g
                    key={`ladder-${from}-${to}`}
                    opacity={isActive ? 1 : 0.94}
                  >
                    {/* Cast shadow */}
                    <g transform="translate(5, 6)" opacity={0.45}>
                      {geom.rungs.map((r, idx) => (
                        <line key={`sh-${idx}`} x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} stroke="#000" strokeWidth={7} strokeLinecap="round" />
                      ))}
                      <line x1={geom.rail1.x1} y1={geom.rail1.y1} x2={geom.rail1.x2} y2={geom.rail1.y2} stroke="#000" strokeWidth={10} strokeLinecap="round" />
                      <line x1={geom.rail2.x1} y1={geom.rail2.y1} x2={geom.rail2.x2} y2={geom.rail2.y2} stroke="#000" strokeWidth={10} strokeLinecap="round" />
                    </g>
                    {geom.rungs.map((r, idx) => (
                      <g key={idx}>
                        <line
                          x1={r.x1}
                          y1={r.y1}
                          x2={r.x2}
                          y2={r.y2}
                          stroke={isActive ? '#fde047' : '#d97706'}
                          strokeWidth={isActive ? 8.5 : 7}
                          strokeLinecap="round"
                        />
                        <line
                          x1={r.x1}
                          y1={r.y1}
                          x2={r.x2}
                          y2={r.y2}
                          stroke="#fef3c7"
                          strokeWidth={2}
                          strokeLinecap="round"
                          opacity={0.75}
                        />
                      </g>
                    ))}
                    <line
                      x1={geom.rail1.x1}
                      y1={geom.rail1.y1}
                      x2={geom.rail1.x2}
                      y2={geom.rail1.y2}
                      stroke={isActive ? '#6ee7b7' : '#b45309'}
                      strokeWidth={isActive ? 10.5 : 9}
                      strokeLinecap="round"
                    />
                    <line
                      x1={geom.rail1.x1}
                      y1={geom.rail1.y1}
                      x2={geom.rail1.x2}
                      y2={geom.rail1.y2}
                      stroke={isActive ? '#d1fae5' : '#fbbf24'}
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      opacity={0.85}
                    />
                    <line
                      x1={geom.rail2.x1}
                      y1={geom.rail2.y1}
                      x2={geom.rail2.x2}
                      y2={geom.rail2.y2}
                      stroke={isActive ? '#6ee7b7' : '#b45309'}
                      strokeWidth={isActive ? 10.5 : 9}
                      strokeLinecap="round"
                    />
                    <line
                      x1={geom.rail2.x1}
                      y1={geom.rail2.y1}
                      x2={geom.rail2.x2}
                      y2={geom.rail2.y2}
                      stroke={isActive ? '#d1fae5' : '#fbbf24'}
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      opacity={0.85}
                    />
                    <circle cx={geom.start.x} cy={geom.start.y} r={8} fill="#34d399" stroke="#ecfdf5" strokeWidth={2} opacity={0.9} />
                  </g>
                );
              })}

              {/* Sculpted Crimson/Coral Serpents */}
              {snakeEntries.map(({ from, to }) => {
                const snake = buildSnakePath(from, to);
                const isActive =
                  state.lastMove?.kind === 'snake' &&
                  state.lastMove.rawLanded === from;

                return (
                  <g
                    key={`snake-${from}-${to}`}
                    opacity={isActive ? 1 : 0.96}
                  >
                    {/* Ground shadow */}
                    <path
                      d={snake.d}
                      transform="translate(5, 7)"
                      fill="none"
                      stroke="#000000"
                      strokeWidth={isActive ? 18 : 15}
                      strokeLinecap="round"
                      opacity={0.48}
                    />
                    {/* Dark scaly border */}
                    <path
                      d={snake.d}
                      fill="none"
                      stroke="#4c0519"
                      strokeWidth={isActive ? 18 : 15}
                      strokeLinecap="round"
                    />
                    {/* Core serpent body */}
                    <path
                      d={snake.d}
                      fill="none"
                      stroke={isActive ? '#fb7185' : '#e11d48'}
                      strokeWidth={isActive ? 12 : 10}
                      strokeLinecap="round"
                    />
                    {/* Diamond pattern highlight stripe */}
                    <path
                      d={snake.d}
                      fill="none"
                      stroke="#fecdd3"
                      strokeWidth={3.5}
                      strokeLinecap="round"
                      strokeDasharray="4 12"
                      opacity={0.85}
                    />
                    {/* Tail tip */}
                    <circle
                      cx={snake.tail.x}
                      cy={snake.tail.y}
                      r={4.5}
                      fill="#fb7185"
                    />
                    {/* Serpent head with forked tongue & amber eyes */}
                    <g
                      transform={`translate(${snake.head.x}, ${snake.head.y}) rotate(${snake.angleDeg})`}
                    >
                      <path
                        d="M 14 0 L 24 0 L 30 -5 M 24 0 L 30 5"
                        fill="none"
                        stroke="#fb7185"
                        strokeWidth={2.4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <ellipse
                        cx={0}
                        cy={0}
                        rx={16}
                        ry={12.5}
                        fill="#9f1239"
                        stroke="#fda4af"
                        strokeWidth={2.5}
                      />
                      <ellipse cx={-3} cy={-3} rx={7} ry={4} fill="rgba(255,255,255,0.18)" />
                      <circle cx={5} cy={-5} r={3} fill="#fef08a" stroke="#451a03" strokeWidth={1} />
                      <circle cx={5} cy={5} r={3} fill="#fef08a" stroke="#451a03" strokeWidth={1} />
                      <circle cx={6} cy={-5} r={1.2} fill="#070910" />
                      <circle cx={6} cy={5} r={1.2} fill="#070910" />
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
                    initial={false}
                    animate={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      x: '-50%',
                      y: '-50%',
                      scale: isActive ? scale * 1.1 : scale
                    }}
                    transition={{
                      type: 'spring',
                      stiffness: 260,
                      damping: 22,
                      scale: { duration: 0.2 }
                    }}
                    style={{
                      background: `radial-gradient(circle at 32% 28%, ${p.color}dd, #070910 92%)`,
                      borderColor: isActive ? '#ffffff' : p.color,
                      boxShadow: isActive
                        ? `0 0 16px ${p.color}, 0 6px 12px rgba(0,0,0,0.7)`
                        : '0 4px 10px rgba(0,0,0,0.65)'
                    }}
                    className={`pointer-events-none absolute flex h-[7.6%] w-[7.6%] items-center justify-center rounded-full border-[3px] text-lg sm:text-xl ${
                      isActive ? 'z-30' : 'z-20'
                    }`}
                    title={`${p.name} (Square ${sp.position})`}
                  >
                    <span className="leading-none drop-shadow">{p.avatar}</span>
                  </motion.div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Right Side HUD */}
      <div className="flex min-h-0 min-w-0 flex-col gap-4 overflow-hidden lg:col-span-5">
        <TurnBanner player={currentPlayer} subtitle={state.lastEventText} />

        {/* Active Dice Card */}
        <div className="flex shrink-0 items-center justify-between gap-4 rounded-3xl border border-slate-800 bg-slate-900/85 p-5 shadow-card">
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
          <div className="shrink-0">
            <DiceWidget
              value={state.lastRoll}
              accentColor={currentPlayer?.color ?? '#10b981'}
            />
          </div>
        </div>

        {/* Standings & Progress */}
        <div className="min-h-0 space-y-2 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/75 p-4">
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
        <div className="min-h-0 shrink-0 rounded-3xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Recent Events
          </div>
          {state.eventLog.length === 0 ? (
            <p className="text-xs text-slate-400">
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
