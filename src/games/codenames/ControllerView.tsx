import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Send,
  Shield,
  Skull,
  SkipForward
} from 'lucide-react';
import type {
  CardRole,
  CodenamesAction,
  CodenamesPrivateView,
  CodenamesPublicView
} from '../../../shared/games/codenames/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { CountdownRing } from '../../components/kit/CountdownRing.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

function keyCellClasses(role: CardRole, revealed: boolean): string {
  const opacity = revealed ? 'opacity-40 ring-1 ring-white/40' : '';
  switch (role) {
    case 'RED':
      return `border-rose-400 bg-rose-500/30 text-rose-100 ${opacity}`;
    case 'BLUE':
      return `border-sky-400 bg-sky-500/30 text-sky-100 ${opacity}`;
    case 'NEUTRAL':
      return `border-amber-200/35 bg-amber-200/15 text-amber-100 ${opacity}`;
    case 'ASSASSIN':
      return `border-rose-600 bg-slate-950 text-rose-400 ${opacity}`;
  }
}

function publicCellClasses(
  role: CardRole | null,
  revealed: boolean,
  canTap: boolean
): string {
  if (revealed) {
    switch (role) {
      case 'RED':
        return 'border-rose-400 bg-rose-500/30 text-rose-100';
      case 'BLUE':
        return 'border-sky-400 bg-sky-500/30 text-sky-100';
      case 'NEUTRAL':
        return 'border-amber-200/30 bg-amber-200/10 text-amber-100/70';
      case 'ASSASSIN':
        return 'border-rose-600 bg-slate-950 text-rose-400';
      default:
        return 'border-slate-700 bg-slate-900 text-slate-300';
    }
  }

  if (canTap) {
    return 'tactile-btn border-slate-600 bg-slate-900 text-white hover:border-cyan-400 active:border-cyan-300 active:bg-slate-800';
  }
  return 'border-slate-800 bg-slate-950/80 text-slate-300';
}

export const CodenamesControllerView: React.FC<
  ControllerGameViewProps<CodenamesPublicView, CodenamesPrivateView, CodenamesAction>
