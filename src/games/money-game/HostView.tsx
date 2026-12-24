import React from 'react';
import { motion } from 'framer-motion';
import { Building2, DollarSign } from 'lucide-react';
import {
  MONEY_BOARD,
  type MoneyPublicView
} from '../../../shared/games/money-game/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { BoardPawn3D } from '../../components/kit/BoardPieces.tsx';
import { DiceWidget } from '../../components/kit/DiceWidget.tsx';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

/** Map 24-tile loop around the outer ring of a 7x7 grid (0=BL clockwise) */
function ringCoord(index: number): { row: number; col: number } {
  if (index <= 6) return { row: 6, col: 6 - index }; // Bottom: R->L
  if (index <= 12) return { row: 6 - (index - 6), col: 0 }; // Left: B->T
  if (index <= 18) return { row: 0, col: index - 12 }; // Top: L->R
  return { row: index - 18, col: 6 }; // Right: T->B
}

function ringCenterPct(index: number): { x: number; y: number } {
  const { row, col } = ringCoord(index);
  return { x: ((col + 0.5) / 7) * 100, y: ((row + 0.5) / 7) * 100 };
}

export const MoneyGameHostView: React.FC<HostGameViewProps<MoneyPublicView>> = ({
  state,
  players,
  winners,
  onExitToLobby
}) => {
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
    <div className="grid h-full min-h-0 min-w-0 grid-cols-1 items-center gap-5 lg:grid-cols-12">
      {/* 24-Tile Business Perimeter Board */}
      <div className="flex min-h-0 min-w-0 items-center justify-center lg:col-span-8">
        <div className="relative aspect-square w-full max-w-[min(84vh,700px)] overflow-hidden rounded-[2rem] border-4 border-emerald-700/70 bg-slate-950 p-3 shadow-[0_24px_60px_rgba(0,0,0,0.82)]">
          <img
            src="/covers/money-game.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-18"
          />
          <div className="relative grid h-full w-full min-h-0 min-w-0 grid-cols-7 grid-rows-7 gap-1.5 overflow-hidden">
            {MONEY_BOARD.map((tile) => {
              const { row, col } = ringCoord(tile.index);
              const prop = state.owned[tile.index];
              const owner = prop ? players.find((p) => p.id === prop.ownerId) : null;

              return (
                <div
                  key={tile.index}
                  style={{
                    gridRowStart: row + 1,
                    gridColumnStart: col + 1,
                    borderColor: owner ? owner.color : undefined
                  }}
                  className={`relative flex min-h-0 min-w-0 flex-col justify-between overflow-hidden rounded-xl border p-1.5 text-center backdrop-blur-sm ${
                    tile.kind === 'go'
                      ? 'border-emerald-400 bg-emerald-500/25'
                      : tile.kind === 'parking'
                      ? 'border-amber-400 bg-amber-500/20'
                      : tile.kind === 'audit'
                      ? 'border-rose-400 bg-rose-500/20'
                      : tile.kind === 'tax'
                      ? 'border-orange-400/70 bg-orange-500/15'
                      : tile.kind === 'chance'
                      ? 'border-cyan-400/70 bg-cyan-500/15'
                      : 'border-slate-700/80 bg-slate-900/85'
                  }`}
                >
                  {tile.color && (
                    <div
                      className="absolute inset-x-0 top-0 h-2"
                      style={{ backgroundColor: tile.color }}
                    />
                  )}
                  <div className="mt-1.5 truncate font-display text-[11px] font-bold leading-tight text-white">
                    {tile.name}
                  </div>
                  <div className="truncate font-mono text-[10px] font-bold text-slate-200">
                    {tile.price
                      ? `$${tile.price}`
                      : tile.tax
                      ? `-$${tile.tax}`
                      : tile.kind === 'go'
                      ? '+$200'
                      : tile.kind === 'parking'
                      ? `$${state.pot}`
                      : ''}
                  </div>
                  {owner && (
                    <div className="flex items-center justify-center gap-0.5">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: owner.color }}
                      />
                      {prop && prop.level > 0 && (
                        <span className="font-mono text-[8px] font-black text-amber-300">
                          {'★'.repeat(prop.level)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Center Emerald Felt Hub */}
            <div
              style={{ gridRow: '2 / 7', gridColumn: '2 / 7' }}
              className="flex min-h-0 min-w-0 flex-col items-center justify-center gap-3 overflow-hidden rounded-3xl border border-emerald-500/35 bg-emerald-950/70 p-4 text-center shadow-inner"
            >
              <div className="font-mono text-xs font-bold uppercase tracking-widest text-emerald-300">
                Round {state.round} / {state.maxRounds}
              </div>
              <div className="flex items-center gap-3">
                <DiceWidget value={state.lastRoll?.[0] ?? null} accentColor="#22c55e" size="sm" />
                <DiceWidget value={state.lastRoll?.[1] ?? null} accentColor="#22c55e" size="sm" />
              </div>
              <div className="rounded-2xl border border-amber-400/50 bg-slate-950/75 px-5 py-2.5">
                <div className="font-mono text-[10px] font-bold uppercase text-amber-300">
                  Free Lot Pot
                </div>
                <div className="font-display text-3xl font-black text-white">
                  ${state.pot}
                </div>
              </div>
              <div className="line-clamp-2 max-w-xs text-xs text-emerald-100">{state.lastEventText}</div>
            </div>

            {/* Player Movers */}
            {state.playerOrder.map((pid, idx) => {
              const mp = state.players[pid];
              if (!mp || mp.bankrupt) return null;
              const p = players.find((pl) => pl.id === pid);
              const { x, y } = ringCenterPct(mp.pos);
              const jx = ((idx % 2) - 0.5) * 3.2;
              const jy = (Math.floor(idx / 2) - 0.5) * 3.2;
              return (
                <motion.div
                  key={pid}
                  initial={false}
                  animate={{ left: `${x + jx}%`, top: `${y + jy}%`, x: '-50%', y: '-50%' }}
                  transition={{ type: 'spring', stiffness: 250, damping: 22 }}
                  className="pointer-events-none absolute z-20 h-8 w-8"
                >
                  <BoardPawn3D
                    color={p?.color ?? '#22c55e'}
                    label={p?.name?.slice(0, 1) ?? idx + 1}
                    highlight={pid === state.currentPlayerId}
                  />
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right Leaderboard */}
      <div className="flex min-h-0 min-w-0 flex-col gap-4 lg:col-span-4">
        <TurnBanner player={currentPlayer} subtitle={`Round ${state.round}/${state.maxRounds}`} />

        <div className="min-h-0 min-w-0 space-y-2.5 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/85 p-4 shadow-card">
          {[...state.playerOrder]
            .sort((a, b) => (state.netWorths[b] ?? 0) - (state.netWorths[a] ?? 0))
            .map((pid) => {
              const mp = state.players[pid];
              const p = players.find((pl) => pl.id === pid);
              if (!mp) return null;
              const deeds = Object.values(state.owned).filter((o) => o.ownerId === pid).length;
              return (
                <div
                  key={pid}
                  className={`flex items-center justify-between rounded-2xl border px-3.5 py-3 ${
                    mp.bankrupt
                      ? 'border-rose-900/60 bg-slate-950/40 opacity-50'
                      : pid === state.currentPlayerId
                      ? 'border-emerald-400/70 bg-slate-800/90'
                      : 'border-slate-800 bg-slate-950/65'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="shrink-0 text-xl">{mp.bankrupt ? '💀' : p?.avatar ?? '💰'}</span>
                    <div className="min-w-0">
                      <div className="truncate font-display text-sm font-bold text-white">
                        {p?.name ?? 'Tycoon'}
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[10px] text-slate-300">
                        <span className="inline-flex items-center gap-0.5 text-emerald-300">
                          <DollarSign className="h-3 w-3" />
                          {mp.cash}
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Building2 className="h-3 w-3" />
                          {deeds}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 font-mono text-sm font-black text-amber-200">
                    {mp.bankrupt ? 'BUST' : `$${state.netWorths[pid]}`}
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
};
