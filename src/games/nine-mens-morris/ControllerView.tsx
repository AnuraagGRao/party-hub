import React, { useState } from 'react';
import {
  MORRIS_ADJ,
  MORRIS_NODE_COORDS,
  type MorrisAction,
  type MorrisPrivateView,
  type MorrisPublicView
} from '../../../shared/games/nine-mens-morris/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

function nodePos(node: number): { x: number; y: number } {
  const [r, c] = MORRIS_NODE_COORDS[node];
  return { x: 65 + c * 80, y: 65 + r * 80 };
}

const EDGES: [number, number][] = (() => {
  const seen = new Set<string>();
  const out: [number, number][] = [];
  for (let a = 0; a < MORRIS_ADJ.length; a++) {
    for (const b of MORRIS_ADJ[a]) {
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push([a, b]);
      }
    }
  }
  return out;
})();

export const MorrisControllerView: React.FC<
  ControllerGameViewProps<MorrisPublicView, MorrisPrivateView, MorrisAction>
> = ({ publicState, privateState, players, winners, isVip, dispatch, onReturnToLobby }) => {
  const [selected, setSelected] = useState<number | null>(null);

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

  const removableSet = new Set(privateState.removableNodes);
  const movableSet = new Set(privateState.movableFromNodes);

  const validTargets = new Set<number>();
  if (privateState.isMyTurn && publicState.phase === 'MOVE' && selected !== null) {
    if (privateState.canFly) {
      publicState.nodes.forEach((p, idx) => {
        if (p === null) validTargets.add(idx);
      });
    } else {
      MORRIS_ADJ[selected].forEach((n) => {
        if (publicState.nodes[n] === null) validTargets.add(n);
      });
    }
  }

  const handleNodeTap = (idx: number) => {
    if (!privateState.isMyTurn) return;

    if (publicState.phase === 'PLACE') {
      if (publicState.nodes[idx] === null) {
        triggerHaptic('tap');
        dispatch({ type: 'PLACE_PIECE', node: idx });
      }
      return;
    }

    if (publicState.phase === 'REMOVE') {
      if (removableSet.has(idx)) {
        triggerHaptic('alert');
        dispatch({ type: 'REMOVE_PIECE', node: idx });
      }
      return;
    }

    if (publicState.phase === 'MOVE') {
      if (selected !== null && validTargets.has(idx)) {
        triggerHaptic('tap');
        dispatch({ type: 'MOVE_PIECE', from: selected, to: idx });
        setSelected(null);
        return;
      }
      if (movableSet.has(idx)) {
        triggerHaptic('tap');
        setSelected(selected === idx ? null : idx);
      } else {
        setSelected(null);
      }
    }
  };

  const bannerText = !privateState.isMyTurn
    ? 'Waiting for opponent…'
    : publicState.phase === 'PLACE'
    ? `Place a stone (${publicState.unplaced[privateState.myColor ?? 'w']} left)`
    : publicState.phase === 'REMOVE'
    ? 'MILL! Tap a red-ringed stone to remove'
    : privateState.canFly
    ? 'FLY mode — tap your stone, then any empty spot'
    : selected !== null
    ? 'Tap a highlighted empty node'
    : 'Tap one of your stones to move';

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col justify-between gap-3 overflow-hidden p-3">
      <div
        className={`shrink-0 rounded-2xl border px-4 py-2.5 text-center font-display text-sm font-bold ${
          !privateState.isMyTurn
            ? 'border-slate-800 bg-slate-900/70 text-slate-400'
            : publicState.phase === 'REMOVE'
            ? 'border-rose-400 bg-rose-500/20 text-rose-100'
            : 'border-cyan-400 bg-cyan-500/15 text-cyan-100'
        }`}
      >
        {bannerText}
      </div>

      <div className="mx-auto aspect-square min-h-0 w-full max-w-[min(420px,calc(100dvh_-_140px))] shrink-0 overflow-hidden rounded-2xl border-2 border-slate-700 bg-slate-950/90 p-2 shadow-card">
        <svg viewBox="0 0 610 610" className="h-full w-full touch-manipulation select-none">
          {EDGES.map(([a, b]) => {
            const p1 = nodePos(a);
            const p2 = nodePos(b);
            return (
              <line
                key={`${a}-${b}`}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke="#64748b"
                strokeWidth="6"
                strokeLinecap="round"
              />
            );
          })}

          {MORRIS_NODE_COORDS.map((_, idx) => {
            const { x, y } = nodePos(idx);
            const piece = publicState.nodes[idx];
            const isSel = selected === idx;
            const isRemovable =
              privateState.isMyTurn && publicState.phase === 'REMOVE' && removableSet.has(idx);
            const isTarget =
              privateState.isMyTurn &&
              ((publicState.phase === 'PLACE' && piece === null) || validTargets.has(idx));
            const isMovable =
              privateState.isMyTurn &&
              publicState.phase === 'MOVE' &&
              selected === null &&
              movableSet.has(idx);

            return (
              <g
                key={idx}
                onClick={() => handleNodeTap(idx)}
                className="cursor-pointer"
              >
                {/* Big generous hit area for fingers */}
                <circle cx={x} cy={y} r={34} fill="transparent" />

                {isRemovable && (
                  <circle cx={x} cy={y} r={30} fill="none" stroke="#fb7185" strokeWidth="5" />
                )}
                {isSel && (
                  <circle cx={x} cy={y} r={30} fill="none" stroke="#22d3ee" strokeWidth="5" />
                )}
                {isMovable && (
                  <circle
                    cx={x}
                    cy={y}
                    r={28}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="2.5"
                    strokeDasharray="6 4"
                  />
                )}
                {!piece && (
                  <circle
                    cx={x}
                    cy={y}
                    r={isTarget ? 15 : 10}
                    fill={isTarget ? '#34d399' : '#334155'}
                    fillOpacity={isTarget ? 0.85 : 1}
                    stroke={isTarget ? '#a7f3d0' : '#94a3b8'}
                    strokeWidth="2.5"
                  />
                )}
                {piece && (
                  <circle
                    cx={x}
                    cy={y}
                    r={22}
                    fill={piece === 'w' ? '#fef3c7' : '#0f172a'}
                    stroke={piece === 'w' ? '#78716c' : '#94a3b8'}
                    strokeWidth="3"
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex min-w-0 shrink-0 items-center justify-between gap-2 px-1 font-mono text-xs text-slate-300">
        <span className="shrink-0">You: {privateState.myColor === 'w' ? 'Ivory' : 'Obsidian'}</span>
        <span className="min-w-0 truncate text-right">{publicState.lastEventText}</span>
      </div>
    </div>
  );
};
