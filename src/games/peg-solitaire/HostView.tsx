import React from 'react';
import { CheckCircle2, Sparkles } from 'lucide-react';
import type {
  PegSolitairePublicView,
  PlayerPegBoard
} from '../../../shared/games/peg-solitaire/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

function PegBoardCard({
  pb,
  name,
  avatar,
  color,
  compact
}: {
  pb: PlayerPegBoard;
  name: string;
  avatar: string;
  color: string;
  compact: boolean;
}) {
  return (
    <div
      className="flex min-h-0 min-w-0 flex-col items-center overflow-hidden rounded-3xl border bg-slate-950/85 p-4 shadow-[0_18px_40px_rgba(0,0,0,0.68)]"
      style={{ borderColor: pb.finished ? '#34d399' : `${color}66` }}
    >
      <div className="mb-3 flex w-full min-w-0 shrink-0 items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`shrink-0 ${compact ? 'text-xl' : 'text-2xl'}`}>{avatar}</span>
          <span className={`truncate font-display font-bold text-white ${compact ? 'text-base' : 'text-xl'}`}>
            {name}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {pb.centerFinish && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
              <Sparkles className="h-3 w-3" /> CENTER!
            </span>
          )}
          {pb.finished && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
              <CheckCircle2 className="h-3 w-3" /> DONE
            </span>
          )}
        </div>
      </div>

      {/* 7x7 English cross board */}
      <div
        className={`grid min-h-0 min-w-0 grid-cols-7 gap-1.5 overflow-hidden rounded-2xl border border-emerald-900/70 bg-emerald-950/75 p-3 shadow-inner ${
          compact ? 'w-full max-w-[min(290px,23vh)]' : 'w-full max-w-[min(64vh,500px)] p-4 gap-2'
        }`}
      >
        {pb.board.map((row, r) =>
          row.map((cell, c) => {
            if (cell === -1) {
              return <div key={`${r}-${c}`} className="aspect-square" />;
            }
            const isCenter = r === 3 && c === 3;
            return (
              <div
                key={`${r}-${c}`}
                className={`relative flex aspect-square items-center justify-center rounded-full ${
                  isCenter
                    ? 'bg-amber-950/80 ring-1 ring-amber-400/40'
                    : 'bg-slate-950/85 ring-1 ring-emerald-800/60'
                }`}
                style={{
                  boxShadow: 'inset 0 3px 6px rgba(0,0,0,0.8)'
                }}
              >
                {cell === 1 && (
                  <div
                    className="h-[74%] w-[74%] rounded-full shadow-[0_4px_8px_rgba(0,0,0,0.7)]"
                    style={{
                      background: `radial-gradient(circle at 32% 28%, #fef9c3 0%, ${color} 48%, #020617 100%)`
                    }}
                  />
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="mt-3 flex w-full shrink-0 items-center justify-between px-1 font-mono text-xs text-slate-300">
        <span className="truncate">
          <strong className="text-base text-white">{pb.pegsLeft}</strong> pegs left
        </span>
        <span className="shrink-0 text-slate-300">{pb.movesMade} moves</span>
      </div>
    </div>
  );
}

export const PegSolitaireHostView: React.FC<HostGameViewProps<PegSolitairePublicView>> = ({
  state,
  players,
  winners,
  onExitToLobby
}) => {
  if (!state) return null;

  if (state.phase === 'FINISHED' && winners && winners.length > 0) {
    return (
      <div className="flex h-full items-center justify-center py-8">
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

  const count = state.playerOrder.length;
  const gridClass =
    count <= 1
      ? 'grid-cols-1 max-w-xl mx-auto'
      : count === 2
      ? 'grid-cols-1 md:grid-cols-2 max-w-5xl mx-auto'
      : 'grid-cols-2 max-w-5xl mx-auto';

  return (
    <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-[2rem] border border-emerald-900/50 bg-slate-950 p-6">
      <img
        src="/boards/snakes-bg.webp"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
      />
      <div className="relative z-10 mb-4 flex min-w-0 shrink-0 items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="truncate font-display text-2xl font-extrabold text-white">
            Brainvita • Peg Solitaire
          </h2>
          <p className="truncate text-sm text-emerald-200/80">{state.lastEventText}</p>
        </div>
        <div className="shrink-0 whitespace-nowrap rounded-2xl border border-emerald-500/40 bg-slate-900/85 px-4 py-2 font-mono text-xs text-emerald-200">
          Fewest pegs left wins • Center peg tie-break
        </div>
      </div>

      <div className={`relative z-10 grid min-h-0 min-w-0 flex-1 items-center gap-5 ${gridClass}`}>
        {state.playerOrder.map((pid) => {
          const pb = state.boards[pid];
          if (!pb) return null;
          const p = players.find((pl) => pl.id === pid);
          return (
            <PegBoardCard
              key={pid}
              pb={pb}
              name={p?.name ?? 'Player'}
              avatar={p?.avatar ?? '🟢'}
              color={p?.color ?? '#22d3ee'}
              compact={count > 1}
            />
          );
        })}
      </div>
    </div>
  );
};
