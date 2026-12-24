import React from 'react';
import { motion } from 'framer-motion';
import { Crown, Sparkles, Equal } from 'lucide-react';
import {
  CONNECT4_COLS,
  type Connect4PublicView
} from '../../../shared/games/connect4/types.ts';
import type { Player } from '../../../shared/protocol.ts';
import type { HostGameViewProps } from '../registry.ts';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

function resolvePlayerColors(
  playerIds: [string, string],
  players: Player[]
): Record<string, string> {
  const p1 = players.find((p) => p.id === playerIds[0]);
  const p2 = players.find((p) => p.id === playerIds[1]);
  const c1 = p1?.color ?? '#22d3ee';
  const rawC2 = p2?.color ?? '#fbbf24';
  const c2 =
    rawC2.toLowerCase() === c1.toLowerCase()
      ? c1.toLowerCase() === '#fb7185'
        ? '#fbbf24'
        : '#fb7185'
      : rawC2;
  return {
    [playerIds[0]]: c1,
    [playerIds[1]]: c2
  };
}

export const Connect4HostView: React.FC<HostGameViewProps<Connect4PublicView>> = ({
  state,
  players,
  winners,
  onExitToLobby
}) => {
  if (!state) return null;

  if (winners && winners.length > 0) {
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

  const colorMap = resolvePlayerColors(state.playerIds, players);
  const currentPlayer = players.find((p) => p.id === state.currentPlayerId);
  const roundWinner = state.roundWinnerId
    ? players.find((p) => p.id === state.roundWinnerId)
    : undefined;
  const winningSet = new Set(
    state.winningCells.map(([r, c]) => `${r},${c}`)
  );

  return (
    <div className="grid h-full min-h-0 min-w-0 grid-cols-1 items-center gap-6 lg:grid-cols-12">
      {/* Left: 7x6 Glowing Connect 4 Board */}
      <div className="flex min-h-0 min-w-0 flex-col items-center justify-center lg:col-span-8">
        <div className="w-full min-w-0 max-w-[min(78vh,680px)]">
          {/* Column Number Headers (1..7) */}
          <div className="mb-2.5 grid grid-cols-7 gap-2.5 px-3.5 sm:gap-3.5 sm:px-5">
            {Array.from({ length: CONNECT4_COLS }, (_, col) => {
              const isLastCol = state.lastMove?.col === col;
              return (
                <div
                  key={`col-hdr-${col}`}
                  className={`flex items-center justify-center rounded-lg py-1 font-mono text-sm font-extrabold sm:text-base ${
                    isLastCol
                      ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/50'
                      : 'text-slate-400'
                  }`}
                >
                  {col + 1}
                </div>
              );
            })}
          </div>

          {/* Brushed-Metal & Glass Cabinet Frame */}
          <div className="relative overflow-hidden rounded-[2rem] border-2 border-slate-500/60 bg-slate-900 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.78),inset_0_2px_0_rgba(255,255,255,0.16)] sm:p-5">
            <img
              src="/boards/connect4-bg.webp"
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-50"
            />
            <div className="pointer-events-none absolute inset-0 rounded-[2rem] border border-amber-300/20" />
            <div className="relative grid aspect-[7/6] w-full grid-cols-7 grid-rows-6 gap-2.5 sm:gap-3.5">
              {state.board.map((row, r) =>
                row.map((cell, c) => {
                  const isWinCell = winningSet.has(`${r},${c}`);
                  const isLastMove =
                    state.lastMove?.row === r && state.lastMove?.col === c;
                  const dimmed = state.winningCells.length > 0 && !isWinCell;
                  const discColor = cell ? colorMap[cell] : undefined;

                  return (
                    <div
                      key={`slot-${r}-${c}`}
                      className="relative flex aspect-square items-center justify-center rounded-full bg-slate-950/90 p-1 ring-2 ring-slate-700/80 shadow-[inset_0_6px_14px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.08)]"
                    >
                      {cell && discColor && (
                        <motion.div
                          key={`disc-${state.roundNumber}-${r}-${c}-${cell}`}
                          initial={{ y: -260, opacity: 0.92 }}
                          animate={
                            isWinCell
                              ? { y: 0, opacity: 1, scale: 1.04 }
                              : { y: 0, opacity: dimmed ? 0.36 : 1, scale: 1 }
                          }
                          transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                          className={`relative h-full w-full rounded-full ${
                            isWinCell
                              ? 'ring-4 ring-white shadow-[0_0_24px_rgba(255,255,255,0.85)]'
                              : isLastMove
                              ? 'ring-2 ring-white/80'
                              : ''
                          }`}
                          style={{
                            background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.78) 0%, ${discColor} 32%, ${discColor} 78%, rgba(7,9,16,0.78) 100%)`,
                            boxShadow: isWinCell
                              ? `0 0 26px ${discColor}, inset 0 -4px 8px rgba(0,0,0,0.45)`
                              : 'inset 0 -4px 8px rgba(0,0,0,0.42), 0 4px 8px rgba(0,0,0,0.55)'
                          }}
                        >
                          <span className="pointer-events-none absolute inset-[16%] rounded-full border border-black/25 bg-white/10" />
                          <span className="pointer-events-none absolute left-[22%] top-[14%] h-[22%] w-[36%] -rotate-12 rounded-full bg-white/45 blur-[1px]" />
                        </motion.div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right: TurnBanner, Round Banner & Series Scoreboard */}
      <div className="flex min-h-0 min-w-0 flex-col justify-center gap-4 overflow-hidden lg:col-span-4">
        {state.phase === 'PLAYING' ? (
          <TurnBanner player={currentPlayer} subtitle={state.lastEventText} />
        ) : (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="shrink-0 rounded-3xl border-2 border-amber-400/55 bg-amber-400/10 p-5 shadow-card"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
                {state.isDraw ? (
                  <Equal className="h-7 w-7" />
                ) : (
                  <Crown className="h-7 w-7" />
                )}
              </div>
              <div className="min-w-0">
                <div className="font-mono text-xs font-bold uppercase tracking-widest text-amber-300">
                  Round {state.roundNumber} Complete
                </div>
                <div className="truncate font-display text-2xl font-extrabold text-white">
                  {state.isDraw
                    ? 'Board Full — Draw!'
                    : `${roundWinner?.name ?? 'Player'} Takes the Round!`}
                </div>
              </div>
            </div>
            <p className="mt-3 text-sm font-medium text-amber-100/85">
              Tap <span className="font-bold text-white">Next Round</span> on the VIP or winner&apos;s phone to continue.
            </p>
          </motion.div>
        )}

        {/* Series Scoreboard */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/90 p-5 shadow-card">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="font-mono text-xs font-bold uppercase tracking-widest text-amber-300">
                Series Scoreboard
              </span>
              <h3 className="truncate font-display text-xl font-bold text-white">
                {state.bestOf === 1 ? 'Single Game' : `Best of ${state.bestOf}`}
              </h3>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs font-bold text-slate-300">
              Round {state.roundNumber} • First to {state.winsNeeded}
            </span>
          </div>

          <div className="space-y-3">
            {state.playerIds.map((pid) => {
              const p = players.find((pl) => pl.id === pid);
              const discColor = colorMap[pid];
              const wins = state.roundWins[pid] ?? 0;
              const isActive =
                state.phase === 'PLAYING' && state.currentPlayerId === pid;

              return (
                <div
                  key={pid}
                  className="flex items-center justify-between rounded-2xl border bg-slate-950/75 px-4 py-3 transition-all"
                  style={{
                    borderColor: isActive ? discColor : '#1e293b'
                  }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl ring-2 ring-white/20"
                      style={{
                        backgroundColor: discColor
                      }}
                    >
                      {p?.avatar ?? '●'}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-display text-lg font-bold text-white">
                          {p?.name ?? 'Player'}
                        </span>
                        {isActive && (
                          <span
                            className="rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-950"
                            style={{ backgroundColor: discColor }}
                          >
                            Turn
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        {Array.from({ length: state.winsNeeded }, (_, idx) => {
                          const earned = idx < wins;
                          return (
                            <span
                              key={idx}
                              className="h-3.5 w-3.5 rounded-full border transition-all"
                              style={{
                                borderColor: earned ? discColor : '#334155',
                                backgroundColor: earned ? discColor : '#0f172a'
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 pl-3 text-right">
                    <span className="font-mono text-3xl font-extrabold text-white">
                      {wins}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Action Feed */}
        <div className="flex min-h-0 min-w-0 shrink-0 items-center gap-2.5 rounded-2xl border border-slate-800 bg-slate-900/75 px-4 py-3 text-sm text-slate-300">
          <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
          <span className="min-w-0 truncate">{state.lastEventText}</span>
        </div>
      </div>
    </div>
  );
};
