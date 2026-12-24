import React, { useState } from 'react';
import { Fuel, Gauge, Zap } from 'lucide-react';
import {
  TRACK_LENGTH,
  type DriveAction,
  type DrivePrivateView,
  type DrivePublicView,
  type RoadTileKind
} from '../../../shared/games/drive-your-car/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

function radarEmoji(k: RoadTileKind): string {
  switch (k) {
    case 'fuel':
      return '⛽';
    case 'boost':
      return '⚡';
    case 'hazard':
      return '🚧';
    case 'pit':
      return '🔧';
    default:
      return '·';
  }
}

export const DriveYourCarControllerView: React.FC<
  ControllerGameViewProps<DrivePublicView, DrivePrivateView, DriveAction>
> = ({ publicState, privateState, players, winners, isVip, dispatch, onReturnToLobby }) => {
  const [selectedLane, setSelectedLane] = useState<number>(privateState?.me?.lane ?? 1);
  const [turbo, setTurbo] = useState(false);

  if (!publicState || !privateState) return null;

  if (publicState.phase === 'FINISHED' && winners && winners.length > 0) {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <ResultPodium
          winners={winners}
          players={players}
          summary={publicState.lastEventText}
          onReturnToLobby={isVip ? onReturnToLobby : undefined}
        />
      </div>
    );
  }

  const car = privateState.me;
  const activeLane = Math.max(0, Math.min(2, selectedLane));

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-2.5 overflow-hidden p-3 sm:p-4">
      {/* Telemetry bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-orange-500/40 bg-slate-900/90 px-4 py-2.5 font-mono text-xs sm:py-3">
        <span className="min-w-0 truncate font-bold text-white">
          <Gauge className="mr-1 inline h-4 w-4 text-orange-400" />
          {car?.pos ?? 0}/{TRACK_LENGTH} km
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 font-bold text-emerald-300">
          <Fuel className="h-4 w-4" />
          {car?.fuel ?? 0}/6 Fuel
        </span>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 overflow-y-auto">
        {/* Ahead 6-Tile Radar per Lane */}
        <div className="shrink-0 rounded-2xl border border-slate-800 bg-slate-950/90 p-3 sm:rounded-3xl sm:p-3.5">
          <div className="mb-2 text-center font-mono text-[10px] font-bold uppercase tracking-widest text-slate-300">
            Tap a Lane • Road Ahead (+1 → +6)
          </div>
          <div className="space-y-2">
            {[0, 1, 2].map((laneIdx) => {
              const label = laneIdx === 0 ? 'TOP' : laneIdx === 1 ? 'MID' : 'BOT';
              const tiles = privateState.aheadTiles[laneIdx] ?? [];
              const isSel = activeLane === laneIdx;
              return (
                <button
                  key={laneIdx}
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    setSelectedLane(laneIdx);
                  }}
                  className={`tactile-btn flex w-full touch-manipulation items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 ${
                    isSel
                      ? 'border-orange-400 bg-orange-500/20 text-white'
                      : 'border-slate-800 bg-slate-900 text-slate-300'
                  }`}
                >
                  <span className="w-10 shrink-0 font-mono text-xs font-black">{label}</span>
                  <div className="flex min-w-0 flex-1 justify-around text-base">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <span key={i} className="w-6 text-center">
                        {tiles[i] ? radarEmoji(tiles[i]) : '·'}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Gear + Gas */}
        <div className="shrink-0 space-y-2">
          {!privateState.isMyTurn ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 py-4 text-center font-display text-sm font-bold text-slate-300">
              Waiting for green light…
            </div>
          ) : (
            <>
              <button
                type="button"
                disabled={!privateState.canTurbo}
                onClick={() => {
                  triggerHaptic('tap');
                  setTurbo((t) => !t);
                }}
                className={`tactile-btn flex w-full touch-manipulation items-center justify-center gap-2 rounded-2xl border py-2.5 font-display text-sm font-bold disabled:opacity-35 ${
                  turbo && privateState.canTurbo
                    ? 'border-amber-300 bg-amber-500/25 text-amber-100'
                    : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
              >
                <Zap className="h-4 w-4" />
                {turbo && privateState.canTurbo
                  ? 'TURBO ENGAGED (+2, -1 Fuel)'
                  : 'Engage Turbo (+2, -1 Fuel)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('alert');
                  const useTurbo = turbo && privateState.canTurbo;
                  setTurbo(false);
                  dispatch({ type: 'DRIVE_TURN', lane: activeLane, turbo: useTurbo });
                }}
                className="tactile-btn w-full touch-manipulation rounded-3xl bg-orange-500 py-4 font-display text-2xl font-black text-slate-950 shadow-[0_0_24px_rgba(249,115,22,0.45)]"
              >
                FLOOR IT!
              </button>
            </>
          )}
        </div>
      </div>

      <div className="min-w-0 shrink-0 truncate text-center text-xs text-slate-300">{publicState.lastEventText}</div>
    </div>
  );
};
