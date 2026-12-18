import React from 'react';
import { motion } from 'framer-motion';
import { Anchor, Crosshair, Flame, Radar, ShieldCheck, Waves } from 'lucide-react';
import {
  GRID_SIZE,
  SHIPS,
  type BattleshipPublicView
} from '../../../shared/games/battleship/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

export const BattleshipHostView: React.FC<
  HostGameViewProps<BattleshipPublicView>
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

  return (
    <div className="mx-auto flex h-full w-full max-w-7xl flex-col gap-5">
      {/* Top Status & Turn Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        {state.phase === 'BATTLE' ? (
          <TurnBanner player={currentPlayer} subtitle={state.lastEventText} />
        ) : (
          <div className="flex items-center gap-4 rounded-2xl border border-sky-400/40 bg-slate-900/90 px-5 py-3 shadow-card backdrop-blur-md">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-sky-400/50 bg-sky-400/15 text-sky-300">
              <Radar className="h-6 w-6 animate-pulse" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-white">
                Fleet Deployment Phase
              </h2>
              <p className="text-sm text-slate-300">{state.lastEventText}</p>
            </div>
          </div>
        )}

        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/90 px-4 py-2 text-xs font-bold uppercase tracking-widest text-sky-300">
            {state.salvoMode ? 'Salvo Mode (Streak on Hit)' : 'Classic Mode'}
          </div>
          {state.phase === 'BATTLE' && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/90 px-4 py-2 text-xs font-bold uppercase tracking-widest text-slate-300">
              Shot #{state.turnCount}
            </div>
          )}
        </div>
      </div>

      {/* Dual 10x10 Radar Boards */}
      <div className="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-2">
        {state.playerOrder.map((pid) => {
          const player = players.find((p) => p.id === pid);
          const board = state.boards[pid];
          if (!board) return null;

          const isReady = Boolean(state.ready[pid]);
          const isBeingTargeted =
            state.phase === 'BATTLE' && state.currentPlayerId !== pid;
          const isAttacking =
            state.phase === 'BATTLE' && state.currentPlayerId === pid;
          const sunkIds = new Set(board.sunkShips.map((s) => s.id));
          const sunkCells = new Set(
            board.sunkShips.flatMap((s) => s.cells.map(([r, c]) => `${r},${c}`))
          );
          const accent = player?.color ?? '#38bdf8';

          return (
            <motion.div
              key={pid}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col justify-between gap-4 rounded-3xl border bg-slate-900/90 p-5 shadow-card backdrop-blur-md"
              style={{
                borderColor: isBeingTargeted
                  ? '#fb718588'
                  : isAttacking
                    ? `${accent}88`
                    : '#1e293b',
                boxShadow: isBeingTargeted
                  ? '0 0 28px rgba(251, 113, 133, 0.16)'
                  : undefined
              }}
            >
              {/* Player Fleet Header */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl"
                    style={{
                      backgroundColor: `${accent}22`,
                      border: `2px solid ${accent}`
                    }}
                  >
                    {player?.avatar ?? '⚓'}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate font-display text-xl font-bold text-white">
                        {player?.name ?? 'Commander'}&apos;s Waters
                      </h3>
                    </div>
                    <div className="mt-0.5 flex items-center gap-3 text-xs font-semibold text-slate-400">
                      {state.phase === 'SETUP' ? (
                        <span>Ships Placed: {board.placedCount}/5</span>
                      ) : (
                        <>
                          <span className="text-sky-300">
                            {board.shipsRemaining} / 5 Ships Afloat
                          </span>
                          <span>•</span>
                          <span className="text-amber-300">
                            {board.hitsTaken} / 17 Hits
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {state.phase === 'SETUP' ? (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wider ${
                      isReady
                        ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-300'
                        : 'border-amber-400/40 bg-amber-400/10 text-amber-300'
                    }`}
                  >
                    {isReady ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" /> Ready
                      </>
                    ) : (
                      'Deploying...'
                    )}
                  </span>
                ) : isBeingTargeted ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/50 bg-rose-400/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-rose-300">
                    <Crosshair className="h-3.5 w-3.5" /> Under Fire
                  </span>
                ) : (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wider"
                    style={{
                      borderColor: `${accent}66`,
                      backgroundColor: `${accent}18`,
                      color: accent
                    }}
                  >
                    <Anchor className="h-3.5 w-3.5" /> Firing
                  </span>
                )}
              </div>

              {/* 10x10 Radar Grid */}
              <div className="mx-auto w-full max-w-[440px]">
                <div className="mb-1 grid grid-cols-[24px_repeat(10,1fr)] gap-1 text-center text-[11px] font-bold text-slate-500">
                  <div />
                  {COL_LABELS.map((col) => (
                    <div key={col}>{col}</div>
                  ))}
                </div>

                <div className="flex flex-col gap-1">
                  {Array.from({ length: GRID_SIZE }, (_, r) => (
                    <div
                      key={r}
                      className="grid grid-cols-[24px_repeat(10,1fr)] items-center gap-1"
                    >
                      <div className="text-right pr-1 text-[11px] font-bold text-slate-500">
                        {r + 1}
                      </div>
                      {Array.from({ length: GRID_SIZE }, (_, c) => {
                        const cell = board.grid[r][c];
                        const isSunkCell = sunkCells.has(`${r},${c}`);
                        const isLast =
                          state.lastShot?.targetId === pid &&
                          state.lastShot.row === r &&
                          state.lastShot.col === c;

                        return (
                          <div
                            key={`${r}-${c}`}
                            className={`relative flex aspect-square items-center justify-center rounded-md border transition-colors ${
                              isSunkCell
                                ? 'border-rose-400 bg-rose-500/35'
                                : cell === 'HIT'
                                  ? 'border-amber-400/90 bg-amber-500/25'
                                  : cell === 'MISS'
                                    ? 'border-sky-800/60 bg-sky-950/50'
                                    : 'border-slate-800/80 bg-slate-950/90'
                            } ${isLast ? 'ring-2 ring-white z-10' : ''}`}
                          >
                            {cell === 'EMPTY' && (
                              <span className="h-1 w-1 rounded-full bg-slate-800" />
                            )}
                            {cell === 'MISS' && (
                              <Waves className="h-3.5 w-3.5 text-sky-400/65" />
                            )}
                            {cell === 'HIT' && !isSunkCell && (
                              <motion.div
                                initial={{ scale: 0.4 }}
                                animate={{ scale: 1 }}
                                className="h-3 w-3 rounded-full bg-amber-400 shadow-[0_0_10px_#fbbf24]"
                              />
                            )}
                            {isSunkCell && (
                              <Flame className="h-4 w-4 text-rose-300" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>

              {/* Live Ship Status Badges */}
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {SHIPS.map((ship) => {
                  const isSunk = sunkIds.has(ship.id);
                  return (
                    <div
                      key={ship.id}
                      className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${
                        isSunk
                          ? 'border-rose-500/50 bg-rose-950/50 text-rose-300'
                          : 'border-slate-800 bg-slate-950/80 text-slate-300'
                      }`}
                    >
                      <span className={isSunk ? 'line-through opacity-80' : ''}>
                        {ship.name}
                      </span>
                      <div className="flex gap-0.5">
                        {Array.from({ length: ship.length }, (_, idx) => (
                          <span
                            key={idx}
                            className={`h-2 w-2 rounded-[2px] ${
                              isSunk ? 'bg-rose-400' : 'bg-sky-400/70'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};
