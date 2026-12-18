import type { EngineOutput, GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  CARD_METADATA,
  getCardDisplay,
  type CardInstance,
  type CardType,
  type DefuseDepth,
  type ExplodingBabesAction,
  type ExplodingBabesEdition,
  type ExplodingBabesPrivateView,
  type ExplodingBabesPublicView,
  type ExplodingBabesSettings,
  type ExplodingBabesState,
  type ExplodingBabesTheme,
  type PendingActionType
} from './types.ts';

const NOPE_WINDOW_MS = 4000;

function shuffleArray<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildStarterPool(playerCount: number, chaosPack: boolean): CardType[] {
  const base: CardType[] =
    playerCount <= 2
      ? [
          ...Array<CardType>(3).fill('nope'),
          ...Array<CardType>(2).fill('attack'),
          ...Array<CardType>(2).fill('skip'),
          ...Array<CardType>(2).fill('peek'),
          ...Array<CardType>(2).fill('shuffle'),
          ...Array<CardType>(2).fill('favor'),
          ...Array<CardType>(3).fill('babe_cyber'),
          ...Array<CardType>(3).fill('babe_bunny'),
          ...Array<CardType>(3).fill('babe_katana'),
          ...Array<CardType>(3).fill('babe_neon')
        ]
      : [
          ...Array<CardType>(5).fill('nope'),
          ...Array<CardType>(3).fill('attack'),
          ...Array<CardType>(3).fill('skip'),
          ...Array<CardType>(3).fill('peek'),
          ...Array<CardType>(3).fill('shuffle'),
          ...Array<CardType>(3).fill('favor'),
          ...Array<CardType>(4).fill('babe_cyber'),
          ...Array<CardType>(4).fill('babe_bunny'),
          ...Array<CardType>(4).fill('babe_katana'),
          ...Array<CardType>(4).fill('babe_neon')
        ];

  if (!chaosPack) return base;

  return [
    ...base,
    'targeted_attack',
    'targeted_attack',
    'personal_attack',
    'reverse',
    'reverse',
    'super_skip',
    'see_future_5',
    'alter_future_3',
    'alter_future_3',
    'draw_bottom',
    'draw_bottom',
    'swap_top_bottom',
    'bury',
    'catomic_bomb',
    'streaking_babe',
    'feral_babe',
    'feral_babe'
  ];
}

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Player';
}

function isAlive(state: ExplodingBabesState, playerId: string): boolean {
  return (
    state.turnOrder.includes(playerId) &&
    !state.eliminatedIds.includes(playerId)
  );
}

function getAliveIds(state: ExplodingBabesState): string[] {
  return state.turnOrder.filter((id) => !state.eliminatedIds.includes(id));
}

function getNextAliveIndex(
  turnOrder: string[],
  eliminatedIds: string[],
  fromIndex: number,
  direction: 1 | -1
): number {
  if (turnOrder.length === 0) return 0;
  const len = turnOrder.length;
  for (let step = 1; step <= len; step++) {
    const idx = (((fromIndex + direction * step) % len) + len) % len;
    if (!eliminatedIds.includes(turnOrder[idx])) {
      return idx;
    }
  }
  return 0;
}

function finishSingleDrawTurn(state: ExplodingBabesState): ExplodingBabesState {
  if (state.turnsRemaining > 1) {
    return {
      ...state,
      phase: 'TURN',
      turnsRemaining: state.turnsRemaining - 1
    };
  }
  const nextIndex = getNextAliveIndex(
    state.turnOrder,
    state.eliminatedIds,
    state.currentPlayerIndex,
    state.direction
  );
  return {
    ...state,
    phase: 'TURN',
    currentPlayerIndex: nextIndex,
    turnsRemaining: 1
  };
}

function endTurnToNextPlayer(
  state: ExplodingBabesState,
  nextPlayerTurns: number
): ExplodingBabesState {
  const nextIndex = getNextAliveIndex(
    state.turnOrder,
    state.eliminatedIds,
    state.currentPlayerIndex,
    state.direction
  );
  return {
    ...state,
    phase: 'TURN',
    currentPlayerIndex: nextIndex,
    turnsRemaining: nextPlayerTurns
  };
}

function withEvent(
  state: ExplodingBabesState,
  text: string,
  tone: ExplodingBabesState['lastEvent']['tone']
): ExplodingBabesState {
  const id = state.eventCounter + 1;
  return {
    ...state,
    eventCounter: id,
    lastEvent: { id, text, tone }
  };
}

function actionLabelForBanner(
  type: CardType,
  edition: ExplodingBabesEdition,
  tvSafeCensor: boolean,
  artTheme: ExplodingBabesTheme
): string {
  return getCardDisplay(type, edition, tvSafeCensor, artTheme).title;
}

function insertAtDepth(
  drawPile: CardInstance[],
  card: CardInstance,
  depth: DefuseDepth,
  rng: () => number
): CardInstance[] {
  const next = [...drawPile];
  let idx: number;
  if (depth === 'random') {
    idx = Math.floor(rng() * (next.length + 1));
  } else {
    idx = Math.max(0, Math.min(depth, next.length));
  }
  next.splice(idx, 0, card);
  return next;
}

function handleExplosionElimination(
  state: ExplodingBabesState,
  victimId: string,
  bombCard: CardInstance,
  players: Player[],
  reasonText?: string
): EngineOutput<ExplodingBabesState> {
  const victimHand = state.hands[victimId] ?? [];
  const nextEliminated = state.eliminatedIds.includes(victimId)
    ? state.eliminatedIds
    : [...state.eliminatedIds, victimId];
  const nextHands = {
    ...state.hands,
    [victimId]: []
  };
  const nextDiscard = [...state.discardPile, ...victimHand, bombCard];
  const aliveIds = state.turnOrder.filter((id) => !nextEliminated.includes(id));
  const victimName = playerName(players, victimId);

  if (aliveIds.length <= 1) {
    const winners = aliveIds.length === 1 ? [aliveIds[0]] : [];
    const winnerName = winners[0] ? playerName(players, winners[0]) : 'Nobody';
    return {
      state: withEvent(
        {
          ...state,
          phase: 'FINISHED',
          eliminatedIds: nextEliminated,
          hands: nextHands,
          discardPile: nextDiscard,
          defusePlayerId: null,
          activeBombCard: null,
          buryPlayerId: null,
          activeBuryCard: null,
          alterFuturePlayerId: null,
          alterFutureCards: null,
          pendingAction: null,
          favorState: null,
          peekState: null,
          winners
        },
        `${reasonText ?? `BOOM! ${victimName} exploded!`} ${winnerName} wins!`,
        'danger'
      ),
      sfx: ['explosion', 'win'],
      scheduleAlarmMs: null
    };
  }

  const nextIndex = getNextAliveIndex(
    state.turnOrder,
    nextEliminated,
    state.currentPlayerIndex,
    state.direction
  );

  return {
    state: withEvent(
      {
        ...state,
        phase: 'TURN',
        eliminatedIds: nextEliminated,
        hands: nextHands,
        discardPile: nextDiscard,
        currentPlayerIndex: nextIndex,
        turnsRemaining: 1,
        defusePlayerId: null,
        activeBombCard: null,
        buryPlayerId: null,
        activeBuryCard: null,
        alterFuturePlayerId: null,
        alterFutureCards: null,
        pendingAction: null,
        favorState: null,
        peekState: null
      },
      reasonText ?? `BOOM! ${victimName} drew a Bomb with no Defuse and exploded!`,
      'danger'
    ),
    sfx: ['explosion'],
    scheduleAlarmMs: null
  };
}

