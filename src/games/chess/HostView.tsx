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
        <div
          className={`relative aspect-square w-full max-w-[min(80vh,680px)] overflow-hidden rounded-[2rem] border-4 bg-slate-950 p-3 transition-all duration-300 ${
            state.inCheck
              ? 'border-rose-400/90 shadow-[0_0_44px_rgba(244,63,94,0.45),0_24px_60px_rgba(0,0,0,0.78)]'
              : state.turn === 'w'
              ? 'border-amber-300/85 shadow-[0_0_38px_rgba(251,191,36,0.34),0_24px_60px_rgba(0,0,0,0.78)]'
              : 'border-cyan-400/80 shadow-[0_0_38px_rgba(34,211,238,0.3),0_24px_60px_rgba(0,0,0,0.78)]'
          }`}
        >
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
                        ? 'animate-pulse bg-rose-600/85 ring-4 ring-inset ring-rose-200 shadow-[inset_0_0_24px_rgba(255,228,230,0.7)]'
                        : isTo
                        ? isLight
                          ? 'bg-amber-300/95 ring-4 ring-inset ring-amber-500 shadow-[inset_0_0_18px_rgba(251,191,36,0.65)]'
                          : 'bg-amber-500/90 ring-4 ring-inset ring-amber-200 shadow-[inset_0_0_18px_rgba(253,230,138,0.55)]'
                        : isFrom
                        ? isLight
                          ? 'bg-amber-200/80 ring-2 ring-inset ring-amber-500/70'
                          : 'bg-amber-700/75 ring-2 ring-inset ring-amber-300/60'
                        : isLight
                        ? 'bg-[#e8dcc4]'
                        : 'bg-[#5c4033]'
                    }`}
                  >
                    {isFrom && !piece && (
                      <span className="pointer-events-none h-3 w-3 rounded-full border-2 border-amber-950/60 bg-amber-300/85 shadow-[0_0_10px_rgba(251,191,36,0.8)]" />
                    )}
                    {isTo && (
                      <span className="pointer-events-none absolute inset-0.5 rounded-sm border-2 border-amber-200/90 shadow-[0_0_12px_rgba(251,191,36,0.65)]" />
                    )}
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
            { label: 'White', player: whitePlayer, captured: state.capturedByWhite, enemy: 'b' as const, active: state.turn === 'w', glow: 'border-amber-300 bg-slate-800/90 shadow-[0_0_24px_rgba(251,191,36,0.35)]', dot: 'bg-amber-300 shadow-[0_0_10px_#fcd34d]' },
            { label: 'Black', player: blackPlayer, captured: state.capturedByBlack, enemy: 'w' as const, active: state.turn === 'b', glow: 'border-cyan-400 bg-slate-800/90 shadow-[0_0_24px_rgba(34,211,238,0.35)]', dot: 'bg-cyan-300 shadow-[0_0_10px_#67e8f9]' }
          ].map((side) => (
            <div
              key={side.label}
              className={`rounded-2xl border-2 p-3.5 transition-all duration-300 ${
                side.active ? side.glow : 'border-slate-800 bg-slate-950/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {side.active && (
                    <span className={`h-2.5 w-2.5 shrink-0 animate-pulse rounded-full ${side.dot}`} />
                  )}
                  <span className="shrink-0 text-xl">{side.player?.avatar ?? '♟'}</span>
                  <span className="truncate font-display font-bold text-white">
                    {side.player?.name ?? side.label}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                    side.active
                      ? side.label === 'White'
                        ? 'bg-amber-300/20 text-amber-200'
                        : 'bg-cyan-400/20 text-cyan-200'
                      : 'text-slate-400'
                  }`}
                >
                  {side.active ? `${side.label} • Turn` : side.label}
                </span>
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
              {state.recentMoves.map((m, idx) => {
                const isLatest = idx === state.recentMoves.length - 1;
                return (
                  <span
                    key={idx}
                    className={`rounded border px-2 py-1 ${
                      isLatest
                        ? 'border-amber-300 bg-amber-400/25 font-bold text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.4)]'
                        : 'border-slate-800 bg-slate-900 text-amber-200/80'
                    }`}
                  >
                    {m}
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
