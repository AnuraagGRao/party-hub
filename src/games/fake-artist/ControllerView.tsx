import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Brush,
  Eye,
  EyeOff,
  RefreshCw,
  Send
} from 'lucide-react';
import type {
  FakeArtistAction,
  FakeArtistPrivateView,
  FakeArtistPublicView
} from '../../../shared/games/fake-artist/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { CountdownRing } from '../../components/kit/CountdownRing.tsx';
import { DrawCanvas } from '../../components/kit/DrawCanvas.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { VoteGrid } from '../../components/kit/VoteGrid.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

export const FakeArtistControllerView: React.FC<
  ControllerGameViewProps<
    FakeArtistPublicView,
    FakeArtistPrivateView,
    FakeArtistAction
  >
> = ({
  publicState,
  privateState,
  me,
  players,
  winners,
  isVip,
  alarmAt,
  dispatch,
  sendStrokePreview,
  onReturnToLobby
}) => {
  const [hidden, setHidden] = useState(false);
  const [guessText, setGuessText] = useState('');
  const wasTurnRef = useRef(false);

  const isActionTurn = Boolean(
    privateState?.isMyDrawTurn || privateState?.canGuessSubject
  );

  useEffect(() => {
    if (isActionTurn && !wasTurnRef.current) {
      triggerHaptic('turn');
    }
    wasTurnRef.current = isActionTurn;
  }, [isActionTurn]);

  useEffect(() => {
    if (publicState?.phase === 'DRAWING') {
      setGuessText('');
    }
  }, [publicState?.phase, publicState?.roundNumber]);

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

  const currentDrawer = publicState.currentDrawerId
    ? players.find((p) => p.id === publicState.currentDrawerId)
    : null;

  const handleGuessSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = guessText.trim();
    if (!trimmed) return;
    triggerHaptic('tap');
    dispatch({ type: 'GUESS_SUBJECT', guess: trimmed });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between gap-4">
      {/* Secret Role Peek Card */}
      <button
        type="button"
        onClick={() => {
          triggerHaptic('tap');
          setHidden((h) => !h);
        }}
        className={`touch-manipulation select-none rounded-3xl border-2 p-4 text-left transition-all ${
          hidden
            ? 'border-slate-700 bg-slate-900'
            : privateState.isFakeArtist
            ? 'border-rose-500 bg-rose-500/15'
            : 'border-lime-400 bg-lime-400/10'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-bold uppercase tracking-widest text-slate-300">
            Category: {privateState.category}
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
            {hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            {hidden ? 'Tap to Peek' : 'Tap to Hide'}
          </span>
        </div>

        {hidden ? (
          <div className="py-3 text-center font-display text-base font-bold text-slate-400">
            Screen Shielded — Tap to reveal your role
          </div>
        ) : privateState.isFakeArtist ? (
          <div className="mt-2">
            <div className="font-display text-xl font-extrabold text-rose-300">
              You are the fake artist
            </div>
            <p className="mt-0.5 text-xs text-rose-100/80">
              You only know the category. Improvise a stroke that blends right in!
            </p>
          </div>
        ) : (
          <div className="mt-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-lime-300">
              Secret Word
            </div>
            <div className="font-display text-2xl font-extrabold text-white">
              {privateState.secretWord}
            </div>
          </div>
        )}
      </button>

      {/* DRAWING PHASE */}
      {publicState.phase === 'DRAWING' && (
        <div className="flex min-h-0 flex-1 flex-col justify-center gap-3">
          <div
            className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-bold ${
              privateState.isMyDrawTurn
                ? 'border-lime-400 bg-lime-400/15 text-lime-200 shadow-neon'
                : 'border-slate-800 bg-slate-900/80 text-slate-300'
            }`}
          >
            <div className="flex items-center gap-2">
              <Brush
                className="h-4 w-4 shrink-0"
                style={{
                  color: privateState.isMyDrawTurn
                    ? privateState.myColor
                    : currentDrawer?.color ?? '#94a3b8'
                }}
              />
              <span>
                {privateState.isMyDrawTurn
                  ? 'Your Turn! Draw 1 continuous stroke'
                  : `${currentDrawer?.name ?? 'Artist'} is drawing...`}
              </span>
            </div>
            <span className="shrink-0 font-mono text-xs text-slate-300">
              Pass {publicState.currentPass}/{publicState.totalPasses}
            </span>
          </div>

          <div className="mx-auto w-full min-w-0 max-w-[min(100%,28rem)] touch-none select-none landscape:max-w-[min(100%,240px)]">
            <DrawCanvas
              color={privateState.myColor}
              existingStrokes={publicState.strokes}
              disabled={!privateState.isMyDrawTurn}
              onPreviewStroke={(points) => sendStrokePreview?.(points)}
              onSubmitStroke={(stroke) => {
                triggerHaptic('tap');
                dispatch({ type: 'SUBMIT_STROKE', points: stroke.points });
              }}
            />
          </div>

          {isVip && publicState.strokes.length === 0 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                dispatch({ type: 'REROLL_SUBJECT' });
              }}
              className="inline-flex touch-manipulation select-none items-center justify-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-900 py-3 text-xs font-semibold text-slate-300"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reroll Subject &amp; Fake Artist
            </button>
          )}
        </div>
      )}

      {/* VOTING PHASE */}
      {publicState.phase === 'VOTING' && (
        <div className="flex flex-1 flex-col justify-center space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              Vote for the Fake Artist ({publicState.voteCount}/
              {publicState.totalVoters})
            </span>
            <CountdownRing alarmAt={alarmAt} />
          </div>
          <VoteGrid
            candidates={players.filter((p) =>
              publicState.turnOrder.includes(p.id)
            )}
            selectedId={privateState.myVote}
            excludeSelfId={me.id}
            onVote={(targetPlayerId) =>
              dispatch({ type: 'CAST_VOTE', targetPlayerId })
            }
          />
        </div>
      )}

      {/* FAKE ARTIST FINAL GUESS PHASE */}
      {publicState.phase === 'FAKE_GUESS' && (
        <div className="flex flex-1 flex-col justify-center space-y-3">
          {privateState.canGuessSubject ? (
            <form onSubmit={handleGuessSubmit} className="space-y-3">
              <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-center">
                <div className="font-display text-lg font-extrabold text-rose-300">
                  You were caught!
                </div>
                <p className="mt-1 text-xs text-slate-200">
                  Guess the secret subject in &ldquo;{privateState.category}&rdquo; to
                  steal the round!
                </p>
              </div>
              <input
                type="text"
                value={guessText}
                onChange={(e) => setGuessText(e.target.value)}
                placeholder="Type your guess..."
                autoFocus
                maxLength={64}
                className="w-full rounded-2xl border-2 border-slate-700 bg-slate-950 px-4 py-4 font-display text-lg font-bold text-white placeholder:text-slate-400 focus:border-lime-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={guessText.trim().length === 0}
                className="tactile-btn flex w-full touch-manipulation select-none items-center justify-center gap-2 rounded-2xl bg-lime-400 py-4 font-display text-lg font-extrabold text-slate-950 shadow-neon disabled:opacity-40"
              >
                <Send className="h-5 w-5" />
                Submit Guess
              </button>
            </form>
          ) : (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 text-center text-sm text-slate-300">
              Fake Artist was caught! Waiting for{' '}
              <strong className="text-white">
                {players.find((p) => p.id === publicState.revealedFakeArtistId)
                  ?.name ?? 'them'}
              </strong>{' '}
              to guess the secret subject...
            </div>
          )}
        </div>
      )}

      {/* ROUND END PHASE */}
      {publicState.phase === 'ROUND_END' && (
        <div className="flex flex-1 flex-col justify-center space-y-4">
          {publicState.revealedSecretWord && (
            <div className="rounded-2xl border border-lime-400/40 bg-lime-400/10 p-4 text-center">
              <div className="font-mono text-xs font-bold uppercase tracking-widest text-lime-300">
                Secret Subject Was
              </div>
              <div className="mt-1 font-display text-2xl font-extrabold text-white">
                {publicState.revealedSecretWord}
              </div>
            </div>
          )}
          <div className="rounded-2xl border border-slate-700 bg-slate-900/80 p-4 text-sm text-slate-200">
            {publicState.roundSummary}
          </div>
          {isVip ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('turn');
                dispatch({ type: 'NEXT_ROUND' });
              }}
              className="tactile-btn flex w-full touch-manipulation select-none items-center justify-center gap-2 rounded-2xl bg-lime-400 py-4 font-display text-lg font-extrabold text-slate-950 shadow-neon"
            >
              Next Round
              <ArrowRight className="h-5 w-5" />
            </button>
          ) : (
            <div className="text-center text-xs text-slate-400">
              Waiting for VIP to start the next round...
            </div>
          )}
        </div>
      )}
    </div>
  );
};
