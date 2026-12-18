import type { EngineOutput, GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import type {
  UnoAction,
  UnoCard,
  UnoColor,
  UnoPrivateView,
  UnoPublicView,
  UnoSettings,
  UnoState,
  UnoValue
} from './types.ts';

const COLORS: UnoColor[] = ['red', 'cyan', 'amber', 'emerald'];
const NUMBER_VALUES: UnoValue[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const ACTION_VALUES: UnoValue[] = ['skip', 'reverse', 'draw2'];

function isValidColor(c: unknown): c is UnoColor {
  return c === 'red' || c === 'cyan' || c === 'amber' || c === 'emerald';
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createDeck(rng: () => number): UnoCard[] {
  const cards: UnoCard[] = [];
  for (const color of COLORS) {
    cards.push({ id: `${color}-0-0`, color, value: '0' });
    for (const value of [...NUMBER_VALUES.slice(1), ...ACTION_VALUES]) {
      cards.push({ id: `${color}-${value}-0`, color, value });
      cards.push({ id: `${color}-${value}-1`, color, value });
    }
  }
  for (let i = 0; i < 4; i++) {
    cards.push({ id: `wild-${i}`, color: 'wild', value: 'wild' });
    cards.push({ id: `wild4-${i}`, color: 'wild', value: 'wild4' });
  }
  return shuffle(cards, rng);
}

function playerName(players: Player[], playerId: string): string {
  return players.find((p) => p.id === playerId)?.name ?? 'Player';
}

function stepIndex(idx: number, dir: 1 | -1, steps: number, len: number): number {
  return (((idx + dir * steps) % len) + len) % len;
}

function drawFromPiles(
  drawPile: UnoCard[],
  discardPile: UnoCard[],
  count: number,
  rng: () => number
): { drawn: UnoCard[]; drawPile: UnoCard[]; discardPile: UnoCard[] } {
  let nextDraw = [...drawPile];
  let nextDiscard = [...discardPile];
  const drawn: UnoCard[] = [];

  for (let i = 0; i < count; i++) {
    if (nextDraw.length === 0) {
      if (nextDiscard.length <= 1) {
        break;
      }
      const top = nextDiscard[nextDiscard.length - 1];
      const recyclable = nextDiscard.slice(0, -1);
      nextDraw = shuffle(recyclable, rng);
      nextDiscard = [top];
    }
    const card = nextDraw.pop();
    if (!card) break;
    drawn.push(card);
  }

  return { drawn, drawPile: nextDraw, discardPile: nextDiscard };
}

function isPlayableBase(card: UnoCard, topCard: UnoCard, activeColor: UnoColor): boolean {
  if (card.color === 'wild') return true;
  if (card.color === activeColor) return true;
  return card.value === topCard.value;
}

function isCardPlayable(card: UnoCard, state: UnoState): boolean {
  if (state.phase !== 'PLAY') return false;
  if (state.pendingDrawCount > 0) {
    return state.settings.stackDrawCards && card.value === 'draw2';
  }
  if (state.hasDrawnThisTurn && state.drawnCardId) {
    if (card.id !== state.drawnCardId) return false;
  }
  const topCard = state.discardPile[state.discardPile.length - 1];
  return isPlayableBase(card, topCard, state.activeColor);
}

function formatCardLabel(card: UnoCard): string {
  const valMap: Record<UnoValue, string> = {
    '0': '0',
    '1': '1',
    '2': '2',
    '3': '3',
    '4': '4',
    '5': '5',
    '6': '6',
    '7': '7',
    '8': '8',
    '9': '9',
    skip: 'Skip',
    reverse: 'Reverse',
    draw2: '+2',
    wild: 'Wild',
    wild4: 'Wild +4'
  };
  if (card.color === 'wild') return valMap[card.value];
  return `${card.color.toUpperCase()} ${valMap[card.value]}`;
}

export const unoEngine: GameEngineModule<
  UnoState,
  UnoPublicView,
  UnoPrivateView,
  UnoAction,
  UnoSettings
> = {
  id: 'uno',
  name: 'Neon Flip (Uno)',
  tagline: 'Match neon hues, stack +2s, and yell UNO fast',
  description:
    'Race to empty your hand by matching colors or numbers. Drop Skips, Reverses, +2 chains, and Wild +4s—and catch anyone who forgets to shout UNO!',
  category: 'card',
  accentColor: '#f43f5e',
  minPlayers: 2,
  maxPlayers: 8,
  defaultSettings: {
    stackDrawCards: true,
    drawUntilPlayable: false
  },
  settingsSchema: [
    {
      key: 'stackDrawCards',
      label: 'Stack +2 Draw Cards',
      type: 'boolean'
    },
    {
      key: 'drawUntilPlayable',
      label: 'Draw Until Playable',
      type: 'boolean'
    }
  ],

  createInitialState(players, settings, rng): EngineOutput<UnoState> {
    const mergedSettings: UnoSettings = {
      ...unoEngine.defaultSettings,
      ...settings
    };
    const sorted = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
    const playerOrder = sorted.map((p) => p.id);
    const deck = createDeck(rng);
    const hands: Record<string, UnoCard[]> = {};

    for (const id of playerOrder) {
      hands[id] = deck.splice(deck.length - 7, 7);
    }

    // Pick a clean number card as the initial discard top card
    let starterIdx = deck.findIndex(
      (c) => c.color !== 'wild' && NUMBER_VALUES.includes(c.value)
    );
    if (starterIdx === -1) starterIdx = deck.length - 1;
    const [starterCard] = deck.splice(starterIdx, 1);
    const activeColor: UnoColor =
      starterCard.color === 'wild' ? 'red' : starterCard.color;

    return {
      state: {
        settings: mergedSettings,
        phase: 'PLAY',
        playerOrder,
        turnIndex: 0,
        direction: 1,
        drawPile: deck,
        discardPile: [starterCard],
        hands,
        activeColor,
        pendingDrawCount: 0,
        hasDrawnThisTurn: false,
        drawnCardId: null,
        unoCalledIds: [],
        unoVulnerableId: null,
        lastEventText: `${playerName(players, playerOrder[0])}'s turn — match ${activeColor.toUpperCase()} or ${starterCard.value}!`,
        winnerId: null,
        turnCount: 0
      },
      sfx: ['start', 'turn'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players, rng): EngineOutput<UnoState> {
    if (state.phase === 'FINISHED') {
      throw new Error('Game is already finished.');
    }

    const payload = action.payload;
    const numPlayers = state.playerOrder.length;
    const currentPlayerId = state.playerOrder[state.turnIndex];

    if (payload.type === 'CALL_UNO') {
      if (!state.playerOrder.includes(action.playerId)) {
        throw new Error('You are not in this game.');
      }
      const hand = state.hands[action.playerId] ?? [];
      const canSaveSelf = hand.length === 1;
      const canPreCall =
        action.playerId === currentPlayerId && hand.length === 2;

      if (!canSaveSelf && !canPreCall) {
        throw new Error('You can only shout UNO with 1 card (or 2 cards on your turn)!');
      }
      if (state.unoCalledIds.includes(action.playerId)) {
        throw new Error('You already shouted UNO!');
      }

      const nextUnoCalled = [...state.unoCalledIds, action.playerId];
      const nextVulnerable =
        state.unoVulnerableId === action.playerId ? null : state.unoVulnerableId;

      return {
        state: {
          ...state,
          unoCalledIds: nextUnoCalled,
          unoVulnerableId: nextVulnerable,
          lastEventText: `${playerName(players, action.playerId)} shouted UNO!`
        },
        sfx: ['reveal'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'CATCH_UNO') {
      if (!state.playerOrder.includes(action.playerId)) {
        throw new Error('You are not in this game.');
      }
      if (action.playerId === payload.targetPlayerId) {
        throw new Error('You cannot catch yourself.');
      }
      if (
        !state.unoVulnerableId ||
        state.unoVulnerableId !== payload.targetPlayerId
      ) {
        throw new Error('That player is not vulnerable to UNO catch.');
      }

      const targetHand = state.hands[payload.targetPlayerId] ?? [];
      if (targetHand.length !== 1 || state.unoCalledIds.includes(payload.targetPlayerId)) {
        throw new Error('Target already has UNO protection.');
      }

      const { drawn, drawPile, discardPile } = drawFromPiles(
        state.drawPile,
        state.discardPile,
        2,
        rng
      );

      return {
        state: {
          ...state,
          drawPile,
          discardPile,
          hands: {
            ...state.hands,
            [payload.targetPlayerId]: [...targetHand, ...drawn]
          },
          unoCalledIds: state.unoCalledIds.filter((id) => id !== payload.targetPlayerId),
          unoVulnerableId: null,
          lastEventText: `${playerName(players, action.playerId)} caught ${playerName(players, payload.targetPlayerId)} without UNO! +${drawn.length} penalty!`
        },
        sfx: ['nope', 'card_draw'],
        scheduleAlarmMs: null
      };
    }

    if (action.playerId !== currentPlayerId) {
      throw new Error('Wait for your turn!');
    }

    if (payload.type === 'PASS_TURN') {
      if (!state.hasDrawnThisTurn) {
        throw new Error('Draw or play a card first.');
      }
      const nextIdx = stepIndex(state.turnIndex, state.direction, 1, numPlayers);
      const nextId = state.playerOrder[nextIdx];
      return {
        state: {
          ...state,
          turnIndex: nextIdx,
          hasDrawnThisTurn: false,
          drawnCardId: null,
          unoVulnerableId: null,
          lastEventText: `${playerName(players, action.playerId)} passed. ${playerName(players, nextId)}'s turn.`,
          turnCount: state.turnCount + 1
        },
        sfx: ['turn'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'DRAW_CARD') {
      if (state.hasDrawnThisTurn) {
        throw new Error('You already drew a playable card—play it or pass.');
      }

      const actorName = playerName(players, action.playerId);
      const actorHand = state.hands[action.playerId] ?? [];

      // Case 1: Resolve pending +2 stack penalty
      if (state.pendingDrawCount > 0) {
        const { drawn, drawPile, discardPile } = drawFromPiles(
          state.drawPile,
          state.discardPile,
          state.pendingDrawCount,
          rng
        );
        const nextIdx = stepIndex(state.turnIndex, state.direction, 1, numPlayers);
        const nextId = state.playerOrder[nextIdx];
        return {
          state: {
            ...state,
            drawPile,
            discardPile,
            hands: {
              ...state.hands,
              [action.playerId]: [...actorHand, ...drawn]
            },
            turnIndex: nextIdx,
            pendingDrawCount: 0,
            hasDrawnThisTurn: false,
            drawnCardId: null,
            unoCalledIds: state.unoCalledIds.filter((id) => id !== action.playerId),
            unoVulnerableId: null,
            lastEventText: `${actorName} drew ${drawn.length} stacked cards! ${playerName(players, nextId)}'s turn.`,
            turnCount: state.turnCount + 1
          },
          sfx: ['card_draw', 'turn'],
          scheduleAlarmMs: null
        };
      }

      const topCard = state.discardPile[state.discardPile.length - 1];

      // Case 2: Draw until playable OR single draw
      let nextDrawPile = state.drawPile;
      let nextDiscardPile = state.discardPile;
      const drawnCards: UnoCard[] = [];
      let playableDrawn: UnoCard | null = null;

      if (state.settings.drawUntilPlayable) {
        while (drawnCards.length < 108) {
          const res = drawFromPiles(nextDrawPile, nextDiscardPile, 1, rng);
          nextDrawPile = res.drawPile;
          nextDiscardPile = res.discardPile;
          if (res.drawn.length === 0) break;
          const card = res.drawn[0];
          drawnCards.push(card);
          if (isPlayableBase(card, topCard, state.activeColor)) {
            playableDrawn = card;
            break;
          }
        }
      } else {
        const res = drawFromPiles(nextDrawPile, nextDiscardPile, 1, rng);
        nextDrawPile = res.drawPile;
        nextDiscardPile = res.discardPile;
        if (res.drawn.length > 0) {
          const card = res.drawn[0];
          drawnCards.push(card);
          if (isPlayableBase(card, topCard, state.activeColor)) {
            playableDrawn = card;
          }
        }
      }

      const updatedHand = [...actorHand, ...drawnCards];
      const nextUnoCalled = state.unoCalledIds.filter((id) => id !== action.playerId);

      if (playableDrawn) {
        return {
          state: {
            ...state,
            drawPile: nextDrawPile,
            discardPile: nextDiscardPile,
            hands: {
              ...state.hands,
              [action.playerId]: updatedHand
            },
            hasDrawnThisTurn: true,
            drawnCardId: playableDrawn.id,
            unoCalledIds: nextUnoCalled,
            unoVulnerableId: null,
            lastEventText:
              drawnCards.length > 1
                ? `${actorName} drew ${drawnCards.length} cards and found ${formatCardLabel(playableDrawn)}!`
                : `${actorName} drew a playable card!`
          },
          sfx: ['card_draw'],
          scheduleAlarmMs: null
        };
      }

      const nextIdx = stepIndex(state.turnIndex, state.direction, 1, numPlayers);
      const nextId = state.playerOrder[nextIdx];
      return {
        state: {
          ...state,
          drawPile: nextDrawPile,
          discardPile: nextDiscardPile,
          hands: {
            ...state.hands,
            [action.playerId]: updatedHand
          },
          turnIndex: nextIdx,
          hasDrawnThisTurn: false,
          drawnCardId: null,
          unoCalledIds: nextUnoCalled,
          unoVulnerableId: null,
          lastEventText:
            drawnCards.length === 0
              ? `No cards left to draw — ${playerName(players, nextId)}'s turn.`
              : `${actorName} drew ${drawnCards.length} card${drawnCards.length > 1 ? 's' : ''}. ${playerName(players, nextId)}'s turn.`,
          turnCount: state.turnCount + 1
        },
        sfx: ['card_draw', 'turn'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'PLAY_CARD') {
      const actorHand = state.hands[action.playerId] ?? [];
      const card = actorHand.find((c) => c.id === payload.cardId);
      if (!card) {
        throw new Error('Card not found in your hand.');
      }
      if (!isCardPlayable(card, state)) {
        throw new Error('That card cannot be played right now.');
      }

      const remainingHand = actorHand.filter((c) => c.id !== card.id);
      let nextColor: UnoColor;
      if (card.color === 'wild') {
        if (remainingHand.length === 0 && !isValidColor(payload.chosenColor)) {
          nextColor = 'red';
        } else {
          if (!isValidColor(payload.chosenColor)) {
            throw new Error('Pick a neon color for your Wild card.');
          }
          nextColor = payload.chosenColor;
        }
      } else {
        nextColor = card.color;
      }

      let nextDrawPile = state.drawPile;
      let nextDiscardPile = [...state.discardPile, card];
      const nextHands: Record<string, UnoCard[]> = {
        ...state.hands,
        [action.playerId]: remainingHand
      };

      const actorName = playerName(players, action.playerId);

      // Immediate win if hand is now empty!
      if (remainingHand.length === 0) {
        return {
          state: {
            ...state,
            phase: 'FINISHED',
            drawPile: nextDrawPile,
            discardPile: nextDiscardPile,
            hands: nextHands,
            activeColor: nextColor,
            pendingDrawCount: 0,
            hasDrawnThisTurn: false,
            drawnCardId: null,
            unoVulnerableId: null,
            winnerId: action.playerId,
            lastEventText: `${actorName} played ${formatCardLabel(card)} and emptied their hand!`,
            turnCount: state.turnCount + 1
          },
          sfx: ['card_play', 'win'],
          scheduleAlarmMs: null
        };
      }

      // Update UNO status for actor
      let nextUnoCalled = [...state.unoCalledIds];
      let nextUnoVulnerable: string | null = null;
      if (remainingHand.length === 1) {
        if (!nextUnoCalled.includes(action.playerId)) {
          nextUnoVulnerable = action.playerId;
        }
      } else {
        nextUnoCalled = nextUnoCalled.filter((id) => id !== action.playerId);
      }

      let nextDirection = state.direction;
      let nextTurnIndex = stepIndex(state.turnIndex, nextDirection, 1, numPlayers);
      let nextPendingDraw = state.pendingDrawCount;
      let eventText = `${actorName} played ${formatCardLabel(card)}.`;
      const sfx: SfxCue[] = ['card_play'];

      if (card.value === 'reverse') {
        nextDirection = (state.direction * -1) as 1 | -1;
        if (numPlayers === 2) {
          // In 2-player Uno, Reverse acts as Skip!
          nextTurnIndex = state.turnIndex;
          eventText = `${actorName} played Reverse (acts as Skip)! ${actorName} goes again!`;
        } else {
          nextTurnIndex = stepIndex(state.turnIndex, nextDirection, 1, numPlayers);
          eventText = `${actorName} flipped direction! ${playerName(players, state.playerOrder[nextTurnIndex])}'s turn.`;
        }
        sfx.push('turn');
      } else if (card.value === 'skip') {
        const skippedId = state.playerOrder[stepIndex(state.turnIndex, nextDirection, 1, numPlayers)];
        nextTurnIndex = stepIndex(state.turnIndex, nextDirection, 2, numPlayers);
        eventText = `${actorName} skipped ${playerName(players, skippedId)}!`;
        sfx.push('nope', 'turn');
      } else if (card.value === 'draw2') {
        if (state.settings.stackDrawCards) {
          nextPendingDraw = state.pendingDrawCount + 2;
          nextTurnIndex = stepIndex(state.turnIndex, nextDirection, 1, numPlayers);
          const victimName = playerName(players, state.playerOrder[nextTurnIndex]);
          eventText = `${actorName} dropped +2! ${victimName} faces +${nextPendingDraw} (stack or draw).`;
          sfx.push('turn');
        } else {
          const victimId = state.playerOrder[stepIndex(state.turnIndex, nextDirection, 1, numPlayers)];
          const res = drawFromPiles(nextDrawPile, nextDiscardPile, 2, rng);
          nextDrawPile = res.drawPile;
          nextDiscardPile = res.discardPile;
          nextHands[victimId] = [...(nextHands[victimId] ?? []), ...res.drawn];
          nextUnoCalled = nextUnoCalled.filter((id) => id !== victimId);
          nextTurnIndex = stepIndex(state.turnIndex, nextDirection, 2, numPlayers);
          eventText = `${actorName} hit ${playerName(players, victimId)} with +2 and skipped them!`;
          sfx.push('card_draw', 'turn');
        }
      } else if (card.value === 'wild4') {
        const victimId = state.playerOrder[stepIndex(state.turnIndex, nextDirection, 1, numPlayers)];
        const res = drawFromPiles(nextDrawPile, nextDiscardPile, 4, rng);
        nextDrawPile = res.drawPile;
        nextDiscardPile = res.discardPile;
        nextHands[victimId] = [...(nextHands[victimId] ?? []), ...res.drawn];
        nextUnoCalled = nextUnoCalled.filter((id) => id !== victimId);
        nextTurnIndex = stepIndex(state.turnIndex, nextDirection, 2, numPlayers);
        eventText = `${actorName} played Wild +4 → ${nextColor.toUpperCase()}! ${playerName(players, victimId)} draws 4 & is skipped.`;
        sfx.push('card_draw', 'turn');
      } else if (card.value === 'wild') {
        eventText = `${actorName} played Wild → ${nextColor.toUpperCase()}!`;
        sfx.push('turn');
      } else {
        sfx.push('turn');
      }

      return {
        state: {
          ...state,
          drawPile: nextDrawPile,
          discardPile: nextDiscardPile,
          hands: nextHands,
          direction: nextDirection,
          turnIndex: nextTurnIndex,
          activeColor: nextColor,
          pendingDrawCount: nextPendingDraw,
          hasDrawnThisTurn: false,
          drawnCardId: null,
          unoCalledIds: nextUnoCalled,
          unoVulnerableId: nextUnoVulnerable,
          lastEventText: eventText,
          turnCount: state.turnCount + 1
        },
        sfx,
        scheduleAlarmMs: null
      };
    }

    throw new Error('Unknown Uno action.');
  },

  onForceSkip(state, players, rng): EngineOutput<UnoState> {
    if (state.phase === 'FINISHED') return { state };

    const skippedId = state.playerOrder[state.turnIndex];
    const skippedName = playerName(players, skippedId);
    let nextDrawPile = state.drawPile;
    let nextDiscardPile = state.discardPile;
    const nextHands = { ...state.hands };
    let nextUnoCalled = [...state.unoCalledIds];

    if (state.pendingDrawCount > 0) {
      const res = drawFromPiles(
        nextDrawPile,
        nextDiscardPile,
        state.pendingDrawCount,
        rng
      );
      nextDrawPile = res.drawPile;
      nextDiscardPile = res.discardPile;
      nextHands[skippedId] = [...(nextHands[skippedId] ?? []), ...res.drawn];
      nextUnoCalled = nextUnoCalled.filter((id) => id !== skippedId);
    }

    const nextIdx = stepIndex(
      state.turnIndex,
      state.direction,
      1,
      state.playerOrder.length
    );
    const nextName = playerName(players, state.playerOrder[nextIdx]);

    return {
      state: {
        ...state,
        drawPile: nextDrawPile,
        discardPile: nextDiscardPile,
        hands: nextHands,
        turnIndex: nextIdx,
        pendingDrawCount: 0,
        hasDrawnThisTurn: false,
        drawnCardId: null,
        unoCalledIds: nextUnoCalled,
        unoVulnerableId: null,
        lastEventText: `${skippedName}'s turn was skipped. Up next: ${nextName}`,
        turnCount: state.turnCount + 1
      },
      sfx: ['turn'],
      scheduleAlarmMs: null
    };
  },

  onPlayerRemoved(state, removedPlayerId, players, rng): EngineOutput<UnoState> {
    const removedIdx = state.playerOrder.indexOf(removedPlayerId);
    if (removedIdx === -1) return { state };

    const remainingOrder = state.playerOrder.filter((id) => id !== removedPlayerId);
    const removedCards = state.hands[removedPlayerId] ?? [];
    const nextHands = { ...state.hands };
    delete nextHands[removedPlayerId];

    const nextDrawPile = shuffle([...state.drawPile, ...removedCards], rng);
    const nextUnoCalled = state.unoCalledIds.filter((id) => id !== removedPlayerId);
    const nextVulnerable =
      state.unoVulnerableId === removedPlayerId ? null : state.unoVulnerableId;

    if (remainingOrder.length <= 1) {
      const soleId = remainingOrder[0] ?? null;
      return {
        state: {
          ...state,
          phase: 'FINISHED',
          playerOrder: remainingOrder,
          turnIndex: 0,
          drawPile: nextDrawPile,
          hands: nextHands,
          pendingDrawCount: 0,
          hasDrawnThisTurn: false,
          drawnCardId: null,
          unoCalledIds: nextUnoCalled,
          unoVulnerableId: null,
          winnerId: soleId,
          lastEventText: soleId
            ? `${playerName(players, soleId)} wins as the last player standing!`
            : 'Match ended.'
        },
        sfx: ['win'],
        scheduleAlarmMs: null
      };
    }

    let nextTurnIndex = state.turnIndex;
    const wasCurrentTurn = removedIdx === state.turnIndex;
    if (removedIdx < state.turnIndex) {
      nextTurnIndex = state.turnIndex - 1;
    }
    nextTurnIndex = nextTurnIndex % remainingOrder.length;

    return {
      state: {
        ...state,
        playerOrder: remainingOrder,
        turnIndex: nextTurnIndex,
        drawPile: nextDrawPile,
        hands: nextHands,
        pendingDrawCount: wasCurrentTurn ? 0 : state.pendingDrawCount,
        hasDrawnThisTurn: wasCurrentTurn ? false : state.hasDrawnThisTurn,
        drawnCardId: wasCurrentTurn ? null : state.drawnCardId,
        unoCalledIds: nextUnoCalled,
        unoVulnerableId: nextVulnerable,
        lastEventText: `${playerName(players, removedPlayerId)} left the table.`
      },
      sfx: ['leave'],
      scheduleAlarmMs: null
    };
  },

  getPublicView(state): UnoPublicView {
    const cardCounts: Record<string, number> = {};
    for (const id of state.playerOrder) {
      cardCounts[id] = state.hands[id]?.length ?? 0;
    }
    const topCard = state.discardPile[state.discardPile.length - 1];

    return {
      phase: state.phase,
      playerOrder: state.playerOrder,
      currentPlayerId: state.playerOrder[state.turnIndex] ?? '',
      direction: state.direction,
      topCard,
      activeColor: state.activeColor,
      drawPileCount: state.drawPile.length,
      discardPileCount: state.discardPile.length,
      cardCounts,
      pendingDrawCount: state.pendingDrawCount,
      hasDrawnThisTurn: state.hasDrawnThisTurn,
      unoCalledIds: state.unoCalledIds,
      unoVulnerableId: state.unoVulnerableId,
      lastEventText: state.lastEventText,
      winnerId: state.winnerId,
      turnCount: state.turnCount
    };
  },

  getPrivateView(state, playerId): UnoPrivateView {
    const currentPlayerId = state.playerOrder[state.turnIndex];
    const isMyTurn = state.phase === 'PLAY' && currentPlayerId === playerId;
    const myHand = state.hands[playerId] ?? [];
    const playableCardIds = isMyTurn
      ? myHand.filter((c) => isCardPlayable(c, state)).map((c) => c.id)
      : [];

    const canCallUno =
      state.phase === 'PLAY' &&
      !state.unoCalledIds.includes(playerId) &&
      (myHand.length === 1 || (isMyTurn && myHand.length === 2));

    const catchablePlayerIds =
      state.phase === 'PLAY' &&
      state.unoVulnerableId &&
      state.unoVulnerableId !== playerId &&
      (state.hands[state.unoVulnerableId]?.length ?? 0) === 1 &&
      !state.unoCalledIds.includes(state.unoVulnerableId)
        ? [state.unoVulnerableId]
        : [];

    return {
      isMyTurn,
      myHand,
      playableCardIds,
      canDraw: isMyTurn && !state.hasDrawnThisTurn,
      canPass: isMyTurn && state.hasDrawnThisTurn,
      canCallUno,
      catchablePlayerIds,
      pendingDrawCount: state.pendingDrawCount,
      drawnCardId: state.drawnCardId
    };
  },

  getWinners(state) {
    return state.winnerId ? [state.winnerId] : null;
  }
};
