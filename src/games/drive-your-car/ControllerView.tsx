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
    <div className="flex h-full flex-col justify-between gap-3 p-4">
      {/* Telemetry bar */}
      <div className="flex items-center justify-between rounded-2xl border border-orange-500/40 bg-slate-900/90 px-4 py-3 font-mono text-xs">
        <span className="font-bold text-white">
          <Gauge className="mr-1 inline h-4 w-4 text-orange-400" />
          {car?.pos ?? 0}/{TRACK_LENGTH} km
        </span>
        <span className="inline-flex items-center gap-1 font-bold text-emerald-300">
          <Fuel className="h-4 w-4" />
          {car?.fuel ?? 0}/6 Fuel
        </span>
      </div>

      {/* Ahead 6-Tile Radar per Lane */}
      <div className="rounded-3xl border border-slate-800 bg-slate-950/90 p-3.5">
        <div className="mb-2 text-center font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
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
                className={`tactile-btn flex w-full items-center justify-between rounded-2xl border px-3 py-3 ${
                  isSel
                    ? 'border-orange-400 bg-orange-500/20 text-white'
                    : 'border-slate-800 bg-slate-900 text-slate-300'
                }`}
              >
                <span className="w-10 font-mono text-xs font-black">{label}</span>
                <div className="flex flex-1 justify-around text-base">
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
      <div className="space-y-2.5">
        {!privateState.isMyTurn ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 py-4 text-center font-display text-sm font-bold text-slate-400">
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
              className={`tactile-btn flex w-full items-center justify-center gap-2 rounded-2xl border py-3 font-display text-sm font-bold disabled:opacity-35 ${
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
              className="tactile-btn w-full rounded-3xl bg-orange-500 py-5 font-display text-2xl font-black text-slate-950 shadow-[0_0_24px_rgba(249,115,22,0.45)]"
            >
              FLOOR IT!
            </button>
          </>
        )}
      </div>

      <div className="truncate text-center text-xs text-slate-400">{publicState.lastEventText}</div>
    </div>
  );
};