> = ({
  publicState,
  privateState,
  players,
  winners,
  isVip,
  alarmAt,
  dispatch,
  onReturnToLobby
}) => {
  const [clueWord, setClueWord] = useState('');
  const [clueCount, setClueCount] = useState<number>(1);
  const [hideKey, setHideKey] = useState(false);
  const wasMyTurnRef = useRef(false);

  useEffect(() => {
    const isNow = Boolean(privateState?.isMyTurn);
    if (isNow && !wasMyTurnRef.current) {
      triggerHaptic('turn');
    }
    wasMyTurnRef.current = isNow;
  }, [privateState?.isMyTurn]);

  useEffect(() => {
    if (publicState?.phase === 'GIVE_CLUE') {
      setClueWord('');
    }
  }, [publicState?.phase, publicState?.activeTeam]);

  const clueValidationError = useMemo(() => {
    if (!publicState) return null;
    const trimmed = clueWord.trim();
    if (!trimmed) return null;
    if (/\s/.test(trimmed)) return 'Clue must be a single word (no spaces).';
    if (trimmed.length > 24) return 'Clue must be 24 characters or fewer.';
    const upper = trimmed.toUpperCase();
    if (
      publicState.board.some(
        (card) => !card.revealed && card.word.toUpperCase() === upper
      )
    ) {
      return `"${upper}" is still unrevealed on the board.`;
    }
    return null;
  }, [clueWord, publicState]);

  if (!publicState || !privateState) return null;

  if (publicState.phase === 'FINISHED' && winners) {
    return (
      <div className="flex flex-1 flex-col justify-center">
        <ResultPodium
          winners={winners}
          players={players}
          summary={publicState.statusMessage}
          onReturnToLobby={isVip ? onReturnToLobby : undefined}
        />
      </div>
    );
  }

  const isRed = privateState.myTeam === 'RED';
  const myTeamName = isRed ? 'Red Team' : 'Blue Team';
  const otherTeamName = isRed ? 'Blue Team' : 'Red Team';

  if (publicState.phase === 'TEAM_SETUP') {
    const redNames = publicState.teams.RED.map(
      (id) => players.find((p) => p.id === id)?.name ?? 'Player'
    );
    const blueNames = publicState.teams.BLUE.map(
      (id) => players.find((p) => p.id === id)?.name ?? 'Player'
    );
    const redSpyName =
      players.find((p) => p.id === publicState.spymasters.RED)?.name ?? 'None';
    const blueSpyName =
      players.find((p) => p.id === publicState.spymasters.BLUE)?.name ?? 'None';

    return (
      <div className="flex min-h-0 flex-1 flex-col justify-between gap-4">
        <div
          className={`rounded-3xl border-2 p-5 ${
            isRed
              ? 'border-rose-400 bg-rose-500/15'
              : 'border-sky-400 bg-sky-500/15'
          }`}
        >
          <div className="font-mono text-xs font-bold uppercase tracking-widest text-slate-300">
            Your Assignment
          </div>
          <div className="mt-1 font-display text-3xl font-black text-white">
            {myTeamName}
          </div>
          <div className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-slate-950/70 px-3 py-1 font-mono text-xs font-bold uppercase text-slate-200">
            {privateState.isSpymaster ? (
              <>
                <Eye className="h-3.5 w-3.5 text-amber-300" />
                Spymaster
              </>
            ) : (
              <>
                <Shield className="h-3.5 w-3.5 text-cyan-300" />
                Field Operative
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap');
              dispatch({ type: 'SWITCH_TEAM' });
            }}
            className="tactile-btn flex min-h-[54px] w-full touch-manipulation select-none items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 font-display text-base font-bold text-white"
          >
            <ArrowLeftRight className="h-5 w-5 text-cyan-300" />
            Switch to {otherTeamName}
          </button>

          <button
            type="button"
            disabled={privateState.isSpymaster}
            onClick={() => {
              triggerHaptic('tap');
              dispatch({ type: 'BECOME_SPYMASTER' });
            }}
            className="tactile-btn flex min-h-[54px] w-full touch-manipulation select-none items-center justify-center gap-2 rounded-2xl border border-amber-400/50 bg-amber-400/10 px-4 py-3 font-display text-base font-bold text-amber-200 disabled:opacity-45"
          >
            <Eye className="h-5 w-5" />
            {privateState.isSpymaster ? 'You Are Spymaster' : 'Claim Spymaster'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 p-4 text-xs">
          <div>
            <div className="font-display text-sm font-bold text-rose-300">
              Red ({redNames.length})
            </div>
            <div className="mt-1 text-slate-400">Spy: {redSpyName}</div>
            <div className="mt-1 truncate text-slate-300">
              {redNames.join(', ')}
            </div>
          </div>
          <div>
            <div className="font-display text-sm font-bold text-sky-300">
              Blue ({blueNames.length})
            </div>
            <div className="mt-1 text-slate-400">Spy: {blueSpyName}</div>
            <div className="mt-1 truncate text-slate-300">
              {blueNames.join(', ')}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          {!privateState.canLockTeams && (
            <p className="text-center text-xs text-amber-300">
              Each team needs at least 2 players (1 Spymaster + 1 Operative).
            </p>
          )}
          <button
            type="button"
            disabled={!privateState.canLockTeams}
            onClick={() => {
              triggerHaptic('turn');
              dispatch({ type: 'LOCK_TEAMS' });
            }}
            className="tactile-btn flex min-h-[58px] w-full touch-manipulation select-none items-center justify-center gap-2 rounded-2xl bg-rose-400 px-5 py-4 font-display text-lg font-black text-slate-950 shadow-neon disabled:opacity-40"
          >
            <Lock className="h-5 w-5" />
            Lock Teams &amp; Start
          </button>
        </div>
      </div>
    );
  }

  const activeIsRed = publicState.activeTeam === 'RED';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Compact Header: My Team + Remaining Counters + Timer */}
      <div className="flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-3 w-3 shrink-0 rounded-full ${
              isRed ? 'bg-rose-400' : 'bg-sky-400'
            }`}
          />
          <div className="min-w-0">
            <div
              className={`truncate font-display text-sm font-extrabold ${
                isRed ? 'text-rose-300' : 'text-sky-300'
              }`}
            >
              {myTeamName} • {privateState.isSpymaster ? 'Spymaster' : 'Operative'}
            </div>
            <div className="font-mono text-[11px] text-slate-400">
              Red {publicState.remaining.RED} • Blue {publicState.remaining.BLUE}
            </div>
          </div>
        </div>
        <CountdownRing alarmAt={alarmAt} />
      </div>

      {/* SPYMASTER VIEW */}
      {privateState.isSpymaster && (
        <>
          {/* Privacy toggle + 5x5 Color-Coded Mini KeyMap */}
          <div className="rounded-3xl border border-slate-800 bg-slate-900/85 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-xs font-bold uppercase tracking-widest text-amber-300">
                Spymaster Key Map
              </span>
              <button
                type="button"
                onClick={() => setHideKey((v) => !v)}
                className="inline-flex touch-manipulation select-none items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-semibold text-slate-300"
              >
                {hideKey ? (
                  <>
                    <Eye className="h-3.5 w-3.5" /> Show Key
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3.5 w-3.5" /> Hide Key
                  </>
                )}
              </button>
            </div>

            {hideKey ? (
              <button
                type="button"
                onClick={() => setHideKey(false)}
                className="flex h-44 w-full touch-manipulation select-none items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-950/80 font-display text-base font-bold text-slate-400"
              >
                Key Shielded — Tap to Peek
              </button>
            ) : (
              <div className="grid min-w-0 grid-cols-5 gap-1.5">
                {publicState.board.map((card, idx) => {
                  const role = privateState.keyMap?.[idx] ?? 'NEUTRAL';
                  return (
                    <div
                      key={`${card.word}-${idx}`}
                      className={`relative flex min-h-[44px] min-w-0 flex-col items-center justify-center rounded-xl border px-1 py-1 text-center ${keyCellClasses(
                        role,
                        card.revealed
                      )}`}
                    >
                      {card.revealed && (
                        <Check className="absolute right-1 top-0.5 h-3 w-3 opacity-80" />
                      )}
                      {role === 'ASSASSIN' && (
                        <Skull className="mb-0.5 h-3 w-3 text-rose-400" />
                      )}
                      <span className="w-full break-words font-display text-[9px] font-bold leading-tight sm:text-[10px]">
                        {card.word}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Clue Input Form (when active Spymaster in GIVE_CLUE) */}
          {privateState.canGiveClue ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = clueWord.trim();
                if (!trimmed || clueValidationError) return;
                triggerHaptic('tap');
                dispatch({
                  type: 'SUBMIT_CLUE',
                  word: trimmed,
                  count: clueCount
                });
              }}
              className="flex flex-1 flex-col justify-between gap-3 rounded-3xl border border-rose-400/40 bg-slate-900/90 p-4"
            >
              <div>
                <div className="font-mono text-xs font-bold uppercase tracking-widest text-rose-300">
                  Your Turn • Transmit Clue
                </div>
                <input
                  type="text"
                  value={clueWord}
                  onChange={(e) => setClueWord(e.target.value.toUpperCase())}
                  placeholder="ENTER 1 WORD..."
                  maxLength={24}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  className="mt-2 w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3.5 font-display text-xl font-black uppercase tracking-wide text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
                />
                {clueValidationError && (
                  <p className="mt-1.5 text-xs font-semibold text-rose-400">
                    {clueValidationError}
                  </p>
                )}
              </div>

              <div>
                <div className="mb-1.5 font-mono text-xs font-bold uppercase tracking-wider text-slate-400">
                  Target Count (0–9)
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap');
                        setClueCount(num);
                      }}
                      className={`tactile-btn min-h-[44px] touch-manipulation select-none rounded-xl border font-display text-lg font-black ${
                        clueCount === num
                          ? 'border-cyan-300 bg-cyan-400 text-slate-950 shadow-neon'
                          : 'border-slate-700 bg-slate-950 text-slate-200'
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={!clueWord.trim() || Boolean(clueValidationError)}
                className="tactile-btn flex min-h-[54px] w-full touch-manipulation select-none items-center justify-center gap-2 rounded-2xl bg-rose-400 px-5 py-3.5 font-display text-lg font-black text-slate-950 shadow-neon disabled:opacity-40"
              >
                <Send className="h-5 w-5" />
                Transmit Clue ({clueWord.trim() || '—'} : {clueCount})
              </button>
            </form>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-slate-800 bg-slate-900/75 p-5 text-center">
              {publicState.currentClue ? (
                <>
                  <div className="font-mono text-xs font-bold uppercase tracking-widest text-slate-400">
                    Active Clue
                  </div>
                  <div className="mt-1 font-display text-3xl font-black text-white">
                    {publicState.currentClue.word} : {publicState.currentClue.count}
                  </div>
                  <p className="mt-2 text-sm text-slate-300">
                    {publicState.activeTeam === privateState.myTeam
                      ? 'Keep a poker face while your Operatives tap!'
                      : 'Opposing team is guessing.'}
                  </p>
                </>
              ) : (
                <p className="text-sm font-medium text-slate-300">
                  {publicState.statusMessage}
                </p>
              )}
            </div>
          )}
        </>
      )}

      {/* OPERATIVE VIEW */}
      {!privateState.isSpymaster && (
        <>
          <div
            className={`rounded-2xl border px-4 py-3 text-center ${
              privateState.canGuess
                ? activeIsRed
                  ? 'border-rose-400 bg-rose-500/15'
                  : 'border-sky-400 bg-sky-500/15'
                : 'border-slate-800 bg-slate-900/80'
            }`}
          >
            {publicState.phase === 'GUESSING' && publicState.currentClue ? (
              <div>
                <div className="font-mono text-[11px] font-bold uppercase tracking-widest text-slate-300">
                  {privateState.canGuess
                    ? 'Tap a Codename to Guess!'
                    : `${activeIsRed ? 'Red' : 'Blue'} Team Guessing`}
                </div>
                <div className="mt-0.5 font-display text-2xl font-black text-white">
                  {publicState.currentClue.word}{' '}
                  <span
                    className={activeIsRed ? 'text-rose-300' : 'text-sky-300'}
                  >
                    : {publicState.currentClue.count}
                  </span>
                  <span className="ml-3 font-mono text-xs font-bold text-slate-300">
                    ({publicState.currentClue.guessesUsed}/
                    {publicState.currentClue.maxGuesses ?? '∞'})
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-sm font-semibold text-slate-200">
                {publicState.statusMessage}
              </div>
            )}
          </div>

          {/* 5x5 Tappable Board */}
          <div className="grid min-h-0 min-w-0 flex-1 grid-cols-5 gap-1.5">
            {publicState.board.map((card, idx) => {
              const canTap = !card.revealed && privateState.canGuess;
              return (
                <button
                  key={`${card.word}-${idx}`}
                  type="button"
                  disabled={!canTap}
                  onClick={() => {
                    if (!canTap) return;
                    triggerHaptic('tap');
                    dispatch({ type: 'TAP_CARD', index: idx });
                  }}
                  className={`flex min-h-[54px] min-w-0 touch-manipulation select-none flex-col items-center justify-center rounded-xl border px-1 py-1.5 text-center transition-all ${publicCellClasses(
                    card.role,
                    card.revealed,
                    canTap
                  )}`}
                >
                  {card.revealed && card.role === 'ASSASSIN' && (
                    <Skull className="mb-0.5 h-3.5 w-3.5 text-rose-400" />
                  )}
                  <span className="w-full break-words font-display text-[10px] font-bold leading-tight sm:text-xs">
                    {card.word}
                  </span>
                </button>
              );
            })}
          </div>

          {privateState.canGuess && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                dispatch({ type: 'END_GUESSING' });
              }}
              className="tactile-btn flex min-h-[54px] w-full touch-manipulation select-none items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-800 px-5 py-3.5 font-display text-base font-bold text-white"
            >
              <SkipForward className="h-5 w-5 text-amber-300" />
              End Guessing
            </button>
          )}
        </>
      )}
    </div>
  );
};
