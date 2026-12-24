import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bomb,
  EyeOff,
  Flame,
  Layers,
  Lock,
  Maximize2,
  ShieldAlert,
  ShieldCheck,
  Skull,
  Sparkles,
  Zap
} from 'lucide-react';
import {
  CARD_METADATA,
  getCardDisplay,
  getThemedArtUrl,
  type CardType,
  type ExplodingBabesPublicView
} from '../../../shared/games/exploding-babes/types.ts';
import type { HostGameViewProps } from '../registry.ts';
import { CardArtViewerModal, type InspectedCardData } from '../../components/kit/CardArtViewerModal.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { TurnBanner } from '../../components/kit/TurnBanner.tsx';
import { CountdownRing } from '../../components/kit/CountdownRing.tsx';
import { MemberAuthModal } from '../../components/kit/MemberAuthModal.tsx';
import { useMemberArtTier } from '../../lib/auth.ts';

function fallbackCardIcon(type: CardType) {
  switch (type) {
    case 'bomb':
      return <Bomb className="h-14 w-14 text-rose-400" />;
    case 'defuse':
      return <ShieldCheck className="h-14 w-14 text-emerald-400" />;
    case 'nope':
      return <ShieldAlert className="h-14 w-14 text-rose-400" />;
    case 'attack':
      return <Zap className="h-14 w-14 text-orange-400" />;
    case 'peek':
      return <Sparkles className="h-14 w-14 text-violet-400" />;
    case 'shuffle':
      return <Layers className="h-14 w-14 text-cyan-400" />;
    case 'favor':
      return <Flame className="h-14 w-14 text-amber-400" />;
    default:
      return <Sparkles className="h-14 w-14 text-pink-400" />;
  }
}

export const ExplodingBabesHostView: React.FC<
  HostGameViewProps<ExplodingBabesPublicView>
