import React, { useEffect, useRef } from 'react';
import { Dices } from 'lucide-react';
import type {
  LudoAction,
  LudoPrivateView,
  LudoPublicView
} from '../../../shared/games/ludo/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { DiceWidget } from '../../components/kit/DiceWidget.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

export const LudoControllerView: React.FC<
  ControllerGameViewProps<LudoPublicView, LudoPrivateView, LudoAction>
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

  const myLudo = publicState.players.find((p) => p.playerId === me.id);
  const currentPlayer = players.find((p) => p.id === publicState.currentPlayerId);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-between gap-5 landscape:gap-2.5">
      {/* Top Status */}
      <div
        className="shrink-0 rounded-3xl border p-5 text-center landscape:px-4 landscape:py-2.5"
        style={{
          borderColor: privateState.isMyTurn ? me.color : '#1e293b',
          backgroundColor: privateState.isMyTurn ? `${me.color}18` : 'rgba(15, 23, 42, 0.7)'
        }}
      >
        <div className="text-xs font-semibold uppercase tracking-widest text-slate-400">
          {privateState.isMyTurn ? 'Your Turn' : `${currentPlayer?.name ?? 'Waiting'}'s Turn`}
        </div>
        <p className="mt-1.5 text-sm text-slate-200 landscape:mt-0.5 landscape:text-xs">{publicState.lastEventText}</p>
      </div>

      {/* Center Action Area */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-5 landscape:flex-row landscape:gap-4">
        <div className="shrink-0">
          <DiceWidget value={publicState.lastRoll} accentColor={me.color} />
        </div>

        {privateState.canRoll && (
          <button
            onClick={() => {
              triggerHaptic('tap');
              dispatch({ type: 'ROLL_DICE' });
            }}
            className="tactile-btn touch-manipulation flex w-full items-center justify-center gap-3 rounded-3xl py-6 font-display text-2xl font-extrabold text-slate-950 shadow-neon landscape:w-auto landscape:px-8 landscape:py-3.5 landscape:text-xl"
            style={{ backgroundColor: me.color }}
          >
            <Dices className="h-8 w-8 landscape:h-6 landscape:w-6" />
            Roll dice
          </button>
        )}

        {privateState.movableTokenIds.length > 0 && (
          <div className="w-full min-w-0 space-y-2.5">
            <div className="text-center text-xs font-semibold uppercase tracking-wider text-amber-300">
              Tap a token to move {privateState.lastRoll} spaces
            </div>
            <div className="grid grid-cols-2 gap-3 landscape:gap-2">
              {privateState.movableTokenIds.map((id) => {
                const tok = myLudo?.tokens.find((t) => t.id === id);
                const label =
                  tok?.progress === -1
                    ? 'Deploy from Yard'
                    : tok && tok.progress >= 51
                    ? `Home Stretch (${tok.progress - 50}/5)`
                    : `Track (${tok?.progress ?? 0}/56)`;
                return (
                  <button
                    key={id}
                    onClick={() => {
                      triggerHaptic('tap');
                      dispatch({ type: 'MOVE_TOKEN', tokenId: id });
                    }}
                    className="tactile-btn touch-manipulation flex min-w-0 flex-col items-center rounded-2xl border-2 bg-slate-900 p-4 text-center shadow-card landscape:p-3"
                    style={{ borderColor: me.color }}
                  >
                    <span
                      className="flex h-10 w-10 items-center justify-center rounded-full font-mono text-lg font-extrabold text-slate-950"
                      style={{ backgroundColor: me.color }}
                    >
                      {id + 1}
                    </span>
                    <span className="mt-2 font-display text-sm font-bold text-white">
                      Token #{id + 1}
                    </span>
                    <span className="text-xs text-slate-400">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {!privateState.isMyTurn && (
          <div className="shrink-0 rounded-2xl border border-slate-800 bg-slate-900/60 px-5 py-3 text-center text-sm text-slate-400 landscape:px-4 landscape:py-2 landscape:text-xs">
            Watch the TV board — your turn is coming up!
          </div>
        )}
      </div>

      {/* Bottom Token Strip */}
      {myLudo && (
        <div className="grid shrink-0 grid-cols-4 gap-2 rounded-2xl border border-slate-800 bg-slate-900/75 p-3 landscape:p-2">
          {myLudo.tokens.map((t) => (
            <div
              key={t.id}
              className="flex min-w-0 flex-col items-center rounded-xl bg-slate-950/80 py-2 text-center landscape:py-1"
            >
              <span className="font-mono text-xs font-bold text-slate-300">
                #{t.id + 1}
              </span>
              <span className="text-[11px] text-slate-400">
                {t.progress === -1
                  ? 'Yard'
                  : t.progress === 56
                  ? 'Home ★'
                  : `${Math.round((t.progress / 56) * 100)}%`}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
