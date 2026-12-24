import React, { useState } from 'react';
import { Flag, RotateCcw } from 'lucide-react';
import type {
  PegSolitaireAction,
  PegSolitairePrivateView,
  PegSolitairePublicView
} from '../../../shared/games/peg-solitaire/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

export const PegSolitaireControllerView: React.FC<
  ControllerGameViewProps<PegSolitairePublicView, PegSolitairePrivateView, PegSolitaireAction>
> = ({ publicState, privateState, me, players, winners, isVip, dispatch, onReturnToLobby }) => {
  const [selected, setSelected] = useState<{ r: number; c: number } | null>(null);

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

  const pb = privateState.myBoard;
  if (!pb) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-slate-400">
        Spectating Peg Solitaire…
      </div>
    );
  }

  const targets = selected
    ? privateState.legalMoves.filter((m) => m.fromR === selected.r && m.fromC === selected.c)
    : [];

  const movableSources = new Set(privateState.legalMoves.map((m) => `${m.fromR}-${m.fromC}`));

  const handleTap = (r: number, c: number) => {
    if (pb.finished) return;
    if (selected) {
      const mv = targets.find((m) => m.toR === r && m.toC === c);
      if (mv) {
        triggerHaptic('tap');
        dispatch({
          type: 'JUMP_PEG',
          fromR: mv.fromR,
          fromC: mv.fromC,
          toR: mv.toR,
          toC: mv.toC
        });
        setSelected(null);
        return;
      }
    }
    if (pb.board[r][c] === 1 && movableSources.has(`${r}-${c}`)) {
      triggerHaptic('tap');
      setSelected(selected?.r === r && selected?.c === c ? null : { r, c });
    } else {
      setSelected(null);
    }
  };

  const noMovesLeft = privateState.legalMoves.length === 0;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col justify-between gap-3 overflow-hidden p-3">
      <div className="flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-950/50 px-4 py-2.5 font-mono text-xs">
        <span className="shrink-0 font-bold text-white">
          {pb.pegsLeft} <span className="text-emerald-300/80">pegs left</span>
        </span>
        <span className="shrink-0 text-slate-300">{pb.movesMade} moves</span>
        <span className={`shrink-0 ${pb.finished ? 'font-bold text-emerald-300' : 'text-amber-300'}`}>
          {pb.finished ? 'LOCKED IN' : noMovesLeft ? 'NO MOVES' : 'PLAYING'}
        </span>
      </div>

      <div className="mx-auto aspect-square min-h-0 w-full max-w-[min(390px,calc(100dvh_-_170px))] shrink-0 overflow-hidden rounded-3xl border-2 border-emerald-800/70 bg-emerald-950/85 p-3 shadow-card">
        <div className="grid h-full w-full min-h-0 min-w-0 grid-cols-7 grid-rows-7 gap-1.5 overflow-hidden">
          {pb.board.map((row, r) =>
            row.map((cell, c) => {
              if (cell === -1) {
                return <div key={`${r}-${c}`} />;
              }
              const isSel = selected?.r === r && selected?.c === c;
              const isTarget = targets.some((m) => m.toR === r && m.toC === c);
              const canPick = !pb.finished && movableSources.has(`${r}-${c}`);
              const isCenter = r === 3 && c === 3;

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onClick={() => handleTap(r, c)}
                  disabled={pb.finished}
                  className={`relative flex min-h-0 min-w-0 touch-manipulation select-none items-center justify-center overflow-hidden rounded-full transition ${
                    isTarget
                      ? 'bg-emerald-400/35 ring-2 ring-emerald-300'
                      : isCenter
                      ? 'bg-amber-950/70 ring-1 ring-amber-400/50'
                      : 'bg-slate-950/85 ring-1 ring-emerald-800/50'
                  }`}
                >
                  {cell === 1 && (
                    <span
                      className={`h-[76%] w-[76%] rounded-full transition-transform ${
                        isSel ? 'scale-110 ring-2 ring-white' : canPick ? 'scale-100' : 'opacity-85'
                      }`}
                      style={{
                        background: `radial-gradient(circle at 32% 28%, #fef9c3 0%, ${me.color} 50%, #020617 100%)`
                      }}
                    />
                  )}
                  {isTarget && (
                    <span className="h-3 w-3 rounded-full bg-emerald-300 shadow-[0_0_8px_#6ee7b7]" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="grid shrink-0 grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('tap');
            setSelected(null);
            dispatch({ type: 'RESTART_BOARD' });
          }}
          disabled={pb.finished}
          className="tactile-btn inline-flex touch-manipulation items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 py-3 font-display text-sm font-bold text-slate-200 disabled:opacity-40"
        >
          <RotateCcw className="h-4 w-4" />
          Restart
        </button>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('alert');
            setSelected(null);
            dispatch({ type: 'FINISH_RUN' });
          }}
          disabled={pb.finished}
          className="tactile-btn inline-flex touch-manipulation items-center justify-center gap-2 rounded-2xl bg-emerald-400 py-3 font-display text-sm font-extrabold text-slate-950 disabled:opacity-40"
        >
          <Flag className="h-4 w-4" />
          Finish Run
        </button>
      </div>
    </div>
  );
};
