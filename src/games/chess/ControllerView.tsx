import React, { useState } from 'react';
import type {
  ChessAction,
  ChessPieceKind,
  ChessPrivateView,
  ChessPublicView,
  ChessSquareCoord
} from '../../../shared/games/chess/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';
import { Chess4PControllerView } from './FourPlayerViews.tsx';

const GLYPH: Record<'w' | 'b', Record<ChessPieceKind, string>> = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
};

export const ChessControllerView: React.FC<
  ControllerGameViewProps<ChessPublicView, ChessPrivateView, ChessAction>
> = ({ publicState, privateState, players, winners, isVip, dispatch, onReturnToLobby }) => {
  const [selected, setSelected] = useState<ChessSquareCoord | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: ChessSquareCoord; to: ChessSquareCoord } | null>(null);

  if (!publicState || !privateState) return null;

  if (publicState.variant === '4p') {
    return (
      <Chess4PControllerView
        publicState={publicState}
        privateState={privateState}
        players={players}
        winners={winners}
        isVip={isVip}
        dispatch={dispatch}
        onReturnToLobby={onReturnToLobby}
      />
    );
  }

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

  const validTargets = selected
    ? privateState.legalMoves.filter((m) => m.from.r === selected.r && m.from.c === selected.c)
    : [];

  const handleTap = (r: number, c: number) => {
    if (!privateState.isMyTurn) return;
    if (selected) {
      const mv = validTargets.find((m) => m.to.r === r && m.to.c === c);
      if (mv) {
        triggerHaptic('tap');
        if (mv.needsPromotion) {
          setPendingPromo({ from: mv.from, to: mv.to });
        } else {
          dispatch({ type: 'MOVE_PIECE', from: mv.from, to: mv.to });
        }
        setSelected(null);
        return;
      }
    }
    const piece = publicState.board[r][c];
    if (piece && piece.color === privateState.myColor) {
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
            ? publicState.inCheck
              ? 'border-rose-400 bg-rose-500/20 text-rose-100'
              : 'border-amber-400 bg-amber-500/15 text-amber-100'
            : 'border-slate-800 bg-slate-900/70 text-slate-400'
        }`}
      >
        {privateState.isMyTurn
          ? publicState.inCheck
            ? `CHECK! Your move (${privateState.myColor === 'w' ? 'White' : 'Black'})`
            : `Your turn (${privateState.myColor === 'w' ? 'White' : 'Black'})`
          : `Waiting for opponent…`}
      </div>

      <div className="mx-auto aspect-square w-full min-h-0 min-w-0 max-w-[420px] overflow-hidden rounded-2xl border-2 border-amber-800/70 bg-slate-950 shadow-card landscape:max-w-[min(420px,calc(100dvh_-_150px))]">
        <div className="grid h-full w-full grid-cols-8 grid-rows-8">
          {rows.map((r) =>
            cols.map((c) => {
              const piece = publicState.board[r][c];
              const isLight = (r + c) % 2 === 0;
              const isSel = selected?.r === r && selected?.c === c;
              const isTarget =
                privateState.highlightLegal &&
                validTargets.some((m) => m.to.r === r && m.to.c === c);

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onClick={() => handleTap(r, c)}
                  className={`relative flex touch-manipulation items-center justify-center ${
                    isSel
                      ? 'bg-cyan-400/70'
                      : isLight
                      ? 'bg-[#e8dcc4]'
                      : 'bg-[#5c4033]'
                  }`}
                >
                  {isTarget && (
                    <span
                      className={`pointer-events-none absolute rounded-full ${
                        piece
                          ? 'inset-0.5 border-4 border-emerald-400/90'
                          : 'h-3.5 w-3.5 bg-emerald-400/80'
                      }`}
                    />
                  )}
                  {piece && (
                    <span
                      className={`relative z-10 text-3xl leading-none ${
                        piece.color === 'w' ? 'text-amber-50' : 'text-slate-950'
                      }`}
                      style={{
                        WebkitTextStroke: piece.color === 'w' ? '0.8px #451a03' : '0.6px #cbd5e1'
                      }}
                    >
                      {GLYPH[piece.color][piece.kind]}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {pendingPromo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-5">
          <div className="w-full max-w-xs rounded-3xl border border-amber-400/50 bg-slate-900 p-5 text-center">
            <h3 className="font-display text-lg font-extrabold text-white">Promote Pawn</h3>
            <div className="mt-4 grid grid-cols-4 gap-2">
              {(['q', 'r', 'b', 'n'] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => {
                    dispatch({
                      type: 'MOVE_PIECE',
                      from: pendingPromo.from,
                      to: pendingPromo.to,
                      promotion: k
                    });
                    setPendingPromo(null);
                  }}
                  className="tactile-btn touch-manipulation rounded-2xl border border-slate-700 bg-slate-800 py-3 text-3xl text-amber-100 hover:border-amber-400"
                >
                  {GLYPH[privateState.myColor === 'b' ? 'b' : 'w'][k]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="shrink-0 truncate text-center text-xs text-slate-400 landscape:text-[11px]">{publicState.lastEventText}</div>
    </div>
  );
};
