import React from 'react';
import { motion } from 'framer-motion';
import { Eye, Shield, Skull, Sparkles, UserCheck, Users } from 'lucide-react';
import type {
  CardRole,
  CodenamesPublicView,
  Team
} from '../../../shared/games/codenames/types.ts';
import type { Player } from '../../../shared/protocol.ts';
import type { HostGameViewProps } from '../registry.ts';
import { CountdownRing } from '../../components/kit/CountdownRing.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';

function getRevealedCardClasses(role: CardRole | null): string {
  switch (role) {
    case 'RED':
      return 'border-rose-400 bg-rose-500/25 text-rose-100';
    case 'BLUE':
      return 'border-sky-400 bg-sky-500/25 text-sky-100';
    case 'NEUTRAL':
      return 'border-amber-200/35 bg-amber-200/10 text-amber-100/75';
    case 'ASSASSIN':
      return 'border-rose-600 bg-slate-950 text-rose-400';
    default:
      return 'border-slate-700/80 bg-slate-950/90 text-white';
  }
}

function getRoleTag(role: CardRole | null): string {
  switch (role) {
    case 'RED':
      return 'RED AGENT';
    case 'BLUE':
      return 'BLUE AGENT';
    case 'NEUTRAL':
      return 'BYSTANDER';
    case 'ASSASSIN':
      return 'ASSASSIN';
    default:
      return '';
  }
}

