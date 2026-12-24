import React, { useState } from 'react';
import { ShieldAlert, Skull, ZoomIn, ZoomOut } from 'lucide-react';
import {
  CHESS4_META,
  CHESS4_ORDER,
  CHESS4_SIZE,
  isValid4PSquare
} from '../../../shared/games/chess/fourPlayer.ts';
import type {
  Chess4Color,
  Chess4Piece,
  Chess4PPublicView,
  ChessAction,
  ChessPieceKind,
  ChessPrivateView,
  ChessSquareCoord
} from '../../../shared/games/chess/types.ts';
import type { Player } from '../../../shared/protocol.ts';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

const GLYPH: Record<ChessPieceKind, string> = {
  k: '♚',
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟'
};

const COLOR_STYLE: Record<Chess4Color, { fill: string; stroke: string; badgeBg: string; border: string; glow: string; dot: string }> = {
  r: { fill: '#ef4444', stroke: '#450a0a', badgeBg: 'bg-red-500/20 text-red-100', border: 'border-red-400', glow: 'shadow-[0_0_28px_rgba(239,68,68,0.5)]', dot: 'bg-red-400 shadow-[0_0_10px_#f87171]' },
  b: { fill: '#3b82f6', stroke: '#172554', badgeBg: 'bg-blue-500/20 text-blue-100', border: 'border-blue-400', glow: 'shadow-[0_0_28px_rgba(59,130,246,0.5)]', dot: 'bg-blue-400 shadow-[0_0_10px_#60a5fa]' },
  y: { fill: '#facc15', stroke: '#422006', badgeBg: 'bg-yellow-500/20 text-yellow-100', border: 'border-yellow-300', glow: 'shadow-[0_0_28px_rgba(250,204,21,0.5)]', dot: 'bg-yellow-300 shadow-[0_0_10px_#fde047]' },
  g: { fill: '#22c55e', stroke: '#052e16', badgeBg: 'bg-emerald-500/20 text-emerald-100', border: 'border-emerald-400', glow: 'shadow-[0_0_28px_rgba(34,197,94,0.5)]', dot: 'bg-emerald-400 shadow-[0_0_10px_#4ade80]' }
};

function render4PPiece(piece: Chess4Piece, sizeClass: string) {
  if (piece.dead) {
    return (
      <span
        className={`select-none leading-none text-slate-400/75 opacity-65 ${sizeClass}`}
        style={{ WebkitTextStroke: '0.6px #0f172a' }}
        title="Eliminated (frozen)"
      >
        {GLYPH[piece.kind]}
      </span>
    );
  }
  const st = COLOR_STYLE[piece.color];
  return (
    <span
      className={`select-none leading-none drop-shadow-[0_2px_2px_rgba(0,0,0,0.85)] ${sizeClass}`}
      style={{ color: st.fill, WebkitTextStroke: `0.9px ${st.stroke}` }}
    >
      {GLYPH[piece.kind]}
    </span>
  );
}

/**
 * Rotate 14x14 visual coordinates (vr, vc) back to board coordinates (r, c)
 * so the given player's home side always renders at the bottom with Q left of K.
 */
function unrotateCoord(vr: number, vc: number, perspective: Chess4Color): ChessSquareCoord {
  switch (perspective) {
    case 'r':
      return { r: vr, c: vc };
    case 'b':
      return { r: vc, c: 13 - vr };
    case 'y':
      return { r: 13 - vr, c: 13 - vc };
    case 'g':
      return { r: 13 - vc, c: vr };
  }
}

