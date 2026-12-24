import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Check, Layers, Megaphone, SkipForward, X } from 'lucide-react';
import {
  UNO_COLOR_META,
  type UnoAction,
  type UnoCard,
  type UnoColor,
  type UnoPrivateView,
  type UnoPublicView
} from '../../../shared/games/uno/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { CardHand, type CardHandItem } from '../../components/kit/CardHand.tsx';
import {
  CardArtViewerModal,
  type InspectedCardData
} from '../../components/kit/CardArtViewerModal.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

function getUnoCardArtUrl(card: UnoCard): string | undefined {
  switch (card.value) {
    case 'skip':
      return '/cards/uno/skip.webp';
    case 'reverse':
      return '/cards/uno/reverse.webp';
    case 'draw2':
      return '/cards/uno/draw2.webp';
    case 'wild':
      return '/cards/uno/wild.webp';
    case 'wild4':
      return '/cards/uno/wild4.webp';
    default:
      return undefined;
  }
}

const WILD_COLORS: UnoColor[] = ['red', 'cyan', 'amber', 'emerald'];

function cardTitle(card: UnoCard): string {
  switch (card.value) {
    case 'skip':
      return 'Skip';
    case 'reverse':
      return 'Reverse';
    case 'draw2':
      return '+2 Draw';
    case 'wild':
      return 'Wild';
    case 'wild4':
      return 'Wild +4';
    default:
      return card.value;
  }
}

function cardSubtitle(card: UnoCard): string {
  switch (card.value) {
    case 'skip':
      return 'Next player loses turn';
    case 'reverse':
      return 'Flips turn order';
    case 'draw2':
      return 'Next draws 2 (or stacks)';
    case 'wild':
      return 'Pick any neon color';
    case 'wild4':
      return 'Pick color + victim draws 4';
    default:
      return 'Match color or number';
  }
}

function cardAccent(card: UnoCard): string {
  if (card.color === 'wild') return '#a855f7';
  return UNO_COLOR_META[card.color].hex;
}

function cardBadge(card: UnoCard): string {
  if (card.color === 'wild') return 'WILD';
  return UNO_COLOR_META[card.color].label;
}

