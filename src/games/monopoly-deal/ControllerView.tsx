import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Check,
  ShieldAlert,
  Sparkles,
  X
} from 'lucide-react';
import {
  PROPERTY_COLORS,
  PROPERTY_SETS,
  type Card,
  type MonopolyDealAction,
  type MonopolyDealPrivateView,
  type MonopolyDealPublicView,
  type PropertyColor
} from '../../../shared/games/monopoly-deal/types.ts';
import type { ControllerGameViewProps } from '../registry.ts';
import { CardHand, type CardHandItem } from '../../components/kit/CardHand.tsx';
import {
  CardArtViewerModal,
  type InspectedCardData
} from '../../components/kit/CardArtViewerModal.tsx';
import { CountdownRing } from '../../components/kit/CountdownRing.tsx';
import { ResultPodium } from '../../components/kit/ResultPodium.tsx';
import { triggerHaptic } from '../../lib/pwa.ts';

export function getDealCardArtUrl(card: Card): string {
  if (card.kind === 'money') return '/cards/monopoly-deal/money.webp';
  if (card.kind === 'property') {
    return card.isWild
      ? '/cards/monopoly-deal/wild.webp'
      : '/cards/monopoly-deal/property.webp';
  }
  switch (card.action) {
    case 'pass_go':
      return '/cards/monopoly-deal/pass_go.webp';
    case 'birthday':
      return '/cards/monopoly-deal/birthday.webp';
    case 'debt_collector':
      return '/cards/monopoly-deal/debt_collector.webp';
    case 'sly_deal':
      return '/cards/monopoly-deal/sly_deal.webp';
    case 'deal_breaker':
      return '/cards/monopoly-deal/deal_breaker.webp';
    case 'rent':
      return '/cards/monopoly-deal/rent.webp';
    case 'just_say_no':
      return '/cards/monopoly-deal/just_say_no.webp';
    default:
      return '/cards/monopoly-deal/property.webp';
  }
}

function cardAccent(card: Card): string {
  if (card.kind === 'money') return '#34d399';
  if (card.kind === 'property') {
    if (card.isWild) return '#a78bfa';
    return card.color ? PROPERTY_SETS[card.color].hex : '#38bdf8';
  }
  switch (card.action) {
    case 'just_say_no':
      return '#fbbf24';
    case 'sly_deal':
    case 'deal_breaker':
    case 'debt_collector':
      return '#fb7185';
    default:
      return '#22d3ee';
  }
}