export const Chess4PHostView: React.FC<{
  state: Chess4PPublicView;
  players: Player[];
  winners: string[] | null;
  onExitToLobby: () => void;
}> = ({ state, players, winners, onExitToLobby }) => {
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

  const cornerMeta: { color: Chess4Color; gridArea: string }[] = [
    { color: 'b', gridArea: '1 / 1 / 4 / 4' }, // top-left corner label? Keep clean quadrants matching seat sides!
    { color: 'y', gridArea: '1 / 12 / 4 / 15' },
    { color: 'r', gridArea: '12 / 12 / 15 / 15' },
    { color: 'g', gridArea: '12 / 1 / 15 / 4' }
  ];

  // Better visual match: put each player's badge inside the corner nearest their seat
  const cornerByColor: Record<Chess4Color, string> = {
    y: '1 / 1 / 4 / 4',     // Yellow North (top-left)
    g: '1 / 12 / 4 / 15',   // Green East (top-right)
    b: '12 / 1 / 15 / 4',   // Blue West (bottom-left)
    r: '12 / 12 / 15 / 15'  // Red South (bottom-right)
  };
  void cornerMeta;

  return (
    <div className="grid h-full min-h-0 min-w-0 grid-cols-1 items-center gap-5 lg:grid-cols-12">
      {/* 14x14 Cross Chessboard */}
      <div className="flex min-h-0 min-w-0 items-center justify-center lg:col-span-8">
        <div
          className={`relative aspect-square w-full max-w-[min(84vh,720px)] overflow-hidden rounded-[2rem] border-4 bg-slate-950 p-3 transition-all duration-300 ${
            state.inCheck
              ? 'border-rose-400 shadow-[0_0_44px_rgba(244,63,94,0.5),0_24px_60px_rgba(0,0,0,0.82)]'
              : `${COLOR_STYLE[state.turn].border} ${COLOR_STYLE[state.turn].glow}`
          }`}
        >
          <img
            src="/boards/codenames-bg.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-50"
          />
          <div className="relative grid h-full w-full grid-cols-14 grid-rows-14 overflow-hidden rounded-xl"
               style={{
                 gridTemplateColumns: `repeat(${CHESS4_SIZE}, minmax(0, 1fr))`,
                 gridTemplateRows: `repeat(${CHESS4_SIZE}, minmax(0, 1fr))`
               }}>
            {/* Playable squares */}
            {state.board.map((row, r) =>
              row.map((piece, c) => {
                if (!isValid4PSquare(r, c)) return null;
                const isLight = (r + c) % 2 === 0;
                const isFrom = state.lastMove?.from.r === r && state.lastMove?.from.c === c;
                const isTo = state.lastMove?.to.r === r && state.lastMove?.to.c === c;
                const isCheckKing =
                  state.inCheck && piece && !piece.dead && piece.kind === 'k' && piece.color === state.turn;

                return (
                  <div
                    key={`${r}-${c}`}
                    style={{ gridRowStart: r + 1, gridColumnStart: c + 1 }}
                    className={`relative flex items-center justify-center ${
                      isCheckKing
                        ? 'animate-pulse bg-rose-600/85 ring-2 ring-inset ring-rose-200 shadow-[inset_0_0_16px_rgba(255,228,230,0.75)]'
                        : isTo
                        ? isLight
                          ? 'bg-amber-300/95 ring-2 ring-inset ring-amber-500 shadow-[inset_0_0_12px_rgba(251,191,36,0.7)]'
                          : 'bg-amber-500/90 ring-2 ring-inset ring-amber-200 shadow-[inset_0_0_12px_rgba(253,230,138,0.6)]'
                        : isFrom
                        ? isLight
                          ? 'bg-amber-200/80 ring-1 ring-inset ring-amber-500/70'
                          : 'bg-amber-700/75 ring-1 ring-inset ring-amber-300/60'
                        : isLight
                        ? 'bg-[#e6dac3]'
                        : 'bg-[#5c4334]'
                    }`}
                  >
                    {isFrom && !piece && (
                      <span className="pointer-events-none h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
                    )}
                    {piece && render4PPiece(piece, 'text-[clamp(1.05rem,2.4vw,1.95rem)]')}
                  </div>
                );
              })
            )}

            {/* 4 Corner Seat Plates */}
            {CHESS4_ORDER.map((col) => {
              const meta = CHESS4_META[col];
              const p = players.find((pl) => pl.id === state.playerIds[meta.seat]);
              const isTurn = state.turn === col && !state.eliminated[col];
              const isOut = state.eliminated[col];
              const st = COLOR_STYLE[col];
              return (
                <div
                  key={col}
                  style={{ gridArea: cornerByColor[col] }}
                  className={`m-1.5 flex min-h-0 min-w-0 flex-col items-center justify-center overflow-hidden rounded-2xl border-2 p-1.5 text-center backdrop-blur-sm transition-all ${
                    isOut
                      ? 'border-slate-700 bg-slate-900/80 opacity-50'
                      : isTurn
                      ? `${st.border} bg-slate-900/95 ${st.glow}`
                      : 'border-slate-700/70 bg-slate-950/75'
                  }`}
                >
                  <div className="flex items-center gap-1">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${isTurn ? 'animate-pulse' : ''}`}
                      style={{ backgroundColor: st.fill, boxShadow: isTurn ? `0 0 10px ${st.fill}` : undefined }}
                    />
                    <span className="text-base leading-none">{isOut ? '💀' : p?.avatar ?? '♟'}</span>
                  </div>
                  <div className="mt-1 w-full truncate font-display text-[11px] font-bold text-white">
                    {p?.name ?? meta.name}
                  </div>
                  <div className="font-mono text-[10px] font-bold text-amber-200">
                    {isOut ? 'OUT' : `${state.scores[col]} pts`}
                  </div>
                  <div className="font-mono text-[8px] uppercase text-slate-400">
                    {meta.side} • {meta.name}
                    {state.mode === 'teams' ? ` • T${meta.team + 1}` : ''}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right Sidebar HUD */}
      <div className="flex min-h-0 min-w-0 flex-col gap-4 overflow-hidden lg:col-span-4">
        <TurnBanner
          player={currentPlayer}
          subtitle={`${CHESS4_META[state.turn].name} (${CHESS4_META[state.turn].side}) to move`}
        />

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-1 font-mono text-xs font-bold uppercase text-amber-200">
            14×14 Four-Player
          </span>
          <span className="rounded-full border border-cyan-400/50 bg-cyan-500/15 px-3 py-1 font-mono text-xs font-bold uppercase text-cyan-200">
            {state.mode === 'teams' ? '2v2 Teams (R+Y vs B+G)' : 'Free-For-All'}
          </span>
        </div>

        {state.inCheck && (
          <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-rose-400/60 bg-rose-500/20 px-4 py-3 font-display text-lg font-extrabold text-rose-200">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            {CHESS4_META[state.turn].name.toUpperCase()} IN CHECK!
          </div>
        )}

        <div className="min-h-0 shrink-0 space-y-2.5 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/85 p-4 shadow-card">
          {CHESS4_ORDER.map((col) => {
            const meta = CHESS4_META[col];
            const p = players.find((pl) => pl.id === state.playerIds[meta.seat]);
            const isOut = state.eliminated[col];
            const isTurn = state.turn === col && !isOut;
            const st = COLOR_STYLE[col];
            return (
              <div
                key={col}
                className={`flex items-center justify-between rounded-2xl border-2 px-3.5 py-2.5 transition-all duration-300 ${
                  isOut
                    ? 'border-slate-800/60 bg-slate-950/40 opacity-50'
                    : isTurn
                    ? `${st.border} bg-slate-800/95 ${st.glow}`
                    : 'border-slate-800 bg-slate-950/65'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`h-3 w-3 shrink-0 rounded-full ${isTurn ? 'animate-pulse' : ''}`}
                    style={{ backgroundColor: st.fill, boxShadow: isTurn ? `0 0 10px ${st.fill}` : undefined }}
                  />
                  <span className="text-lg">{isOut ? '💀' : p?.avatar ?? '♟'}</span>
                  <div className="min-w-0">
                    <div className="truncate font-display text-sm font-bold text-white">
                      {p?.name ?? meta.name}
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {meta.name} ({meta.side})
                      {state.mode === 'teams' ? ` • Team ${meta.team + 1}` : ''}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right font-mono text-xs">
                  {isOut ? (
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <Skull className="h-3 w-3" /> OUT
                    </span>
                  ) : (
                    <span className="font-bold text-amber-200">{state.scores[col]} pts</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="min-h-0 shrink-0 space-y-2 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/75 px-4 py-3 text-xs text-slate-300">
          <div>{state.lastEventText}</div>
          {state.recentMoves.length > 0 && (
            <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
              {state.recentMoves.slice(-6).map((m, idx, arr) => {
                const isLatest = idx === arr.length - 1;
                return (
                  <span
                    key={idx}
                    className={`rounded border px-2 py-0.5 ${
                      isLatest
                        ? 'border-amber-300 bg-amber-400/25 font-bold text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.4)]'
                        : 'border-slate-800 bg-slate-900 text-slate-300'
                    }`}
                  >
                    {m}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const Chess4PControllerView: React.FC<{
  publicState: Chess4PPublicView;
  privateState: ChessPrivateView;
  players: Player[];
  winners: string[] | null;
  isVip: boolean;
  dispatch: (action: ChessAction) => void;
  onReturnToLobby: () => void;
}> = ({ publicState, privateState, players, winners, isVip, dispatch, onReturnToLobby }) => {
  const [selected, setSelected] = useState<ChessSquareCoord | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: ChessSquareCoord; to: ChessSquareCoord } | null>(null);
  const [zoomed, setZoomed] = useState(false);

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

  const myColor = (privateState.myColor as Chess4Color) ?? 'r';
  const myMeta = CHESS4_META[myColor];
  const allyColor =
    publicState.mode === 'teams'
      ? CHESS4_ORDER.find((c) => c !== myColor && CHESS4_META[c].team === myMeta.team) ?? null
      : null;
  const allyPlayer = allyColor
    ? players.find((p) => p.id === publicState.playerIds[CHESS4_META[allyColor].seat])
    : null;

  const validTargets = selected
    ? privateState.legalMoves.filter((m) => m.from.r === selected.r && m.from.c === selected.c)
    : [];

  const handleTap = (r: number, c: number) => {
    if (!privateState.isMyTurn || privateState.eliminated) return;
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
    if (piece && !piece.dead && piece.color === myColor) {
      triggerHaptic('tap');
      setSelected({ r, c });
    } else {
      setSelected(null);
    }
  };

  const st = COLOR_STYLE[myColor];
  const latest4PMove =
    publicState.recentMoves.length > 0
      ? publicState.recentMoves[publicState.recentMoves.length - 1]
      : null;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col justify-between gap-2.5 overflow-hidden p-2.5 landscape:gap-1 landscape:p-1.5">
      {/* Compact turn + zoom bar */}
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div
          className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border-2 px-3 py-2 text-center font-display text-xs font-extrabold transition-all duration-300 landscape:px-2 landscape:py-1.5 ${
            privateState.eliminated
              ? 'border-slate-700 bg-slate-900/70 text-slate-400'
              : privateState.isMyTurn
              ? publicState.inCheck
                ? 'animate-pulse border-rose-400 bg-rose-500/25 text-rose-100 shadow-[0_0_24px_rgba(244,63,94,0.55)]'
                : `${st.border} ${st.badgeBg} ${st.glow}`
              : 'border-slate-800 bg-slate-900/70 text-slate-400'
          }`}
        >
          {privateState.isMyTurn && !privateState.eliminated && (
            <span
              className={`h-2 w-2 shrink-0 animate-pulse rounded-full ${
                publicState.inCheck ? 'bg-rose-300 shadow-[0_0_8px_#fda4af]' : st.dot
              }`}
            />
          )}
          <span className="truncate">
            {privateState.eliminated
              ? 'Eliminated — spectating'
              : privateState.isMyTurn
              ? publicState.inCheck
                ? `CHECK! YOUR TURN (${myMeta.name})`
                : `YOUR TURN (${myMeta.name} • Bottom)`
              : `${CHESS4_META[publicState.turn].name}'s turn…`}
            {allyPlayer && (
              <span className="ml-1.5 text-[10px] opacity-80">• Ally: {allyPlayer.name}</span>
            )}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setZoomed((z) => !z)}
          className="tactile-btn touch-manipulation inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 font-mono text-[11px] font-bold text-slate-200 landscape:py-1.5"
        >
          {zoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
          {zoomed ? 'Fit' : 'Zoom'}
        </button>
      </div>

      {/* Rotated 14x14 Cross Board with optional touch-pan zoom */}
      <div
        className={`mx-auto min-h-0 min-w-0 w-full flex-1 overflow-auto rounded-2xl border-[3px] bg-slate-950 p-1 touch-pan-x touch-pan-y transition-all duration-300 ${
          privateState.isMyTurn && !privateState.eliminated
            ? publicState.inCheck
              ? 'border-rose-400 shadow-[0_0_28px_rgba(244,63,94,0.55)]'
              : `${st.border} ${st.glow}`
            : 'border-amber-800/70'
        }`}
      >
        <div
          className={`mx-auto grid aspect-square ${zoomed ? 'w-[620px]' : 'w-full max-w-[420px] landscape:max-w-[min(420px,calc(100dvh_-_130px))]'}`}
          style={{
            gridTemplateColumns: `repeat(${CHESS4_SIZE}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${CHESS4_SIZE}, minmax(0, 1fr))`
          }}
        >
          {Array.from({ length: CHESS4_SIZE }).map((_, vr) =>
            Array.from({ length: CHESS4_SIZE }).map((__, vc) => {
              const { r, c } = unrotateCoord(vr, vc, myColor);
              if (!isValid4PSquare(r, c)) {
                return <div key={`${vr}-${vc}`} className="bg-transparent" />;
              }
              const piece = publicState.board[r][c];
              const isLight = (r + c) % 2 === 0;
              const isSel = selected?.r === r && selected?.c === c;
              const isTarget =
                privateState.highlightLegal &&
                validTargets.some((m) => m.to.r === r && m.to.c === c);
              const isFrom =
                publicState.lastMove?.from.r === r && publicState.lastMove?.from.c === c;
              const isTo =
                publicState.lastMove?.to.r === r && publicState.lastMove?.to.c === c;
              const isKingCheck =
                publicState.inCheck && piece && !piece.dead && piece.kind === 'k' && piece.color === publicState.turn;

              return (
                <button
                  key={`${vr}-${vc}`}
                  type="button"
                  onClick={() => handleTap(r, c)}
                  className={`relative flex items-center justify-center touch-manipulation ${
                    isSel
                      ? 'bg-cyan-400/75 ring-2 ring-inset ring-cyan-100'
                      : isKingCheck
                      ? 'animate-pulse bg-rose-600/85 ring-2 ring-inset ring-rose-200'
                      : isTo
                      ? isLight
                        ? 'bg-amber-300/95 ring-2 ring-inset ring-amber-500 shadow-[inset_0_0_10px_rgba(251,191,36,0.75)]'
                        : 'bg-amber-500/90 ring-2 ring-inset ring-amber-200 shadow-[inset_0_0_10px_rgba(253,230,138,0.6)]'
                      : isFrom
                      ? isLight
                        ? 'bg-amber-200/80 ring-1 ring-inset ring-amber-500/70'
                        : 'bg-amber-700/75 ring-1 ring-inset ring-amber-300/60'
                      : isLight
                      ? 'bg-[#e6dac3]'
                      : 'bg-[#5c4334]'
                  }`}
                >
                  {isFrom && !piece && (
                    <span className="pointer-events-none h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
                  )}
                  {isTarget && (
                    <span
                      className={`pointer-events-none absolute rounded-full ${
                        piece
                          ? 'inset-[1px] border-2 border-emerald-400'
                          : 'h-2.5 w-2.5 bg-emerald-400/90'
                      }`}
                    />
                  )}
                  {piece &&
                    render4PPiece(
                      piece,
                      zoomed
                        ? 'text-[26px]'
                        : 'text-[clamp(0.85rem,4.4vw,1.35rem)] landscape:text-[clamp(0.7rem,3.4vh,1.35rem)]'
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
                  type="button"
                  onClick={() => {
                    dispatch({
                      type: 'MOVE_PIECE',
                      from: pendingPromo.from,
                      to: pendingPromo.to,
                      promotion: k
                    });
                    setPendingPromo(null);
                  }}
                  className="tactile-btn touch-manipulation rounded-2xl border border-slate-700 bg-slate-800 py-3 text-3xl hover:border-amber-400"
                  style={{ color: st.fill }}
                >
                  {GLYPH[k]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="flex shrink-0 items-center justify-center gap-2 overflow-hidden font-mono text-[11px] text-slate-400 landscape:text-[10px]">
        {latest4PMove && (
          <span className="shrink-0 rounded-md border border-amber-300/70 bg-amber-400/20 px-2 py-0.5 font-bold text-amber-200 shadow-[0_0_10px_rgba(251,191,36,0.3)]">
            Last: {latest4PMove}
          </span>
        )}
        <span className="truncate">{publicState.scores[myColor]} pts • {publicState.lastEventText}</span>
      </div>
    </div>
  );
};
