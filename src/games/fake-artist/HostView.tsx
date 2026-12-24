import React from 'react';
import { motion } from 'framer-motion';
import {
  Brush,
  Eye,
  Palette,
  ShieldAlert,
  Sparkles,
  Trophy,
  Vote
} from 'lucide-react';
import type {
  FakeArtistPublicView,
  StrokePoint
} from '../../../shared/games/fake-artist/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { CountdownRing } from '../../components/kit/CountdownRing.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

function toSvgPath(points: StrokePoint[]): string {
  return points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
    .join(' ');
}

export const FakeArtistHostView: React.FC<
  HostGameViewProps<FakeArtistPublicView>
> = ({ state, players, winners, alarmAt, strokePreview, onExitToLobby }) => {
  if (!state) return null;

  if (state.phase === 'FINISHED' && winners && winners.length > 0) {
    return (
      <div className="flex h-full items-center justify-center py-6">
        <ResultPodium
          winners={winners}
          players={players}
          summary={state.roundSummary}
          onReturnToLobby={onExitToLobby}
          isHost
        />
      </div>
    );
  }

  const currentDrawer = state.currentDrawerId
    ? players.find((p) => p.id === state.currentDrawerId)
    : null;
  const fakeArtistPlayer = state.revealedFakeArtistId
    ? players.find((p) => p.id === state.revealedFakeArtistId)
    : null;

  const voteCounts: Record<string, number> = {};
  if (state.revealedVotes) {
    for (const targetId of Object.values(state.revealedVotes)) {
      voteCounts[targetId] = (voteCounts[targetId] ?? 0) + 1;
    }
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Header + Giant Neon SVG Canvas + Summary Banner */}
      <div className="flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/75 p-6 shadow-card lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-mono text-xs font-bold uppercase tracking-widest text-lime-300">
              Round {state.roundNumber} • Target {state.roundsToWin} pts •{' '}
              {state.strokeRounds} {state.strokeRounds === 1 ? 'Pass' : 'Passes'}
            </span>
            <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
              Category:{' '}
              <span className="text-lime-300">{state.category}</span>
            </h2>
          </div>

          <div className="flex items-center gap-3">
            {state.phase === 'VOTING' && (
              <CountdownRing alarmAt={alarmAt} label="Vote" />
            )}
            <div className="rounded-2xl border border-slate-700 bg-slate-950 px-4 py-2 font-mono text-sm font-bold text-slate-200">
              {state.phase === 'DRAWING' &&
                `PASS ${state.currentPass}/${state.totalPasses}`}
              {state.phase === 'VOTING' &&
                `VOTING (${state.voteCount}/${state.totalVoters})`}
              {state.phase === 'FAKE_GUESS' && 'FAKE ARTIST GUESS'}
              {state.phase === 'ROUND_END' && 'ROUND COMPLETE'}
            </div>
          </div>
        </div>

        {/* Giant Dark-Mode Gallery Easel Canvas */}
        <div className="relative mx-auto flex min-h-0 w-full min-w-0 max-w-[min(560px,calc(100dvh-23rem))] flex-1 items-center justify-center">
          <div className="relative aspect-square w-full overflow-hidden rounded-[2rem] border-4 border-amber-800/65 bg-slate-950 p-2 shadow-[0_24px_56px_rgba(0,0,0,0.78),inset_0_2px_0_rgba(255,255,255,0.12)]">
            <img
              src="/boards/codenames-bg.webp"
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
            />
            <div className="relative h-full w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0b101d] shadow-[inset_0_0_40px_rgba(0,0,0,0.75)]">
            {/* Subtle Studio Grid */}
            <svg
              viewBox="0 0 1000 1000"
              className="h-full w-full"
              aria-label="Shared Fake Artist canvas"
            >
              <defs>
                <pattern
                  id="fake-artist-grid"
                  width="100"
                  height="100"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 100 0 L 0 0 0 100"
                    fill="none"
                    stroke="rgba(148, 163, 184, 0.08)"
                    strokeWidth="2"
                  />
                </pattern>
              </defs>
              <rect width="1000" height="1000" fill="url(#fake-artist-grid)" />

              {state.strokes.map((stroke) => {
                const d = toSvgPath(stroke.points);
                return (
                  <g key={stroke.id}>
                    <path
                      d={d}
                      fill="none"
                      stroke={stroke.color}
                      strokeOpacity={0.28}
                      strokeWidth={28}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke={stroke.color}
                      strokeWidth={14}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })}

              {state.phase === 'DRAWING' &&
                strokePreview &&
                strokePreview.playerId === state.currentDrawerId &&
                strokePreview.points.length > 0 && (
                  <path
                    d={toSvgPath(strokePreview.points)}
                    fill="none"
                    stroke={strokePreview.color}
                    strokeOpacity={0.7}
                    strokeWidth={14}
                    strokeDasharray="18 10"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
            </svg>

            {state.strokes.length === 0 && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-slate-400">
                <Palette className="h-10 w-10 text-slate-500" />
                <span className="font-display text-lg font-semibold">
                  Waiting for the first stroke...
                </span>
              </div>
            )}

            {/* Secret Word Reveal Overlay on ROUND_END */}
            {state.revealedSecretWord && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="pointer-events-none absolute bottom-4 left-4 right-4 flex items-center justify-between rounded-2xl border border-lime-400/50 bg-slate-900 px-5 py-3 shadow-card"
              >
                <div>
                  <div className="font-mono text-[11px] font-bold uppercase tracking-widest text-lime-300">
                    Secret Subject
                  </div>
                  <div className="font-display text-2xl font-extrabold text-white">
                    {state.revealedSecretWord}
                  </div>
                </div>
                {state.fakeGuess && (
                  <div className="text-right">
                    <div className="font-mono text-[11px] font-bold uppercase tracking-widest text-slate-400">
                      Fake Guessed
                    </div>
                    <div
                      className={`font-display text-lg font-bold ${
                        state.fakeGuessCorrect
                          ? 'text-rose-300'
                          : 'text-emerald-300'
                      }`}
                    >
                      &ldquo;{state.fakeGuess}&rdquo;
                    </div>
                  </div>
                )}
              </motion.div>
            )}
            </div>
          </div>
        </div>

        {/* Bottom Event / Turn Strip */}
        <div
          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/85 px-5 py-3.5 text-base font-medium text-slate-200"
          style={{
            borderColor: currentDrawer ? `${currentDrawer.color}70` : undefined
          }}
        >
          <div className="flex min-w-0 items-center gap-3">
            {state.phase === 'FAKE_GUESS' ? (
              <ShieldAlert className="h-5 w-5 shrink-0 text-rose-400" />
            ) : state.phase === 'VOTING' ? (
              <Vote className="h-5 w-5 shrink-0 text-amber-400" />
            ) : state.phase === 'ROUND_END' ? (
              <Eye className="h-5 w-5 shrink-0 text-lime-400" />
            ) : (
              <Brush
                className="h-5 w-5 shrink-0"
                style={{ color: currentDrawer?.color ?? '#a3e635' }}
              />
            )}
            <span className="min-w-0 break-words">{state.roundSummary}</span>
          </div>

          {currentDrawer && (
            <div
              className="hidden shrink-0 items-center gap-2 rounded-xl border px-3 py-1 text-sm font-bold text-white sm:flex"
              style={{
                borderColor: currentDrawer.color,
                backgroundColor: `${currentDrawer.color}20`
              }}
            >
              <span>{currentDrawer.avatar}</span>
              <span>{currentDrawer.name}</span>
            </div>
          )}
        </div>
      </div>

      {/* Right: Turn Order, Player Colors & Scores */}
      <div className="flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/75 p-6 shadow-card lg:col-span-4">
        <div>
          <div className="mb-3 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Artists &amp; Scores</span>
            <Trophy className="h-4 w-4 text-amber-400" />
          </div>

          <div className="space-y-2.5">
            {state.turnOrder.map((id, idx) => {
              const p = players.find((pl) => pl.id === id);
              if (!p) return null;
              const isDrawing = state.currentDrawerId === id;
              const isFake = state.revealedFakeArtistId === id;
              const votesForPlayer = voteCounts[id] ?? 0;
              const score = state.scores[id] ?? 0;

              return (
                <div
                  key={id}
                  className={`flex items-center justify-between rounded-2xl border px-4 py-3 transition-all ${
                    isDrawing
                      ? 'bg-slate-800/90 shadow-neon'
                      : 'border-slate-800 bg-slate-950/65'
                  }`}
                  style={{ borderColor: isDrawing ? p.color : undefined }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="h-4 w-4 shrink-0 rounded-full ring-2 ring-white/20"
                      style={{ backgroundColor: p.color }}
                      title={`${p.name} ink color`}
                    />
                    <span className="shrink-0 font-mono text-xs text-slate-400">
                      #{idx + 1}
                    </span>
                    <span className="shrink-0 text-xl">{p.avatar}</span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 font-display font-bold text-white">
                        <span className="truncate">{p.name}</span>
                        {isDrawing && (
                          <span
                            className="rounded px-2 py-0.5 text-[10px] font-bold uppercase text-slate-950"
                            style={{ backgroundColor: p.color }}
                          >
                            Drawing
                          </span>
                        )}
                        {isFake && (
                          <span className="rounded bg-rose-500/25 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                            Fake Artist
                          </span>
                        )}
                        {state.revealedVotes && votesForPlayer > 0 && (
                          <span className="rounded bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                            {votesForPlayer} {votesForPlayer === 1 ? 'vote' : 'votes'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <span className="ml-2 shrink-0 font-mono text-lg font-extrabold text-amber-300">
                    {score}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Reveal Banner */}
        {fakeArtistPlayer ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="rounded-2xl border border-rose-500/45 bg-rose-500/10 p-4 text-center"
          >
            <div className="text-xs font-bold uppercase tracking-widest text-rose-300">
              Fake Artist Revealed
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-white">
              {fakeArtistPlayer.avatar} {fakeArtistPlayer.name}
            </div>
          </motion.div>
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 text-center text-xs text-slate-400">
            <Sparkles className="mx-auto mb-1.5 h-5 w-5 text-lime-300" />
            Each line uses that artist&apos;s neon color. Watch for hesitation!
          </div>
        )}
      </div>
    </div>
  );
};
