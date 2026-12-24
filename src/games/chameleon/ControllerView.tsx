import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, RefreshCw, ArrowRight, CheckCircle2 } from 'lucide-react';
import type {
  ChameleonAction,
  ChameleonPrivateView,
  ChameleonPublicView
} from '../../../shared/games/chameleon/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { VoteGrid } from '../../components/kit/VoteGrid.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

export const ChameleonControllerView: React.FC<
  ControllerGameViewProps<ChameleonPublicView, ChameleonPrivateView, ChameleonAction>
> = ({
  publicState,
  privateState,
  me,
  players,
  winners,
  isVip,
  dispatch,
  onReturnToLobby
}) => {
  const [hidden, setHidden] = useState(false);
  const wasSpeakerRef = useRef(false);

  useEffect(() => {
    const isNow = Boolean(privateState?.isMyClueTurn);
    if (isNow && !wasSpeakerRef.current) {
      triggerHaptic('turn');
    }
    wasSpeakerRef.current = isNow;
  }, [privateState?.isMyClueTurn]);

  if (!publicState || !privateState) return null;

  if (publicState.phase === 'FINISHED' && winners) {
    return (
      <div className="flex flex-1 flex-col justify-center">
        <ResultPodium
          winners={winners}
          players={players}
          summary={publicState.roundSummary}
          onReturnToLobby={isVip ? onReturnToLobby : undefined}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between gap-4">
      {/* Secret Role Card (Tap to hide from couch neighbors) */}
      <button
        type="button"
        onClick={() => setHidden((h) => !h)}
        className={`touch-manipulation select-none rounded-3xl border-2 p-5 text-left transition-all ${
          hidden
            ? 'border-slate-700 bg-slate-900'
            : privateState.isChameleon
            ? 'border-rose-500 bg-rose-500/15'
            : 'border-emerald-400 bg-emerald-500/15'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="font-mono text-xs font-bold uppercase tracking-widest text-slate-300">
            Topic: {privateState.topic}
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
            {hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            {hidden ? 'Tap to Peek' : 'Tap to Hide'}
          </span>
        </div>

        {hidden ? (
          <div className="py-5 text-center font-display text-lg font-bold text-slate-400">
            Screen Shielded — Tap to reveal your role
          </div>
        ) : privateState.isChameleon ? (
          <div className="mt-3">
            <div className="font-display text-2xl font-extrabold text-rose-300">
              You are the chameleon
            </div>
            <p className="mt-1 text-sm text-rose-100/80">
              You don&apos;t know the secret word. Listen carefully and blend in!
            </p>
          </div>
        ) : (
          <div className="mt-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              Secret Word
            </div>
            <div className="font-display text-3xl font-extrabold text-white">
              {privateState.secretWord}
            </div>
          </div>
        )}
      </button>

      {/* Phase Action Zone */}
      {publicState.phase === 'CLUES' && (
        <div className="flex flex-1 flex-col justify-center gap-3">
          {privateState.isMyClueTurn ? (
            <button
              onClick={() => {
                triggerHaptic('tap');
                dispatch({ type: 'DONE_CLUE' });
              }}
              className="tactile-btn flex w-full touch-manipulation select-none items-center justify-center gap-2 rounded-3xl bg-cyan-400 py-6 font-display text-xl font-extrabold text-slate-950 shadow-neon"
            >
              <CheckCircle2 className="h-6 w-6" />
              I Gave My 1-Word Clue
            </button>
          ) : (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 text-center text-sm text-slate-300">
              Listen to{' '}
              <strong className="text-white">
                {players.find((p) => p.id === publicState.currentSpeakerId)?.name ??
                  'the speaker'}
              </strong>{' '}
              give their clue!
            </div>
          )}

          {isVip && publicState.currentSpeakerId === publicState.turnOrder[0] && (
            <button
              onClick={() => dispatch({ type: 'REROLL_TOPIC' })}
              className="inline-flex touch-manipulation select-none items-center justify-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-900 py-3 text-xs font-semibold text-slate-300"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reroll Topic &amp; Roles
            </button>
          )}
        </div>
      )}

      {publicState.phase === 'VOTING' && (
        <div className="space-y-3">
          <div className="text-center text-xs font-semibold uppercase tracking-wider text-amber-300">
            Tap who you think is the Chameleon ({publicState.voteCount}/
            {publicState.totalVoters})
          </div>
          <VoteGrid
            candidates={players.filter((p) => publicState.turnOrder.includes(p.id))}
            selectedId={privateState.myVote}
            excludeSelfId={me.id}
            onVote={(targetPlayerId) =>
              dispatch({ type: 'CAST_VOTE', targetPlayerId })
            }
          />
        </div>
      )}

      {publicState.phase === 'CHAMELEON_GUESS' && (
        <div className="space-y-3">
          {privateState.canGuessWord ? (
            <>
              <div className="text-center font-display text-base font-bold text-rose-300">
                You were caught! Tap the secret word to steal the round:
              </div>
              <div className="grid min-w-0 grid-cols-2 gap-2">
                {privateState.words.map((w, idx) => (
                  <button
                    key={w}
                    onClick={() => {
                      triggerHaptic('tap');
                      dispatch({ type: 'GUESS_WORD', wordIndex: idx });
                    }}
                    className="tactile-btn min-h-[48px] touch-manipulation select-none rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm font-bold text-white hover:border-rose-400"
                  >
                    {w}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-6 text-center text-sm text-slate-300">
              Waiting for the Chameleon&apos;s final guess...
            </div>
          )}
        </div>
      )}

      {publicState.phase === 'ROUND_END' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-700 bg-slate-900/80 p-4 text-sm text-slate-200">
            {publicState.roundSummary}
          </div>
          {isVip ? (
            <button
              onClick={() => {
                triggerHaptic('turn');
                dispatch({ type: 'NEXT_ROUND' });
              }}
              className="tactile-btn flex w-full touch-manipulation select-none items-center justify-center gap-2 rounded-2xl bg-emerald-400 py-4 font-display text-lg font-bold text-slate-950 shadow-neon"
            >
              Next Round
              <ArrowRight className="h-5 w-5" />
            </button>
          ) : (
            <div className="text-center text-xs text-slate-400">
              Waiting for VIP to deal the next round...
            </div>
          )}
        </div>
      )}
    </div>
  );
};
