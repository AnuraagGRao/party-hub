import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  Bomb,
  Eye,
  Flame,
  Hand,
  Layers,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Skull,
  Sparkles,
  X
} from 'lucide-react';
import {
  CARD_METADATA,
  getCardDisplay,
  getThemedArtUrl,
  type CardInstance,
  type CardType,
  type DefuseDepth,
  type ExplodingBabesAction,
  type ExplodingBabesPrivateView,
  type ExplodingBabesPublicView
} from '../../../shared/games/exploding-babes/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { CardArtViewerModal, type InspectedCardData } from '../../components/kit/CardArtViewerModal.tsx';
import { CardHand, type CardHandItem } from '../../components/kit/CardHand.tsx';
import { CountdownRing } from '../../components/kit/CountdownRing.tsx';
import { MemberAuthModal } from '../../components/kit/MemberAuthModal.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { useMemberArtTier } from '../../lib/auth.ts';
import { triggerHaptic } from '../../lib/pwa.ts';

type TargetModalState =
  | { mode: 'favor' | 'targeted_attack'; cardId: string; title: string }
  | { mode: 'pair'; cardIds: [string, string]; title: string }
  | null;

const PLAYABLE_SINGLE_CARDS = new Set<CardType>([
  'attack',
  'targeted_attack',
  'personal_attack',
  'skip',
  'super_skip',
  'reverse',
  'peek',
  'see_future_5',
  'alter_future_3',
  'shuffle',
  'favor',
  'draw_bottom',
  'swap_top_bottom',
  'bury',
  'catomic_bomb'
]);