export const MonopolyDealControllerView: React.FC<
  ControllerGameViewProps<
    MonopolyDealPublicView,
    MonopolyDealPrivateView,
    MonopolyDealAction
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
  onReturnToLobby
}) => {
  const [modalCard, setModalCard] = useState<Card | null>(null);
  const [movingWild, setMovingWild] = useState<Card | null>(null);
  const [debtSelection, setDebtSelection] = useState<string[]>([]);
  const [discardSelection, setDiscardSelection] = useState<string[]>([]);
  const [selectedTargetPlayer, setSelectedTargetPlayer] = useState<string>('');
  const [selectedColor, setSelectedColor] = useState<PropertyColor | ''>('');
  const [selectedPropId, setSelectedPropId] = useState<string>('');
  const [inspectedCard, setInspectedCard] =
    useState<InspectedCardData | null>(null);

  const wasTurnRef = useRef(false);
  const wasUrgentRef = useRef(false);

  useEffect(() => {
    const nowTurn = Boolean(privateState?.isMyTurn);
    if (nowTurn && !wasTurnRef.current) {
      triggerHaptic('turn');
    }
    wasTurnRef.current = nowTurn;
  }, [privateState?.isMyTurn]);

  useEffect(() => {
    const nowUrgent = Boolean(
      privateState?.isMyDebt || privateState?.isMyPendingResponse
    );
    if (nowUrgent && !wasUrgentRef.current) {
      triggerHaptic('alert');
    }
    wasUrgentRef.current = nowUrgent;
  }, [privateState?.isMyDebt, privateState?.isMyPendingResponse]);

  // Reset transient selections when phase/debt changes
  useEffect(() => {
    setDebtSelection([]);
  }, [publicState?.phase, publicState?.currentDebt?.debtorId, publicState?.currentDebt?.amount]);

  useEffect(() => {
    setDiscardSelection([]);
  }, [publicState?.phase]);

  useEffect(() => {
    if (!privateState?.isMyTurn) {
      setModalCard(null);
      setMovingWild(null);
    }
  }, [privateState?.isMyTurn]);

  const opponents = useMemo(() => {
    if (!publicState) return [];
    return publicState.players.filter((p) => p.playerId !== me.id);
  }, [publicState, me.id]);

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

  const getPlayer = (id: string) => players.find((p) => p.id === id);
  const activePlayer = getPlayer(publicState.currentPlayerId);
  const canPlayCard =
    privateState.isMyTurn && publicState.playsRemaining > 0;

  // All table cards owned by me (used for debt payment)
  const myTableItems: Array<{ card: Card; label: string }> = [
    ...privateState.myBank.map((c) => ({ card: c, label: 'Bank Cash' })),
    ...PROPERTY_COLORS.flatMap((col) =>
      privateState.myProperties[col].map((c) => ({
        card: c,
        label: PROPERTY_SETS[col].label
      }))
    )
  ];

  const myWildCards = PROPERTY_COLORS.flatMap((col) =>
    privateState.myProperties[col].filter((c) => c.isWild)
  );

  // Build CardHand items
  const handItems: CardHandItem[] = privateState.myHand.map((card) => {
    let badge = 'CASH';
    let subtitle = `Bank +$${card.value}M`;
    if (card.kind === 'property') {
      if (card.isWild) {
        badge = 'WILD DEED';
        subtitle = `Any color • Value $${card.value}M`;
      } else if (card.color) {
        const meta = PROPERTY_SETS[card.color];
        badge = meta.label;
        subtitle = `Set of ${meta.setSize} • $${card.value}M`;
      }
    } else if (card.kind === 'action') {
      badge = `ACTION • $${card.value}M`;
      subtitle = card.description;
    }
    return {
      id: card.id,
      title: card.name,
      subtitle,
      badge,
      accentColor: cardAccent(card),
      imageUrl: getDealCardArtUrl(card),
      playable: canPlayCard
    };
  });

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
      actionLabel: item.playable ? 'Use Card' : undefined
    });
  };

  const openCardModal = (card: Card) => {
    setSelectedTargetPlayer(opponents[0]?.playerId ?? '');
    setSelectedColor('');
    setSelectedPropId('');

    if (card.kind === 'action' && card.action === 'rent') {
      const ownedColors = PROPERTY_COLORS.filter(
        (c) => privateState.myProperties[c].length > 0
      );
      if (ownedColors.length > 0) {
        setSelectedColor(ownedColors[0]);
      }
    }
    setModalCard(card);
  };

  const handlePlayCard = (cardId: string) => {
    const card = privateState.myHand.find((c) => c.id === cardId);
    if (!card || !canPlayCard) return;

    if (card.kind === 'money') {
      dispatch({ type: 'PLAY_TO_BANK', cardId: card.id });
      return;
    }
    if (card.kind === 'property' && !card.isWild) {
      dispatch({ type: 'PLAY_PROPERTY', cardId: card.id });
      return;
    }
    openCardModal(card);
  };

  // --- URGENT: DEBT DUE ---
  if (privateState.isMyDebt && publicState.currentDebt) {
    const debt = publicState.currentDebt;
    const creditor = getPlayer(debt.creditorId);
    const totalOwned = myTableItems.reduce((s, x) => s + x.card.value, 0);
    const selectedTotal = myTableItems
      .filter((x) => debtSelection.includes(x.card.id))
      .reduce((s, x) => s + x.card.value, 0);

    const canSubmitDebt =
      totalOwned <= debt.amount
        ? debtSelection.length === myTableItems.length
        : selectedTotal >= debt.amount;

    const toggleDebtCard = (id: string) => {
      triggerHaptic('tap');
      setDebtSelection((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    };

    return (
      <div className="flex min-h-0 flex-1 flex-col justify-between gap-4">
        <div className="rounded-3xl border-2 border-amber-400/80 bg-amber-500/15 p-5">
          <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-widest text-amber-300">
            <AlertTriangle className="h-4 w-4" />
            Debt Due • {debt.reason}
          </div>
          <h2 className="mt-1 font-display text-2xl font-extrabold text-white">
            Pay {creditor?.name ?? 'Opponent'}{' '}
            <span className="text-emerald-300">${debt.amount}M</span>
          </h2>
          <p className="mt-1 text-xs text-amber-100/80">
            {totalOwned <= debt.amount
              ? `Your total assets ($${totalOwned}M) are at or below $${debt.amount}M — select all cards to settle.`
              : `Select bank or property cards totaling at least $${debt.amount}M (no change given).`}
          </p>
        </div>

        {privateState.hasJustSayNo && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap');
              dispatch({ type: 'PLAY_JUST_SAY_NO' });
            }}
            className="tactile-btn flex w-full touch-manipulation select-none items-center justify-center gap-2 rounded-2xl border-2 border-amber-300 bg-amber-400 py-4 font-display text-lg font-extrabold text-slate-950 shadow-neon"
          >
            <ShieldAlert className="h-5 w-5" />
            Block with JUST SAY NO!
          </button>
        )}

        <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-2.5 overflow-y-auto">
          {myTableItems.map(({ card, label }) => {
            const picked = debtSelection.includes(card.id);
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => toggleDebtCard(card.id)}
                className={`flex touch-manipulation flex-col justify-between rounded-2xl border-2 p-3 text-left transition-all ${
                  picked
                    ? 'border-emerald-400 bg-emerald-500/20'
                    : 'border-slate-800 bg-slate-900/90'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] font-bold uppercase text-slate-400">
                    {label}
                  </span>
                  <span className="rounded bg-slate-950 px-1.5 py-0.5 font-mono text-xs font-bold text-emerald-300">
                    ${card.value}M
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-white">
                    {card.name}
                  </span>
                  {picked && <Check className="h-4 w-4 text-emerald-400" />}
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={!canSubmitDebt}
          onClick={() => {
            triggerHaptic('tap');
            dispatch({ type: 'PAY_DEBT', cardIds: debtSelection });
          }}
          className={`tactile-btn w-full touch-manipulation rounded-2xl py-4 font-display text-lg font-extrabold transition-all ${
            canSubmitDebt
              ? 'bg-emerald-400 text-slate-950 shadow-neon'
              : 'bg-slate-800 text-slate-400 opacity-60'
          }`}
        >
          Pay ${selectedTotal}M / ${debt.amount}M
        </button>
      </div>
    );
  }

  // --- URGENT: PENDING ACTION (JUST SAY NO WINDOW) ---
  if (privateState.isMyPendingResponse && publicState.pendingAction) {
    const pending = publicState.pendingAction;
    const src = getPlayer(pending.sourcePlayerId);
    const label = pending.kind === 'sly_deal' ? 'Sly Deal' : 'Deal Breaker';

    return (
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-5">
        <div className="rounded-3xl border-2 border-rose-500/80 bg-rose-500/15 p-6 text-center">
          <div className="mx-auto mb-3 flex justify-center">
            <CountdownRing alarmAt={alarmAt} label="Auto-accept" />
          </div>
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-400" />
          <h2 className="mt-3 font-display text-2xl font-extrabold text-white">
            Incoming {label}!
          </h2>
          <p className="mt-2 text-sm text-rose-100/90">
            <strong>{src?.name ?? 'An opponent'}</strong> is trying to steal your{' '}
            {pending.kind === 'deal_breaker' && pending.targetSetColor
              ? `complete ${PROPERTY_SETS[pending.targetSetColor].label} set`
              : 'property card'}
            !
          </p>
        </div>

        {privateState.hasJustSayNo && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap');
              dispatch({ type: 'PLAY_JUST_SAY_NO' });
            }}
            className="tactile-btn flex w-full touch-manipulation select-none items-center justify-center gap-2 rounded-2xl bg-amber-400 py-5 font-display text-xl font-extrabold text-slate-950 shadow-neon"
          >
            <ShieldAlert className="h-6 w-6" />
            Block with JUST SAY NO!
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            triggerHaptic('tap');
            dispatch({ type: 'ACCEPT_ACTION' });
          }}
          className="tactile-btn w-full touch-manipulation rounded-2xl border border-slate-700 bg-slate-900 py-4 font-display text-base font-bold text-slate-200"
        >
          Allow It
        </button>
      </div>
    );
  }

  // --- DISCARD DOWN TO 7 ---
  if (privateState.isMyDiscard) {
    const needed = privateState.mustDiscardCount;
    const toggleDiscard = (id: string) => {
      triggerHaptic('tap');
      setDiscardSelection((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    };

    return (
      <div className="flex min-h-0 flex-1 flex-col justify-between gap-4">
        <div className="rounded-3xl border border-amber-400/60 bg-amber-500/15 p-5">
          <div className="font-mono text-xs font-bold uppercase tracking-widest text-amber-300">
            Hand Limit (Max 7)
          </div>
          <h2 className="mt-1 font-display text-2xl font-extrabold text-white">
            Discard {needed} card{needed === 1 ? '' : 's'}
          </h2>
          <p className="mt-1 text-xs text-slate-300">
            Selected {discardSelection.length} of {needed}
          </p>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-2.5 overflow-y-auto">
          {privateState.myHand.map((card) => {
            const picked = discardSelection.includes(card.id);
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => toggleDiscard(card.id)}
                className={`flex touch-manipulation flex-col justify-between rounded-2xl border-2 p-3 text-left ${
                  picked
                    ? 'border-rose-400 bg-rose-500/20'
                    : 'border-slate-800 bg-slate-900'
                }`}
              >
                <span className="font-mono text-[10px] font-bold uppercase text-slate-400">
                  {card.kind} • ${card.value}M
                </span>
                <div className="mt-1 flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-white">
                    {card.name}
                  </span>
                  {picked && <Check className="h-4 w-4 text-rose-400" />}
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={discardSelection.length !== needed}
          onClick={() => {
            triggerHaptic('tap');
            dispatch({ type: 'DISCARD_CARDS', cardIds: discardSelection });
          }}
          className={`tactile-btn w-full touch-manipulation rounded-2xl py-4 font-display text-lg font-extrabold ${
            discardSelection.length === needed
              ? 'bg-emerald-400 text-slate-950 shadow-neon'
              : 'bg-slate-800 text-slate-400 opacity-60'
          }`}
        >
          Confirm Discard ({discardSelection.length}/{needed})
        </button>
      </div>
    );
  }

  // --- MAIN PLAY / WAIT VIEW ---
  const ownedColors = PROPERTY_COLORS.filter(
    (c) => privateState.myProperties[c].length > 0
  );

  const stealableProps = opponents.flatMap((opp) => {
    const oppMeta = getPlayer(opp.playerId);
    return PROPERTY_COLORS.flatMap((col) => {
      const cards = opp.properties[col] ?? [];
      if (cards.length >= PROPERTY_SETS[col].setSize) return [];
      return cards.map((card) => ({
        oppId: opp.playerId,
        oppName: oppMeta?.name ?? 'Opponent',
        color: col,
        card
      }));
    });
  });

  const stealableSets = opponents.flatMap((opp) => {
    const oppMeta = getPlayer(opp.playerId);
    return opp.completeSets.map((col) => ({
      oppId: opp.playerId,
      oppName: oppMeta?.name ?? 'Opponent',
      color: col
    }));
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between gap-3">
      {/* Turn & My Table Summary */}
      <div className="space-y-2.5 rounded-3xl border border-slate-800 bg-slate-900/90 p-4">
        <div className="flex items-center justify-between gap-2">
          {privateState.isMyTurn ? (
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-emerald-400" />
              <span className="font-display text-lg font-extrabold text-emerald-300">
                Your Turn • {publicState.playsRemaining} play
                {publicState.playsRemaining === 1 ? '' : 's'} left
              </span>
            </div>
          ) : (
            <div className="text-sm font-medium text-slate-300">
              Waiting for{' '}
              <strong className="text-white">
                {activePlayer?.name ?? 'player'}
              </strong>
              ...
            </div>
          )}
          <div className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-xs font-bold text-emerald-300">
            <Banknote className="h-3.5 w-3.5" />${privateState.myBankTotal}M
          </div>
        </div>

        {/* Mini Property Set Progress */}
        <div className="flex flex-wrap gap-1.5">
          {PROPERTY_COLORS.map((col) => {
            const meta = PROPERTY_SETS[col];
            const count = privateState.myProperties[col].length;
            const complete = count >= meta.setSize;
            return (
              <div
                key={col}
                className={`flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
                  complete
                    ? 'text-slate-950'
                    : count > 0
                    ? 'bg-slate-950 text-white'
                    : 'border-slate-800 bg-slate-950/60 text-slate-400'
                }`}
                style={{
                  borderColor: count > 0 ? meta.hex : undefined,
                  backgroundColor: complete ? meta.hex : undefined
                }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: complete ? '#020617' : meta.hex }}
                />
                <span>
                  {meta.label.slice(0, 4)} {count}/{meta.setSize}
                </span>
              </div>
            );
          })}
        </div>

        {/* Move Wild button strip if player has wilds on table during turn */}
        {privateState.isMyTurn && myWildCards.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {myWildCards.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setMovingWild(w);
                }}
                className="touch-manipulation rounded-lg border border-violet-400/50 bg-violet-500/15 px-2.5 py-1 text-[11px] font-bold text-violet-200"
              >
                Move Wild ({w.color ? PROPERTY_SETS[w.color].label : ''})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Hand of Cards */}
      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {privateState.myHand.length === 0 ? (
          <div className="flex h-40 items-center justify-center rounded-3xl border border-dashed border-slate-800 text-sm text-slate-400">
            Hand empty — you&apos;ll draw 5 cards next turn!
          </div>
        ) : (
          <CardHand
            cards={handItems}
            onPlayCard={handlePlayCard}
            onInspectCard={handleInspectCard}
          />
        )}
      </div>

      {/* Bottom End Turn Bar */}
      {privateState.isMyTurn && (
        <button
          type="button"
          onClick={() => {
            triggerHaptic('tap');
            dispatch({ type: 'END_TURN' });
          }}
          className={`tactile-btn flex w-full touch-manipulation items-center justify-center gap-2 rounded-2xl py-4 font-display text-lg font-extrabold ${
            privateState.myHand.length > 7
              ? 'bg-amber-400 text-slate-950 shadow-neon'
              : publicState.playsRemaining === 0
              ? 'bg-emerald-400 text-slate-950 shadow-neon'
              : 'border border-slate-700 bg-slate-800 text-white'
          }`}
        >
          <span>
            {privateState.myHand.length > 7
              ? `End Turn (Discard ${privateState.myHand.length - 7})`
              : 'End Turn'}
          </span>
          <ArrowRight className="h-5 w-5" />
        </button>
      )}

      {/* Wild Card Color Picker / Move Wild Modal */}
      {(modalCard?.kind === 'property' && modalCard.isWild) || movingWild ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/90 p-4 sm:items-center">
          <div className="max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-5 shadow-card">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-white">
                {movingWild ? 'Move Wild Deed' : 'Place Wild Deed'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setModalCard(null);
                  setMovingWild(null);
                }}
                className="touch-manipulation rounded-xl p-2 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Choose which property color set to add this Wild card to:
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {PROPERTY_COLORS.map((col) => {
                const meta = PROPERTY_SETS[col];
                const count = privateState.myProperties[col].length;
                return (
                  <button
                    key={col}
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      if (movingWild) {
                        dispatch({
                          type: 'MOVE_WILD',
                          cardId: movingWild.id,
                          toColor: col
                        });
                        setMovingWild(null);
                      } else if (modalCard) {
                        dispatch({
                          type: 'PLAY_PROPERTY',
                          cardId: modalCard.id,
                          color: col
                        });
                        setModalCard(null);
                      }
                    }}
                    className="tactile-btn flex touch-manipulation items-center justify-between rounded-2xl border p-3.5 text-left"
                    style={{
                      borderColor: meta.hex,
                      backgroundColor: `${meta.hex}22`
                    }}
                  >
                    <span className="font-display text-sm font-bold text-white">
                      {meta.label}
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-300">
                      {count}/{meta.setSize}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* Action Card Target Picker / Bank Modal */}
      {modalCard && modalCard.kind === 'action' && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/90 p-4 sm:items-center">
          <div className="max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-5 shadow-card">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                  Action Card • Value ${modalCard.value}M
                </span>
                <h3 className="font-display text-xl font-extrabold text-white">
                  {modalCard.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalCard(null)}
                className="touch-manipulation rounded-xl p-2 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-sm text-slate-300">{modalCard.description}</p>

            <div className="mt-4 space-y-3">
              {/* Simple Action (Pass Go / Birthday) */}
              {(modalCard.action === 'pass_go' || modalCard.action === 'birthday') && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    dispatch({ type: 'PLAY_ACTION', cardId: modalCard.id });
                    setModalCard(null);
                  }}
                  className="tactile-btn w-full touch-manipulation rounded-2xl bg-cyan-400 py-4 font-display text-base font-extrabold text-slate-950 shadow-neon"
                >
                  Play {modalCard.name}
                </button>
              )}

              {/* Rent: pick owned color */}
              {modalCard.action === 'rent' && (
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Choose Set to Charge Rent
                  </div>
                  {ownedColors.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-400">
                      You have no properties on the table yet. Bank this card as cash instead!
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        {ownedColors.map((col) => {
                          const meta = PROPERTY_SETS[col];
                          const count = privateState.myProperties[col].length;
                          const rentVal =
                            meta.rent[Math.min(count, meta.setSize) - 1];
                          const active = selectedColor === col;
                          return (
                            <button
                              key={col}
                              type="button"
                              onClick={() => setSelectedColor(col)}
                              className={`touch-manipulation rounded-2xl border-2 p-3 text-left ${
                                active
                                  ? 'bg-slate-800'
                                  : 'bg-slate-950/80 opacity-80'
                              }`}
                              style={{ borderColor: meta.hex }}
                            >
                              <div className="font-display text-sm font-bold text-white">
                                {meta.label}
                              </div>
                              <div className="font-mono text-xs font-bold text-emerald-300">
                                Charge ${rentVal}M
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={!selectedColor}
                        onClick={() => {
                          if (!selectedColor) return;
                          triggerHaptic('tap');
                          dispatch({
                            type: 'PLAY_ACTION',
                            cardId: modalCard.id,
                            targetSetColor: selectedColor
                          });
                          setModalCard(null);
                        }}
                        className="tactile-btn w-full touch-manipulation rounded-2xl bg-cyan-400 py-3.5 font-display text-base font-extrabold text-slate-950 disabled:opacity-50"
                      >
                        Charge Rent
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Debt Collector: pick opponent */}
              {modalCard.action === 'debt_collector' && (
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Choose Opponent ($5M)
                  </div>
                  <div className="space-y-2">
                    {opponents.map((opp) => {
                      const p = getPlayer(opp.playerId);
                      const propCount = PROPERTY_COLORS.reduce(
                        (s, c) => s + opp.properties[c].length,
                        0
                      );
                      const active = selectedTargetPlayer === opp.playerId;
                      return (
                        <button
                          key={opp.playerId}
                          type="button"
                          onClick={() => setSelectedTargetPlayer(opp.playerId)}
                          className={`flex w-full touch-manipulation items-center justify-between rounded-2xl border-2 p-3 text-left ${
                            active
                              ? 'border-rose-400 bg-rose-500/15'
                              : 'border-slate-800 bg-slate-950'
                          }`}
                        >
                          <span className="font-display text-base font-bold text-white">
                            {p?.avatar} {p?.name}
                          </span>
                          <span className="font-mono text-xs text-slate-300">
                            ${opp.bankTotal}M bank • {propCount} props
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={!selectedTargetPlayer}
                    onClick={() => {
                      triggerHaptic('tap');
                      dispatch({
                        type: 'PLAY_ACTION',
                        cardId: modalCard.id,
                        targetPlayerId: selectedTargetPlayer
                      });
                      setModalCard(null);
                    }}
                    className="tactile-btn w-full touch-manipulation rounded-2xl bg-rose-400 py-3.5 font-display text-base font-extrabold text-slate-950 disabled:opacity-50"
                  >
                    Collect $5M
                  </button>
                </div>
              )}

              {/* Sly Deal: pick non-complete property */}
              {modalCard.action === 'sly_deal' && (
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Pick a Property to Steal (Incomplete Sets Only)
                  </div>
                  {stealableProps.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-400">
                      No stealable properties on opponents&apos; tables right now.
                    </div>
                  ) : (
                    <>
                      <div className="max-h-48 space-y-2 overflow-y-auto">
                        {stealableProps.map((item) => {
                          const meta = PROPERTY_SETS[item.color];
                          const active =
                            selectedPropId === item.card.id &&
                            selectedTargetPlayer === item.oppId;
                          return (
                            <button
                              key={`${item.oppId}-${item.card.id}`}
                              type="button"
                              onClick={() => {
                                setSelectedTargetPlayer(item.oppId);
                                setSelectedPropId(item.card.id);
                              }}
                              className={`flex w-full touch-manipulation items-center justify-between rounded-2xl border-2 p-3 text-left ${
                                active
                                  ? 'border-rose-400 bg-rose-500/15'
                                  : 'border-slate-800 bg-slate-950'
                              }`}
                            >
                              <div>
                                <div className="font-display text-sm font-bold text-white">
                                  {item.card.name}
                                </div>
                                <div className="text-xs text-slate-400">
                                  {item.oppName} • {meta.label}
                                </div>
                              </div>
                              <span
                                className="h-3 w-3 rounded-full"
                                style={{ backgroundColor: meta.hex }}
                              />
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={!selectedPropId || !selectedTargetPlayer}
                        onClick={() => {
                          triggerHaptic('tap');
                          dispatch({
                            type: 'PLAY_ACTION',
                            cardId: modalCard.id,
                            targetPlayerId: selectedTargetPlayer,
                            targetPropId: selectedPropId
                          });
                          setModalCard(null);
                        }}
                        className="tactile-btn w-full touch-manipulation rounded-2xl bg-rose-400 py-3.5 font-display text-base font-extrabold text-slate-950 disabled:opacity-50"
                      >
                        Steal Property
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Deal Breaker: pick complete set */}
              {modalCard.action === 'deal_breaker' && (
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Pick a Complete Set to Steal
                  </div>
                  {stealableSets.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-400">
                      No opponent has a complete set yet.
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2">
                        {stealableSets.map((s) => {
                          const meta = PROPERTY_SETS[s.color];
                          const active =
                            selectedTargetPlayer === s.oppId &&
                            selectedColor === s.color;
                          return (
                            <button
                              key={`${s.oppId}-${s.color}`}
                              type="button"
                              onClick={() => {
                                setSelectedTargetPlayer(s.oppId);
                                setSelectedColor(s.color);
                              }}
                              className={`flex w-full touch-manipulation items-center justify-between rounded-2xl border-2 p-3 text-left ${
                                active
                                  ? 'border-rose-400 bg-rose-500/15'
                                  : 'border-slate-800 bg-slate-950'
                              }`}
                            >
                              <div>
                                <div className="font-display text-sm font-bold text-white">
                                  {meta.label} Complete Set ({meta.setSize}/{meta.setSize})
                                </div>
                                <div className="text-xs text-slate-400">
                                  Owned by {s.oppName}
                                </div>
                              </div>
                              <span
                                className="h-3 w-3 rounded-full"
                                style={{ backgroundColor: meta.hex }}
                              />
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={!selectedColor || !selectedTargetPlayer}
                        onClick={() => {
                          if (!selectedColor) return;
                          triggerHaptic('tap');
                          dispatch({
                            type: 'PLAY_ACTION',
                            cardId: modalCard.id,
                            targetPlayerId: selectedTargetPlayer,
                            targetSetColor: selectedColor
                          });
                          setModalCard(null);
                        }}
                        className="tactile-btn w-full touch-manipulation rounded-2xl bg-rose-400 py-3.5 font-display text-base font-extrabold text-slate-950 disabled:opacity-50"
                      >
                        Steal Complete Set!
                      </button>
                    </>
                  )}
                </div>
              )}

              {modalCard.action === 'just_say_no' && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  Keep this in your hand to block any Debt, Sly Deal, or Deal Breaker targeting you — or bank it below for +$4M!
                </div>
              )}

              {/* Always allow banking action cards as cash */}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  dispatch({ type: 'PLAY_TO_BANK', cardId: modalCard.id });
                  setModalCard(null);
                }}
                className="tactile-btn flex w-full touch-manipulation items-center justify-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 py-3.5 font-display text-sm font-bold text-emerald-300"
              >
                <Banknote className="h-4 w-4" />
                Bank as +${modalCard.value}M Cash
              </button>
            </div>
          </div>
        </div>
      )}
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
