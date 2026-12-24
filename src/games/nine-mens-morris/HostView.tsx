import React from 'react';
import {
  MORRIS_ADJ,
  MORRIS_NODE_COORDS,
  type MorrisPublicView
} from '../../../shared/games/nine-mens-morris/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

function nodePos(node: number): { x: number; y: number } {
  const [r, c] = MORRIS_NODE_COORDS[node];
  return { x: 80 + c * 90, y: 80 + r * 90 };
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

export const MorrisHostView: React.FC<HostGameViewProps<MorrisPublicView>> = ({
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

  const currentPlayer = players.find((p) => p.id === state.currentPlayerId);
  const whitePlayer = players.find((p) => p.id === state.playerIds[0]);
  const blackPlayer = players.find((p) => p.id === state.playerIds[1]);

  const phaseLabel =
    state.phase === 'PLACE'
      ? 'Place a stone'
      : state.phase === 'REMOVE'
      ? 'MILL! Remove opponent stone'
      : state.canFly[state.turn]
      ? 'Fly anywhere (3 left!)'
      : 'Slide along a line';

  return (
    <div className="grid h-full min-h-0 min-w-0 grid-cols-1 items-center gap-6 lg:grid-cols-12">
      {/* Concentric Squares SVG Board */}
      <div className="flex min-h-0 min-w-0 items-center justify-center lg:col-span-8">
        <div className="relative aspect-square w-full max-w-[min(80vh,660px)] overflow-hidden rounded-[2rem] border-4 border-slate-600/80 bg-slate-950 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.82)]">
          <img
            src="/boards/connect4-bg.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-50"
          />
          <svg
            viewBox="0 0 700 700"
            className="relative h-full w-full drop-shadow-[0_10px_24px_rgba(0,0,0,0.6)]"
          >
            <defs>
              <radialGradient id="morris-ivory" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#fefce8" />
                <stop offset="65%" stopColor="#e7e0c8" />
                <stop offset="100%" stopColor="#948c75" />
              </radialGradient>
              <radialGradient id="morris-obsidian" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#475569" />
                <stop offset="55%" stopColor="#0f172a" />
                <stop offset="100%" stopColor="#020617" />
              </radialGradient>
            </defs>

            {/* Recessed board plate */}
            <rect
              x="44"
              y="44"
              width="612"
              height="612"
              rx="32"
              fill="#0f172a"
              fillOpacity="0.82"
              stroke="#64748b"
              strokeOpacity="0.45"
              strokeWidth="4"
            />

            {/* Lines */}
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
                  stroke="#94a3b8"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeOpacity="0.72"
                />
              );
            })}

            {/* Nodes & sculpted pieces */}
            {MORRIS_NODE_COORDS.map((_, idx) => {
              const { x, y } = nodePos(idx);
              const piece = state.nodes[idx];
              const isLast = state.lastNode === idx;

              return (
                <g key={idx}>
                  {/* Socket */}
                  <circle
                    cx={x}
                    cy={y}
                    r={piece ? 31 : 13}
                    fill={piece ? 'rgba(2,6,23,0.45)' : '#1e293b'}
                    stroke={piece ? 'none' : '#cbd5e1'}
                    strokeWidth={piece ? 0 : 2.5}
                    strokeOpacity="0.55"
                  />
                  {isLast && (
                    <circle
                      cx={x}
                      cy={y}
                      r={36}
                      fill="none"
                      stroke={state.phase === 'REMOVE' ? '#fb7185' : '#22d3ee'}
                      strokeWidth="5"
                      strokeOpacity="0.9"
                    />
                  )}
                  {piece && (
                    <>
                      <circle
                        cx={x}
                        cy={y + 4}
                        r={26}
                        fill="rgba(0,0,0,0.55)"
                      />
                      <circle
                        cx={x}
                        cy={y}
                        r={26}
                        fill={piece === 'w' ? 'url(#morris-ivory)' : 'url(#morris-obsidian)'}
                        stroke={piece === 'w' ? '#d6d3d1' : '#64748b'}
                        strokeWidth="2.5"
                      />
                      <circle
                        cx={x}
                        cy={y}
                        r={16}
                        fill="none"
                        stroke={piece === 'w' ? '#a8a29e' : '#334155'}
                        strokeWidth="2"
                        strokeOpacity="0.6"
                      />
                    </>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Side HUD */}
      <div className="flex min-h-0 min-w-0 flex-col gap-4 lg:col-span-4">
        <TurnBanner
          player={currentPlayer}
          subtitle={`${phaseLabel} • ${state.lastEventText}`}
        />

        <div className="space-y-3 rounded-3xl border border-slate-800 bg-slate-900/85 p-5 shadow-card">
          {[
            {
              color: 'w' as const,
              label: 'Ivory',
              player: whitePlayer,
              swatch: 'bg-amber-50 border-stone-400',
              active: state.turn === 'w'
            },
            {
              color: 'b' as const,
              label: 'Obsidian',
              player: blackPlayer,
              swatch: 'bg-slate-950 border-slate-500',
              active: state.turn === 'b'
            }
          ].map((side) => (
            <div
              key={side.color}
              className={`rounded-2xl border p-4 ${
                side.active
                  ? 'border-cyan-400/70 bg-slate-800/85'
                  : 'border-slate-800 bg-slate-950/60'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className={`h-5 w-5 shrink-0 rounded-full border-2 ${side.swatch}`} />
                  <span className="shrink-0 text-xl">{side.player?.avatar ?? '●'}</span>
                  <span className="truncate font-display font-bold text-white">
                    {side.player?.name ?? side.label}
                  </span>
                </div>
                {state.canFly[side.color] && (
                  <span className="shrink-0 rounded-full bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-300">
                    Fly
                  </span>
                )}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center font-mono text-xs">
                <div className="rounded-xl bg-slate-950/70 py-2">
                  <div className="text-base font-bold text-white">{state.unplaced[side.color]}</div>
                  <div className="text-[10px] text-slate-400">In Hand</div>
                </div>
                <div className="rounded-xl bg-slate-950/70 py-2">
                  <div className="text-base font-bold text-cyan-300">{state.onBoard[side.color]}</div>
                  <div className="text-[10px] text-slate-400">On Board</div>
                </div>
                <div className="rounded-xl bg-slate-950/70 py-2">
                  <div className="text-base font-bold text-rose-300">{state.captured[side.color]}</div>
                  <div className="text-[10px] text-slate-400">Captured</div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="shrink-0 rounded-2xl border border-slate-800 bg-slate-950/75 px-4 py-3 text-xs text-slate-300">
          Form <span className="font-bold text-white">3 in a row</span> (a mill) to capture an opponent stone. Reduce them to 2 stones or trap them to win.
        </div>
      </div>
    </div>
  );
};
