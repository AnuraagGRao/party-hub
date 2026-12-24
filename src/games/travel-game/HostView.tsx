import React from 'react';
import { motion } from 'framer-motion';
import { Plane, Ticket } from 'lucide-react';
import {
  TRAVEL_BOARD,
  type TravelPublicView
} from '../../../shared/games/travel-game/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { BoardPawn3D } from '../../components/kit/BoardPieces.tsx';
import { DiceWidget } from '../../components/kit/DiceWidget.tsx';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

/** Serpentine 8x5 grid (40 tiles): bottom-left start -> top-right World Summit */
function tileCoord(index: number): { col: number; row: number } {
  const rowFromBottom = Math.floor(index / 8);
  const inRow = index % 8;
  const col = rowFromBottom % 2 === 0 ? inRow : 7 - inRow;
  const row = 4 - rowFromBottom;
  return { col, row };
}

function tileCenterPct(index: number): { x: number; y: number } {
  const { col, row } = tileCoord(index);
  return { x: ((col + 0.5) / 8) * 100, y: ((row + 0.5) / 5) * 100 };
}

export const TravelGameHostView: React.FC<HostGameViewProps<TravelPublicView>> = ({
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
  const flights = TRAVEL_BOARD.filter((t) => t.kind === 'flight' && t.flightTo !== undefined);

  return (
    <div className="grid h-full min-h-0 min-w-0 grid-cols-1 items-center gap-5 lg:grid-cols-12">
      {/* 40-Tile World Route Map */}
      <div className="flex min-h-0 min-w-0 items-center justify-center lg:col-span-8">
        <div className="relative aspect-[16/10] w-full max-w-[min(1100px,105vh)] overflow-hidden rounded-[2rem] border-2 border-sky-500/45 bg-slate-950 p-3 shadow-[0_24px_60px_rgba(0,0,0,0.8)]">
          <img
            src="/covers/travel-game.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-18"
          />
          <div className="relative h-full w-full">
            {/* Dashed flight shortcut arcs */}
            <svg viewBox="0 0 800 500" className="pointer-events-none absolute inset-0 z-[2] h-full w-full">
              {flights.map((f) => {
                const a = tileCenterPct(f.index);
                const b = tileCenterPct(f.flightTo!);
                const x1 = a.x * 8;
                const y1 = a.y * 5;
                const x2 = b.x * 8;
                const y2 = b.y * 5;
                const cx = (x1 + x2) / 2;
                const cy = Math.min(y1, y2) - 48;
                return (
                  <path
                    key={f.index}
                    d={`M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="4"
                    strokeDasharray="10 8"
                    strokeOpacity="0.65"
                  />
                );
              })}
            </svg>

            {/* 8x5 Tiles */}
            <div className="grid h-full w-full min-h-0 min-w-0 grid-cols-8 grid-rows-5 gap-1.5 overflow-hidden">
              {TRAVEL_BOARD.map((tile) => {
                const { col, row } = tileCoord(tile.index);
                const bg =
                  tile.kind === 'finish'
                    ? 'border-amber-400 bg-amber-500/25'
                    : tile.kind === 'flight'
                    ? 'border-sky-400/75 bg-sky-500/20'
                    : tile.kind === 'ticket'
                    ? 'border-emerald-400/65 bg-emerald-500/18'
                    : tile.kind === 'detour'
                    ? 'border-rose-400/65 bg-rose-500/18'
                    : tile.kind === 'landmark'
                    ? 'border-violet-400/60 bg-violet-500/18'
                    : tile.kind === 'start'
                    ? 'border-cyan-400/75 bg-cyan-500/20'
                    : 'border-slate-700/70 bg-slate-900/75';

                return (
                  <div
                    key={tile.index}
                    style={{ gridRowStart: row + 1, gridColumnStart: col + 1 }}
                    className={`relative flex min-h-0 min-w-0 flex-col items-center justify-between overflow-hidden rounded-xl border p-1.5 text-center backdrop-blur-sm ${bg}`}
                  >
                    <span className="self-start font-mono text-[9px] font-bold text-slate-300">
                      {tile.index + 1}
                    </span>
                    <span className="text-xl leading-none">{tile.emoji}</span>
                    <span className="w-full truncate font-display text-[10px] font-bold text-white">
                      {tile.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Animated Player Pawns */}
            {state.playerOrder.map((pid, idx) => {
              const tp = state.players[pid];
              if (!tp) return null;
              const p = players.find((pl) => pl.id === pid);
              const { x, y } = tileCenterPct(tp.pos);
              const jitterX = ((idx % 3) - 1) * 1.4;
              const jitterY = (Math.floor(idx / 3) - 0.5) * 1.8;
              return (
                <motion.div
                  key={pid}
                  initial={false}
                  animate={{
                    left: `${x + jitterX}%`,
                    top: `${y + jitterY}%`,
                    x: '-50%',
                    y: '-50%'
                  }}
                  transition={{ type: 'spring', stiffness: 260, damping: 22 }}
                  className="pointer-events-none absolute z-20 h-9 w-9"
                >
                  <BoardPawn3D
                    color={p?.color ?? '#22d3ee'}
                    label={p?.name?.slice(0, 1) ?? idx + 1}
                    highlight={pid === state.currentPlayerId}
                  />
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right HUD */}
      <div className="flex min-h-0 min-w-0 flex-col gap-4 lg:col-span-4">
        <TurnBanner player={currentPlayer} subtitle={state.lastEventText} />

        <div className="flex shrink-0 items-center justify-between gap-3 rounded-3xl border border-slate-800 bg-slate-900/85 p-5 shadow-card">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-sky-300">
              <Plane className="h-3.5 w-3.5" />
              Last Flight Roll
            </div>
            <div className="mt-1 font-display text-2xl font-extrabold text-white">
              {state.lastRoll ?? '—'}
            </div>
          </div>
          <DiceWidget value={state.lastRoll} accentColor="#0ea5e9" size="sm" />
        </div>

        <div className="min-h-0 min-w-0 space-y-2.5 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/80 p-4">
          {[...state.playerOrder]
            .sort((a, b) => (state.players[b]?.pos ?? 0) - (state.players[a]?.pos ?? 0))
            .map((pid) => {
              const tp = state.players[pid];
              const p = players.find((pl) => pl.id === pid);
              if (!tp) return null;
              return (
                <div
                  key={pid}
                  className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 ${
                    pid === state.currentPlayerId
                      ? 'border-sky-400/70 bg-slate-800/90'
                      : 'border-slate-800 bg-slate-950/65'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="shrink-0 text-xl">{p?.avatar ?? '🧭'}</span>
                    <div className="min-w-0">
                      <div className="truncate font-display text-sm font-bold text-white">
                        {p?.name ?? 'Traveler'}
                      </div>
                      <div className="truncate font-mono text-[10px] text-slate-300">
                        Stop {tp.pos + 1}/40 • {tp.stamps.length} stamps
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-1 font-mono text-xs font-bold text-emerald-300">
                    <Ticket className="h-3 w-3" />
                    {tp.tickets}
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
};