export const UnoControllerView: React.FC<
  ControllerGameViewProps<UnoPublicView, UnoPrivateView, UnoAction>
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
  const wasTurnRef = useRef(false);
  const [pendingWildCardId, setPendingWildCardId] = useState<string | null>(null);
  const [inspectedCard, setInspectedCard] = useState<InspectedCardData | null>(null);

  useEffect(() => {
    const nowTurn = Boolean(privateState?.isMyTurn);
    if (nowTurn && !wasTurnRef.current) {
      triggerHaptic('turn');
    }
    wasTurnRef.current = nowTurn;
    if (!nowTurn) {
      setPendingWildCardId(null);
    }
  }, [privateState?.isMyTurn]);

  if (!publicState || !privateState) return null;

  if (publicState.phase === 'FINISHED' && winners) {
    return (
      <div className="flex flex-1 flex-col justify-center">
        <ResultPodium
          winners={winners}
          players={players}
          summary={publicState.lastEventText}
          onReturnToLobby={isVip ? onReturnToLobby : undefined}
        />
      </div>
    );
  }

  const currentPlayer = players.find((p) => p.id === publicState.currentPlayerId);
  const activeColorMeta = UNO_COLOR_META[publicState.activeColor];
  const playableSet = new Set(privateState.playableCardIds);

  const handItems: CardHandItem[] = privateState.myHand.map((card) => ({
    id: card.id,
    title: cardTitle(card),
    subtitle: cardSubtitle(card),
    badge: cardBadge(card),
    accentColor: cardAccent(card),
    imageUrl: getUnoCardArtUrl(card),
    playable: playableSet.has(card.id)
  }));

  const handleInspectCard = (cardId: string) => {
    const item = handItems.find((h) => h.id === cardId);
    if (!item) return;
    setInspectedCard({
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      badge: item.badge,
      accentColor: item.accentColor,
      imageUrl: item.imageUrl,
      playable: item.playable,
      actionLabel: item.playable ? 'Play Card' : undefined
    });
  };

  const handlePlayCard = (cardId: string) => {
    const card = privateState.myHand.find((c) => c.id === cardId);
    if (!card) return;
    if (card.color === 'wild') {
      setPendingWildCardId(card.id);
      return;
    }
    dispatch({ type: 'PLAY_CARD', cardId: card.id });
  };

  const handlePickWildColor = (color: UnoColor) => {
    if (!pendingWildCardId) return;
    triggerHaptic('tap');
    dispatch({ type: 'PLAY_CARD', cardId: pendingWildCardId, chosenColor: color });
    setPendingWildCardId(null);
  };

  const iCalledUno =
    publicState.unoCalledIds.includes(me.id) && privateState.myHand.length <= 2;

  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between gap-4">
      {/* Top Status & Active Table Card */}
      <div
        className="rounded-3xl border p-4"
        style={{
          borderColor: privateState.isMyTurn ? activeColorMeta.hex : '#1e293b',
          backgroundColor: privateState.isMyTurn
            ? `${activeColorMeta.hex}18`
            : 'rgba(15, 23, 42, 0.8)'
        }}
      >
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-widest text-slate-400">
              {privateState.isMyTurn
                ? 'Your Turn'
                : `${currentPlayer?.name ?? 'Player'}'s Turn`}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span
                className="inline-block h-3 w-3 rounded-full"
                style={{ backgroundColor: activeColorMeta.hex }}
              />
              <span className="font-display text-base font-bold text-white">
                Active: {activeColorMeta.label} • Top: {cardTitle(publicState.topCard)}
              </span>
            </div>
          </div>

          <div className="shrink-0 rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-1.5 text-right">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Cards
            </div>
            <div className="font-mono text-lg font-extrabold text-white">
              {privateState.myHand.length}
            </div>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-300">{publicState.lastEventText}</p>
      </div>

      {/* Catch Vulnerable Opponent Alert */}
      {privateState.catchablePlayerIds.length > 0 && (
        <div className="space-y-2">
          {privateState.catchablePlayerIds.map((targetId) => {
            const target = players.find((p) => p.id === targetId);
            return (
              <motion.button
                key={targetId}
                initial={{ scale: 0.96, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  triggerHaptic('alert');
                  dispatch({ type: 'CATCH_UNO', targetPlayerId: targetId });
                }}
                className="tactile-btn flex w-full touch-manipulation select-none items-center justify-center gap-3 rounded-2xl border-2 border-amber-300 bg-amber-400 px-5 py-4 font-display text-lg font-black text-slate-950 shadow-neon"
              >
                <AlertTriangle className="h-6 w-6" />
                CATCH {target?.name?.toUpperCase() ?? 'PLAYER'} (+2)!
              </motion.button>
            );
          })}
        </div>
      )}

      {/* Action Buttons Row: DRAW / PASS / SHOUT UNO */}
      <div className="grid grid-cols-2 gap-3">
        {privateState.canPass ? (
          <button
            onClick={() => {
              triggerHaptic('tap');
              dispatch({ type: 'PASS_TURN' });
            }}
            className="tactile-btn flex touch-manipulation select-none items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-800 py-4 font-display text-base font-bold text-white"
          >
            <SkipForward className="h-5 w-5" />
            KEEP &amp; PASS
          </button>
        ) : (
          <button
            disabled={!privateState.canDraw}
            onClick={() => {
              triggerHaptic('tap');
              dispatch({ type: 'DRAW_CARD' });
            }}
            className={`tactile-btn flex touch-manipulation select-none items-center justify-center gap-2 rounded-2xl py-4 font-display text-base font-extrabold transition-all ${
              privateState.canDraw
                ? privateState.pendingDrawCount > 0
                  ? 'bg-rose-500 text-white shadow-neon'
                  : 'bg-cyan-400 text-slate-950 shadow-neon'
                : 'border border-slate-800 bg-slate-900/60 text-slate-400 opacity-60'
            }`}
          >
            <Layers className="h-5 w-5" />
            {privateState.pendingDrawCount > 0
              ? `DRAW +${privateState.pendingDrawCount}`
              : 'DRAW CARD'}
          </button>
        )}

        <button
          disabled={!privateState.canCallUno}
          onClick={() => {
            triggerHaptic('alert');
            dispatch({ type: 'CALL_UNO' });
          }}
          className={`tactile-btn flex touch-manipulation select-none items-center justify-center gap-2 rounded-2xl py-4 font-display text-base font-black transition-all ${
            privateState.canCallUno
              ? 'bg-rose-500 text-white ring-2 ring-rose-300'
              : iCalledUno
              ? 'border border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
              : 'border border-slate-800 bg-slate-900/60 text-slate-400 opacity-60'
          }`}
        >
          {iCalledUno ? (
            <>
              <Check className="h-5 w-5" />
              UNO SAFE!
            </>
          ) : (
            <>
              <Megaphone className="h-5 w-5" />
              SHOUT UNO!
            </>
          )}
        </button>
      </div>

      {/* Player Hand */}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pb-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold uppercase tracking-widest text-slate-400">
            Your Hand ({privateState.myHand.length})
          </span>
          {privateState.isMyTurn && (
            <span className="text-xs font-semibold text-cyan-300">
              {privateState.playableCardIds.length > 0
                ? `${privateState.playableCardIds.length} playable`
                : 'No match — draw a card'}
            </span>
          )}
        </div>
        <CardHand
          cards={handItems}
          onPlayCard={handlePlayCard}
          onInspectCard={handleInspectCard}
        />
      </div>

      {/* 4-Color Wild Picker Modal */}
      <AnimatePresence>
        {pendingWildCardId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-5"
          >
            <motion.div
              initial={{ scale: 0.92, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.92, y: 12 }}
              className="max-h-[calc(100dvh-1.5rem)] w-full max-w-sm overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-card"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xl font-extrabold text-white">
                  Choose Neon Color
                </h3>
                <button
                  onClick={() => setPendingWildCardId(null)}
                  className="touch-manipulation rounded-xl bg-slate-800 p-2 text-slate-300 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="mt-1 text-sm text-slate-400">
                Set the active color for the next turn.
              </p>

              <div className="mt-5 grid grid-cols-2 gap-3">
                {WILD_COLORS.map((c) => {
                  const meta = UNO_COLOR_META[c];
                  return (
                    <button
                      key={c}
                      onClick={() => handlePickWildColor(c)}
                      className="tactile-btn flex touch-manipulation select-none flex-col items-center justify-center gap-2 rounded-2xl border-2 bg-slate-950 py-5 font-display text-lg font-extrabold text-white"
                      style={{
                        borderColor: meta.hex
                      }}
                    >
                      <span
                        className="h-7 w-7 rounded-full"
                        style={{ backgroundColor: meta.hex }}
                      />
                      <span>{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <CardArtViewerModal
        card={inspectedCard}
        onClose={() => setInspectedCard(null)}
        onPlay={(id) => {
          setInspectedCard(null);
          handlePlayCard(id);
        }}
      />
    </div>
  );
};
