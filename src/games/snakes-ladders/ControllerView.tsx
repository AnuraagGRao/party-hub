import React, { useEffect, useRef } from 'react';
import { Dices, Flame, Sparkles, TrendingUp } from 'lucide-react';
import {
  LADDERS,
  SNAKES,
  type SnakesLaddersAction,
  type SnakesLaddersPrivateView,
  type SnakesLaddersPublicView
} from '../../../shared/games/snakes-ladders/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { DiceWidget } from '../../components/kit/DiceWidget.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

export const SnakesLaddersControllerView: React.FC<
  ControllerGameViewProps<
    SnakesLaddersPublicView,
    SnakesLaddersPrivateView,
    SnakesLaddersAction
  >
> = ({
  publicState,
  privateState,
  me,
  players,
  winners,
  isVip,
  dispatch,
  onReturnToLobby
}) => {
  const wasTurnRef = useRef(false);

  useEffect(() => {
    const nowTurn = Boolean(privateState?.isMyTurn);
    if (nowTurn && !wasTurnRef.current) {
      triggerHaptic('turn');
    }
    wasTurnRef.current = nowTurn;
  }, [privateState?.isMyTurn]);

  if (!publicState || !privateState) return null;

  if (publicState.phase === 'FINISHED' && winners) {
    return (
      <div className="flex flex-1 flex-col justify-center">
        <ResultPodium
          winners={winners}
          players={players}
          summary={publicState.lastEventText}
          onReturnToLobby={isVip ? onReturnToLobby : undefined}
        />
      </div>
    );
  }

  const currentPlayer = players.find(
    (p) => p.id === publicState.currentPlayerId
  );
  const mySquare = privateState.myPosition;
  const pct = Math.max(0, Math.min(100, mySquare));

  const nextLadderAhead = Object.keys(LADDERS)
    .map(Number)
    .sort((a, b) => a - b)
    .find((sq) => sq > mySquare);
  const nextSnakeAhead = Object.keys(SNAKES)
    .map(Number)
    .sort((a, b) => a - b)
    .find((sq) => sq > mySquare);

  return (
    <div className="flex flex-1 flex-col justify-between gap-5">
      {/* Top Turn Status Banner */}
      <div
        className="rounded-3xl border p-5 text-center transition-colors"
        style={{
          borderColor: privateState.isMyTurn ? me.color : '#1e293b',
          backgroundColor: privateState.isMyTurn
            ? `${me.color}1a`
            : 'rgba(15, 23, 42, 0.75)'
        }}
      >
        <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-widest text-slate-400">
          {privateState.isMyTurn ? (
            <>
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-300">Your Turn</span>
            </>
          ) : (
            <span>{currentPlayer?.name ?? 'Waiting'}&apos;s Turn</span>
          )}
        </div>
        <p className="mt-1.5 text-sm text-slate-200">
          {publicState.lastEventText}
        </p>
        {privateState.bonusRollPending && (
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-bold text-amber-300">
            <Flame className="h-3.5 w-3.5" />
            Bonus Roll for Rolling 6!
          </div>
        )}
      </div>

      {/* Center Dice & Roll Action */}
      <div className="flex flex-1 flex-col items-center justify-center gap-6">
        <DiceWidget
          value={publicState.lastRoll}
          accentColor={privateState.isMyTurn ? me.color : '#10b981'}
        />

        {privateState.canRoll ? (
          <button
            onClick={() => {
              triggerHaptic('tap');
              dispatch({ type: 'ROLL_DICE' });
            }}
            className="tactile-btn flex w-full items-center justify-center gap-3 rounded-3xl py-6 font-display text-2xl font-extrabold text-slate-950 shadow-neon active:scale-[0.98]"
            style={{ backgroundColor: me.color }}
          >
            <Dices className="h-8 w-8" />
            Roll dice
          </button>
        ) : (
          <div className="w-full rounded-2xl border border-slate-800 bg-slate-900/70 px-5 py-4 text-center text-sm text-slate-400">
            Watch the TV board — your turn is coming up!
          </div>
        )}
      </div>

      {/* Bottom Square Progress Card */}
      <div className="rounded-3xl border border-slate-800 bg-slate-900/85 p-4 shadow-card">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-400" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Board Progress
            </span>
          </div>
          <span className="font-mono text-lg font-extrabold text-white">
            {mySquare}
            <span className="text-sm font-semibold text-slate-400">/100</span>
          </span>
        </div>

        <div className="mt-2.5 h-3.5 w-full overflow-hidden rounded-full bg-slate-950 p-0.5 ring-1 ring-slate-800">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${pct}%`,
              backgroundColor: me.color
            }}
          />
        </div>

        <div className="mt-2.5 flex items-center justify-between text-xs text-slate-400">
          <span>
            {mySquare === 0
              ? 'At Start Gate'
              : `${100 - mySquare} squares to finish`}
          </span>
          <div className="flex items-center gap-3 font-mono">
            {nextLadderAhead && (
              <span className="text-emerald-400">
                Ladder ahead: {nextLadderAhead} → {LADDERS[nextLadderAhead]}
              </span>
            )}
            {nextSnakeAhead && (
              <span className="text-rose-400">
                Snake ahead: {nextSnakeAhead} → {SNAKES[nextSnakeAhead]}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