/**
 * Shared draw resolution for top draw AND Draw From Bottom.
 */
function resolveDrawnCard(
  state: ExplodingBabesState,
  drawn: CardInstance,
  restDeck: CardInstance[],
  playerId: string,
  players: Player[]
): EngineOutput<ExplodingBabesState> {
  const actorName = playerName(players, playerId);

  if (drawn.type === 'imploding_babe') {
    if (drawn.faceUp) {
      return handleExplosionElimination(
        { ...state, drawPile: restDeck },
        playerId,
        drawn,
        players,
        `IMPLOSION! ${actorName} drew the face-up Imploding Babe (cannot be Defused)!`
      );
    }
    return {
      state: withEvent(
        {
          ...state,
          phase: 'IMPLODING_PENDING',
          drawPile: restDeck,
          defusePlayerId: playerId,
          activeBombCard: { ...drawn, faceUp: true },
          peekState: null
        },
        `${actorName} drew Imploding Babe face-down! Put it back face-up (no Defuse needed).`,
        'danger'
      ),
      sfx: ['bomb_tick'],
      scheduleAlarmMs: null
    };
  }

  if (drawn.type === 'bomb') {
    const hand = state.hands[playerId] ?? [];
    const hasStreaking = hand.some((c) => c.type === 'streaking_babe');
    const alreadyHoldingBomb = hand.some((c) => c.type === 'bomb');

    // Streaking Babe passive: silently hold 1 Bomb in hand without exploding!
    if (hasStreaking && !alreadyHoldingBomb) {
      const nextHand = [...hand, drawn];
      const turned = finishSingleDrawTurn({
        ...state,
        hands: { ...state.hands, [playerId]: nextHand },
        drawPile: restDeck,
        peekState: null
      });
      return {
        state: withEvent(
          turned,
          `${actorName} drew safely (or hid something spicy...).`,
          'success'
        ),
        sfx: ['card_draw', 'turn'],
        scheduleAlarmMs: null
      };
    }

    const hasDefuse = hand.some((c) => c.type === 'defuse');
    if (!hasDefuse) {
      return handleExplosionElimination(
        { ...state, drawPile: restDeck },
        playerId,
        drawn,
        players
      );
    }

    return {
      state: withEvent(
        {
          ...state,
          phase: 'DEFUSE_PENDING',
          drawPile: restDeck,
          defusePlayerId: playerId,
          activeBombCard: drawn,
          peekState: null
        },
        `ALERT! ${actorName} drew a BOMB! Defusing...`,
        'danger'
      ),
      sfx: ['bomb_tick'],
      scheduleAlarmMs: null
    };
  }

  const nextHand = [...(state.hands[playerId] ?? []), drawn];
  const turned = finishSingleDrawTurn({
    ...state,
    hands: { ...state.hands, [playerId]: nextHand },
    drawPile: restDeck,
    peekState: null
  });

  const nextTurnPlayer = turned.turnOrder[turned.currentPlayerIndex];
  const bannerText =
    nextTurnPlayer === playerId
      ? `${actorName} drew safely (${turned.turnsRemaining} turn${
          turned.turnsRemaining > 1 ? 's' : ''
        } left).`
      : `${actorName} drew safely. ${playerName(players, nextTurnPlayer)}'s turn!`;

  return {
    state: withEvent(turned, bannerText, 'success'),
    sfx: ['card_draw', 'turn'],
    scheduleAlarmMs: null
  };
}

/**
 * If a player loses Streaking Babe while holding a hidden Bomb in hand, trigger Defuse/Boom!
 */
function checkExposedBombInHand(
  state: ExplodingBabesState,
  victimId: string,
  players: Player[]
): EngineOutput<ExplodingBabesState> | null {
  const hand = state.hands[victimId] ?? [];
  const bombIdx = hand.findIndex((c) => c.type === 'bomb');
  const hasStreaking = hand.some((c) => c.type === 'streaking_babe');
  if (bombIdx === -1 || hasStreaking) return null;

  const nextHand = [...hand];
  const [exposedBomb] = nextHand.splice(bombIdx, 1);
  const updatedState = {
    ...state,
    hands: { ...state.hands, [victimId]: nextHand }
  };
  const hasDefuse = nextHand.some((c) => c.type === 'defuse');
  const victimName = playerName(players, victimId);

  if (!hasDefuse) {
    return handleExplosionElimination(
      updatedState,
      victimId,
      exposedBomb,
      players,
      `${victimName} lost Streaking Babe while holding a secret Bomb — BOOM!`
    );
  }

  return {
    state: withEvent(
      {
        ...updatedState,
        phase: 'DEFUSE_PENDING',
        defusePlayerId: victimId,
        activeBombCard: exposedBomb
      },
      `${victimName} lost Streaking Babe and exposed a secret Bomb! Defusing...`,
      'danger'
    ),
    sfx: ['bomb_tick'],
    scheduleAlarmMs: null
  };
}

