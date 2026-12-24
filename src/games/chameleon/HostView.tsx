import React from 'react';
import { motion } from 'framer-motion';
import { Eye, MessageCircle, ShieldAlert, Trophy, Vote } from 'lucide-react';
import type { ChameleonPublicView } from '../../../shared/games/chameleon/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

export const ChameleonHostView: React.FC<HostGameViewProps<ChameleonPublicView>> = ({
  state,
  players,
  winners,
  onExitToLobby
}) => {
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

  const chameleonPlayer = state.revealedChameleonId
    ? players.find((p) => p.id === state.revealedChameleonId)
    : null;

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Topic + 4x4 Word Grid */}
      <div className="flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/70 p-6 shadow-card lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-mono text-xs font-bold uppercase tracking-widest text-purple-300">
              Round {state.roundNumber} • Target {state.roundsToWin} pts
            </span>
            <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
              Topic: <span className="text-cyan-300">{state.topic}</span>
            </h2>
          </div>

          <div className="rounded-2xl border border-slate-700 bg-slate-950 px-4 py-2 font-mono text-sm font-bold text-slate-200">
            {state.phase === 'CLUES' && '1-WORD CLUES'}
            {state.phase === 'VOTING' && `VOTING (${state.voteCount}/${state.totalVoters})`}
            {state.phase === 'CHAMELEON_GUESS' && 'CHAMELEON STEAL SHOT'}
            {state.phase === 'ROUND_END' && 'ROUND COMPLETE'}
          </div>
        </div>

        {/* 4x4 Word Grid */}
        <div className="grid min-h-0 min-w-0 flex-1 grid-cols-4 gap-3">
          {state.words.map((word, idx) => {
            const isSecret = state.revealedSecretWordIndex === idx;
            const isGuessed = state.chameleonGuessedIndex === idx;
            const rowLabel = ['A', 'B', 'C', 'D'][Math.floor(idx / 4)];
            const colLabel = (idx % 4) + 1;

            return (
              <motion.div
                key={word}
                layout
                className={`relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border-2 p-4 shadow-[0_6px_14px_rgba(0,0,0,0.45)] transition-all ${
                  isSecret
                    ? 'border-emerald-300 bg-gradient-to-br from-emerald-500/35 to-emerald-950/60 shadow-[0_0_24px_rgba(52,211,153,0.35)]'
                    : isGuessed
                    ? 'border-rose-400 bg-gradient-to-br from-rose-500/30 to-rose-950/60'
                    : 'border-emerald-900/50 bg-gradient-to-br from-slate-800/80 to-slate-950/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                }`}
              >
                <span className="inline-flex w-fit rounded bg-black/35 px-1.5 py-0.5 font-mono text-[11px] font-bold text-emerald-300/85">
                  {rowLabel}
                  {colLabel}
                </span>
                <span className="break-words font-display text-lg font-extrabold leading-tight text-white drop-shadow sm:text-xl">
                  {word}
                </span>
              </motion.div>
            );
          })}
        </div>

        {/* Event / Phase Callout */}
        <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-950/80 px-5 py-3.5 text-base font-medium text-slate-200">
          {state.phase === 'CHAMELEON_GUESS' ? (
            <ShieldAlert className="h-5 w-5 shrink-0 text-rose-400" />
          ) : state.phase === 'VOTING' ? (
            <Vote className="h-5 w-5 shrink-0 text-amber-400" />
          ) : state.phase === 'ROUND_END' ? (
            <Eye className="h-5 w-5 shrink-0 text-emerald-400" />
          ) : (
            <MessageCircle className="h-5 w-5 shrink-0 text-cyan-400" />
          )}
          <span>{state.roundSummary}</span>
        </div>
      </div>

      {/* Right: Speaking Order & Leaderboard */}
      <div className="flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/70 p-6 shadow-card lg:col-span-4">
        <div>
          <div className="mb-3 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Players &amp; Scores</span>
            <Trophy className="h-4 w-4 text-amber-400" />
          </div>

          <div className="space-y-2.5">
            {state.turnOrder.map((id, idx) => {
              const p = players.find((pl) => pl.id === id);
              if (!p) return null;
              const isSpeaker = state.currentSpeakerId === id;
              const isCham = state.revealedChameleonId === id;
              const score = state.scores[id] ?? 0;

              return (
                <div
                  key={id}
                  className={`flex items-center justify-between rounded-2xl border px-4 py-3 transition-all ${
                    isSpeaker
                      ? 'bg-slate-800 shadow-neon'
                      : 'border-slate-800 bg-slate-950/60'
                  }`}
                  style={{ borderColor: isSpeaker ? p.color : undefined }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="shrink-0 font-mono text-xs text-slate-400">
                      #{idx + 1}
                    </span>
                    <span className="shrink-0 text-xl">{p.avatar}</span>
                    <div className="min-w-0">
                      <div className="break-words font-display font-bold text-white">
                        {p.name}
                        {isSpeaker && (
                          <span className="ml-2 rounded bg-cyan-400/20 px-2 py-0.5 text-[10px] font-bold uppercase text-cyan-300">
                            Speaking
                          </span>
                        )}
                        {isCham && (
                          <span className="ml-2 rounded bg-rose-500/25 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                            Chameleon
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

        {chameleonPlayer && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-center">
            <div className="text-xs font-bold uppercase tracking-widest text-rose-300">
              Identity Revealed
            </div>
            <div className="mt-1 font-display text-2xl font-bold text-white">
              {chameleonPlayer.avatar} {chameleonPlayer.name}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