> = ({ state, players, winners, alarmAt, onExitToLobby }) => {
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});
  const [imgFallback, setImgFallback] = useState<Record<string, boolean>>({});
  const [authOpen, setAuthOpen] = useState(false);
  const [inspectedCard, setInspectedCard] = useState<InspectedCardData | null>(null);
  const { session, artTier, signIn, signOut, setArtTier } = useMemberArtTier();

  useEffect(() => {
    setImgFailed({});
    setImgFallback({});
  }, [state?.discardPileTop?.id, artTier]);

  useEffect(() => {
    if (!state?.artTheme) return;
    const back = new Image();
    back.src = `/cards/exploding-babes/${state.artTheme}/back.webp`;
    for (const meta of Object.values(CARD_METADATA)) {
      const url = getThemedArtUrl(meta.artKey, state.artTheme, artTier);
      if (url) {
        const img = new Image();
        img.src = url;
      }
    }
  }, [state?.artTheme, artTier]);

  if (!state) return null;

  if (state.phase === 'FINISHED' && winners && winners.length > 0) {
    return (
      <div className="flex h-full items-center justify-center py-6">
        <ResultPodium
          winners={winners}
          players={players}
          summary={state.lastEvent.text}
          onReturnToLobby={onExitToLobby}
          isHost
        />
      </div>
    );
  }

  const currentPlayer = players.find((p) => p.id === state.currentPlayerId);
  const bombRiskPct =
    state.drawPileCount > 0
      ? Math.min(
          100,
          Math.round((state.bombsInDeckCount / state.drawPileCount) * 100)
        )
      : 0;

  const riskColor =
    bombRiskPct >= 35
      ? 'bg-rose-500'
      : bombRiskPct >= 18
      ? 'bg-amber-400'
      : 'bg-pink-400';

  const topCard = state.discardPileTop;
  const topDisplay = topCard
    ? getCardDisplay(topCard.type, state.edition, state.tvSafeCensor, state.artTheme, artTier)
    : null;
  const activeTopImgUrl =
    topCard && topDisplay
      ? imgFallback[topCard.id] && topDisplay.fallbackImageUrl
        ? topDisplay.fallbackImageUrl
        : topDisplay.imageUrl
      : undefined;
  const showTopImg =
    Boolean(activeTopImgUrl) && !imgFailed[topCard?.id ?? ''];

  const pendingActor = state.pendingAction
    ? players.find((p) => p.id === state.pendingAction!.actorId)
    : null;
  const pendingDisplay = state.pendingAction
    ? getCardDisplay(
        state.pendingAction.displayCardType,
        state.edition,
        state.tvSafeCensor,
        state.artTheme,
        artTier
      )
    : null;

  const eventSplashUrl =
    state.lastEvent.tone === 'nope'
      ? getThemedArtUrl('nope', state.artTheme, artTier)
      : state.lastEvent.tone === 'danger'
      ? getThemedArtUrl('bomb', state.artTheme, artTier)
      : state.lastEvent.tone === 'success' && topCard
      ? activeTopImgUrl
      : undefined;

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left / Main Stage: Turn Banner, Deck + Tension Meter, Discard Pile, Live Action */}
      <div className="flex min-w-0 flex-col justify-between gap-5 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/75 p-6 shadow-card lg:col-span-8">
        {/* Top Row: Edition + Turn Banner + NOPE Countdown Ring */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <TurnBanner
              player={currentPlayer}
              subtitle={
                state.turnsRemaining > 1
                  ? `ATTACKED! Must survive ${state.turnsRemaining} turns`
                  : state.phase === 'DEFUSE_PENDING'
                  ? 'Drew a BOMB — Defusing!'
                  : state.phase === 'FAVOR_PICK'
                  ? 'Waiting for Favor card...'
                  : 'Play cards or Draw to end turn'
              }
            />
            {state.turnsRemaining > 1 && (
              <span className="rounded-2xl border border-orange-400/60 bg-orange-500/20 px-4 py-2 text-sm font-bold text-orange-300">
                {state.turnsRemaining} turns remaining
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full border border-slate-700 bg-slate-950/90 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              {state.artTheme}
            </span>
            <button
              type="button"
              data-tv-focus
              onClick={() => setAuthOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
                artTier === 'unclad'
                  ? 'border-pink-400/70 bg-pink-500/20 text-pink-200'
                  : 'border-slate-700 bg-slate-950/90 text-slate-300 hover:border-pink-400/60'
              }`}
              title="Member Art Tier"
            >
              {session.authenticated ? (
                <Flame className="h-3 w-3 text-pink-400" />
              ) : (
                <Lock className="h-3 w-3 text-slate-400" />
              )}
              {artTier === 'unclad' ? 'Unclad ON' : session.authenticated ? 'Standard' : 'Member Art'}
            </button>
            {state.topCardFaceUp && (
              <span className="rounded-full border border-rose-500 bg-rose-500/20 px-3 py-1.5 text-xs font-bold text-rose-300">
                Imploding card on top
              </span>
            )}
            {state.edition === 'spicy18' && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-pink-500/40 bg-pink-500/15 px-3.5 py-1.5 font-mono text-xs font-bold uppercase tracking-wider text-pink-300">
                <Flame className="h-3.5 w-3.5" />
                18+ After-Hours
                {state.tvSafeCensor && (
                  <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-slate-950/80 px-2 py-0.5 text-[10px] text-cyan-300">
                    <EyeOff className="h-3 w-3" />
                    TV Censor
                  </span>
                )}
              </span>
            )}

            {state.phase === 'NOPE_WINDOW' && (
              <CountdownRing alarmAt={alarmAt} label="NOPE WINDOW" />
            )}
          </div>
        </div>

        {/* Center Stage: Draw Pile + Bomb Danger Meter & Discard Pile */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 md:grid-cols-2">
          {/* Draw Pile + Tension Meter */}
          <div className="flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-slate-800 bg-slate-950/80 p-6">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold uppercase tracking-widest text-slate-400">
                Draw Pile
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-3 py-1 font-mono text-xs font-bold text-rose-300">
                <Bomb className="h-3.5 w-3.5" />
                {state.bombsInDeckCount} Bomb{state.bombsInDeckCount === 1 ? '' : 's'} Left
              </span>
            </div>

            <div className="my-4 flex flex-1 items-center justify-center">
              <div className="relative flex aspect-[2/3] w-44 items-center justify-center overflow-hidden rounded-2xl border-2 border-pink-400/50 bg-slate-950 shadow-[0_0_32px_rgba(244,114,182,0.22)] sm:w-52">
                <div className="absolute -right-2.5 -top-2.5 h-full w-full rounded-2xl border border-slate-700/60 bg-slate-900/40 -z-10" />
                <img
                  src={`/cards/exploding-babes/${state.artTheme}/back.webp`}
                  alt="Deck Back"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="absolute inset-0 h-full w-full object-cover opacity-55"
                />
                <div className="relative z-10 rounded-2xl border border-pink-400/35 bg-slate-950/75 px-5 py-3 text-center backdrop-blur-sm">
                  <div className="font-display text-5xl font-extrabold text-white sm:text-6xl">
                    {state.drawPileCount}
                  </div>
                  <div className="mt-1 font-mono text-xs uppercase tracking-widest text-pink-300">
                    Cards
                  </div>
                </div>
              </div>
            </div>

            {/* Bomb Danger Tension Meter */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider">
                <span className="text-slate-400">Bomb Draw Tension</span>
                <span
                  className={
                    bombRiskPct >= 35
                      ? 'text-rose-400'
                      : bombRiskPct >= 18
                      ? 'text-amber-300'
                      : 'text-pink-300'
                  }
                >
                  {bombRiskPct}% Danger
                </span>
              </div>
              <div className="h-4 w-full overflow-hidden rounded-full border border-slate-800 bg-slate-900 p-0.5">
                <motion.div
                  initial={false}
                  animate={{ width: `${Math.max(4, bombRiskPct)}%` }}
                  transition={{ type: 'spring', stiffness: 160, damping: 20 }}
                  className={`h-full rounded-full ${riskColor}`}
                />
              </div>
            </div>
          </div>

          {/* Discard Pile + Card Art (with TV Safe Censor Bar) */}
          <div className="flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-slate-800 bg-slate-950/80 p-6">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold uppercase tracking-widest text-slate-400">
                Discard Pile
              </span>
              <span className="font-mono text-xs text-slate-400">
                {state.discardCount} played
              </span>
            </div>

            <div className="my-4 flex flex-1 items-center justify-center">
              <AnimatePresence mode="wait">
                {topCard && topDisplay ? (
                  <motion.button
                    key={topCard.id}
                    type="button"
                    data-tv-focus
                    initial={{ opacity: 0, scale: 0.9, rotate: -4 }}
                    animate={{ opacity: 1, scale: 1, rotate: 0 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    onClick={() =>
                      setInspectedCard({
                        id: topCard.id,
                        title: topDisplay.title,
                        subtitle: topDisplay.subtitle,
                        badge: topDisplay.badge,
                        accentColor: topDisplay.accentColor,
                        imageUrl: activeTopImgUrl,
                        fallbackImageUrl: topDisplay.fallbackImageUrl,
                        censored: topDisplay.isCensoredOnTv
                      })
                    }
                    className="group relative aspect-[2/3] w-56 overflow-hidden rounded-2xl border-2 bg-slate-950 text-left shadow-card sm:w-64 lg:w-72"
                    style={{
                      borderColor: topDisplay.accentColor
                    }}
                  >
                    {showTopImg ? (
                      <img
                        src={activeTopImgUrl}
                        alt={topDisplay.title}
                        onError={() => {
                          if (
                            topDisplay.fallbackImageUrl &&
                            !imgFallback[topCard.id]
                          ) {
                            setImgFallback((prev) => ({
                              ...prev,
                              [topCard.id]: true
                            }));
                          } else {
                            setImgFailed((prev) => ({
                              ...prev,
                              [topCard.id]: true
                            }));
                          }
                        }}
                        className={`h-full w-full object-contain bg-slate-950 transition-all ${
                          topDisplay.isCensoredOnTv ? 'blur-md scale-105' : ''
                        }`}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-slate-950">
                        {fallbackCardIcon(topCard.type)}
                      </div>
                    )}

                    <span className="absolute right-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-slate-950 text-slate-200 opacity-80 transition-opacity group-hover:opacity-100">
                      <Maximize2 className="h-4 w-4" />
                    </span>

                    {/* Playful TV Safe Glitch / Censor Bar */}
                    {topDisplay.isCensoredOnTv && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/35">
                        <div className="w-[115%] -rotate-6 border-y-2 border-pink-400 bg-slate-950/95 py-2 text-center shadow-lg">
                          <span className="font-mono text-sm font-black uppercase tracking-[0.25em] text-pink-400">
                            [ CENSORED FOR TV ]
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Bottom Card Plate Overlay */}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950 via-slate-950/85 to-transparent p-3.5 pt-14">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-950"
                          style={{ backgroundColor: topDisplay.accentColor }}
                        >
                          {topDisplay.badge}
                        </span>
                        {topDisplay.isCensoredOnTv && (
                          <span className="font-mono text-[10px] font-bold uppercase text-cyan-300">
                            Uncensored on Phone
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 font-display text-lg font-extrabold leading-tight text-white">
                        {topDisplay.title}
                      </div>
                    </div>
                  </motion.button>
                ) : (
                  <div className="flex aspect-[2/3] w-56 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-800 text-center text-slate-400 sm:w-64">
                    <Layers className="mb-2 h-8 w-8 text-slate-500" />
                    <span className="font-display text-sm font-semibold">
                      No cards played yet
                    </span>
                  </div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* NOPE Clash / Live Event Callout */}
        {state.phase === 'NOPE_WINDOW' && state.pendingAction && pendingDisplay ? (
          <motion.div
            initial={{ scale: 0.97, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 px-5 py-4 ${
              state.pendingAction.noped
                ? 'border-rose-500 bg-rose-500/20'
                : 'border-pink-400 bg-pink-500/15'
            }`}
          >
            <div className="flex items-center gap-3.5">
              {pendingDisplay.imageUrl && (
                <div className="relative h-16 w-11 shrink-0 overflow-hidden rounded-xl border border-pink-300/40 bg-slate-950 shadow-lg">
                  <img
                    src={pendingDisplay.imageUrl}
                    alt={pendingDisplay.title}
                    onError={(e) => {
                      if (
                        pendingDisplay.fallbackImageUrl &&
                        e.currentTarget.src !== pendingDisplay.fallbackImageUrl
                      ) {
                        e.currentTarget.src = pendingDisplay.fallbackImageUrl;
                      }
                    }}
                    className="h-full w-full object-cover object-top"
                  />
                </div>
              )}
              <span className="text-3xl">{pendingActor?.avatar ?? '🎴'}</span>
              <div>
                <div className="font-display text-xl font-extrabold text-white">
                  {pendingActor?.name ?? 'Player'} played{' '}
                  <span className="text-pink-300">{pendingDisplay.title}</span>
                </div>
                <div className="text-sm text-slate-200">
                  {state.pendingAction.noped
                    ? `CURRENTLY NOPED! (x${state.pendingAction.nopeCount}) — Counter-NOPE before time runs out!`
                    : 'Slam NOPE on your phone within 4 seconds to cancel!'}
                </div>
              </div>
            </div>

            <span
              className={`rounded-xl px-4 py-2 font-mono text-sm font-black uppercase tracking-wider ${
                state.pendingAction.noped
                  ? 'bg-rose-500 text-white'
                  : 'bg-emerald-400 text-slate-950'
              }`}
            >
              {state.pendingAction.noped ? 'NOPED!' : 'RESOLVING...'}
            </span>
          </motion.div>
        ) : (
          <div
            className={`flex items-center gap-3.5 rounded-2xl border px-5 py-3.5 text-lg font-semibold ${
              state.lastEvent.tone === 'danger'
                ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
                : state.lastEvent.tone === 'nope'
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                : state.lastEvent.tone === 'success'
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                : state.lastEvent.tone === 'spicy'
                ? 'border-pink-400/50 bg-pink-500/15 text-pink-200'
                : 'border-slate-800 bg-slate-950/85 text-slate-200'
            }`}
          >
            {eventSplashUrl ? (
              <div className="relative h-12 w-8 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-slate-950 shadow">
                <img
                  src={eventSplashUrl}
                  alt={state.lastEvent.tone}
                  className="h-full w-full object-cover object-top"
                />
              </div>
            ) : state.lastEvent.tone === 'danger' ? (
              <Bomb className="h-6 w-6 shrink-0 text-rose-400" />
            ) : (
              <Sparkles className="h-6 w-6 shrink-0 text-pink-400" />
            )}
            <span>{state.lastEvent.text}</span>
          </div>
        )}
      </div>

      {/* Right Column: Alive & Eliminated Players */}
      <div className="flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/75 p-6 shadow-card lg:col-span-4">
        <div>
          <div className="mb-4 flex items-center justify-between text-xs font-bold uppercase tracking-widest text-slate-400">
            <span>Table Roster</span>
            <span>
              {state.turnOrder.length - state.eliminatedIds.length}/
              {state.turnOrder.length} Alive
            </span>
          </div>

          <div className="space-y-3">
            {state.turnOrder.map((id) => {
              const p = players.find((pl) => pl.id === id);
              if (!p) return null;
              const isEliminated = state.eliminatedIds.includes(id);
              const isCurrent = !isEliminated && state.currentPlayerId === id;
              const cardCount = state.handCounts[id] ?? 0;

              return (
                <div
                  key={id}
                  className={`flex items-center justify-between rounded-2xl border px-4 py-3.5 transition-all ${
                    isEliminated
                      ? 'border-slate-800/60 bg-slate-950/40 opacity-50'
                      : isCurrent
                      ? 'bg-slate-800/90 shadow-neon'
                      : 'border-slate-800 bg-slate-950/75'
                  }`}
                  style={{ borderColor: isCurrent ? p.color : undefined }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-2xl">{isEliminated ? '💀' : p.avatar}</span>
                    <div className="min-w-0">
                      <div
                        className={`truncate font-display text-lg font-bold ${
                          isEliminated ? 'line-through text-slate-400' : 'text-white'
                        }`}
                      >
                        {p.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isEliminated ? (
                          <span className="font-mono text-[11px] font-bold uppercase text-rose-400">
                            Exploded
                          </span>
                        ) : isCurrent ? (
                          <span className="rounded bg-pink-400/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-pink-300">
                            Active Turn
                          </span>
                        ) : (
                          <span className="font-mono text-[11px] text-slate-400">
                            Waiting
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {!isEliminated && (
                    <div className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-sm font-extrabold text-pink-300">
                      <Layers className="h-4 w-4" />
                      {cardCount}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4 text-xs leading-relaxed text-slate-400">
          <div className="mb-1 flex items-center gap-1.5 font-bold uppercase tracking-wider text-pink-300">
            <Skull className="h-3.5 w-3.5" />
            Quick Rules
          </div>
          Play action cards or pair matching Babes to steal, then{' '}
          <strong className="text-white">Draw 1 card</strong> to end your turn.
          Slam <strong className="text-rose-300">NOPE</strong> within 4 seconds to
          cancel any play!
        </div>
      </div>

      <MemberAuthModal
        open={authOpen}
        session={session}
        artTier={artTier}
        onClose={() => setAuthOpen(false)}
        onSignIn={signIn}
        onSignOut={signOut}
        onSelectTier={setArtTier}
      />

      <CardArtViewerModal
        card={inspectedCard}
        onClose={() => setInspectedCard(null)}
      />
    </div>
  );
};
