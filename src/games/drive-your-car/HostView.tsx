import React from 'react';
import { motion } from 'framer-motion';
import { Flag, Fuel, Zap } from 'lucide-react';
import {
  LANE_COUNT,
  TRACK_LENGTH,
  type DrivePublicView,
  type RoadTileKind
} from '../../../shared/games/drive-your-car/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

function tileIcon(kind: RoadTileKind): string {
  switch (kind) {
    case 'fuel':
      return '⛽';
    case 'boost':
      return '⚡';
    case 'hazard':
      return '🚧';
    case 'pit':
      return '🔧';
    default:
      return '';
  }
}

export const DriveYourCarHostView: React.FC<HostGameViewProps<DrivePublicView>> = ({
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
  const cols = TRACK_LENGTH + 1;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col justify-between gap-5">
      <div className="grid shrink-0 grid-cols-1 items-center gap-4 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-6">
          <TurnBanner player={currentPlayer} subtitle={state.lastEventText} />
        </div>
        <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-4 lg:col-span-6">
          {[...state.playerOrder]
            .sort((a, b) => (state.cars[b]?.pos ?? 0) - (state.cars[a]?.pos ?? 0))
            .map((pid, rank) => {
              const car = state.cars[pid];
              const p = players.find((pl) => pl.id === pid);
              if (!car) return null;
              return (
                <div
                  key={pid}
                  className={`min-w-0 overflow-hidden rounded-2xl border p-3 ${
                    pid === state.currentPlayerId
                      ? 'border-orange-400 bg-slate-800/95'
                      : 'border-slate-800 bg-slate-900/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span className="shrink-0 font-mono font-bold text-orange-300">P{rank + 1}</span>
                    <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[11px] text-emerald-300">
                      <Fuel className="h-3 w-3" /> {car.fuel}
                    </span>
                  </div>
                  <div className="mt-1 truncate font-display text-sm font-bold text-white">
                    {p?.avatar} {p?.name}
                  </div>
                  <div className="font-mono text-[10px] text-slate-300">
                    {car.pos}/{TRACK_LENGTH} km
                  </div>
                </div>
              );
            })}
        </div>
      </div>

      {/* 3-Lane Highway Asphalt Track */}
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-[2rem] border-4 border-slate-700 bg-slate-950 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.85)]">
        <img
          src="/covers/drive-your-car.webp"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-15"
        />
        <div className="relative flex h-full min-h-0 min-w-0 flex-col justify-center">
          <div className="relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border-y-4 border-amber-400/70 bg-slate-900/90">
            {Array.from({ length: LANE_COUNT }).map((_, laneIdx) => (
              <div
                key={laneIdx}
                className={`relative grid h-24 min-w-0 items-center ${
                  laneIdx < LANE_COUNT - 1 ? 'border-b-2 border-dashed border-slate-500/70' : ''
                }`}
                style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
              >
                {Array.from({ length: cols }).map((__, pos) => {
                  const kind = state.lanes[laneIdx]?.[pos] ?? 'clear';
                  const isStart = pos === 0;
                  const isFinish = pos === TRACK_LENGTH;
                  return (
                    <div
                      key={pos}
                      className={`relative flex h-full min-w-0 items-center justify-center overflow-hidden ${
                        isFinish
                          ? 'bg-[repeating-conic-gradient(#ffffff_0%_25%,#0f172a_0%_50%)] bg-[length:16px_16px]'
                          : isStart
                          ? 'bg-emerald-500/15'
                          : ''
                      }`}
                    >
                      {!isFinish && kind !== 'clear' && (
                        <span
                          className={`flex h-9 w-9 items-center justify-center rounded-xl text-lg ${
                            kind === 'boost'
                              ? 'bg-cyan-500/25 ring-1 ring-cyan-400'
                              : kind === 'fuel'
                              ? 'bg-emerald-500/25 ring-1 ring-emerald-400'
                              : kind === 'pit'
                              ? 'bg-amber-500/25 ring-1 ring-amber-400'
                              : 'bg-rose-500/25 ring-1 ring-rose-400'
                          }`}
                        >
                          {tileIcon(kind)}
                        </span>
                      )}
                      {isFinish && laneIdx === 1 && (
                        <Flag className="h-7 w-7 text-amber-400 drop-shadow" />
                      )}
                    </div>
                  );
                })}
              </div>
            ))}

            {/* Animated Sports Cars */}
            {state.playerOrder.map((pid) => {
              const car = state.cars[pid];
              const p = players.find((pl) => pl.id === pid);
              if (!car) return null;
              const leftPct = ((car.pos + 0.5) / cols) * 100;
              const topPct = ((car.lane + 0.5) / LANE_COUNT) * 100;

              return (
                <motion.div
                  key={pid}
                  initial={false}
                  animate={{ left: `${leftPct}%`, top: `${topPct}%`, x: '-50%', y: '-50%' }}
                  transition={{ type: 'spring', stiffness: 250, damping: 22 }}
                  className="pointer-events-none absolute z-20 flex items-center"
                >
                  <div
                    className={`relative flex h-11 w-16 items-center justify-center rounded-2xl border-2 border-white/80 shadow-[0_6px_16px_rgba(0,0,0,0.85)] ${
                      car.usedTurbo ? 'ring-4 ring-orange-400/75' : ''
                    }`}
                    style={{ backgroundColor: p?.color ?? '#f97316' }}
                  >
                    {/* Windshield */}
                    <span className="absolute right-2.5 h-6 w-4 rounded-r-lg bg-slate-950/75" />
                    {/* Headlight glow */}
                    <span className="absolute -right-5 h-6 w-6 rounded-full bg-amber-300/45 blur-md" />
                    <span className="relative z-10 pr-4 font-display text-xs font-black text-slate-950">
                      {p?.name?.slice(0, 2).toUpperCase()}
                    </span>
                    {car.usedTurbo && (
                      <Zap className="absolute -left-4 h-5 w-5 text-amber-300" />
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-4 gap-y-1 font-mono text-xs text-slate-300">
        <span>⛽ Fuel +2</span>
        <span>⚡ Boost +3</span>
        <span>🔧 Pit Stop +3 Fuel</span>
        <span>🚧 Hazard -2</span>
      </div>
    </div>
  );
};