function resolvePendingAction(
  state: ExplodingBabesState,
  players: Player[],
  rng: () => number
): EngineOutput<ExplodingBabesState> {
  const pending = state.pendingAction;
  if (!pending) {
    return {
      state: { ...state, phase: 'TURN' },
      scheduleAlarmMs: null
    };
  }

  const actorName = playerName(players, pending.actorId);
  const cardLabel = actionLabelForBanner(
    pending.displayCardType,
    state.settings.edition,
    state.settings.tvSafeCensor,
    state.settings.artTheme
  );

  if (pending.noped) {
    const nextState = withEvent(
      {
        ...state,
        phase: 'TURN',
        pendingAction: null
      },
      `${actorName}'s ${cardLabel} was NOPED!`,
      'nope'
    );
    return {
      state: nextState,
      sfx: ['nope'],
      scheduleAlarmMs: null
    };
  }

  switch (pending.actionType) {
    case 'skip': {
      const turned = finishSingleDrawTurn({
        ...state,
        pendingAction: null,
        peekState: null
      });
      return {
        state: withEvent(turned, `${actorName} skipped drawing a card.`, 'info'),
        sfx: ['turn'],
        scheduleAlarmMs: null
      };
    }

    case 'super_skip': {
      const turned = endTurnToNextPlayer(
        {
          ...state,
          pendingAction: null,
          peekState: null
        },
        1
      );
      const nextName = playerName(players, turned.turnOrder[turned.currentPlayerIndex]);
      return {
        state: withEvent(
          turned,
          `${actorName} played SUPER SKIP and dodged all turns! ${nextName}'s turn.`,
          'info'
        ),
        sfx: ['turn'],
        scheduleAlarmMs: null
      };
    }

    case 'reverse': {
      const flippedDir: 1 | -1 = state.direction === 1 ? -1 : 1;
      const turned = finishSingleDrawTurn({
        ...state,
        direction: flippedDir,
        pendingAction: null,
        peekState: null
      });
      return {
        state: withEvent(
          turned,
          `${actorName} flipped direction!`,
          'info'
        ),
        sfx: ['turn'],
        scheduleAlarmMs: null
      };
    }

    case 'attack': {
      const stackedTurns = state.turnsRemaining > 1 ? state.turnsRemaining + 2 : 2;
      const turned = endTurnToNextPlayer(
        {
          ...state,
          pendingAction: null,
          peekState: null
        },
        stackedTurns
      );
      const victimId = turned.turnOrder[turned.currentPlayerIndex];
      const victimName = playerName(players, victimId);
      return {
        state: withEvent(
          turned,
          `${actorName} hit ${victimName} with ${stackedTurns} turns!`,
          'danger'
        ),
        sfx: ['capture', 'turn'],
        scheduleAlarmMs: null
      };
    }

    case 'targeted_attack': {
      const targetId = pending.targetId;
      const targetIdx = targetId ? state.turnOrder.indexOf(targetId) : -1;
      if (!targetId || targetIdx === -1 || !isAlive(state, targetId)) {
        return {
          state: withEvent(
            { ...state, phase: 'TURN', pendingAction: null },
            `${actorName}'s Targeted Attack missed!`,
            'nope'
          ),
          scheduleAlarmMs: null
        };
      }
      const stackedTurns = state.turnsRemaining > 1 ? state.turnsRemaining + 2 : 2;
      const victimName = playerName(players, targetId);
      return {
        state: withEvent(
          {
            ...state,
            phase: 'TURN',
            currentPlayerIndex: targetIdx,
            turnsRemaining: stackedTurns,
            pendingAction: null,
            peekState: null
          },
          `${actorName} targeted ${victimName} with ${stackedTurns} straight turns!`,
          'danger'
        ),
        sfx: ['capture', 'turn'],
        scheduleAlarmMs: null
      };
    }

    case 'personal_attack': {
      const nextTurns = state.turnsRemaining + 2;
      return {
        state: withEvent(
          {
            ...state,
            phase: 'TURN',
            turnsRemaining: nextTurns,
            pendingAction: null,
            peekState: null
          },
          `${actorName} took a Personal Attack (${nextTurns} turns in a row)!`,
          'spicy'
        ),
        sfx: ['capture'],
        scheduleAlarmMs: null
      };
    }

    case 'shuffle': {
      const shuffled = shuffleArray(state.drawPile, rng);
      const nextState = withEvent(
        {
          ...state,
          phase: 'TURN',
          drawPile: shuffled,
          pendingAction: null,
          peekState: null
        },
        `${actorName} shuffled the draw pile!`,
        'info'
      );
      return {
        state: nextState,
        sfx: ['card_draw'],
        scheduleAlarmMs: null
      };
    }

    case 'swap_top_bottom': {
      const nextDeck = [...state.drawPile];
      if (nextDeck.length >= 2) {
        const lastIdx = nextDeck.length - 1;
        [nextDeck[0], nextDeck[lastIdx]] = [nextDeck[lastIdx], nextDeck[0]];
      }
      return {
        state: withEvent(
          {
            ...state,
            phase: 'TURN',
            drawPile: nextDeck,
            pendingAction: null,
            peekState: null
          },
          `${actorName} swapped the Top and Bottom cards of the deck!`,
          'spicy'
        ),
        sfx: ['card_draw'],
        scheduleAlarmMs: null
      };
    }

    case 'draw_bottom': {
      if (state.drawPile.length === 0) {
        const turned = finishSingleDrawTurn({ ...state, pendingAction: null, peekState: null });
        return {
          state: withEvent(turned, `Deck empty — turn passed!`, 'info'),
          sfx: ['turn'],
          scheduleAlarmMs: null
        };
      }
      const nextDeck = [...state.drawPile];
      const drawn = nextDeck.pop()!;
      return resolveDrawnCard(
        { ...state, pendingAction: null },
        drawn,
        nextDeck,
        pending.actorId,
        players
      );
    }

    case 'bury': {
      if (state.drawPile.length === 0) {
        const turned = finishSingleDrawTurn({ ...state, pendingAction: null, peekState: null });
        return {
          state: withEvent(turned, `Deck empty — Bury skipped.`, 'info'),
          sfx: ['turn'],
          scheduleAlarmMs: null
        };
      }
      const [topCard, ...restDeck] = state.drawPile;
      return {
        state: withEvent(
          {
            ...state,
            phase: 'BURY_PENDING',
            drawPile: restDeck,
            buryPlayerId: pending.actorId,
            activeBuryCard: topCard,
            pendingAction: null,
            peekState: null
          },
          `${actorName} peeked at the top card to Bury it back in the deck...`,
          'spicy'
        ),
        sfx: ['reveal'],
        scheduleAlarmMs: null
      };
    }

    case 'catomic_bomb': {
      const bombs = state.drawPile.filter((c) => c.type === 'bomb');
      const nonBombs = shuffleArray(
        state.drawPile.filter((c) => c.type !== 'bomb'),
        rng
      );
      const nukedDeck = [...bombs, ...nonBombs];
      const turned = finishSingleDrawTurn({
        ...state,
        drawPile: nukedDeck,
        pendingAction: null,
        peekState: null
      });
      return {
        state: withEvent(
          turned,
          `${actorName} dropped BABE-OMIC BOMB! All ${bombs.length} Bombs moved to the VERY TOP!`,
          'danger'
        ),
        sfx: ['bomb_tick', 'turn'],
        scheduleAlarmMs: null
      };
    }

    case 'peek':
    case 'see_future_5': {
      const count = pending.actionType === 'see_future_5' ? 5 : 3;
      const topCards = state.drawPile.slice(0, count);
      const nextPeekCounter = state.peekCounter + 1;
      const nextState = withEvent(
        {
          ...state,
          phase: 'TURN',
          pendingAction: null,
          peekCounter: nextPeekCounter,
          peekState: {
            playerId: pending.actorId,
            cards: topCards,
            version: nextPeekCounter
          }
        },
        `${actorName} peeked at the top ${topCards.length} cards!`,
        'spicy'
      );
      return {
        state: nextState,
        sfx: ['reveal'],
        scheduleAlarmMs: null
      };
    }

    case 'alter_future_3': {
      const topCards = state.drawPile.slice(0, 3);
      if (topCards.length <= 1) {
        const nextPeekCounter = state.peekCounter + 1;
        return {
          state: withEvent(
            {
              ...state,
              phase: 'TURN',
              pendingAction: null,
              peekCounter: nextPeekCounter,
              peekState: {
                playerId: pending.actorId,
                cards: topCards,
                version: nextPeekCounter
              }
            },
            `${actorName} altered the future!`,
            'spicy'
          ),
          sfx: ['reveal'],
          scheduleAlarmMs: null
        };
      }
      return {
        state: withEvent(
          {
            ...state,
            phase: 'ALTER_FUTURE_PENDING',
            pendingAction: null,
            alterFuturePlayerId: pending.actorId,
            alterFutureCards: topCards
          },
          `${actorName} is rearranging the top ${topCards.length} cards...`,
          'spicy'
        ),
        sfx: ['reveal'],
        scheduleAlarmMs: null
      };
    }

    case 'favor': {
      const targetId = pending.targetId;
      const targetHand = targetId ? state.hands[targetId] ?? [] : [];
      if (!targetId || !isAlive(state, targetId) || targetHand.length === 0) {
        return {
          state: withEvent(
            { ...state, phase: 'TURN', pendingAction: null },
            `${actorName}'s Favor fizzled — target had no cards!`,
            'nope'
          ),
          sfx: ['nope'],
          scheduleAlarmMs: null
        };
      }
      const targetName = playerName(players, targetId);
      return {
        state: withEvent(
          {
            ...state,
            phase: 'FAVOR_PICK',
            pendingAction: null,
            favorState: {
              requesterId: pending.actorId,
              targetId
            }
          },
          `${targetName} must hand over 1 card to ${actorName}!`,
          'spicy'
        ),
        sfx: ['vote'],
        scheduleAlarmMs: null
      };
    }

    case 'pair': {
      const targetId = pending.targetId;
      const targetHand = targetId ? [...(state.hands[targetId] ?? [])] : [];
      if (!targetId || !isAlive(state, targetId) || targetHand.length === 0) {
        return {
          state: withEvent(
            { ...state, phase: 'TURN', pendingAction: null },
            `${actorName}'s Babe Pair fizzled — target had no cards!`,
            'nope'
          ),
          sfx: ['nope'],
          scheduleAlarmMs: null
        };
      }
      const pickIdx = Math.floor(rng() * targetHand.length);
      const [stolen] = targetHand.splice(pickIdx, 1);
      const actorHand = [...(state.hands[pending.actorId] ?? []), stolen];
      const targetName = playerName(players, targetId);

      const updated: ExplodingBabesState = {
        ...state,
        phase: 'TURN',
        pendingAction: null,
        hands: {
          ...state.hands,
          [targetId]: targetHand,
          [pending.actorId]: actorHand
        }
      };

      const exposed = checkExposedBombInHand(updated, targetId, players);
      if (exposed) return exposed;

      return {
        state: withEvent(
          updated,
          `${actorName} paired 2 Babes and stole a card from ${targetName}!`,
          'spicy'
        ),
        sfx: ['cash'],
        scheduleAlarmMs: null
      };
    }
  }
}

