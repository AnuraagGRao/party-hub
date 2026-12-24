import React from 'react';
import { motion } from 'framer-motion';
import { Anchor, Crosshair, Radar, ShieldCheck } from 'lucide-react';
import {
  GRID_SIZE,
  SHIPS,
  type BattleshipPublicView
} from '../../../shared/games/battleship/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import {
  BattleshipHullSvg,
  RadarHitMarker,
  RadarMissMarker
} from '../../components/kit/BoardPieces.tsx';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

export const BattleshipHostView: React.FC<
  HostGameViewProps<BattleshipPublicView>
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

  return (
    <div className="mx-auto flex h-full min-h-0 min-w-0 w-full max-w-7xl flex-col gap-5">
      {/* Top Status & Turn Banner */}
      <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-4">
        {state.phase === 'BATTLE' ? (
          <TurnBanner player={currentPlayer} subtitle={state.lastEventText} />
        ) : (
          <div className="flex min-w-0 items-center gap-4 rounded-2xl border border-sky-400/40 bg-slate-900 px-5 py-3 shadow-card">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-sky-400/50 bg-sky-400/15 text-sky-300">
              <Radar className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold tracking-tight text-white">
                Fleet Deployment Phase
              </h2>
              <p className="text-sm text-slate-300">{state.lastEventText}</p>
            </div>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-3">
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
      <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-2">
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
              className="flex min-h-0 min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-3xl border bg-slate-900 p-5 shadow-card"
              style={{
                borderColor: isBeingTargeted
                  ? '#fb718588'
                  : isAttacking
                    ? `${accent}88`
                    : '#1e293b'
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
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wider ${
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
                  <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-rose-400/50 bg-rose-400/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-rose-300">
                    <Crosshair className="h-3.5 w-3.5" /> Under Fire
                  </span>
                ) : (
                  <span
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wider"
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

              {/* 10x10 Ocean Sonar Radar Grid */}
              <div className="mx-auto w-full min-w-0 max-w-[min(460px,56vh)]">
                <div className="mb-1 grid grid-cols-[24px_repeat(10,1fr)] gap-1 text-center font-mono text-[11px] font-bold text-sky-300/90">
                  <div />
                  {COL_LABELS.map((col) => (
                    <div key={col}>{col}</div>
                  ))}
                </div>

                <div className="relative overflow-hidden rounded-2xl border-2 border-sky-500/35 bg-slate-950 p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65),inset_0_0_24px_rgba(14,165,233,0.12)]">
                  <img
                    src="/boards/battleship-bg.webp"
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-65"
                  />
                  {/* Subtle rotating sonar radar sweep */}
                  <div className="radar-sweep pointer-events-none absolute inset-[-35%] rounded-full opacity-55" />

                  <div className="relative flex flex-col gap-1">
                    {Array.from({ length: GRID_SIZE }, (_, r) => (
                      <div
                        key={r}
                        className="grid grid-cols-[20px_repeat(10,1fr)] items-center gap-1"
                      >
                        <div className="pr-0.5 text-right font-mono text-[10px] font-bold text-sky-300/90">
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
                              className={`relative flex aspect-square items-center justify-center rounded-[5px] border transition-colors ${
                                isSunkCell
                                  ? 'border-rose-400/70 bg-rose-950/40'
                                  : cell === 'HIT'
                                    ? 'border-amber-400/80 bg-amber-500/20'
                                    : cell === 'MISS'
                                      ? 'border-sky-400/25 bg-sky-950/35'
                                      : 'border-sky-500/20 bg-slate-950/35'
                              } ${isLast ? 'z-20 ring-2 ring-white' : ''}`}
                            >
                              {cell === 'EMPTY' && (
                                <span className="h-1 w-1 rounded-full bg-sky-400/25" />
                              )}
                              {cell === 'MISS' && <RadarMissMarker />}
                              {cell === 'HIT' && !isSunkCell && (
                                <motion.div
                                  initial={{ scale: 0.35 }}
                                  animate={{ scale: 1 }}
                                  className="flex h-full w-full items-center justify-center"
                                >
                                  <RadarHitMarker />
                                </motion.div>
                              )}
                              {isSunkCell && (
                                <span className="relative z-10 h-2 w-2 rounded-full bg-rose-400 shadow-[0_0_8px_#fb7185]" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ))}

                    {/* Overlay top-down ship silhouettes for sunk vessels */}
                    <div className="pointer-events-none absolute inset-y-0 left-[24px] right-0 z-[5]">
                      {board.sunkShips.map((ship) => {
                        const rows = ship.cells.map(([rr]) => rr);
                        const cols = ship.cells.map(([, cc]) => cc);
                        const minR = Math.min(...rows);
                        const maxR = Math.max(...rows);
                        const minC = Math.min(...cols);
                        const maxC = Math.max(...cols);
                        const isH = maxC > minC;
                        const len = isH ? maxC - minC + 1 : maxR - minR + 1;
                        return (
                          <div
                            key={`hull-${ship.id}`}
                            style={{
                              left: `${(minC / GRID_SIZE) * 100}%`,
                              top: `${(minR / GRID_SIZE) * 100}%`,
                              width: `${((isH ? len : 1) / GRID_SIZE) * 100}%`,
                              height: `${((isH ? 1 : len) / GRID_SIZE) * 100}%`
                            }}
                            className="absolute p-[1px]"
                          >
                            <BattleshipHullSvg
                              shipId={ship.id}
                              length={len}
                              orientation={isH ? 'H' : 'V'}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Live Ship Status Badges */}
              <div className="flex shrink-0 flex-wrap justify-center gap-2 pt-1">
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
