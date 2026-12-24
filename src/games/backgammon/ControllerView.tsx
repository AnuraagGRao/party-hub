import React, { useState } from 'react';
import { Dices } from 'lucide-react';
import type {
  BgAction,
  BgPrivateView,
  BgPublicView
} from '../../../shared/games/backgammon/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { DiceWidget } from '../../components/kit/DiceWidget.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

function formatPt(pt: number | 'bar' | 'off'): string {
  if (pt === 'bar') return 'BAR';
  if (pt === 'off') return 'BEAR OFF';
  return `Pt ${pt + 1}`;
}

export const BackgammonControllerView: React.FC<
  ControllerGameViewProps<BgPublicView, BgPrivateView, BgAction>
> = ({ publicState, privateState, players, winners, isVip, dispatch, onReturnToLobby }) => {
  const [selectedFrom, setSelectedFrom] = useState<number | 'bar' | null>(null);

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

  const legalSources = Array.from(
    new Set(privateState.legalMoves.map((m) => m.from))
  );

  // If forced to enter from bar, auto-pick 'bar' so the player just taps a destination
  const activeFrom =
    selectedFrom !== null && legalSources.includes(selectedFrom)
      ? selectedFrom
      : legalSources.length === 1 && legalSources[0] === 'bar'
      ? 'bar'
      : null;

  const matchingMoves =
    activeFrom !== null
      ? privateState.legalMoves.filter((m) => m.from === activeFrom)
      : [];

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col justify-between gap-3 overflow-hidden p-3">
      {/* Turn Header + Dice */}
      <div className="flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-amber-500/40 bg-slate-900/90 px-4 py-3">
        <div className="min-w-0">
          <div className="truncate font-display text-sm font-extrabold text-white">
            {privateState.isMyTurn
              ? publicState.phase === 'ROLL'
                ? 'Your turn — Roll!'
                : `Pick a move (${privateState.myColor === 'w' ? 'Ivory' : 'Obsidian'})`
              : "Opponent's turn"}
          </div>
          <div className="truncate font-mono text-[11px] text-amber-200/90">
            {publicState.remainingDice.length > 0
              ? `Dice left: ${publicState.remainingDice.join(' • ')}`
              : privateState.myColor === 'w'
              ? 'Move 24 → 1 → Bear Off'
              : 'Move 1 → 24 → Bear Off'}
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <DiceWidget value={publicState.dice[0] ?? null} accentColor="#fbbf24" size="sm" />
          <DiceWidget value={publicState.dice[1] ?? null} accentColor="#fbbf24" size="sm" />
        </div>
      </div>

      {/* Main Action Area */}
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-950/75 p-3">
        {!privateState.isMyTurn ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
            <p className="font-display text-lg font-bold text-slate-300">Watching the board…</p>
            <p className="mt-1 text-xs">{publicState.lastEventText}</p>
          </div>
        ) : privateState.canRoll ? (
          <div className="flex h-full flex-col items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('alert');
                dispatch({ type: 'ROLL_DICE' });
              }}
              className="tactile-btn inline-flex touch-manipulation items-center gap-3 rounded-3xl bg-amber-400 px-10 py-5 font-display text-2xl font-black text-slate-950 shadow-[0_0_28px_rgba(251,191,36,0.45)]"
            >
              <Dices className="h-8 w-8" />
              ROLL DICE
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <div className="mb-2 font-mono text-[11px] font-bold uppercase tracking-wider text-slate-400">
                1. Pick a checker
              </div>
              <div className="grid grid-cols-3 gap-2">
                {legalSources.map((src) => {
                  const isSel = activeFrom === src;
                  const count =
                    src === 'bar'
                      ? publicState.bar[privateState.myColor ?? 'w']
                      : Math.abs(publicState.points[src]);
                  return (
                    <button
                      key={String(src)}
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap');
                        setSelectedFrom(src);
                      }}
                      className={`tactile-btn min-w-0 touch-manipulation overflow-hidden rounded-xl border px-3 py-2.5 text-center font-mono text-xs font-bold ${
                        isSel
                          ? 'border-cyan-300 bg-cyan-500/25 text-white'
                          : src === 'bar'
                          ? 'border-rose-400/70 bg-rose-500/15 text-rose-100'
                          : 'border-slate-700 bg-slate-900 text-slate-200'
                      }`}
                    >
                      <div className="truncate">{formatPt(src)}</div>
                      <div className="text-[10px] font-normal text-slate-300">×{count}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {activeFrom !== null && (
              <div>
                <div className="mb-2 font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  2. Move {formatPt(activeFrom)} to…
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {matchingMoves.map((mv, i) => (
                    <button
                      key={`${mv.from}-${mv.to}-${mv.die}-${i}`}
                      type="button"
                      onClick={() => {
                        triggerHaptic(mv.hitsBlot ? 'alert' : 'tap');
                        setSelectedFrom(null);
                        dispatch({
                          type: 'MOVE_CHECKER',
                          from: mv.from,
                          to: mv.to,
                          die: mv.die
                        });
                      }}
                      className={`tactile-btn min-w-0 touch-manipulation overflow-hidden rounded-xl border px-3 py-3 text-left font-mono text-xs font-bold ${
                        mv.to === 'off'
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                          : mv.hitsBlot
                          ? 'border-rose-400 bg-rose-500/20 text-rose-100'
                          : 'border-amber-400/60 bg-amber-500/15 text-amber-100'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span>{formatPt(mv.to)}</span>
                        <span className="rounded bg-slate-950/60 px-1.5 py-0.5 text-[10px]">
                          die {mv.die}
                        </span>
                      </div>
                      {mv.hitsBlot && (
                        <div className="mt-1 text-[10px] text-rose-300">HIT BLOT!</div>
                      )}
                      {mv.to === 'off' && (
                        <div className="mt-1 text-[10px] text-emerald-300">SCORE +1</div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex min-w-0 shrink-0 items-center justify-between gap-2 px-1 font-mono text-xs text-slate-300">
        <span className="shrink-0">
          You: {privateState.myColor === 'w' ? publicState.borneOff.w : publicState.borneOff.b}/15 off
        </span>
        <span className="min-w-0 truncate text-right">{publicState.lastEventText}</span>
      </div>
    </div>
  );
};
