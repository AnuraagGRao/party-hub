import React from 'react';
import { Crown } from 'lucide-react';
import type { CheckersPublicView } from '../../../shared/games/checkers/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

export const CheckersHostView: React.FC<HostGameViewProps<CheckersPublicView>> = ({
  state,
  players,
  winners,
  onExitToLobby
}) => {
  if (!state) return null;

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
  const redP = players.find((p) => p.id === state.playerIds[0]);
  const blackP = players.find((p) => p.id === state.playerIds[1]);

  return (
    <div className="grid h-full min-h-0 min-w-0 grid-cols-1 items-center gap-6 lg:grid-cols-12">
      <div className="flex min-h-0 min-w-0 items-center justify-center lg:col-span-8">
        <div className="relative aspect-square w-full max-w-[min(80vh,680px)] overflow-hidden rounded-[2rem] border-4 border-slate-700 bg-slate-950 p-3 shadow-[0_24px_60px_rgba(0,0,0,0.78)]">
          <img
            src="/boards/connect4-bg.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-50"
          />
          <div className="relative grid h-full w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-xl border-2 border-slate-800 shadow-inner">
            {state.board.map((row, r) =>
              row.map((piece, c) => {
                const isDark = (r + c) % 2 === 1;
                const isLast =
                  (state.lastMove?.from.r === r && state.lastMove?.from.c === c) ||
                  (state.lastMove?.to.r === r && state.lastMove?.to.c === c);

                return (
                  <div
                    key={`${r}-${c}`}
                    className={`flex items-center justify-center p-1.5 ${
                      isLast && isDark
                        ? 'bg-amber-700/65'
                        : isDark
                        ? 'bg-[#1f2937]'
                        : 'bg-[#d6cbb5]'
                    }`}
                  >
                    {piece && (
                      <div
                        className="relative flex h-full w-full items-center justify-center rounded-full border-2 shadow-[0_5px_10px_rgba(0,0,0,0.7),inset_0_-4px_6px_rgba(0,0,0,0.5)]"
                        style={{
                          background:
                            piece.color === 'r'
                              ? 'radial-gradient(circle at 32% 28%, #fda4af 0%, #e11d48 40%, #881337 100%)'
                              : 'radial-gradient(circle at 32% 28%, #64748b 0%, #1e293b 45%, #020617 100%)',
                          borderColor: piece.color === 'r' ? '#fecdd3' : '#94a3b8'
                        }}
                      >
                        <span className="absolute inset-[18%] rounded-full border border-white/20" />
                        {piece.king && (
                          <Crown className="relative z-10 h-5 w-5 text-amber-300 drop-shadow sm:h-6 sm:w-6" />
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <div className="flex min-h-0 min-w-0 flex-col gap-4 overflow-hidden lg:col-span-4">
        <TurnBanner player={currentPlayer} subtitle={state.lastEventText} />

        <div className="min-h-0 shrink-0 space-y-3 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/85 p-5 shadow-card">
          {[
            { label: 'Crimson', p: redP, caps: state.capturedByRed, active: state.turn === 'r', color: '#f43f5e' },
            { label: 'Obsidian', p: blackP, caps: state.capturedByBlack, active: state.turn === 'b', color: '#64748b' }
          ].map((s) => (
            <div
              key={s.label}
              className={`flex items-center justify-between rounded-2xl border p-4 ${
                s.active ? 'bg-slate-800/90' : 'border-slate-800 bg-slate-950/60'
              }`}
              style={{ borderColor: s.active ? s.color : undefined }}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="shrink-0 text-2xl">{s.p?.avatar ?? '●'}</span>
                <div className="min-w-0">
                  <div className="truncate font-display font-bold text-white">{s.p?.name ?? s.label}</div>
                  <div className="font-mono text-xs text-slate-400">{s.label}</div>
                </div>
              </div>
              <div className="shrink-0 pl-3 text-right">
                <div className="font-display text-2xl font-black text-white">{s.caps}/12</div>
                <div className="font-mono text-[10px] uppercase text-slate-400">Captured</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
