import React from 'react';
import { motion } from 'framer-motion';
import { Crown, Star } from 'lucide-react';
import {
  LUDO_HOME_GOAL_COORDS,
  LUDO_HOME_STRETCH_COORDS,
  LUDO_TRACK_COORDS,
  LUDO_YARD_COORDS,
  STAR_TRACK_INDICES,
  type LudoPublicView
} from '../../../shared/games/ludo/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { DiceWidget } from '../../components/kit/DiceWidget.tsx';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

function getTokenBoardCoord(
  corner: number,
  tokenId: number,
  progress: number
): [number, number] {
  if (progress === -1) {
    return LUDO_YARD_COORDS[corner][tokenId];
  }
  if (progress >= 0 && progress <= 50) {
    const startOffset = [0, 13, 26, 39][corner];
    const absIdx = (startOffset + progress) % 52;
    return LUDO_TRACK_COORDS[absIdx];
  }
  if (progress >= 51 && progress <= 55) {
    return LUDO_HOME_STRETCH_COORDS[corner][progress - 51];
  }
  return LUDO_HOME_GOAL_COORDS[corner];
}

export const LudoHostView: React.FC<HostGameViewProps<LudoPublicView>> = ({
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
  const cornerColors: Record<number, string> = {
    0: '#22d3ee',
    1: '#fb7185',
    2: '#fbbf24',
    3: '#34d399'
  };
  for (const lp of state.players) {
    const p = players.find((pl) => pl.id === lp.playerId);
    if (p) cornerColors[lp.corner] = p.color;
  }

  // Group tokens sharing exact coordinates so stacked tokens remain visible
  const positionedTokens = state.players.flatMap((lp) => {
    const p = players.find((pl) => pl.id === lp.playerId);
    const color = p?.color ?? cornerColors[lp.corner];
    return lp.tokens.map((t) => {
      const [row, col] = getTokenBoardCoord(lp.corner, t.id, t.progress);
      return {
        key: `${lp.playerId}-${t.id}`,
        playerId: lp.playerId,
        tokenId: t.id,
        progress: t.progress,
        color,
        avatar: p?.avatar ?? '●',
        row,
        col,
        movable:
          lp.playerId === state.currentPlayerId &&
          state.phase === 'MOVE' &&
          state.movableTokenIds.includes(t.id)
      };
    });
  });

  const coordGroups = new Map<string, typeof positionedTokens>();
  for (const tok of positionedTokens) {
    const k = `${tok.row.toFixed(1)},${tok.col.toFixed(1)}`;
    const arr = coordGroups.get(k) ?? [];
    arr.push(tok);
    coordGroups.set(k, arr);
  }

  return (
    <div className="grid h-full grid-cols-1 items-center gap-6 lg:grid-cols-12">
      {/* 15x15 Ludo Board */}
      <div className="flex items-center justify-center lg:col-span-7">
        <div className="relative aspect-square w-full max-w-[min(78vh,660px)] overflow-hidden rounded-3xl border-2 border-slate-700 bg-slate-950 p-2 shadow-card">
          <div className="relative grid h-full w-full grid-cols-15 grid-rows-15 rounded-2xl bg-slate-900/90"
               style={{
                 display: 'grid',
                 gridTemplateColumns: 'repeat(15, minmax(0, 1fr))',
                 gridTemplateRows: 'repeat(15, minmax(0, 1fr))'
               }}>
            {/* Outer Track Cells */}
            {LUDO_TRACK_COORDS.map(([r, c], idx) => {
              const isStart = idx === 0 || idx === 13 || idx === 26 || idx === 39;
              const startCorner = idx === 0 ? 0 : idx === 13 ? 1 : idx === 26 ? 2 : idx === 39 ? 3 : -1;
              const isStar = STAR_TRACK_INDICES.has(idx);
              return (
                <div
                  key={`track-${idx}`}
                  style={{
                    gridRowStart: r + 1,
                    gridColumnStart: c + 1,
                    backgroundColor: isStart ? `${cornerColors[startCorner]}38` : undefined,
                    borderColor: isStart ? cornerColors[startCorner] : undefined
                  }}
                  className="flex items-center justify-center border border-slate-800/80 text-xs"
                >
                  {isStar && <Star className="h-3.5 w-3.5 text-amber-300/80" />}
                  {isStart && (
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: cornerColors[startCorner] }}
                    />
                  )}
                </div>
              );
            })}

            {/* Home Stretches */}
            {[0, 1, 2, 3].map((corner) =>
              LUDO_HOME_STRETCH_COORDS[corner].map(([r, c], idx) => (
                <div
                  key={`home-${corner}-${idx}`}
                  style={{
                    gridRowStart: r + 1,
                    gridColumnStart: c + 1,
                    backgroundColor: `${cornerColors[corner]}2c`
                  }}
                  className="border border-slate-800/60"
                />
              ))
            )}

            {/* 4 Corner Yards */}
            {[
              { corner: 0, row: '1 / 7', col: '1 / 7' },
              { corner: 1, row: '1 / 7', col: '10 / 16' },
              { corner: 2, row: '10 / 16', col: '10 / 16' },
              { corner: 3, row: '10 / 16', col: '1 / 7' }
            ].map(({ corner, row, col }) => {
              const occupied = state.players.some((p) => p.corner === corner);
              return (
                <div
                  key={`yard-${corner}`}
                  style={{
                    gridRow: row,
                    gridColumn: col,
                    backgroundColor: occupied ? `${cornerColors[corner]}16` : '#0b0f1d',
                    borderColor: occupied ? `${cornerColors[corner]}66` : '#1e293b'
                  }}
                  className="m-1 rounded-2xl border-2"
                />
              );
            })}

            {/* Center Crown Goal */}
            <div
              style={{ gridRow: '7 / 10', gridColumn: '7 / 10' }}
              className="flex flex-col items-center justify-center rounded-xl border border-amber-400/50 bg-gradient-to-br from-slate-800 to-slate-950"
            >
              <Crown className="h-7 w-7 text-amber-400" />
            </div>

            {/* Animated Tokens Layer */}
            {Array.from(coordGroups.values()).flatMap((group) =>
              group.map((tok, stackIdx) => {
                const offsetX =
                  group.length > 1 ? ((stackIdx % 2) - 0.5) * 1.6 : 0;
                const offsetY =
                  group.length > 1 ? (Math.floor(stackIdx / 2) - 0.5) * 1.6 : 0;
                const leftPct = ((tok.col + 0.5) / 15) * 100 + offsetX;
                const topPct = ((tok.row + 0.5) / 15) * 100 + offsetY;
                const scale = group.length > 1 ? 0.82 : 1;

                return (
                  <motion.div
                    key={tok.key}
                    animate={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      scale: tok.movable ? [1, 1.18, 1] : scale
                    }}
                    transition={{
                      type: 'spring',
                      stiffness: 320,
                      damping: 24,
                      scale: tok.movable
                        ? { repeat: Infinity, duration: 0.9 }
                        : { duration: 0.2 }
                    }}
                    style={{
                      transform: 'translate(-50%, -50%)',
                      backgroundColor: tok.color,
                      boxShadow: tok.movable
                        ? `0 0 18px ${tok.color}, 0 0 0 3px #ffffff`
                        : `0 4px 10px rgba(0,0,0,0.6), 0 0 0 2px #070910`
                    }}
                    className="pointer-events-none absolute z-10 flex h-[5.2%] w-[5.2%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-[11px] font-extrabold text-slate-950"
                  >
                    {tok.tokenId + 1}
                  </motion.div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Right Side HUD */}
      <div className="flex flex-col gap-5 lg:col-span-5">
        <TurnBanner player={currentPlayer} subtitle={state.lastEventText} />

        <div className="flex items-center justify-between rounded-3xl border border-slate-800 bg-slate-900/80 p-6 shadow-card">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active Roll
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-white">
              {state.phase === 'ROLL'
                ? 'Waiting for Roll...'
                : state.phase === 'MOVE'
                ? `Rolled ${state.lastRoll} — Pick Token`
                : `Rolled ${state.lastRoll ?? '-'}`}
            </div>
            {state.consecutiveSixes > 0 && (
              <div className="mt-1 text-xs font-semibold text-amber-300">
                Six streak: {state.consecutiveSixes}x
              </div>
            )}
          </div>
          <DiceWidget
            value={state.lastRoll}
            accentColor={currentPlayer?.color ?? '#22d3ee'}
          />
        </div>

        {/* Player Progress Cards */}
        <div className="space-y-2.5 rounded-3xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Race Progress
          </div>
          {state.players.map((lp) => {
            const p = players.find((pl) => pl.id === lp.playerId);
            if (!p) return null;
            const homeCount = lp.tokens.filter((t) => t.progress === 56).length;
            const active = lp.playerId === state.currentPlayerId;

            return (
              <div
                key={lp.playerId}
                className={`flex items-center justify-between rounded-2xl border px-4 py-3 ${
                  active ? 'bg-slate-800/90' : 'border-slate-800/80 bg-slate-950/50'
                }`}
                style={{ borderColor: active ? p.color : undefined }}
              >
                <div className="flex items-center gap-3">
                  <span className="text-xl">{p.avatar}</span>
                  <span className="font-display font-bold text-white">{p.name}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {lp.tokens.map((t) => (
                    <span
                      key={t.id}
                      className="flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold"
                      style={{
                        borderColor: p.color,
                        backgroundColor:
                          t.progress === 56
                            ? p.color
                            : t.progress >= 0
                            ? `${p.color}33`
                            : 'transparent',
                        color: t.progress === 56 ? '#070910' : '#e2e8f0'
                      }}
                      title={
                        t.progress === -1
                          ? 'In Yard'
                          : t.progress === 56
                          ? 'Home!'
                          : `Step ${t.progress}/56`
                      }
                    >
                      {t.progress === 56 ? '★' : t.id + 1}
                    </span>
                  ))}
                  <span className="ml-2 font-mono text-xs text-slate-400">
                    {homeCount}/4
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