const TeamRosterCard: React.FC<{
  team: Team;
  memberIds: string[];
  spymasterId: string | null;
  players: Player[];
  isActive: boolean;
  remaining?: number;
}> = ({ team, memberIds, spymasterId, players, isActive, remaining }) => {
  const isRed = team === 'RED';
  const borderClass = isActive
      ? isRed
        ? 'border-rose-400'
        : 'border-sky-400'
    : 'border-slate-800';

  return (
    <div
      className={`min-w-0 overflow-hidden rounded-2xl border bg-slate-900/85 p-4 transition-all ${borderClass}`}
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span
            className={`h-3 w-3 rounded-full ${
              isRed ? 'bg-rose-400' : 'bg-sky-400'
            }`}
          />
          <span
            className={`font-display text-lg font-extrabold tracking-wide ${
              isRed ? 'text-rose-300' : 'text-sky-300'
            }`}
          >
            {isRed ? 'RED TEAM' : 'BLUE TEAM'}
          </span>
        </div>
        {typeof remaining === 'number' && (
          <span
            className={`rounded-lg px-2.5 py-0.5 font-mono text-sm font-bold ${
              isRed
                ? 'bg-rose-500/20 text-rose-200'
                : 'bg-sky-500/20 text-sky-200'
            }`}
          >
            {remaining} left
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        {memberIds.map((id) => {
          const p = players.find((pl) => pl.id === id);
          if (!p) return null;
          const isSpy = spymasterId === id;
          return (
            <div
              key={id}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-lg">{p.avatar}</span>
                <span className="truncate font-display text-sm font-bold text-white">
                  {p.name}
                </span>
              </div>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${
                  isSpy
                    ? isRed
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-sky-500/20 text-sky-300'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {isSpy ? (
                  <>
                    <Eye className="h-3 w-3" />
                    Spymaster
                  </>
                ) : (
                  'Operative'
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const CodenamesHostView: React.FC<HostGameViewProps<CodenamesPublicView>> = ({
  state,
  players,
  winners,
  alarmAt,
  onExitToLobby
}) => {
  if (!state) return null;

  if (state.phase === 'FINISHED' && winners) {
    return (
      <div className="flex h-full items-center justify-center py-6">
        <ResultPodium
          winners={winners}
          players={players}
          summary={state.statusMessage}
          onReturnToLobby={onExitToLobby}
          isHost
        />
      </div>
    );
  }

  if (state.phase === 'TEAM_SETUP') {
    const redReady = state.teams.RED.length >= 2 && Boolean(state.spymasters.RED);
    const blueReady = state.teams.BLUE.length >= 2 && Boolean(state.spymasters.BLUE);

    return (
      <div className="mx-auto flex h-full max-w-5xl flex-col justify-center gap-6 py-4">
        <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-7 text-center shadow-card">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-rose-400/30 bg-rose-500/10 px-4 py-1 font-mono text-xs font-bold uppercase tracking-widest text-rose-300">
            <Users className="h-4 w-4" />
            Mission Briefing • Squad Setup
          </div>
          <h2 className="font-display text-3xl font-extrabold text-white sm:text-4xl">
            Assign Spymasters &amp; Teams
          </h2>
          <p className="mt-2 text-base text-slate-300">
            Use your phones to switch teams or claim Spymaster.{' '}
            <span
              className={`font-bold ${
                state.startingTeam === 'RED' ? 'text-rose-300' : 'text-sky-300'
              }`}
            >
              {state.startingTeam === 'RED' ? 'Red Team' : 'Blue Team'} goes first
            </span>{' '}
            with 9 agents on the board.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <TeamRosterCard
            team="RED"
            memberIds={state.teams.RED}
            spymasterId={state.spymasters.RED}
            players={players}
            isActive={state.startingTeam === 'RED'}
          />
          <TeamRosterCard
            team="BLUE"
            memberIds={state.teams.BLUE}
            spymasterId={state.spymasters.BLUE}
            players={players}
            isActive={state.startingTeam === 'BLUE'}
          />
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 px-6 py-4 text-center text-sm font-medium text-slate-300">
          {redReady && blueReady
            ? 'Both squads are ready! Any player can tap "Lock Teams & Start Mission" on their phone.'
            : 'Each team needs at least 2 players (1 Spymaster + 1 Operative) to begin.'}
        </div>
      </div>
    );
  }

  const activeSpymaster = state.spymasters[state.activeTeam]
    ? players.find((p) => p.id === state.spymasters[state.activeTeam])
    : null;
  const isRedTurn = state.activeTeam === 'RED';

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {/* Top Scoreboard + Current Clue Banner */}
      <div className="grid min-w-0 grid-cols-1 items-center gap-3 lg:grid-cols-12">
        {/* Red Score */}
        <div
          className={`flex min-w-0 items-center justify-between rounded-2xl border px-5 py-3 lg:col-span-3 ${
            isRedTurn
              ? 'border-rose-400 bg-rose-500/15'
              : 'border-slate-800 bg-slate-900/80'
          }`}
        >
          <div>
            <div className="font-mono text-xs font-bold uppercase tracking-widest text-rose-300">
              Red Remaining
            </div>
            <div className="font-display text-xl font-extrabold text-white">
              {isRedTurn ? 'ACTIVE TURN' : 'STANDBY'}
            </div>
          </div>
          <div className="font-display text-4xl font-black text-rose-300">
            {state.remaining.RED}
          </div>
        </div>

        {/* Center Clue Banner */}
        <div
          className={`flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl border px-6 py-3 lg:col-span-6 ${
            isRedTurn
              ? 'border-rose-400/60 bg-slate-900/90'
              : 'border-sky-400/60 bg-slate-900/90'
          }`}
        >
          {state.phase === 'GUESSING' && state.currentClue ? (
            <div className="flex w-full min-w-0 items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <Sparkles
                  className={`h-6 w-6 shrink-0 ${
                    isRedTurn ? 'text-rose-400' : 'text-sky-400'
                  }`}
                />
                <div>
                  <div className="font-mono text-[11px] font-bold uppercase tracking-widest text-slate-400">
                    Current Clue
                  </div>
                  <div className="font-display text-3xl font-black tracking-wide text-white sm:text-4xl">
                    {state.currentClue.word}{' '}
                    <span
                      className={isRedTurn ? 'text-rose-400' : 'text-sky-400'}
                    >
                      : {state.currentClue.count}
                    </span>
                  </div>
                </div>
              </div>
              <div className="shrink-0 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-right font-mono">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Guesses Used
                </div>
                <div className="text-lg font-bold text-white">
                  {state.currentClue.guessesUsed} /{' '}
                  {state.currentClue.maxGuesses ?? '∞'}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex w-full min-w-0 items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="shrink-0 text-2xl">
                  {activeSpymaster?.avatar ?? <Shield className="h-6 w-6 text-slate-400" />}
                </span>
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-bold uppercase tracking-widest text-slate-400">
                    Spymaster Encoding Clue
                  </div>
                  <div className="font-display text-xl font-extrabold text-white sm:text-2xl">
                    {activeSpymaster?.name ?? (isRedTurn ? 'Red' : 'Blue')}{' '}
                    <span
                      className={isRedTurn ? 'text-rose-300' : 'text-sky-300'}
                    >
                      ({isRedTurn ? 'RED' : 'BLUE'})
                    </span>
                  </div>
                </div>
              </div>
              <CountdownRing alarmAt={alarmAt} label="Clue" />
            </div>
          )}
        </div>

        {/* Blue Score */}
        <div
          className={`flex min-w-0 items-center justify-between rounded-2xl border px-5 py-3 lg:col-span-3 ${
            !isRedTurn
              ? 'border-sky-400 bg-sky-500/15'
              : 'border-slate-800 bg-slate-900/80'
          }`}
        >
          <div>
            <div className="font-mono text-xs font-bold uppercase tracking-widest text-sky-300">
              Blue Remaining
            </div>
            <div className="font-display text-xl font-extrabold text-white">
              {!isRedTurn ? 'ACTIVE TURN' : 'STANDBY'}
            </div>
          </div>
          <div className="font-display text-4xl font-black text-sky-300">
            {state.remaining.BLUE}
          </div>
        </div>
      </div>

      {/* Main 5x5 Board + Right Sidebar */}
      <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="relative flex min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-3xl border border-amber-900/50 bg-slate-900 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.7)] lg:col-span-9">
          <img
            src="/boards/codenames-bg.webp"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55"
          />
          <div className="relative z-10 grid min-h-0 min-w-0 flex-1 grid-cols-5 gap-2.5 sm:gap-3">
            {state.board.map((card, idx) => {
              const revealed = card.revealed;
              return (
                <motion.div
                  key={`${card.word}-${idx}`}
                  layout
                  initial={false}
                  animate={{ scale: revealed ? [1, 1.04, 1] : 1 }}
                  transition={{ duration: 0.25 }}
                  className={`relative flex min-w-0 flex-col items-center justify-center overflow-hidden rounded-2xl border-2 px-2 py-3 text-center shadow-[0_6px_14px_rgba(0,0,0,0.45)] transition-colors ${
                    revealed
                      ? getRevealedCardClasses(card.role)
                      : 'border-[#d6c7a9]/60 bg-gradient-to-br from-[#f5eedc] to-[#e4d5b7] text-slate-950 shadow-[0_6px_14px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.85)]'
                  }`}
                >
                  {!revealed && (
                    <span className="pointer-events-none absolute inset-1.5 rounded-xl border border-amber-950/15" />
                  )}
                  {revealed && (
                    <span className="mb-1 inline-flex items-center gap-1 rounded bg-black/25 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-widest opacity-90">
                      {card.role === 'ASSASSIN' ? (
                        <Skull className="h-3.5 w-3.5" />
                      ) : (
                        <UserCheck className="h-3 w-3" />
                      )}
                      {getRoleTag(card.role)}
                    </span>
                  )}
                  <span
                    className={`relative z-10 font-display text-sm font-black uppercase tracking-wide sm:text-base xl:text-lg ${
                      revealed && card.role !== 'ASSASSIN'
                        ? 'opacity-95'
                        : ''
                    }`}
                  >
                    {card.word}
                  </span>
                </motion.div>
              );
            })}
          </div>

          {/* Live Status Bar */}
          <div className="relative z-10 flex items-center gap-2 rounded-2xl border border-slate-700/70 bg-slate-950/88 px-4 py-2.5 text-sm font-medium text-slate-200 backdrop-blur-sm">
            <Shield
              className={`h-4 w-4 shrink-0 ${
                isRedTurn ? 'text-rose-400' : 'text-sky-400'
              }`}
            />
            <span>{state.statusMessage}</span>
          </div>
        </div>

        {/* Sidebar: Squads & Clue History */}
        <div className="flex min-w-0 flex-col gap-3 overflow-hidden lg:col-span-3">
          <TeamRosterCard
            team="RED"
            memberIds={state.teams.RED}
            spymasterId={state.spymasters.RED}
            players={players}
            isActive={isRedTurn}
            remaining={state.remaining.RED}
          />
          <TeamRosterCard
            team="BLUE"
            memberIds={state.teams.BLUE}
            spymasterId={state.spymasters.BLUE}
            players={players}
            isActive={!isRedTurn}
            remaining={state.remaining.BLUE}
          />

          <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="mb-2 font-mono text-xs font-bold uppercase tracking-widest text-slate-400">
              Clue Log
            </div>
            {state.clueHistory.length === 0 ? (
              <p className="text-xs text-slate-400">No clues transmitted yet.</p>
            ) : (
              <div className="space-y-1.5">
                {[...state.clueHistory]
                  .slice(-5)
                  .reverse()
                  .map((entry, idx) => (
                    <div
                      key={`${entry.word}-${idx}`}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs"
                    >
                      <span
                        className={`font-display font-bold ${
                          entry.team === 'RED'
                            ? 'text-rose-300'
                            : 'text-sky-300'
                        }`}
                      >
                        {entry.word}
                      </span>
                      <span className="font-mono font-bold text-slate-300">
                        {entry.count}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