export const ExplodingBabesControllerView: React.FC<
  ControllerGameViewProps<
    ExplodingBabesPublicView,
    ExplodingBabesPrivateView,
    ExplodingBabesAction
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
  onSyncTvArt,
  onReturnToLobby
}) => {
  const [targetModal, setTargetModal] = useState<TargetModalState>(null);
  const [dismissedPeekVersion, setDismissedPeekVersion] = useState<number>(0);
  const [alterOrder, setAlterOrder] = useState<CardInstance[]>([]);
  const [authOpen, setAuthOpen] = useState(false);
  const [inspectedCard, setInspectedCard] = useState<InspectedCardData | null>(null);
  const { session, artTier, signIn, signOut, setArtTier } = useMemberArtTier();

  const wasTurnRef = useRef(false);
  const wasDefuseRef = useRef(false);

  useEffect(() => {
    const isNow = Boolean(privateState?.isMyTurn && publicState?.phase === 'TURN');
    if (isNow && !wasTurnRef.current) {
      triggerHaptic('turn');
    }
    wasTurnRef.current = isNow;
  }, [privateState?.isMyTurn, publicState?.phase]);

  useEffect(() => {
    const urgent = Boolean(
      privateState?.mustDefuse || privateState?.mustInsertImploding
    );
    if (urgent && !wasDefuseRef.current) {
      triggerHaptic('alert');
    }
    wasDefuseRef.current = urgent;
  }, [privateState?.mustDefuse, privateState?.mustInsertImploding]);

  useEffect(() => {
    if (publicState?.phase !== 'TURN') {
      setTargetModal(null);
    }
  }, [publicState?.phase]);

  useEffect(() => {
    if (privateState?.mustAlterFutureCards) {
      setAlterOrder(privateState.mustAlterFutureCards);
    } else {
      setAlterOrder([]);
    }
  }, [privateState?.mustAlterFutureCards]);

  // Preload active theme card artwork quietly so hand/viewer opens instantaneously
  useEffect(() => {
    const theme = publicState?.artTheme;
    if (!theme) return;
    for (const meta of Object.values(CARD_METADATA)) {
      const url = getThemedArtUrl(meta.artKey, theme, artTier);
      if (url) {
        const img = new Image();
        img.src = url;
      }
    }
  }, [publicState?.artTheme, artTier]);

  const aliveOpponents = useMemo(() => {
    if (!publicState) return [];
    return publicState.turnOrder
      .filter((id) => id !== me.id && !publicState.eliminatedIds.includes(id))
      .map((id) => players.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [publicState, players, me.id]);

  const babesInHand = useMemo(
    () =>
      (privateState?.myHand ?? []).filter((c) => CARD_METADATA[c.type].isBabe),
    [privateState?.myHand]
  );

  if (!publicState || !privateState) return null;

  if (publicState.phase === 'FINISHED' && winners) {
    return (
      <div className="flex flex-1 flex-col justify-center">
        <ResultPodium
          winners={winners}
          players={players}
          summary={publicState.lastEvent.text}
          onReturnToLobby={isVip ? onReturnToLobby : undefined}
        />
      </div>
    );
  }

  const firstNopeCard = privateState.myHand.find((c) => c.type === 'nope');
  const firstDefuseCard = privateState.myHand.find((c) => c.type === 'defuse');
  const showPeekModal =
    Boolean(privateState.peekTopThree) &&
    privateState.peekVersion > 0 &&
    dismissedPeekVersion !== privateState.peekVersion;

  const bombRiskPct =
    publicState.drawPileCount > 0
      ? Math.min(
          100,
          Math.round(
            (publicState.bombsInDeckCount / publicState.drawPileCount) * 100
          )
        )
      : 0;

  const findPairPartner = (card: CardInstance): CardInstance | undefined => {
    const meta = CARD_METADATA[card.type];
    if (!meta.isBabe) return undefined;
    if (meta.isFeral) {
      return babesInHand.find((c) => c.id !== card.id);
    }
    return (
      babesInHand.find((c) => c.id !== card.id && c.type === card.type) ??
      babesInHand.find((c) => c.id !== card.id && CARD_METADATA[c.type].isFeral)
    );
  };

  // Phones always show UNCENSORED edition copy + themed art (plus member-unlocked Unclad tier)
  const handItems: CardHandItem[] = privateState.myHand.map((card) => {
    const display = getCardDisplay(
      card.type,
      publicState.edition,
      false,
      publicState.artTheme,
      artTier
    );
    const meta = CARD_METADATA[card.type];

    let playable = false;
    let badge = display.badge;
    let subtitle = display.subtitle;

    if (privateState.mustGiveFavor) {
      playable = true;
      badge = 'GIVE';
      subtitle = 'Tap to hand this card over';
    } else if (privateState.canPlayNope && card.type === 'nope') {
      playable = true;
      badge = 'NOPE NOW!';
    } else if (privateState.canPlayCards) {
      if (meta.isBabe) {
        const partner = findPairPartner(card);
        playable = Boolean(partner) && aliveOpponents.length > 0;
        badge = partner ? 'Pair ready' : 'Pair needed';
      } else if (card.type === 'favor' || card.type === 'targeted_attack') {
        playable = aliveOpponents.length > 0;
      } else if (PLAYABLE_SINGLE_CARDS.has(card.type)) {
        playable = true;
      }
    }

    return {
      id: card.id,
      title: display.title,
      subtitle,
      badge,
      accentColor: display.accentColor,
      imageUrl: display.imageUrl,
      fallbackImageUrl: display.fallbackImageUrl,
      playable
    };
  });

  const handlePlayCardFromHand = (cardId: string) => {
    const card = privateState.myHand.find((c) => c.id === cardId);
    if (!card) return;

    if (privateState.mustGiveFavor) {
      dispatch({ type: 'GIVE_FAVOR_CARD', cardId: card.id });
      return;
    }

    if (privateState.canPlayNope && card.type === 'nope') {
      dispatch({ type: 'PLAY_NOPE', cardId: card.id });
      return;
    }

    if (!privateState.canPlayCards) return;

    const display = getCardDisplay(
      card.type,
      publicState.edition,
      false,
      publicState.artTheme
    );

    if (CARD_METADATA[card.type].isBabe) {
      const partner = findPairPartner(card);
      if (!partner || aliveOpponents.length === 0) return;
      setTargetModal({
        mode: 'pair',
        cardIds: [card.id, partner.id],
        title: `2x ${display.title}`
      });
      return;
    }

    if (card.type === 'favor' || card.type === 'targeted_attack') {
      if (aliveOpponents.length === 0) return;
      if (aliveOpponents.length === 1) {
        dispatch({
          type: 'PLAY_CARD',
          cardId: card.id,
          targetPlayerId: aliveOpponents[0].id
        });
      } else {
        setTargetModal({
          mode: card.type,
          cardId: card.id,
          title: display.title
        });
      }
      return;
    }

    dispatch({ type: 'PLAY_CARD', cardId: card.id });
  };

  const handleInspectHandCard = (cardId: string) => {
    const item = handItems.find((h) => h.id === cardId);
    const rawCard = privateState.myHand.find((c) => c.id === cardId);
    if (!item || !rawCard) return;

    let actionLabel = 'Play Card';
    if (privateState.mustGiveFavor) {
      actionLabel = 'Give Card';
    } else if (privateState.canPlayNope && rawCard.type === 'nope') {
      actionLabel = 'Play NOPE!';
    } else if (CARD_METADATA[rawCard.type].isBabe) {
      actionLabel = 'Pair & Steal';
    } else if (rawCard.type === 'favor' || rawCard.type === 'targeted_attack') {
      actionLabel = 'Pick Target';
    }

    setInspectedCard({
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      badge: item.badge,
      accentColor: item.accentColor,
      imageUrl: item.imageUrl,
      fallbackImageUrl: item.fallbackImageUrl,
      playable: item.playable,
      actionLabel
    });
  };

  if (!privateState.isAlive) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full border border-rose-500/40 bg-rose-500/15 text-rose-400">
          <Skull className="h-10 w-10" />
        </div>
        <h2 className="font-display text-2xl font-extrabold text-white">
          You Exploded!
        </h2>
        <p className="max-w-xs text-sm text-slate-400">
          The bomb got you. Watch the remaining survivors sweat on the TV!
        </p>
      </div>
    );
  }

  const currentPlayerName =
    players.find((p) => p.id === publicState.currentPlayerId)?.name ?? 'Player';

  const moveAlterItem = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= alterOrder.length) return;
    const copy = [...alterOrder];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    setAlterOrder(copy);
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col justify-between gap-4 pb-2">
      {/* Instant Floating PLAY NOPE! Banner during NOPE_WINDOW */}
      <AnimatePresence>
        {publicState.phase === 'NOPE_WINDOW' && publicState.pendingAction && (
          <motion.div
            initial={{ opacity: 0, y: -14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            className="sticky top-0 z-30 rounded-3xl border-2 border-rose-500 bg-slate-950 p-4 shadow-card"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-rose-400" />
                <span className="font-display text-sm font-extrabold text-white">
                  {
                    players.find(
                      (p) => p.id === publicState.pendingAction?.actorId
                    )?.name
                  }{' '}
                  played{' '}
                  {
                    getCardDisplay(
                      publicState.pendingAction.displayCardType,
                      publicState.edition,
                      false,
                      publicState.artTheme
                    ).title
                  }
                </span>
              </div>
              <CountdownRing alarmAt={alarmAt} />
            </div>

            {privateState.canPlayNope && firstNopeCard ? (
              <motion.button
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  triggerHaptic('alert');
                  dispatch({ type: 'PLAY_NOPE', cardId: firstNopeCard.id });
                }}
                className="tactile-btn flex w-full touch-manipulation select-none items-center justify-center gap-2 rounded-2xl bg-rose-500 py-4 font-display text-xl font-bold text-white"
              >
                <ShieldAlert className="h-6 w-6" />
                {publicState.pendingAction.noped
                  ? 'NOPE THE NOPE!'
                  : 'PLAY NOPE!'}
              </motion.button>
            ) : (
              <div className="rounded-xl bg-slate-900 px-3 py-2 text-center text-xs font-semibold text-slate-300">
                {publicState.pendingAction.noped
                  ? 'Action is currently NOPED! Waiting for timer...'
                  : 'No NOPE cards in hand — waiting 4s...'}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-3">
        <div className="min-w-0">
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-pink-300">
            {publicState.artTheme} •{' '}
            {publicState.edition === 'spicy18'
              ? '18+ After-Hours'
              : 'PG-13 Arcade'}
          </div>
          <div className="truncate font-display text-base font-extrabold text-white">
            {privateState.isMyTurn
              ? publicState.turnsRemaining > 1
                ? `Your Turn (${publicState.turnsRemaining}x Left!)`
                : 'Your Turn!'
              : `${currentPlayerName}'s Turn`}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              if (!session.authenticated) {
                setAuthOpen(true);
              } else {
                triggerHaptic('tap');
                setArtTier(artTier === 'unclad' ? 'standard' : 'unclad');
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setAuthOpen(true);
            }}
            className={`inline-flex touch-manipulation items-center gap-1 rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-bold transition-colors ${
              artTier === 'unclad'
                ? 'border-pink-400/70 bg-pink-500/20 text-pink-200'
                : 'border-slate-700 bg-slate-950 text-slate-300'
            }`}
            title={
              session.authenticated
                ? 'Tap to switch Standard / Unclad art'
                : 'Sign in to unlock Unclad art'
            }
          >
            {session.authenticated ? (
              <Flame className="h-3.5 w-3.5 text-pink-400" />
            ) : (
              <Lock className="h-3.5 w-3.5 text-slate-400" />
            )}
            {artTier === 'unclad' ? 'Unclad' : session.authenticated ? 'Std' : '18+'}
          </button>
          {privateState.peekTopThree && !showPeekModal && (
            <button
              type="button"
              onClick={() => setDismissedPeekVersion(0)}
              className="inline-flex touch-manipulation items-center gap-1 rounded-xl border border-violet-400/50 bg-violet-500/20 px-3 py-1.5 font-mono text-xs font-bold text-violet-200"
            >
              <Eye className="h-3.5 w-3.5" />
              Peek
            </button>
          )}
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs font-bold text-rose-300">
            <Bomb className="h-3.5 w-3.5" />
            {bombRiskPct}%
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs font-bold text-slate-200">
            <Layers className="h-3.5 w-3.5 text-pink-400" />
            {publicState.drawPileCount}
          </div>
        </div>
      </div>

      {publicState.topCardFaceUp && (
        <div className="rounded-2xl border border-rose-500/60 bg-rose-500/15 px-4 py-2 text-center font-mono text-xs font-bold text-rose-200">
          WARNING: Face-up Imploding Babe is ON TOP of the deck!
        </div>
      )}

      {/* Big DRAW CARD CTA when it's your turn */}
      {privateState.canDraw && (
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            triggerHaptic('tap');
            dispatch({ type: 'DRAW_CARD' });
          }}
          className="tactile-btn flex w-full touch-manipulation select-none items-center justify-between rounded-3xl border-2 border-pink-400 bg-pink-500 px-6 py-5 text-left text-white shadow-card"
        >
          <div>
            <div className="font-display text-2xl font-black tracking-tight">
              DRAW CARD
            </div>
            <div className="text-xs font-semibold text-pink-100">
              End turn ({publicState.drawPileCount} left • {bombRiskPct}% Bomb risk)
            </div>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20">
            <Layers className="h-6 w-6" />
          </div>
        </motion.button>
      )}

      {/* FAVOR_PICK Banner */}
      {privateState.mustGiveFavor && (
        <div className="rounded-3xl border-2 border-amber-400 bg-amber-500/15 p-4 text-center">
          <div className="flex items-center justify-center gap-2 font-display text-lg font-extrabold text-amber-300">
            <Hand className="h-5 w-5" />
            FAVOR REQUEST!
          </div>
          <p className="mt-1 text-xs text-amber-100">
            Tap any card in your hand below to hand it over to{' '}
            {
              players.find(
                (p) => p.id === publicState.favorState?.requesterId
              )?.name
            }
            .
          </p>
        </div>
      )}

      {/* Hand Section */}
      <div className="min-h-0 flex-1 space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-400">
            Your Hand ({privateState.myHand.length})
          </span>
          <span className="font-mono text-[11px] text-pink-300">
            {privateState.canPlayCards
              ? 'Tap card to view & play'
              : 'Tap any card to view full art'}
          </span>
        </div>

        {handItems.length > 0 ? (
          <CardHand
            cards={handItems}
            onPlayCard={handlePlayCardFromHand}
            onInspectCard={handleInspectHandCard}
          />
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
            Your hand is empty — you have to Draw!
          </div>
        )}
      </div>

      {/* DEFUSE / IMPLODING / BURY Depth Picker Modal */}
      <AnimatePresence>
        {((privateState.mustDefuse && firstDefuseCard) ||
          privateState.mustInsertImploding ||
          privateState.mustBuryCard) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 p-4"
          >
            <motion.div
              initial={{ scale: 0.92, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              className="max-h-[calc(100dvh-1.5rem)] w-full max-w-sm overflow-y-auto rounded-3xl border-2 border-emerald-400 bg-slate-900 p-6 text-center shadow-card"
            >
              <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-400/20 text-emerald-300 ring-2 ring-emerald-400/40">
                <ShieldCheck className="h-9 w-9" />
              </div>
              <h3 className="font-display text-2xl font-black text-white">
                {privateState.mustDefuse
                  ? 'BOMB DEFUSED!'
                  : privateState.mustInsertImploding
                  ? 'IMPLODING BABE!'
                  : 'BURY CARD'}
              </h3>
              <p className="mt-1 text-sm text-slate-300">
                {privateState.mustBuryCard
                  ? `You peeked: "${
                      getCardDisplay(
                        privateState.mustBuryCard.type,
                        publicState.edition,
                        false,
                        publicState.artTheme
                      ).title
                    }". Choose where to bury it:`
                  : privateState.mustInsertImploding
                  ? 'Put it back FACE-UP anywhere in the draw pile:'
                  : 'Secretly slide the Bomb back into the draw pile:'}
              </p>

              <div className="mt-5 grid grid-cols-1 gap-2.5">
                {(
                  [
                    { depth: 0 as DefuseDepth, label: 'Top of Deck (Next Draw!)' },
                    { depth: 1 as DefuseDepth, label: '2nd Card Down' },
                    { depth: 2 as DefuseDepth, label: '3rd Card Down' },
                    { depth: 'random' as DefuseDepth, label: 'Random Spot' }
                  ] as const
                ).map((opt) => (
                  <button
                    key={String(opt.depth)}
                    onClick={() => {
                      triggerHaptic('tap');
                      if (privateState.mustDefuse && firstDefuseCard) {
                        dispatch({
                          type: 'DEFUSE_BOMB',
                          cardId: firstDefuseCard.id,
                          depth: opt.depth
                        });
                      } else if (privateState.mustInsertImploding) {
                        dispatch({ type: 'IMPLODING_INSERT', depth: opt.depth });
                      } else {
                        dispatch({ type: 'BURY_CARD', depth: opt.depth });
                      }
                    }}
                    className="tactile-btn w-full touch-manipulation rounded-2xl border border-emerald-400/40 bg-emerald-500/15 py-4 font-display text-base font-bold text-white hover:bg-emerald-500/30"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ALTER FUTURE 3x Reorder Modal */}
      <AnimatePresence>
        {privateState.mustAlterFutureCards && alterOrder.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 p-4"
          >
            <div className="max-h-[calc(100dvh-1.5rem)] w-full max-w-sm overflow-y-auto rounded-3xl border-2 border-purple-400 bg-slate-900 p-5 shadow-card">
              <h3 className="font-display text-xl font-extrabold text-white">
                Alter the Future
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                #1 is drawn NEXT. Reorder top cards privately:
              </p>

              <div className="mt-4 space-y-2.5">
                {alterOrder.map((c, idx) => {
                  const d = getCardDisplay(
                    c.type,
                    publicState.edition,
                    false,
                    publicState.artTheme
                  );
                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border bg-slate-950 p-3"
                      style={{ borderColor: d.accentColor }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-800 font-mono text-xs font-black text-white">
                          #{idx + 1}
                        </span>
                        <span className="truncate font-display text-sm font-bold text-white">
                          {d.title}
                        </span>
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveAlterItem(idx, -1)}
                          className="touch-manipulation rounded-lg bg-slate-800 p-2 text-slate-200 disabled:opacity-30"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === alterOrder.length - 1}
                          onClick={() => moveAlterItem(idx, 1)}
                          className="touch-manipulation rounded-lg bg-slate-800 p-2 text-slate-200 disabled:opacity-30"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                onClick={() => {
                  triggerHaptic('tap');
                  dispatch({
                    type: 'ALTER_FUTURE_REORDER',
                    orderedIds: alterOrder.map((c) => c.id)
                  });
                }}
                className="tactile-btn mt-4 w-full touch-manipulation rounded-2xl bg-purple-400 py-3.5 font-display text-base font-extrabold text-slate-950"
              >
                Lock New Order
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Peek Top 3 / 5 Cards Modal */}
      <AnimatePresence>
        {showPeekModal && privateState.peekTopThree && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/95 p-4"
          >
            <motion.div
              initial={{ scale: 0.92, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              className="max-h-[calc(100dvh-1.5rem)] w-full max-w-sm overflow-y-auto rounded-3xl border-2 border-violet-400 bg-slate-900 p-5 shadow-card"
            >
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 font-display text-xl font-extrabold text-white">
                  <Sparkles className="h-5 w-5 text-violet-300" />
                  Top {privateState.peekTopThree.length} Cards
                </div>
                <button
                  onClick={() =>
                    setDismissedPeekVersion(privateState.peekVersion)
                  }
                  className="touch-manipulation rounded-xl bg-slate-800 p-2 text-slate-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mb-4 text-xs text-slate-400">
                Top card is #1 (drawn next). Keep this secret!
              </p>

              <div className="space-y-2.5">
                {privateState.peekTopThree.map((c, idx) => {
                  const d = getCardDisplay(
                    c.type,
                    publicState.edition,
                    false,
                    publicState.artTheme,
                    artTier
                  );
                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() =>
                        setInspectedCard({
                          id: c.id,
                          title: d.title,
                          subtitle: d.subtitle,
                          badge: d.badge,
                          accentColor: d.accentColor,
                          imageUrl: d.imageUrl,
                          fallbackImageUrl: d.fallbackImageUrl
                        })
                      }
                      className="flex w-full touch-manipulation items-center gap-3 rounded-2xl border bg-slate-950 p-3 text-left transition-colors hover:bg-slate-900"
                      style={{ borderColor: d.accentColor }}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-800 font-mono text-sm font-black text-white">
                        #{idx + 1}
                      </span>
                      {d.imageUrl && (
                        <img
                          src={d.imageUrl}
                          alt={d.title}
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (d.fallbackImageUrl && img.dataset.fallbackApplied !== '1') {
                              img.dataset.fallbackApplied = '1';
                              img.src = d.fallbackImageUrl;
                            } else {
                              img.style.display = 'none';
                            }
                          }}
                          className="h-16 w-11 shrink-0 rounded-lg bg-slate-900 object-contain"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="truncate font-display text-sm font-bold text-white">
                          {d.title}
                        </div>
                        <div className="truncate text-[11px] text-slate-400">
                          {d.badge}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                onClick={() =>
                  setDismissedPeekVersion(privateState.peekVersion)
                }
                className="tactile-btn mt-4 w-full touch-manipulation rounded-2xl bg-violet-400 py-3.5 font-display text-base font-extrabold text-slate-950"
              >
                Got It
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Target Picker Modal for Favor, Targeted Attack & Babe Pairs */}
      <AnimatePresence>
        {targetModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/95 p-4"
          >
            <motion.div
              initial={{ scale: 0.94, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              className="max-h-[calc(100dvh-1.5rem)] w-full max-w-sm overflow-y-auto rounded-3xl border border-pink-400/60 bg-slate-900 p-5 shadow-card"
            >
              <div className="mb-1 flex items-center justify-between">
                <h3 className="font-display text-xl font-extrabold text-white">
                  {targetModal.title}
                </h3>
                <button
                  onClick={() => setTargetModal(null)}
                  className="touch-manipulation rounded-xl bg-slate-800 p-2 text-slate-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mb-4 text-xs text-slate-400">
                {targetModal.mode === 'pair'
                  ? 'Choose which player to steal 1 random card from:'
                  : targetModal.mode === 'targeted_attack'
                  ? 'Choose ANY opponent to force 2 turns onto:'
                  : 'Choose who must give you 1 card:'}
              </p>

              <div className="space-y-2.5">
                {aliveOpponents.map((opp) => {
                  const count = publicState.handCounts[opp.id] ?? 0;
                  return (
                    <button
                      key={opp.id}
                      onClick={() => {
                        triggerHaptic('tap');
                        if (targetModal.mode === 'pair') {
                          dispatch({
                            type: 'PLAY_PAIR',
                            cardIds: targetModal.cardIds,
                            targetPlayerId: opp.id
                          });
                        } else {
                          dispatch({
                            type: 'PLAY_CARD',
                            cardId: targetModal.cardId,
                            targetPlayerId: opp.id
                          });
                        }
                        setTargetModal(null);
                      }}
                      className="tactile-btn flex w-full touch-manipulation items-center justify-between rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3.5 text-left hover:border-pink-400"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-2xl">{opp.avatar}</span>
                        <span className="font-display text-base font-bold text-white">
                          {opp.name}
                        </span>
                      </div>
                      <span className="rounded-lg bg-slate-800 px-2.5 py-1 font-mono text-xs font-bold text-pink-300">
                        {count} cards
                      </span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <MemberAuthModal
        open={authOpen}
        session={session}
        artTier={artTier}
        onClose={() => setAuthOpen(false)}
        onSignIn={signIn}
        onSignOut={signOut}
        onSelectTier={setArtTier}
        onSyncToTv={onSyncTvArt}
      />

      <CardArtViewerModal
        card={inspectedCard}
        onClose={() => setInspectedCard(null)}
        onPlay={handlePlayCardFromHand}
      />
    </div>
  );
};
