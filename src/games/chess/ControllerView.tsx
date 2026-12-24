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

  const latestMoveNotation =
    publicState.recentMoves.length > 0
      ? publicState.recentMoves[publicState.recentMoves.length - 1]
      : null;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col justify-between gap-3 overflow-hidden p-3 landscape:gap-1.5 landscape:p-1">
      <div
        className={`flex shrink-0 items-center justify-center gap-2 rounded-2xl border-2 px-4 py-2.5 text-center font-display text-base font-extrabold transition-all duration-300 landscape:px-3 landscape:py-1.5 landscape:text-sm ${
          privateState.isMyTurn
            ? publicState.inCheck
              ? 'animate-pulse border-rose-400 bg-rose-500/25 text-rose-100 shadow-[0_0_26px_rgba(244,63,94,0.55)]'
              : 'border-emerald-300 bg-emerald-500/20 text-emerald-100 shadow-[0_0_26px_rgba(52,211,153,0.48)]'
            : 'border-slate-800 bg-slate-900/70 text-slate-400'
        }`}
      >
        {privateState.isMyTurn && (
          <span
            className={`h-2.5 w-2.5 shrink-0 animate-pulse rounded-full ${
              publicState.inCheck
                ? 'bg-rose-300 shadow-[0_0_10px_#fda4af]'
                : 'bg-emerald-300 shadow-[0_0_10px_#6ee7b7]'
            }`}
          />
        )}
        <span>
          {privateState.isMyTurn
            ? publicState.inCheck
              ? `CHECK! YOUR MOVE (${privateState.myColor === 'w' ? 'White' : 'Black'})`
              : `YOUR TURN (${privateState.myColor === 'w' ? 'White' : 'Black'})`
            : `Waiting for opponent…`}
        </span>
      </div>

      <div
        className={`mx-auto aspect-square w-full min-h-0 min-w-0 max-w-[420px] overflow-hidden rounded-2xl border-[3px] bg-slate-950 transition-all duration-300 landscape:max-w-[min(420px,calc(100dvh_-_150px))] ${
          privateState.isMyTurn
            ? publicState.inCheck
              ? 'border-rose-400 shadow-[0_0_32px_rgba(244,63,94,0.55)]'
              : 'border-emerald-400 shadow-[0_0_28px_rgba(52,211,153,0.45)]'
            : 'border-amber-800/70 shadow-card'
        }`}
      >
        <div className="grid h-full w-full grid-cols-8 grid-rows-8">
          {rows.map((r) =>
            cols.map((c) => {
              const piece = publicState.board[r][c];
              const isLight = (r + c) % 2 === 0;
              const isSel = selected?.r === r && selected?.c === c;
              const isFrom =
                publicState.lastMove?.from.r === r && publicState.lastMove?.from.c === c;
              const isTo =
                publicState.lastMove?.to.r === r && publicState.lastMove?.to.c === c;
              const isKingCheck =
                publicState.inCheck && piece?.kind === 'k' && piece.color === publicState.turn;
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
                      ? 'bg-cyan-400/75 ring-2 ring-inset ring-cyan-100'
                      : isKingCheck
                      ? 'animate-pulse bg-rose-600/85 ring-2 ring-inset ring-rose-200'
                      : isTo
                      ? isLight
                        ? 'bg-amber-300/95 ring-2 ring-inset ring-amber-500 shadow-[inset_0_0_12px_rgba(251,191,36,0.7)]'
                        : 'bg-amber-500/90 ring-2 ring-inset ring-amber-200 shadow-[inset_0_0_12px_rgba(253,230,138,0.55)]'
                      : isFrom
                      ? isLight
                        ? 'bg-amber-200/80 ring-1 ring-inset ring-amber-500/70'
                        : 'bg-amber-700/75 ring-1 ring-inset ring-amber-300/60'
                      : isLight
                      ? 'bg-[#e8dcc4]'
                      : 'bg-[#5c4033]'
                  }`}
                >
                  {isFrom && !piece && (
                    <span className="pointer-events-none h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
                  )}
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

      <div className="flex shrink-0 items-center justify-center gap-2 overflow-hidden text-xs text-slate-300 landscape:text-[11px]">
        {latestMoveNotation && (
          <span className="shrink-0 rounded-md border border-amber-300/70 bg-amber-400/20 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-200 shadow-[0_0_10px_rgba(251,191,36,0.3)]">
            Last: {latestMoveNotation}
          </span>
        )}
        <span className="truncate text-slate-400">{publicState.lastEventText}</span>
      </div>
    </div>
  );
};
