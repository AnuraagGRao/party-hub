import React, { useEffect, useRef } from 'react';
import { ArrowDown, ArrowRight, Crown, Equal } from 'lucide-react';
import {
  CONNECT4_COLS,
  CONNECT4_ROWS,
  type Connect4Action,
  type Connect4PrivateView,
  type Connect4PublicView
} from '../../../shared/games/connect4/types.ts';
import type { Player } from '../../../shared/protocol.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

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

export const Connect4ControllerView: React.FC<
  ControllerGameViewProps<Connect4PublicView, Connect4PrivateView, Connect4Action>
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

  if (winners && winners.length > 0) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-center">
        <ResultPodium
          winners={winners}
          players={players}
          summary={publicState.lastEventText}
          onReturnToLobby={isVip ? onReturnToLobby : undefined}
        />
      </div>
    );
  }

  const colorMap = resolvePlayerColors(publicState.playerIds, players);
  const myColor = colorMap[me.id] ?? me.color;
  const opponentId = publicState.playerIds.find((id) => id !== me.id) ?? '';
  const opponent = players.find((p) => p.id === opponentId);
  const opponentColor = colorMap[opponentId] ?? opponent?.color ?? '#fbbf24';
  const currentPlayer = players.find((p) => p.id === publicState.currentPlayerId);
  const roundWinner = publicState.roundWinnerId
    ? players.find((p) => p.id === publicState.roundWinnerId)
    : undefined;

  const myWins = publicState.roundWins[me.id] ?? 0;
  const oppWins = publicState.roundWins[opponentId] ?? 0;
  const canStartNextRound = isVip || publicState.roundWinnerId === me.id;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-between gap-4 landscape:gap-2">
      {/* Top Status & Series Score */}
      <div
        className="shrink-0 rounded-3xl border-2 p-4 text-center transition-all landscape:px-3 landscape:py-2"
        style={{
          borderColor: privateState.isMyTurn ? myColor : '#1e293b',
          backgroundColor: privateState.isMyTurn
            ? `${myColor}1c`
            : 'rgba(15, 23, 42, 0.78)'
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs font-semibold text-slate-300">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: myColor }}
            />
            You: <strong className="font-mono text-white">{myWins}</strong>
          </span>
          <span className="shrink-0 rounded-full border border-slate-700 bg-slate-950/80 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-300">
            R{publicState.roundNumber} • First to {publicState.winsNeeded}
          </span>
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <span className="truncate">{opponent?.name ?? 'Opp'}</span>:{' '}
            <strong className="shrink-0 font-mono text-white">{oppWins}</strong>
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: opponentColor }}
            />
          </span>
        </div>

        <div className="mt-2.5 font-display text-xl font-extrabold text-white landscape:mt-1 landscape:text-lg">
          {publicState.phase === 'ROUND_END'
            ? publicState.isDraw
              ? 'Round Draw!'
              : publicState.roundWinnerId === me.id
              ? 'You Won the Round!'
              : `${roundWinner?.name ?? 'Opponent'} Won the Round`
            : privateState.isMyTurn
            ? 'Your Turn — Pick a Column'
            : `${currentPlayer?.name ?? 'Opponent'}'s Turn`}
        </div>
        <p className="mt-1 text-xs text-slate-300 landscape:mt-0.5">{publicState.lastEventText}</p>
      </div>

      {/* Center Action Zone */}
      {publicState.phase === 'PLAYING' ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-center gap-3 landscape:gap-2">
          <div className="text-center font-mono text-[11px] font-bold uppercase tracking-widest text-slate-400">
            {privateState.isMyTurn
              ? 'Tap column 1–7 to drop your disc'
              : 'Column fullness preview'}
          </div>

          <div className="grid min-w-0 grid-cols-7 gap-1.5">
            {Array.from({ length: CONNECT4_COLS }, (_, col) => {
              let filledCount = 0;
              for (let r = 0; r < CONNECT4_ROWS; r++) {
                if (publicState.board[r][col] !== null) filledCount++;
              }
              const isFull = filledCount >= CONNECT4_ROWS;
              const isPlayable = privateState.canDrop && !isFull;

              return (
                <button
                  key={col}
                  type="button"
                  disabled={!isPlayable}
                  onClick={() => {
                    if (!isPlayable) return;
                    triggerHaptic('tap');
                    dispatch({ type: 'DROP_DISC', col });
                  }}
                  aria-label={`Drop disc in column ${col + 1}${isFull ? ' (Full)' : ''}`}
                  className={`tactile-btn touch-manipulation flex min-h-[172px] min-w-0 flex-col items-center justify-between rounded-2xl border-2 px-1 py-2.5 transition-all landscape:min-h-[112px] landscape:py-1.5 ${
                    isPlayable
                      ? 'bg-slate-900 text-white shadow-card'
                      : 'cursor-not-allowed border-slate-800/80 bg-slate-950/75 text-slate-400 opacity-55'
                  }`}
                  style={{
                    borderColor: isPlayable ? myColor : undefined
                  }}
                >
                  {/* Column Number */}
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-mono text-base font-extrabold landscape:h-6 landscape:w-6 landscape:text-sm"
                    style={{
                      backgroundColor: isPlayable ? myColor : '#1e293b',
                      color: isPlayable ? '#020617' : '#94a3b8'
                    }}
                  >
                    {col + 1}
                  </span>

                  {/* 6-Slot Column Fullness Indicator */}
                  <div className="my-2 flex flex-col gap-1 landscape:my-1 landscape:gap-0.5">
                    {Array.from({ length: CONNECT4_ROWS }, (_, r) => {
                      const occupant = publicState.board[r][col];
                      const dotColor = occupant ? colorMap[occupant] : undefined;
                      return (
                        <span
                          key={r}
                          className="h-3 w-3 rounded-full border landscape:h-2.5 landscape:w-2.5"
                          style={{
                            borderColor: dotColor ?? '#334155',
                            backgroundColor: dotColor ?? '#020617'
                          }}
                        />
                      );
                    })}
                  </div>

                  {/* Fullness / Drop Indicator */}
                  <div className="flex h-5 shrink-0 items-center justify-center font-mono text-[10px] font-bold uppercase tracking-wider">
                    {isFull ? (
                      <span className="text-rose-400">FULL</span>
                    ) : isPlayable ? (
                      <ArrowDown className="h-4 w-4" style={{ color: myColor }} />
                    ) : (
                      <span>{filledCount}/6</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* ROUND_END View */
        <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-center gap-4 landscape:gap-2.5">
          <div className="rounded-3xl border border-amber-400/40 bg-slate-900/90 p-5 text-center shadow-card landscape:p-4">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300">
              {publicState.isDraw ? (
                <Equal className="h-8 w-8" />
              ) : (
                <Crown className="h-8 w-8" />
              )}
            </div>
            <h3 className="font-display text-2xl font-extrabold text-white">
              {publicState.isDraw
                ? 'Board Full — Draw!'
                : `${roundWinner?.name ?? 'Player'} Wins Round ${publicState.roundNumber}`}
            </h3>
            <p className="mt-1 text-sm text-slate-300">
              Series score: {myWins} – {oppWins} (First to {publicState.winsNeeded})
            </p>
          </div>

          {canStartNextRound ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('turn');
                dispatch({ type: 'NEXT_ROUND' });
              }}
              className="tactile-btn touch-manipulation flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 py-5 font-display text-xl font-extrabold text-slate-950 shadow-neon landscape:py-3.5 landscape:text-lg"
            >
              Next Round
              <ArrowRight className="h-6 w-6" />
            </button>
          ) : (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-center text-xs font-medium text-slate-400">
              Waiting for VIP or round winner to start Next Round...
            </div>
          )}
        </div>
      )}

      {/* Footer Disc Identity */}
      <div className="flex shrink-0 items-center justify-center gap-2 text-xs text-slate-400">
        <span
          className="inline-block h-3 w-3 rounded-full"
          style={{ backgroundColor: myColor }}
        />
        <span>
          Playing as <strong className="text-slate-200">{me.name}</strong>
        </span>
      </div>
    </div>
  );
};
