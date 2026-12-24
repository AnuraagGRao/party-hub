import React, { useState } from 'react';
import { Crown } from 'lucide-react';
import type {
  CheckersAction,
  CheckersCoord,
  CheckersPrivateView,
  CheckersPublicView
} from '../../../shared/games/checkers/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

export const CheckersControllerView: React.FC<
  ControllerGameViewProps<CheckersPublicView, CheckersPrivateView, CheckersAction>
> = ({ publicState, privateState, players, winners, isVip, dispatch, onReturnToLobby }) => {
  const [selected, setSelected] = useState<CheckersCoord | null>(null);

  if (!publicState || !privateState) return null;

  if (publicState.phase === 'FINISHED' && winners && winners.length > 0) {
    return (
      <div className="flex h-full min-h-0 min-w-0 items-center justify-center overflow-hidden p-4">
        <ResultPodium
          winners={winners}
          players={players}
          summary={publicState.lastEventText}
          onReturnToLobby={isVip ? onReturnToLobby : undefined}
        />
      </div>
    );
  }

  const flipped = privateState.myColor === 'b';
  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const activeFrom = publicState.mustContinueFrom ?? selected;

  const targets = activeFrom
    ? privateState.legalMoves.filter(
        (m) => m.from.r === activeFrom.r && m.from.c === activeFrom.c
      )
    : [];

  const handleTap = (r: number, c: number) => {
    if (!privateState.isMyTurn) return;
    if (activeFrom) {
      const mv = targets.find((m) => m.to.r === r && m.to.c === c);
      if (mv) {
        triggerHaptic('tap');
        dispatch({ type: 'MOVE_PIECE', from: mv.from, to: mv.to });
        setSelected(null);
        return;
      }
    }
    if (publicState.mustContinueFrom) return;
    const p = publicState.board[r][c];
    if (p && p.color === privateState.myColor && privateState.legalMoves.some((m) => m.from.r === r && m.from.c === c)) {
      triggerHaptic('tap');
      setSelected({ r, c });
    } else {
      setSelected(null);
    }
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col justify-between gap-3 overflow-hidden p-3 landscape:gap-1.5 landscape:p-1">
      <div
        className={`shrink-0 rounded-2xl border px-4 py-2.5 text-center font-display text-base font-bold landscape:px-3 landscape:py-1.5 landscape:text-sm ${
          privateState.isMyTurn
            ? 'border-rose-400 bg-rose-500/15 text-rose-100'
            : 'border-slate-800 bg-slate-900/70 text-slate-400'
        }`}
      >
        {privateState.isMyTurn
          ? publicState.mustContinueFrom
            ? 'Double jump! Keep capturing'
            : `Your turn (${privateState.myColor === 'r' ? 'Red' : 'Obsidian'})`
          : 'Waiting for opponent…'}
      </div>

      <div className="mx-auto aspect-square w-full min-h-0 min-w-0 max-w-[420px] overflow-hidden rounded-2xl border-2 border-slate-700 bg-slate-950 shadow-card landscape:max-w-[min(420px,calc(100dvh_-_150px))]">
        <div className="grid h-full w-full grid-cols-8 grid-rows-8">
          {rows.map((r) =>
            cols.map((c) => {
              const p = publicState.board[r][c];
              const isDark = (r + c) % 2 === 1;
              const isSel = activeFrom?.r === r && activeFrom?.c === c;
              const isTarget = targets.some((m) => m.to.r === r && m.to.c === c);

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onClick={() => handleTap(r, c)}
                  className={`relative flex touch-manipulation items-center justify-center p-1 ${
                    isSel ? 'bg-cyan-500/45' : isDark ? 'bg-[#1f2937]' : 'bg-[#d6cbb5]'
                  }`}
                >
                  {isTarget && (
                    <span className="h-4 w-4 rounded-full bg-emerald-400/90 ring-2 ring-white/80" />
                  )}
                  {p && (
                    <div
                      className="flex h-full w-full items-center justify-center rounded-full border-2 shadow"
                      style={{
                        background:
                          p.color === 'r'
                            ? 'radial-gradient(circle at 32% 28%, #fda4af 0%, #e11d48 45%, #881337 100%)'
                            : 'radial-gradient(circle at 32% 28%, #64748b 0%, #1e293b 50%, #020617 100%)',
                        borderColor: p.color === 'r' ? '#fecdd3' : '#94a3b8'
                      }}
                    >
                      {p.king && <Crown className="h-4 w-4 text-amber-300" />}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="shrink-0 truncate text-center text-xs text-slate-400 landscape:text-[11px]">{publicState.lastEventText}</div>
    </div>
  );
};