export const explodingBabesEngine: GameEngineModule<
  ExplodingBabesState,
  ExplodingBabesPublicView,
  ExplodingBabesPrivateView,
  ExplodingBabesAction,
  ExplodingBabesSettings
> = {
  id: 'exploding-babes',
  name: 'Exploding Babes',
  tagline: 'Defuse the heat, Nope your friends, survive the deck',
  description:
    'Russian-roulette anime card battle with Cyberpunk, Fantasy & Medieval themes! Slam NOPE within 4s, drop expansion chaos cards, and hide Bombs back in the deck.',
  category: 'card',
  accentColor: '#f472b6',
  minPlayers: 2,
  maxPlayers: 5,
  defaultSettings: {
    edition: 'pg13',
    artTheme: 'futuristic',
    chaosPack: true,
    tvSafeCensor: true
  },
  settingsSchema: [
    {
      key: 'artTheme',
      label: 'Card Art Theme',
      type: 'select',
      options: [
        { label: 'Cyberpunk Arcade', value: 'futuristic' },
        { label: 'Arcane Fantasy', value: 'fantasy' },
        { label: 'Medieval Steel', value: 'medieval' }
      ]
    },
    {
      key: 'edition',
      label: 'Edition',
      type: 'select',
      options: [
        { label: 'PG-13 Waifu Arcade', value: 'pg13' },
        { label: 'Spicy 18+ After-Hours', value: 'spicy18' }
      ]
    },
    {
      key: 'chaosPack',
      label: 'Chaos Expansion (Imploding, Bury, Alter Future, Feral)',
      type: 'boolean'
    },
    {
      key: 'tvSafeCensor',
      label: 'TV Safe Censor Bar',
      type: 'boolean'
    }
  ],

  createInitialState(players, settings, rng) {
    const orderedPlayers = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
    const turnOrder = orderedPlayers.map((p) => p.id);

    const artTheme: ExplodingBabesTheme =
      settings?.artTheme === 'fantasy' || settings?.artTheme === 'medieval'
        ? settings.artTheme
        : 'futuristic';

    const normalizedSettings: ExplodingBabesSettings = {
      edition: settings?.edition === 'spicy18' ? 'spicy18' : 'pg13',
      artTheme,
      chaosPack: settings?.chaosPack ?? true,
      tvSafeCensor: settings?.tvSafeCensor ?? true
    };

    let seq = 1;
    const makeCard = (type: CardType): CardInstance => ({
      id: `c_${seq++}_${type}`,
      type
    });

    const pool = shuffleArray(
      buildStarterPool(turnOrder.length, normalizedSettings.chaosPack).map((t) =>
        makeCard(t)
      ),
      rng
    );

    const hands: Record<string, CardInstance[]> = {};
    for (const id of turnOrder) {
      const dealt = pool.splice(0, 4);
      hands[id] = [makeCard('defuse'), ...dealt];
    }

    const extraDefuses = turnOrder.length <= 2 ? 1 : 2;
    for (let i = 0; i < extraDefuses; i++) {
      pool.push(makeCard('defuse'));
    }

    const bombCount = Math.max(1, turnOrder.length - 1);
    for (let i = 0; i < bombCount; i++) {
      pool.push(makeCard('bomb'));
    }
    if (normalizedSettings.chaosPack) {
      pool.push(makeCard('imploding_babe'));
    }

    const drawPile = shuffleArray(pool, rng);
    const firstName = playerName(orderedPlayers, turnOrder[0]);

    return {
      state: {
        settings: normalizedSettings,
        phase: 'TURN',
        turnOrder,
        direction: 1,
        eliminatedIds: [],
        currentPlayerIndex: 0,
        turnsRemaining: 1,
        hands,
        drawPile,
        discardPile: [],
        pendingAction: null,
        favorState: null,
        defusePlayerId: null,
        activeBombCard: null,
        buryPlayerId: null,
        activeBuryCard: null,
        alterFuturePlayerId: null,
        alterFutureCards: null,
        peekState: null,
        peekCounter: 0,
        eventCounter: 1,
        lastEvent: {
          id: 1,
          text: `${bombCount} Bomb${bombCount > 1 ? 's' : ''}${
            normalizedSettings.chaosPack ? ' + Imploding Babe' : ''
          } hidden in the deck. ${firstName} goes first!`,
          tone: 'info'
        },
        winners: null
      },
      sfx: ['start'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players, rng) {
    if (state.phase === 'FINISHED') return { state };

    const { playerId, payload } = action;
    if (!isAlive(state, playerId)) return { state };

    const currentPlayerId = state.turnOrder[state.currentPlayerIndex];
    const actorName = playerName(players, playerId);

    switch (payload.type) {
      case 'PLAY_NOPE': {
        if (state.phase !== 'NOPE_WINDOW' || !state.pendingAction) {
          return { state };
        }
        const hand = state.hands[playerId] ?? [];
        const cardIndex = hand.findIndex(
          (c) => c.id === payload.cardId && c.type === 'nope'
        );
        if (cardIndex === -1) return { state };

        const nextHand = [...hand];
        const [nopeCard] = nextHand.splice(cardIndex, 1);
        const nextNoped = !state.pendingAction.noped;
        const nextCount = state.pendingAction.nopeCount + 1;

        const nextState = withEvent(
          {
            ...state,
            hands: { ...state.hands, [playerId]: nextHand },
            discardPile: [...state.discardPile, nopeCard],
            pendingAction: {
              ...state.pendingAction,
              noped: nextNoped,
              nopeCount: nextCount
            }
          },
          nextNoped
            ? `${actorName} slammed NOPE! (x${nextCount})`
            : `${actorName} NOPE'd the NOPE! Action is BACK ON!`,
          'nope'
        );

        return {
          state: nextState,
          sfx: ['nope'],
          scheduleAlarmMs: NOPE_WINDOW_MS
        };
      }

      case 'PLAY_CARD': {
        if (state.phase !== 'TURN' || playerId !== currentPlayerId) {
          return { state };
        }
        const hand = state.hands[playerId] ?? [];
        const cardIndex = hand.findIndex((c) => c.id === payload.cardId);
        if (cardIndex === -1) return { state };

        const card = hand[cardIndex];
        const allowedSingles: CardType[] = [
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
        ];
        if (!allowedSingles.includes(card.type)) {
          return { state };
        }

        let targetId = payload.targetPlayerId;
        if (card.type === 'favor' || card.type === 'targeted_attack') {
          const aliveOpponents = getAliveIds(state).filter((id) => id !== playerId);
          if (!targetId || !aliveOpponents.includes(targetId)) {
            if (aliveOpponents.length === 1) {
              targetId = aliveOpponents[0];
            } else {
              return { state };
            }
          }
        }

        const nextHand = [...hand];
        nextHand.splice(cardIndex, 1);

        const cardTitle = actionLabelForBanner(
          card.type,
          state.settings.edition,
          state.settings.tvSafeCensor,
          state.settings.artTheme
        );
        const targetLabel =
          (card.type === 'favor' || card.type === 'targeted_attack') && targetId
            ? ` on ${playerName(players, targetId)}`
            : '';

        const nextState = withEvent(
          {
            ...state,
            phase: 'NOPE_WINDOW',
            hands: { ...state.hands, [playerId]: nextHand },
            discardPile: [...state.discardPile, card],
            pendingAction: {
              actorId: playerId,
              actionType: card.type as PendingActionType,
              displayCardType: card.type,
              consumedCardIds: [card.id],
              targetId,
              noped: false,
              nopeCount: 0
            }
          },
          `${actorName} played ${cardTitle}${targetLabel}! 4s to NOPE!`,
          'info'
        );

        return {
          state: nextState,
          sfx: ['card_play'],
          scheduleAlarmMs: NOPE_WINDOW_MS
        };
      }

      case 'PLAY_PAIR': {
        if (state.phase !== 'TURN' || playerId !== currentPlayerId) {
          return { state };
        }
        const [id1, id2] = payload.cardIds;
        if (!id1 || !id2 || id1 === id2) return { state };

        const hand = state.hands[playerId] ?? [];
        const card1 = hand.find((c) => c.id === id1);
        const card2 = hand.find((c) => c.id === id2);
        if (!card1 || !card2) return { state };

        const m1 = CARD_METADATA[card1.type];
        const m2 = CARD_METADATA[card2.type];
        if (!m1.isBabe || !m2.isBabe) return { state };
        const validPair =
          card1.type === card2.type || m1.isFeral || m2.isFeral;
        if (!validPair) return { state };

        const aliveOpponents = getAliveIds(state).filter(
          (id) => id !== playerId && (state.hands[id]?.length ?? 0) > 0
        );
        const fallbackOpponents = getAliveIds(state).filter((id) => id !== playerId);
        const targetId = fallbackOpponents.includes(payload.targetPlayerId)
          ? payload.targetPlayerId
          : aliveOpponents.length === 1
          ? aliveOpponents[0]
          : null;
        if (!targetId) return { state };

        const nextHand = hand.filter((c) => c.id !== id1 && c.id !== id2);
        const displayType = m1.isFeral ? card2.type : card1.type;
        const cardTitle = actionLabelForBanner(
          displayType,
          state.settings.edition,
          state.settings.tvSafeCensor,
          state.settings.artTheme
        );

        const nextState = withEvent(
          {
            ...state,
            phase: 'NOPE_WINDOW',
            hands: { ...state.hands, [playerId]: nextHand },
            discardPile: [...state.discardPile, card1, card2],
            pendingAction: {
              actorId: playerId,
              actionType: 'pair',
              displayCardType: displayType,
              consumedCardIds: [id1, id2],
              targetId,
              noped: false,
              nopeCount: 0
            }
          },
          `${actorName} played 2x ${cardTitle} to steal from ${playerName(
            players,
            targetId
          )}! 4s to NOPE!`,
          'spicy'
        );

        return {
          state: nextState,
          sfx: ['card_play'],
          scheduleAlarmMs: NOPE_WINDOW_MS
        };
      }

      case 'DRAW_CARD': {
        if (state.phase !== 'TURN' || playerId !== currentPlayerId) {
          return { state };
        }
        if (state.drawPile.length === 0) {
          const turned = finishSingleDrawTurn({ ...state, peekState: null });
          return {
            state: withEvent(turned, `Deck empty — turn passed!`, 'info'),
            sfx: ['turn'],
            scheduleAlarmMs: null
          };
        }

        const [drawn, ...restDeck] = state.drawPile;
        return resolveDrawnCard(state, drawn, restDeck, playerId, players);
      }

      case 'DEFUSE_BOMB': {
        if (
          state.phase !== 'DEFUSE_PENDING' ||
          state.defusePlayerId !== playerId ||
          !state.activeBombCard
        ) {
          return { state };
        }
        const hand = state.hands[playerId] ?? [];
        const defuseIndex = hand.findIndex(
          (c) => c.id === payload.cardId && c.type === 'defuse'
        );
        if (defuseIndex === -1) return { state };

        const nextHand = [...hand];
        const [defuseCard] = nextHand.splice(defuseIndex, 1);

        const nextDeck = insertAtDepth(
          state.drawPile,
          state.activeBombCard,
          payload.depth,
          rng
        );

        const turned = finishSingleDrawTurn({
          ...state,
          hands: { ...state.hands, [playerId]: nextHand },
          discardPile: [...state.discardPile, defuseCard],
          drawPile: nextDeck,
          defusePlayerId: null,
          activeBombCard: null,
          peekState: null
        });

        return {
          state: withEvent(
            turned,
            `${actorName} DEFUSED the Bomb and slipped it back into the deck!`,
            'success'
          ),
          sfx: ['defuse', 'turn'],
          scheduleAlarmMs: null
        };
      }

      case 'IMPLODING_INSERT': {
        if (
          state.phase !== 'IMPLODING_PENDING' ||
          state.defusePlayerId !== playerId ||
          !state.activeBombCard
        ) {
          return { state };
        }
        const nextDeck = insertAtDepth(
          state.drawPile,
          { ...state.activeBombCard, faceUp: true },
          payload.depth,
          rng
        );
        const turned = finishSingleDrawTurn({
          ...state,
          drawPile: nextDeck,
          defusePlayerId: null,
          activeBombCard: null,
          peekState: null
        });
        return {
          state: withEvent(
            turned,
            `${actorName} slid the face-up Imploding Babe back into the deck!`,
            'danger'
          ),
          sfx: ['turn'],
          scheduleAlarmMs: null
        };
      }

      case 'BURY_CARD': {
        if (
          state.phase !== 'BURY_PENDING' ||
          state.buryPlayerId !== playerId ||
          !state.activeBuryCard
        ) {
          return { state };
        }
        const nextDeck = insertAtDepth(
          state.drawPile,
          state.activeBuryCard,
          payload.depth,
          rng
        );
        const turned = finishSingleDrawTurn({
          ...state,
          drawPile: nextDeck,
          buryPlayerId: null,
          activeBuryCard: null,
          peekState: null
        });
        return {
          state: withEvent(
            turned,
            `${actorName} buried a card deep in the deck and ended their turn!`,
            'info'
          ),
          sfx: ['turn'],
          scheduleAlarmMs: null
        };
      }

      case 'ALTER_FUTURE_REORDER': {
        if (
          state.phase !== 'ALTER_FUTURE_PENDING' ||
          state.alterFuturePlayerId !== playerId ||
          !state.alterFutureCards
        ) {
          return { state };
        }
        const existing = state.alterFutureCards;
        const map = new Map(existing.map((c) => [c.id, c]));
        const reordered: CardInstance[] = [];
        for (const id of payload.orderedIds) {
          const item = map.get(id);
          if (item && !reordered.some((r) => r.id === id)) {
            reordered.push(item);
          }
        }
        if (reordered.length !== existing.length) {
          return { state };
        }
        const rest = state.drawPile.slice(existing.length);
        return {
          state: withEvent(
            {
              ...state,
              phase: 'TURN',
              drawPile: [...reordered, ...rest],
              alterFuturePlayerId: null,
              alterFutureCards: null,
              peekState: null
            },
            `${actorName} rearranged the top ${reordered.length} cards!`,
            'spicy'
          ),
          sfx: ['card_play'],
          scheduleAlarmMs: null
        };
      }

      case 'GIVE_FAVOR_CARD': {
        if (
          state.phase !== 'FAVOR_PICK' ||
          !state.favorState ||
          state.favorState.targetId !== playerId
        ) {
          return { state };
        }

        const hand = state.hands[playerId] ?? [];
        const cardIndex = hand.findIndex((c) => c.id === payload.cardId);
        if (cardIndex === -1) return { state };

        const nextTargetHand = [...hand];
        const [givenCard] = nextTargetHand.splice(cardIndex, 1);

        const requesterId = state.favorState.requesterId;
        const nextRequesterHand = [
          ...(state.hands[requesterId] ?? []),
          givenCard
        ];

        const updated: ExplodingBabesState = {
          ...state,
          phase: 'TURN',
          favorState: null,
          hands: {
            ...state.hands,
            [playerId]: nextTargetHand,
            [requesterId]: nextRequesterHand
          }
        };

        const exposed = checkExposedBombInHand(updated, playerId, players);
        if (exposed) return exposed;

        return {
          state: withEvent(
            updated,
            `${actorName} handed a card over to ${playerName(
              players,
              requesterId
            )}!`,
            'info'
          ),
          sfx: ['cash'],
          scheduleAlarmMs: null
        };
      }
    }

    return { state };
  },

  onTimer(state, players, rng) {
    if (state.phase === 'NOPE_WINDOW' && state.pendingAction) {
      return resolvePendingAction(state, players, rng);
    }
    return { state };
  },

  onForceSkip(state, players, rng) {
    if (state.phase === 'FINISHED') return { state };

    if (state.phase === 'NOPE_WINDOW' && state.pendingAction) {
      return resolvePendingAction(state, players, rng);
    }

    if (state.phase === 'ALTER_FUTURE_PENDING') {
      return {
        state: withEvent(
          {
            ...state,
            phase: 'TURN',
            alterFuturePlayerId: null,
            alterFutureCards: null
          },
          'Alter Future skipped — deck order unchanged.',
          'info'
        ),
        scheduleAlarmMs: null
      };
    }

    if (
      state.phase === 'BURY_PENDING' &&
      state.buryPlayerId &&
      state.activeBuryCard
    ) {
      const nextDeck = insertAtDepth(state.drawPile, state.activeBuryCard, 'random', rng);
      const turned = finishSingleDrawTurn({
        ...state,
        drawPile: nextDeck,
        buryPlayerId: null,
        activeBuryCard: null
      });
      return {
        state: withEvent(turned, 'Bury skipped — card tucked randomly.', 'info'),
        sfx: ['turn'],
        scheduleAlarmMs: null
      };
    }

    if (
      state.phase === 'IMPLODING_PENDING' &&
      state.defusePlayerId &&
      state.activeBombCard
    ) {
      const nextDeck = insertAtDepth(
        state.drawPile,
        { ...state.activeBombCard, faceUp: true },
        'random',
        rng
      );
      const turned = finishSingleDrawTurn({
        ...state,
        drawPile: nextDeck,
        defusePlayerId: null,
        activeBombCard: null
      });
      return {
        state: withEvent(turned, 'Imploding Babe re-inserted randomly.', 'danger'),
        sfx: ['turn'],
        scheduleAlarmMs: null
      };
    }

    if (state.phase === 'FAVOR_PICK' && state.favorState) {
      const targetId = state.favorState.targetId;
      const targetHand = state.hands[targetId] ?? [];
      if (targetHand.length === 0) {
        return {
          state: withEvent(
            { ...state, phase: 'TURN', favorState: null },
            'Favor skipped — target had no cards.',
            'info'
          ),
          scheduleAlarmMs: null
        };
      }
      const idx = Math.floor(rng() * targetHand.length);
      return explodingBabesEngine.reduce(
        state,
        {
          playerId: targetId,
          payload: { type: 'GIVE_FAVOR_CARD', cardId: targetHand[idx].id }
        },
        players,
        rng
      );
    }

    if (
      state.phase === 'DEFUSE_PENDING' &&
      state.defusePlayerId &&
      state.activeBombCard
    ) {
      const defuserId = state.defusePlayerId;
      const defuseCard = (state.hands[defuserId] ?? []).find(
        (c) => c.type === 'defuse'
      );
      if (defuseCard) {
        return explodingBabesEngine.reduce(
          state,
          {
            playerId: defuserId,
            payload: {
              type: 'DEFUSE_BOMB',
              cardId: defuseCard.id,
              depth: 'random'
            }
          },
          players,
          rng
        );
      }
      return handleExplosionElimination(
        state,
        defuserId,
        state.activeBombCard,
        players
      );
    }

    const currentId = state.turnOrder[state.currentPlayerIndex];
    const skipped = endTurnToNextPlayer({ ...state, peekState: null }, 1);
    return {
      state: withEvent(
        skipped,
        `${playerName(players, currentId)} was skipped.`,
        'info'
      ),
      sfx: ['turn'],
      scheduleAlarmMs: null
    };
  },

  onPlayerRemoved(state, removedPlayerId, players) {
    if (state.phase === 'FINISHED') return { state };
    if (!state.turnOrder.includes(removedPlayerId)) return { state };

    const removedHand = state.hands[removedPlayerId] ?? [];
    const nextEliminated = state.eliminatedIds.includes(removedPlayerId)
      ? state.eliminatedIds
      : [...state.eliminatedIds, removedPlayerId];
    const nextHands = { ...state.hands, [removedPlayerId]: [] };
    let nextDiscard = [...state.discardPile, ...removedHand];
    let nextDeck = [...state.drawPile];

    if (
      state.phase === 'DEFUSE_PENDING' &&
      state.defusePlayerId === removedPlayerId &&
      state.activeBombCard
    ) {
      nextDiscard = [...nextDiscard, state.activeBombCard];
    } else if (
      state.phase === 'IMPLODING_PENDING' &&
      state.defusePlayerId === removedPlayerId &&
      state.activeBombCard
    ) {
      nextDiscard = [...nextDiscard, state.activeBombCard];
    } else if (
      state.phase === 'BURY_PENDING' &&
      state.buryPlayerId === removedPlayerId &&
      state.activeBuryCard
    ) {
      nextDiscard = [...nextDiscard, state.activeBuryCard];
    } else if (!state.eliminatedIds.includes(removedPlayerId)) {
      const bombIdx = nextDeck.findIndex((c) => c.type === 'bomb');
      if (bombIdx !== -1) {
        const [removedBomb] = nextDeck.splice(bombIdx, 1);
        nextDiscard = [...nextDiscard, removedBomb];
      }
    }

    const aliveIds = state.turnOrder.filter((id) => !nextEliminated.includes(id));
    const removedName = playerName(players, removedPlayerId);

    if (aliveIds.length <= 1) {
      const winners = aliveIds.length === 1 ? [aliveIds[0]] : [];
      const winnerName = winners[0] ? playerName(players, winners[0]) : 'Nobody';
      return {
        state: withEvent(
          {
            ...state,
            phase: 'FINISHED',
            eliminatedIds: nextEliminated,
            hands: nextHands,
            discardPile: nextDiscard,
            drawPile: nextDeck,
            pendingAction: null,
            favorState: null,
            defusePlayerId: null,
            activeBombCard: null,
            buryPlayerId: null,
            activeBuryCard: null,
            alterFuturePlayerId: null,
            alterFutureCards: null,
            peekState: null,
            winners
          },
          `${removedName} disconnected. ${winnerName} wins by survival!`,
          'success'
        ),
        sfx: ['win'],
        scheduleAlarmMs: null
      };
    }

    const baseState: ExplodingBabesState = {
      ...state,
      eliminatedIds: nextEliminated,
      hands: nextHands,
      discardPile: nextDiscard,
      drawPile: nextDeck,
      peekState:
        state.peekState?.playerId === removedPlayerId ? null : state.peekState
    };

    const currentPlayerId = state.turnOrder[state.currentPlayerIndex];

    if (
      baseState.phase === 'NOPE_WINDOW' &&
      baseState.pendingAction &&
      (baseState.pendingAction.actorId === removedPlayerId ||
        baseState.pendingAction.targetId === removedPlayerId)
    ) {
      const recovered =
        currentPlayerId === removedPlayerId
          ? endTurnToNextPlayer({ ...baseState, pendingAction: null }, 1)
          : { ...baseState, phase: 'TURN' as const, pendingAction: null };
      return {
        state: withEvent(
          recovered,
          `${removedName} left — pending action cancelled.`,
          'info'
        ),
        scheduleAlarmMs: null
      };
    }

    if (
      baseState.phase === 'FAVOR_PICK' &&
      baseState.favorState &&
      (baseState.favorState.requesterId === removedPlayerId ||
        baseState.favorState.targetId === removedPlayerId)
    ) {
      const recovered =
        currentPlayerId === removedPlayerId
          ? endTurnToNextPlayer({ ...baseState, favorState: null }, 1)
          : { ...baseState, phase: 'TURN' as const, favorState: null };
      return {
        state: withEvent(
          recovered,
          `${removedName} left — Favor cancelled.`,
          'info'
        ),
        scheduleAlarmMs: null
      };
    }

    if (
      (baseState.phase === 'DEFUSE_PENDING' ||
        baseState.phase === 'IMPLODING_PENDING') &&
      baseState.defusePlayerId === removedPlayerId
    ) {
      const recovered = endTurnToNextPlayer(
        {
          ...baseState,
          defusePlayerId: null,
          activeBombCard: null
        },
        1
      );
      return {
        state: withEvent(
          recovered,
          `${removedName} left — threat discarded!`,
          'info'
        ),
        scheduleAlarmMs: null
      };
    }

    if (
      baseState.phase === 'BURY_PENDING' &&
      baseState.buryPlayerId === removedPlayerId
    ) {
      const recovered = endTurnToNextPlayer(
        {
          ...baseState,
          buryPlayerId: null,
          activeBuryCard: null
        },
        1
      );
      return {
        state: withEvent(recovered, `${removedName} left during Bury.`, 'info'),
        scheduleAlarmMs: null
      };
    }

    if (
      baseState.phase === 'ALTER_FUTURE_PENDING' &&
      baseState.alterFuturePlayerId === removedPlayerId
    ) {
      const recovered = endTurnToNextPlayer(
        {
          ...baseState,
          alterFuturePlayerId: null,
          alterFutureCards: null
        },
        1
      );
      return {
        state: withEvent(recovered, `${removedName} left during Alter Future.`, 'info'),
        scheduleAlarmMs: null
      };
    }

    if (currentPlayerId === removedPlayerId) {
      const recovered = endTurnToNextPlayer(baseState, 1);
      return {
        state: withEvent(
          recovered,
          `${removedName} left — advancing turn.`,
          'info'
        ),
        scheduleAlarmMs: null
      };
    }

    return {
      state: withEvent(baseState, `${removedName} left the table.`, 'info')
    };
  },

  getPublicView(state) {
    const handCounts: Record<string, number> = {};
    for (const id of state.turnOrder) {
      handCounts[id] = (state.hands[id] ?? []).length;
    }

    const bombsInDeckCount = state.drawPile.filter(
      (c) => c.type === 'bomb' || c.type === 'imploding_babe'
    ).length;

    return {
      edition: state.settings.edition,
      artTheme: state.settings.artTheme,
      tvSafeCensor: state.settings.tvSafeCensor,
      phase: state.phase,
      turnOrder: state.turnOrder,
      direction: state.direction,
      eliminatedIds: state.eliminatedIds,
      currentPlayerId: state.turnOrder[state.currentPlayerIndex] ?? '',
      turnsRemaining: state.turnsRemaining,
      drawPileCount: state.drawPile.length,
      bombsInDeckCount,
      topCardFaceUp: Boolean(state.drawPile[0]?.faceUp),
      discardPileTop:
        state.discardPile.length > 0
          ? state.discardPile[state.discardPile.length - 1]
          : null,
      discardCount: state.discardPile.length,
      handCounts,
      pendingAction: state.pendingAction
        ? {
            actorId: state.pendingAction.actorId,
            actionType: state.pendingAction.actionType,
            displayCardType: state.pendingAction.displayCardType,
            targetId: state.pendingAction.targetId,
            noped: state.pendingAction.noped,
            nopeCount: state.pendingAction.nopeCount
          }
        : null,
      favorState: state.favorState,
      defusePlayerId: state.defusePlayerId,
      buryPlayerId: state.buryPlayerId,
      alterFuturePlayerId: state.alterFuturePlayerId,
      lastEvent: state.lastEvent,
      winners: state.winners
    };
  },

  getPrivateView(state, playerId) {
    const myHand = state.hands[playerId] ?? [];
    const alive = isAlive(state, playerId);
    const currentPlayerId = state.turnOrder[state.currentPlayerIndex];
    const isMyTurn = alive && currentPlayerId === playerId;
    const isPeekOwner = state.peekState?.playerId === playerId;

    return {
      myHand,
      isAlive: alive,
      isMyTurn,
      canDraw: state.phase === 'TURN' && isMyTurn,
      canPlayCards: state.phase === 'TURN' && isMyTurn,
      canPlayNope:
        state.phase === 'NOPE_WINDOW' &&
        alive &&
        myHand.some((c) => c.type === 'nope'),
      mustDefuse:
        state.phase === 'DEFUSE_PENDING' && state.defusePlayerId === playerId,
      mustInsertImploding:
        state.phase === 'IMPLODING_PENDING' && state.defusePlayerId === playerId,
      mustBuryCard:
        state.phase === 'BURY_PENDING' && state.buryPlayerId === playerId
          ? state.activeBuryCard
          : null,
      mustAlterFutureCards:
        state.phase === 'ALTER_FUTURE_PENDING' &&
        state.alterFuturePlayerId === playerId
          ? state.alterFutureCards
          : null,
      mustGiveFavor:
        state.phase === 'FAVOR_PICK' &&
        state.favorState?.targetId === playerId,
      peekTopThree: isPeekOwner ? state.peekState!.cards : null,
      peekVersion: isPeekOwner ? state.peekState!.version : 0
    };
  },

  getWinners(state) {
    return state.winners;
  }
};
