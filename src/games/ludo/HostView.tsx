import React from 'react';
import { motion } from 'framer-motion';
import { Crown } from 'lucide-react';
import {
  LUDO_HOME_GOAL_COORDS,
  LUDO_HOME_STRETCH_COORDS,
  LUDO_TRACK_COORDS,
  LUDO_YARD_COORDS,
  STAR_TRACK_INDICES,
  type LudoPublicView
} from '../../../shared/games/ludo/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import {
  BoardPawn3D,
  LudoGoalTriangles,
  SafeStarInlay
} from '../../components/kit/BoardPieces.tsx';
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
    <div className="grid h-full min-h-0 min-w-0 grid-cols-1 items-center gap-6 lg:grid-cols-12">
      {/* 15x15 Ludo Board */}
      <div className="flex min-h-0 min-w-0 items-center justify-center lg:col-span-7">
        <div className="relative aspect-square w-full max-w-[min(80vh,680px)] overflow-hidden rounded-[2rem] border-2 border-slate-600/80 bg-slate-950 p-2.5 shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
          {/* Subtle generated felt tabletop backdrop */}
          <img
            src="/boards/ludo-bg.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55"
          />
          <div className="relative grid h-full w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950/65 shadow-inner backdrop-blur-[1px]"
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
                    background: isStart
                      ? `linear-gradient(135deg, ${cornerColors[startCorner]}66, ${cornerColors[startCorner]}30)`
                      : 'linear-gradient(145deg, rgba(30,41,59,0.78), rgba(15,23,42,0.88))',
                    borderColor: isStart ? cornerColors[startCorner] : 'rgba(51,65,85,0.62)',
                    boxShadow: isStart
                      ? `inset 0 0 12px ${cornerColors[startCorner]}55`
                      : 'inset 0 1px 0 rgba(255,255,255,0.06)'
                  }}
                  className="flex items-center justify-center border text-xs"
                >
                  {isStar && <SafeStarInlay className="h-[72%] w-[72%]" />}
                  {isStart && (
                    <span
                      className="flex h-[56%] w-[56%] items-center justify-center rounded-full border-2 border-white/60 shadow"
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
                    background: `linear-gradient(145deg, ${cornerColors[corner]}62, ${cornerColors[corner]}35)`,
                    borderColor: `${cornerColors[corner]}88`,
                    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.18), inset 0 0 10px ${cornerColors[corner]}30`
                  }}
                  className="flex items-center justify-center border"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full opacity-60"
                    style={{ backgroundColor: '#ffffff' }}
                  />
                </div>
              ))
            )}

            {/* 4 Corner Yards */}
            {[
              { corner: 0, row: '1 / 7', col: '1 / 7' },
              { corner: 1, row: '1 / 7', col: '10 / 16' },
              { corner: 2, row: '10 / 16', col: '10 / 16' },
              { corner: 3, row: '10 / 16', col: '1 / 7' }
            ].map(({ corner, row, col }) => {
              const yardOwner = state.players.find((p) => p.corner === corner);
              const ownerProfile = yardOwner
                ? players.find((pl) => pl.id === yardOwner.playerId)
                : null;
              const occupied = Boolean(yardOwner);
              const yardColor = cornerColors[corner];

              return (
                <div
                  key={`yard-${corner}`}
                  style={{
                    gridRow: row,
                    gridColumn: col,
                    background: occupied
                      ? `radial-gradient(circle at 50% 45%, ${yardColor}2e 0%, ${yardColor}14 68%, rgba(7,9,16,0.75) 100%)`
                      : `radial-gradient(circle at 50% 50%, ${yardColor}0d 0%, rgba(11,15,29,0.88) 72%)`,
                    borderColor: occupied ? `${yardColor}aa` : `${yardColor}30`,
                    boxShadow: occupied
                      ? `inset 0 0 28px ${yardColor}22, inset 0 2px 0 rgba(255,255,255,0.12)`
                      : 'inset 0 2px 10px rgba(0,0,0,0.45)'
                  }}
                  className="relative m-1.5 overflow-hidden rounded-2xl border-2 p-2.5"
                >
                  {/* Decorative inner felt plate */}
                  <div
                    className="relative flex h-full w-full items-center justify-center rounded-xl border border-white/10"
                    style={{
                      background: occupied
                        ? 'linear-gradient(145deg, rgba(15,23,42,0.58), rgba(7,9,16,0.72))'
                        : 'repeating-linear-gradient(45deg, rgba(15,23,42,0.45) 0px, rgba(15,23,42,0.45) 8px, rgba(30,41,59,0.22) 8px, rgba(30,41,59,0.22) 16px)'
                    }}
                  >
                    {/* Player watermark crest */}
                    {ownerProfile ? (
                      <div className="pointer-events-none flex flex-col items-center opacity-20 select-none">
                        <span className="text-4xl sm:text-5xl">{ownerProfile.avatar}</span>
                      </div>
                    ) : (
                      <div
                        className="h-8 w-8 rotate-45 rounded-lg border opacity-20"
                        style={{ borderColor: yardColor }}
                      />
                    )}
                  </div>
                </div>
              );
            })}

            {/* Recessed Yard Dock Pads (aligned to LUDO_YARD_COORDS) */}
            {[0, 1, 2, 3].map((corner) => {
              const occupied = state.players.some((p) => p.corner === corner);
              if (!occupied) return null;
              return LUDO_YARD_COORDS[corner].map(([yr, yc], slotIdx) => (
                <div
                  key={`pad-${corner}-${slotIdx}`}
                  style={{
                    left: `${((yc + 0.5) / 15) * 100}%`,
                    top: `${((yr + 0.5) / 15) * 100}%`,
                    transform: 'translate(-50%, -50%)',
                    borderColor: `${cornerColors[corner]}88`,
                    backgroundColor: 'rgba(7, 9, 16, 0.72)',
                    boxShadow: `inset 0 2px 6px rgba(0,0,0,0.8), 0 0 0 2px ${cornerColors[corner]}22`
                  }}
                  className="pointer-events-none absolute z-[2] h-[6.1%] w-[6.1%] rounded-full border-2"
                />
              ));
            })}

            {/* Center 4-Triangle Crown Goal */}
            <div
              style={{ gridRow: '7 / 10', gridColumn: '7 / 10' }}
              className="relative overflow-hidden rounded-lg border border-amber-300/60 shadow-[0_0_24px_rgba(251,191,36,0.28)]"
            >
              <LudoGoalTriangles colors={cornerColors} />
            </div>

            {/* Tokens (fixed Framer Motion centering via x/y: '-50%') */}
            {Array.from(coordGroups.values()).flatMap((group) =>
              group.map((tok, stackIdx) => {
                const offsetX =
                  group.length > 1 ? ((stackIdx % 2) - 0.5) * 1.9 : 0;
                const offsetY =
                  group.length > 1 ? (Math.floor(stackIdx / 2) - 0.5) * 1.9 : 0;
                const leftPct = ((tok.col + 0.5) / 15) * 100 + offsetX;
                const topPct = ((tok.row + 0.5) / 15) * 100 + offsetY;
                const scale = group.length > 1 ? 0.8 : 1;

                return (
                  <motion.div
                    key={tok.key}
                    initial={false}
                    animate={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      x: '-50%',
                      y: '-50%',
                      scale: tok.movable ? scale * 1.12 : scale
                    }}
                    transition={{
                      type: 'spring',
                      stiffness: 320,
                      damping: 24,
                      scale: { duration: 0.2 }
                    }}
                    className={`pointer-events-none absolute h-[5.8%] w-[5.8%] ${
                      tok.movable ? 'z-20' : 'z-10'
                    }`}
                  >
                    <BoardPawn3D
                      color={tok.color}
                      label={tok.tokenId + 1}
                      highlight={tok.movable}
                    />
                  </motion.div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Right Side HUD */}
      <div className="flex min-h-0 min-w-0 flex-col gap-5 overflow-hidden lg:col-span-5">
        <TurnBanner player={currentPlayer} subtitle={state.lastEventText} />

        <div className="flex shrink-0 items-center justify-between gap-4 rounded-3xl border border-slate-800 bg-slate-900/80 p-6 shadow-card">
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active Roll
            </div>
            <div className="mt-1 truncate font-display text-2xl font-bold text-white">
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
          <div className="shrink-0">
            <DiceWidget
              value={state.lastRoll}
              accentColor={currentPlayer?.color ?? '#22d3ee'}
            />
          </div>
        </div>

        {/* Player Progress Cards */}
        <div className="min-h-0 space-y-2.5 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/70 p-5">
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
                className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
                  active ? 'bg-slate-800/90' : 'border-slate-800/80 bg-slate-950/50'
                }`}
                style={{ borderColor: active ? p.color : undefined }}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="shrink-0 text-xl">{p.avatar}</span>
                  <span className="truncate font-display font-bold text-white">{p.name}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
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
