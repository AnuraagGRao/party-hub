import React from 'react';
import { ShieldAlert } from 'lucide-react';
import type {
  ChessPiece,
  ChessPieceKind,
  ChessPublicView
} from '../../../shared/games/chess/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { Chess4PHostView } from './FourPlayerViews.tsx';

const PIECE_GLYPH: Record<'w' | 'b', Record<ChessPieceKind, string>> = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
};

function renderPiece(piece: ChessPiece) {
  const isWhite = piece.color === 'w';
  return (
    <span
      className={`select-none text-[clamp(1.7rem,4.6vw,3.4rem)] leading-none ${
        isWhite
          ? 'text-amber-50 drop-shadow-[0_3px_4px_rgba(0,0,0,0.85)]'
          : 'text-slate-950 drop-shadow-[0_1px_1px_rgba(255,255,255,0.5)]'
      }`}
      style={{
        WebkitTextStroke: isWhite ? '1px #451a03' : '1px #cbd5e1'
      }}
    >
      {PIECE_GLYPH[piece.color][piece.kind]}
    </span>
  );
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

export const ChessHostView: React.FC<HostGameViewProps<ChessPublicView>> = ({
  state,
  players,
  winners,
  onExitToLobby
}) => {
  if (!state) return null;

  if (state.variant === '4p') {
    return (
      <Chess4PHostView
        state={state}
        players={players}
        winners={winners}
        onExitToLobby={onExitToLobby}
      />
    );
  }

  if (state.phase === 'FINISHED' && winners && winners.length > 0) {
    return (
      <div className="flex h-full min-h-0 min-w-0 items-center justify-center overflow-hidden py-8">
        <ResultPodium
          winners={winners}
          players={players}
          summary={state.lastEventText}
          onReturnToLobby={onExitToLobby}
          isHost
        />
      </div>
    );
  }

  const currentPlayer = players.find((p) => p.id === state.currentPlayerId);
  const whitePlayer = players.find((p) => p.id === state.playerIds[0]);
  const blackPlayer = players.find((p) => p.id === state.playerIds[1]);

  return (
    <div className="grid h-full min-h-0 min-w-0 grid-cols-1 items-center gap-6 lg:grid-cols-12">
      {/* 8x8 Walnut & Ivory Chessboard */}
      <div className="flex min-h-0 min-w-0 items-center justify-center lg:col-span-8">
        <div className="relative aspect-square w-full max-w-[min(80vh,680px)] overflow-hidden rounded-[2rem] border-4 border-amber-800/70 bg-slate-950 p-3 shadow-[0_24px_60px_rgba(0,0,0,0.78)]">
          <img
            src="/boards/codenames-bg.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55"
          />
          <div className="relative grid h-full w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-xl border-2 border-amber-950/90 shadow-inner">
            {state.board.map((row, r) =>
              row.map((piece, c) => {
                const isLight = (r + c) % 2 === 0;
                const isFrom =
                  state.lastMove?.from.r === r && state.lastMove?.from.c === c;
                const isTo =
                  state.lastMove?.to.r === r && state.lastMove?.to.c === c;
                const isKingCheck =
                  state.inCheck && piece?.kind === 'k' && piece.color === state.turn;

                return (
                  <div
                    key={`${r}-${c}`}
                    className={`relative flex items-center justify-center ${
                      isKingCheck
                        ? 'bg-rose-600/80 ring-2 ring-inset ring-rose-200'
                        : isTo || isFrom
                        ? isLight
                          ? 'bg-amber-300/85'
                          : 'bg-amber-600/80'
                        : isLight
                        ? 'bg-[#e8dcc4]'
                        : 'bg-[#5c4033]'
                    }`}
                  >
                    {c === 0 && (
                      <span
                        className={`absolute left-1 top-0.5 font-mono text-[10px] font-bold ${
                          isLight ? 'text-[#5c4033]/70' : 'text-[#e8dcc4]/65'
                        }`}
                      >
                        {8 - r}
                      </span>
                    )}
                    {r === 7 && (
                      <span
                        className={`absolute bottom-0.5 right-1 font-mono text-[10px] font-bold ${
                          isLight ? 'text-[#5c4033]/70' : 'text-[#e8dcc4]/65'
                        }`}
                      >
                        {FILES[c]}
                      </span>
                    )}
                    {piece && renderPiece(piece)}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Right Side HUD */}
      <div className="flex min-h-0 min-w-0 flex-col gap-4 overflow-hidden lg:col-span-4">
        <TurnBanner
          player={currentPlayer}
          subtitle={`${state.turn === 'w' ? 'White' : 'Black'} to move • ${state.lastEventText}`}
        />

        {state.inCheck && (
          <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-rose-400/60 bg-rose-500/20 px-4 py-3 font-display text-lg font-extrabold text-rose-200">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            CHECK!
          </div>
        )}

        <div className="min-h-0 shrink-0 space-y-3 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/85 p-5 shadow-card">
          {[
            { label: 'White', player: whitePlayer, captured: state.capturedByWhite, enemy: 'b' as const, active: state.turn === 'w' },
            { label: 'Black', player: blackPlayer, captured: state.capturedByBlack, enemy: 'w' as const, active: state.turn === 'b' }
          ].map((side) => (
            <div
              key={side.label}
              className={`rounded-2xl border p-3.5 ${
                side.active ? 'border-amber-400/70 bg-slate-800/85' : 'border-slate-800 bg-slate-950/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 text-xl">{side.player?.avatar ?? '♟'}</span>
                  <span className="truncate font-display font-bold text-white">
                    {side.player?.name ?? side.label}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-xs uppercase text-slate-400">{side.label}</span>
              </div>
              <div className="mt-2 min-h-[24px] min-w-0 text-lg tracking-tight text-slate-300">
                {side.captured.length > 0
                  ? side.captured.map((k, i) => (
                      <span key={i}>{PIECE_GLYPH[side.enemy][k]}</span>
                    ))
                  : <span className="text-xs text-slate-400">No captures yet</span>}
              </div>
            </div>
          ))}
        </div>

        {state.recentMoves.length > 0 && (
          <div className="min-h-0 shrink-0 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/75 p-4">
            <div className="mb-2 font-mono text-[11px] font-bold uppercase tracking-widest text-slate-400">
              Recent Moves
            </div>
            <div className="flex flex-wrap gap-1.5 font-mono text-xs text-amber-200">
              {state.recentMoves.map((m, idx) => (
                <span key={idx} className="rounded bg-slate-900 px-2 py-1 border border-slate-800">
                  {m}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
