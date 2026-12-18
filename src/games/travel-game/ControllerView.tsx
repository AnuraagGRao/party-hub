import React, { useState } from 'react';
import { Dices, Plane, Ticket } from 'lucide-react';
import {
  TRAVEL_BOARD,
  type TravelAction,
  type TravelPrivateView,
  type TravelPublicView
} from '../../../shared/games/travel-game/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { DiceWidget } from '../../components/kit/DiceWidget.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

export const TravelGameControllerView: React.FC<
  ControllerGameViewProps<TravelPublicView, TravelPrivateView, TravelAction>
> = ({ publicState, privateState, players, winners, isVip, dispatch, onReturnToLobby }) => {
  const [useTicket, setUseTicket] = useState(false);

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

  const me = privateState.me;
  const tile = me ? TRAVEL_BOARD[me.pos] : TRAVEL_BOARD[0];

  return (
    <div className="flex h-full flex-col justify-between gap-4 p-4">
      <div className="rounded-3xl border border-sky-500/40 bg-slate-900/90 p-4 text-center">
        <div className="font-mono text-xs font-bold uppercase tracking-widest text-sky-300">
          {tile.emoji} {tile.label} • Stop {tile.index + 1}/40
        </div>
        <div className="mt-2 flex items-center justify-center gap-4 font-mono text-xs text-slate-300">
          <span className="inline-flex items-center gap-1 text-emerald-300">
            <Ticket className="h-4 w-4" /> {me?.tickets ?? 0} Tickets
          </span>
          <span className="inline-flex items-center gap-1 text-violet-300">
            <Plane className="h-4 w-4" /> {me?.stamps.length ?? 0} Stamps
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-5">
        <DiceWidget value={publicState.lastRoll} accentColor="#0ea5e9" size="lg" />

        {!privateState.isMyTurn ? (
          <div className="text-center">
            <p className="font-display text-lg font-bold text-slate-300">Waiting for your flight…</p>
            <p className="mt-1 text-xs text-slate-400">{publicState.lastEventText}</p>
          </div>
        ) : privateState.mustSkipDetour ? (
          <div className="flex w-full max-w-xs flex-col gap-3">
            <div className="rounded-2xl border border-rose-400/60 bg-rose-500/15 px-4 py-2 text-center font-display text-sm font-bold text-rose-100">
              🚧 Caught in a detour!
            </div>
            {privateState.canClearDetour && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('alert');
                  dispatch({ type: 'CLEAR_DETOUR' });
                }}
                className="tactile-btn rounded-2xl bg-emerald-400 py-4 font-display text-base font-extrabold text-slate-950"
              >
                Use 1 Ticket to Escape!
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                dispatch({ type: 'SKIP_DETOUR' });
              }}
              className="tactile-btn rounded-2xl border border-slate-700 bg-slate-900 py-3.5 font-display text-sm font-bold text-slate-200"
            >
              Sit Out This Turn
            </button>
          </div>
        ) : (
          <div className="flex w-full max-w-xs flex-col gap-3">
            {privateState.canUseTicket && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setUseTicket((v) => !v);
                }}
                className={`tactile-btn inline-flex items-center justify-center gap-2 rounded-2xl border py-3 font-display text-sm font-bold ${
                  useTicket
                    ? 'border-emerald-300 bg-emerald-500/25 text-emerald-100'
                    : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
              >
                <Ticket className="h-4 w-4" />
                {useTicket ? 'Boost Ticket ARMED (+2!)' : 'Use +2 Boost Ticket'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('alert');
                const armed = useTicket && privateState.canUseTicket;
                setUseTicket(false);
                dispatch({ type: 'ROLL_DICE', useTicket: armed });
              }}
              className="tactile-btn inline-flex items-center justify-center gap-3 rounded-3xl bg-sky-400 py-5 font-display text-2xl font-black text-slate-950 shadow-[0_0_24px_rgba(14,165,233,0.45)]"
            >
              <Dices className="h-7 w-7" />
              ROLL DICE
            </button>
          </div>
        )}
      </div>

      <div className="truncate text-center text-xs text-slate-400">{publicState.lastEventText}</div>
    </div>
  );
};
