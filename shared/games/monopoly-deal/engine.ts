import type { EngineOutput, GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  PROPERTY_COLORS,
  PROPERTY_SETS,
  type Card,
  type DebtItem,
  type MonopolyDealAction,
  type MonopolyDealPlayerState,
  type MonopolyDealPrivateView,
  type MonopolyDealPublicView,
  type MonopolyDealSettings,
  type MonopolyDealState,
  type PendingActionItem,
  type PropertyColor,
  type PropertyTable
} from './types.ts';

const MAX_HAND_SIZE = 7;
const PENDING_ACTION_TIMEOUT_MS = 25000;

function emptyPropertyTable(): PropertyTable {
  return {
    brown: [],
    lightBlue: [],
    pink: [],
    orange: [],
    red: [],
    darkBlue: []
  };
}

function clonePropertyTable(table: PropertyTable): PropertyTable {
  return {
    brown: [...table.brown],
    lightBlue: [...table.lightBlue],
    pink: [...table.pink],
    orange: [...table.orange],
    red: [...table.red],
    darkBlue: [...table.darkBlue]
  };
}

function clonePlayers(players: MonopolyDealPlayerState[]): MonopolyDealPlayerState[] {
  return players.map((p) => ({
    playerId: p.playerId,
    hand: [...p.hand],
    bank: [...p.bank],
    properties: clonePropertyTable(p.properties)
  }));
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildMonopolyDealDeck(): Card[] {
  const cards: Card[] = [];
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;

  const addMoney = (value: number, count: number) => {
    for (let i = 0; i < count; i++) {
      cards.push({
        id: nextId(`m${value}`),
        kind: 'money',
        name: `$${value}M`,
        value,
        description: `Bank cash worth $${value}M`
      });
    }
  };

  addMoney(1, 6);
  addMoney(2, 5);
  addMoney(3, 3);
  addMoney(4, 3);
  addMoney(5, 2);
  addMoney(10, 1);

  const namedProps: Array<{ color: PropertyColor; names: string[] }> = [
    { color: 'brown', names: ['Mediterranean Ave', 'Baltic Ave'] },
    { color: 'lightBlue', names: ['Oriental Ave', 'Vermont Ave'] },
    { color: 'pink', names: ['St. Charles Place', 'States Ave', 'Virginia Ave'] },
    { color: 'orange', names: ['St. James Place', 'Tennessee Ave', 'New York Ave'] },
    { color: 'red', names: ['Kentucky Ave', 'Indiana Ave', 'Illinois Ave'] },
    { color: 'darkBlue', names: ['Park Place', 'Boardwalk'] }
  ];

  for (const group of namedProps) {
    const meta = PROPERTY_SETS[group.color];
    for (const name of group.names) {
      cards.push({
        id: nextId(`prop_${group.color}`),
        kind: 'property',
        name,
        value: meta.value,
        color: group.color,
        description: `${meta.label} deed (Set of ${meta.setSize}, Value $${meta.value}M)`
      });
    }
  }

  for (let i = 0; i < 5; i++) {
    cards.push({
      id: nextId('wild'),
      kind: 'property',
      name: 'Omni Wild Deed',
      value: 3,
      color: 'darkBlue',
      isWild: true,
      description: 'Wild property — place on any color set!'
    });
  }

  const addAction = (
    action: Card['action'],
    name: string,
    value: number,
    description: string,
    count: number
  ) => {
    for (let i = 0; i < count; i++) {
      cards.push({
        id: nextId(`act_${action}`),
        kind: 'action',
        action,
        name,
        value,
        description
      });
    }
  };

  addAction('pass_go', 'Pass Go', 1, 'Draw 2 cards immediately.', 8);
  addAction('birthday', "It's My Birthday", 2, 'Every opponent pays you $2M.', 3);
  addAction('debt_collector', 'Debt Collector', 3, 'Force 1 opponent to pay you $5M.', 3);
  addAction('sly_deal', 'Sly Deal', 3, 'Steal 1 property (not in a complete set).', 3);
  addAction('deal_breaker', 'Deal Breaker', 5, 'Steal 1 complete property set!', 2);
  addAction('rent', 'Rent', 2, 'Charge rent on one of your color sets to all rivals.', 4);
  addAction('just_say_no', 'Just Say No', 4, 'Cancel any action or debt targeting you!', 3);

  return cards;
}

function drawFromDeck(
  deck: Card[],
  discardPile: Card[],
  count: number,
  rng: () => number
): { drawn: Card[]; deck: Card[]; discardPile: Card[] } {
  let nextDeck = [...deck];
  let nextDiscard = [...discardPile];
  const drawn: Card[] = [];

  for (let i = 0; i < count; i++) {
    if (nextDeck.length === 0 && nextDiscard.length > 0) {
      nextDeck = shuffle(nextDiscard, rng);
      nextDiscard = [];
    }
    const card = nextDeck.shift();
    if (!card) break;
    drawn.push(card);
  }

  return { drawn, deck: nextDeck, discardPile: nextDiscard };
}

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Player';
}

export function getCompleteSetColors(player: MonopolyDealPlayerState): PropertyColor[] {
  return PROPERTY_COLORS.filter(
    (c) => player.properties[c].length >= PROPERTY_SETS[c].setSize
  );
}

function sumValues(cards: Card[]): number {
  return cards.reduce((sum, c) => sum + c.value, 0);
}

function getAllTableCards(player: MonopolyDealPlayerState): Card[] {
  const props = PROPERTY_COLORS.flatMap((c) => player.properties[c]);
  return [...player.bank, ...props];
}

function appendLog(log: string[], entry: string): string[] {
  return [entry, ...log].slice(0, 8);
}

function checkWinState(
  state: MonopolyDealState,
  players: Player[],
  sfx: SfxCue[]
): EngineOutput<MonopolyDealState> | null {
  for (const p of state.players) {
    const complete = getCompleteSetColors(p);
    if (complete.length >= state.settings.setsToWin) {
      const winnerName = playerName(players, p.playerId);
      const summary = `${winnerName} completed ${complete.length} property sets and won Deal Tycoon!`;
      return {
        state: {
          ...state,
          phase: 'FINISHED',
          winnerId: p.playerId,
          debtQueue: [],
          pendingAction: null,
          lastEventText: summary,
          actionLog: appendLog(state.actionLog, summary)
        },
        sfx: [...sfx, 'win'],
        scheduleAlarmMs: null
      };
    }
  }
  return null;
}

function advanceToNextTurn(
  state: MonopolyDealState,
  players: Player[],
  rng: () => number,
  sfx: SfxCue[],
  prefixEvent?: string
): EngineOutput<MonopolyDealState> {
  const nextPlayers = clonePlayers(state.players);
  const nextTurnIndex = (state.turnIndex + 1) % nextPlayers.length;
  const nextPlayer = nextPlayers[nextTurnIndex];
  const drawCount = nextPlayer.hand.length === 0 ? 5 : 2;
  const drawRes = drawFromDeck(state.deck, state.discardPile, drawCount, rng);
  nextPlayer.hand.push(...drawRes.drawn);

  const nextName = playerName(players, nextPlayer.playerId);
  const event = prefixEvent
    ? `${prefixEvent} ${nextName}'s turn (+${drawRes.drawn.length} cards).`
    : `${nextName}'s turn (+${drawRes.drawn.length} cards).`;

  return {
    state: {
      ...state,
      players: nextPlayers,
      turnIndex: nextTurnIndex,
      playsRemaining: 3,
      phase: 'PLAY',
      deck: drawRes.deck,
      discardPile: drawRes.discardPile,
      debtQueue: [],
      pendingAction: null,
      lastEventText: event,
      actionLog: appendLog(state.actionLog, event),
      turnCount: state.turnCount + 1
    },
    sfx: [...sfx, 'turn', 'card_draw'],
    scheduleAlarmMs: null
  };
}

function advanceDebtQueue(
  state: MonopolyDealState,
  players: Player[],
  sfx: SfxCue[],
  note?: string
): EngineOutput<MonopolyDealState> {
  const queue = [...state.debtQueue];
  let log = state.actionLog;
  if (note) {
    log = appendLog(log, note);
  }

  // Auto-forfeit any broke debtors immediately so queue only reflects actionable debts
  const remainingQueue: DebtItem[] = [];
  for (const item of queue) {
    const debtor = state.players.find((p) => p.playerId === item.debtorId);
    if (!debtor || getAllTableCards(debtor).length === 0) {
      const brokeName = playerName(players, item.debtorId);
      const msg = `${brokeName} has no table assets — $0 paid.`;
      log = appendLog(log, msg);
    } else {
      remainingQueue.push(item);
    }
  }

  if (remainingQueue.length === 0) {
    const activeId = state.players[state.turnIndex]?.playerId ?? '';
    const activeName = playerName(players, activeId);
    const doneText = note ?? `All debts settled. ${activeName} to play (${state.playsRemaining} left).`;
    return {
      state: {
        ...state,
        phase: 'PLAY',
        debtQueue: [],
        lastEventText: doneText,
        actionLog: log
      },
      sfx,
      scheduleAlarmMs: null
    };
  }

  const nextDebt = remainingQueue[0];
  const debtorName = playerName(players, nextDebt.debtorId);
  const creditorName = playerName(players, nextDebt.creditorId);
  const prompt = `${debtorName} owes ${creditorName} $${nextDebt.amount}M (${nextDebt.reason})!`;

  return {
    state: {
      ...state,
      phase: 'DEBT_DUE',
      debtQueue: remainingQueue,
      lastEventText: prompt,
      actionLog: log
    },
    sfx,
    scheduleAlarmMs: null
  };
}

function executePendingAction(
  state: MonopolyDealState,
  pending: PendingActionItem,
  players: Player[]
): EngineOutput<MonopolyDealState> {
  const nextPlayers = clonePlayers(state.players);
  const source = nextPlayers.find((p) => p.playerId === pending.sourcePlayerId);
  const target = nextPlayers.find((p) => p.playerId === pending.targetPlayerId);

  if (!source || !target) {
    return {
      state: {
        ...state,
        phase: 'PLAY',
        pendingAction: null,
        lastEventText: 'Action cancelled — player no longer in game.'
      },
      scheduleAlarmMs: null
    };
  }

  const srcName = playerName(players, source.playerId);
  const tgtName = playerName(players, target.playerId);

  if (pending.kind === 'sly_deal' && pending.targetPropId) {
    let stolenCard: Card | undefined;
    let foundColor: PropertyColor | undefined;
    for (const color of PROPERTY_COLORS) {
      const idx = target.properties[color].findIndex((c) => c.id === pending.targetPropId);
      if (idx !== -1) {
        if (target.properties[color].length >= PROPERTY_SETS[color].setSize) {
          throw new Error('Cannot steal from a complete property set.');
        }
        [stolenCard] = target.properties[color].splice(idx, 1);
        foundColor = color;
        break;
      }
    }
    if (!stolenCard || !foundColor) {
      return {
        state: {
          ...state,
          phase: 'PLAY',
          pendingAction: null,
          lastEventText: `${srcName}'s Sly Deal missed its target.`
        },
        scheduleAlarmMs: null
      };
    }

    const destColor = stolenCard.color ?? foundColor;
    stolenCard.color = destColor;
    source.properties[destColor].push(stolenCard);

    const msg = `${srcName} stole ${stolenCard.name} from ${tgtName} with Sly Deal!`;
    const nextState: MonopolyDealState = {
      ...state,
      players: nextPlayers,
      phase: 'PLAY',
      pendingAction: null,
      lastEventText: msg,
      actionLog: appendLog(state.actionLog, msg)
    };
    const won = checkWinState(nextState, players, ['capture']);
    if (won) return won;
    return { state: nextState, sfx: ['capture'], scheduleAlarmMs: null };
  }

  if (pending.kind === 'deal_breaker' && pending.targetSetColor) {
    const color = pending.targetSetColor;
    const setMeta = PROPERTY_SETS[color];
    if (target.properties[color].length < setMeta.setSize) {
      return {
        state: {
          ...state,
          phase: 'PLAY',
          pendingAction: null,
          lastEventText: `${tgtName} no longer has a complete ${setMeta.label} set.`
        },
        scheduleAlarmMs: null
      };
    }
    const stolenSet = target.properties[color].splice(0, target.properties[color].length);
    source.properties[color].push(...stolenSet);

    const msg = `${srcName} stole ${tgtName}'s complete ${setMeta.label} set with Deal Breaker!`;
    const nextState: MonopolyDealState = {
      ...state,
      players: nextPlayers,
      phase: 'PLAY',
      pendingAction: null,
      lastEventText: msg,
      actionLog: appendLog(state.actionLog, msg)
    };
    const won = checkWinState(nextState, players, ['capture']);
    if (won) return won;
    return { state: nextState, sfx: ['capture'], scheduleAlarmMs: null };
  }

  return {
    state: { ...state, phase: 'PLAY', pendingAction: null },
    scheduleAlarmMs: null
  };
}

function autoPayDebtForPlayer(
  state: MonopolyDealState,
  debt: DebtItem,
  players: Player[]
): EngineOutput<MonopolyDealState> {
  const nextPlayers = clonePlayers(state.players);
  const debtor = nextPlayers.find((p) => p.playerId === debt.debtorId);
  const creditor = nextPlayers.find((p) => p.playerId === debt.creditorId);
  if (!debtor || !creditor) {
    return advanceDebtQueue({ ...state, debtQueue: state.debtQueue.slice(1) }, players, ['cash']);
  }

  // Pick bank cards first (lowest value first), then property cards (lowest value first)
  const bankSorted = [...debtor.bank].sort((a, b) => a.value - b.value);
  const propItems = PROPERTY_COLORS.flatMap((c) =>
    debtor.properties[c].map((card) => ({ color: c, card }))
  ).sort((a, b) => a.card.value - b.card.value);

  let paid = 0;
  const chosenIds = new Set<string>();

  for (const card of bankSorted) {
    if (paid >= debt.amount) break;
    chosenIds.add(card.id);
    paid += card.value;
  }
  for (const item of propItems) {
    if (paid >= debt.amount) break;
    chosenIds.add(item.card.id);
    paid += item.card.value;
  }

  // Transfer chosen bank cards
  debtor.bank = debtor.bank.filter((c) => {
    if (chosenIds.has(c.id)) {
      creditor.bank.push(c);
      return false;
    }
    return true;
  });

  // Transfer chosen property cards
  for (const color of PROPERTY_COLORS) {
    debtor.properties[color] = debtor.properties[color].filter((c) => {
      if (chosenIds.has(c.id)) {
        const destColor = c.color ?? color;
        creditor.properties[destColor].push({ ...c, color: destColor });
        return false;
      }
      return true;
    });
  }

  const debtorName = playerName(players, debtor.playerId);
  const creditorName = playerName(players, creditor.playerId);
  const msg = `${debtorName} paid ${creditorName} $${paid}M (auto-settled).`;

  const nextState: MonopolyDealState = {
    ...state,
    players: nextPlayers,
    debtQueue: state.debtQueue.slice(1)
  };

  const won = checkWinState(nextState, players, ['cash']);
  if (won) return won;

  return advanceDebtQueue(nextState, players, ['cash'], msg);
}

export const monopolyDealEngine: GameEngineModule<
  MonopolyDealState,
  MonopolyDealPublicView,
  MonopolyDealPrivateView,
  MonopolyDealAction,
  MonopolyDealSettings
> = {
  id: 'monopoly-deal',
  name: 'Deal Tycoon (Monopoly Deal)',
  tagline: 'Stack sets, charge rent, pull off ruthless steals',
  description:
    'Draw cards, play up to 3 moves a turn, build your cash bank, collect complete color sets, and drop Just Say No at the perfect second.',
  category: 'card',
  accentColor: '#34d399',
  minPlayers: 2,
  maxPlayers: 5,
  defaultSettings: {
    setsToWin: 3
  },
  settingsSchema: [
    {
      key: 'setsToWin',
      label: 'Sets to Win',
      type: 'select',
      options: [
        { label: 'Fast (2 Sets)', value: 2 },
        { label: 'Standard (3 Sets)', value: 3 }
      ]
    }
  ],

  createInitialState(players, settings, rng) {
    const setsToWin = Number(settings?.setsToWin) === 2 ? 2 : 3;
    let deck = shuffle(buildMonopolyDealDeck(), rng);
    const discardPile: Card[] = [];

    const playerStates: MonopolyDealPlayerState[] = players.map((p) => {
      const dealt = deck.splice(0, 5);
      return {
        playerId: p.id,
        hand: dealt,
        bank: [],
        properties: emptyPropertyTable()
      };
    });

    // First player starts turn by drawing 2 cards
    const startDraw = drawFromDeck(deck, discardPile, 2, rng);
    playerStates[0].hand.push(...startDraw.drawn);
    deck = startDraw.deck;

    const firstName = players[0]?.name ?? 'Player 1';
    const startText = `Deal Tycoon started! ${firstName}'s turn (+2 cards). First to ${setsToWin} sets wins.`;

    return {
      state: {
        settings: { setsToWin },
        players: playerStates,
        turnIndex: 0,
        playsRemaining: 3,
        phase: 'PLAY',
        deck,
        discardPile: startDraw.discardPile,
        debtQueue: [],
        pendingAction: null,
        actionLog: [startText],
        lastEventText: startText,
        winnerId: null,
        turnCount: 1
      },
      sfx: ['turn', 'card_draw'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players, rng) {
    if (state.phase === 'FINISHED') {
      throw new Error('Game is already finished.');
    }

    const { playerId, payload } = action;
    const activePlayer = state.players[state.turnIndex];
    if (!activePlayer) {
      throw new Error('Invalid turn state.');
    }

    // 1. Handle PENDING_ACTION (Recursive Just Say No window for Sly Deal / Deal Breaker)
    if (state.phase === 'PENDING_ACTION') {
      const pending = state.pendingAction;
      if (!pending) throw new Error('No pending action.');
      const responderId = pending.responderId ?? pending.targetPlayerId;
      if (playerId !== responderId) {
        throw new Error('Waiting for targeted player to respond.');
      }

      const isBlocked = (pending.counterCount ?? 0) % 2 === 1;

      if (payload.type === 'ACCEPT_ACTION') {
        if (isBlocked) {
          const msg = `${playerName(players, pending.sourcePlayerId)} accepted Just Say No — action cancelled.`;
          return {
            state: {
              ...state,
              phase: 'PLAY',
              pendingAction: null,
              lastEventText: msg,
              actionLog: appendLog(state.actionLog, msg)
            },
            sfx: ['nope'],
            scheduleAlarmMs: null
          };
        }
        return executePendingAction(state, pending, players);
      }

      if (payload.type === 'PLAY_JUST_SAY_NO') {
        const nextPlayers = clonePlayers(state.players);
        const actor = nextPlayers.find((p) => p.playerId === playerId);
        if (!actor) throw new Error('Player not found.');
        const jsnIdx = actor.hand.findIndex((c) => c.action === 'just_say_no');
        if (jsnIdx === -1) {
          throw new Error('You do not have a Just Say No card.');
        }
        const [jsnCard] = actor.hand.splice(jsnIdx, 1);
        const nextCounterCount = (pending.counterCount ?? 0) + 1;
        const nextResponderId =
          playerId === pending.targetPlayerId
            ? pending.sourcePlayerId
            : pending.targetPlayerId;
        const nextResponder = nextPlayers.find((p) => p.playerId === nextResponderId);
        const responderHasJsn = Boolean(
          nextResponder?.hand.some((c) => c.action === 'just_say_no')
        );

        const actorName = playerName(players, playerId);
        const nextName = playerName(players, nextResponderId);
        const actionLabel = pending.kind === 'sly_deal' ? 'Sly Deal' : 'Deal Breaker';
        const nowBlocked = nextCounterCount % 2 === 1;
        const nextDiscard = [...state.discardPile, jsnCard];

        if (responderHasJsn) {
          const msg = nowBlocked
            ? `${actorName} played JUST SAY NO (x${nextCounterCount})! Can ${nextName} counter?`
            : `${actorName} COUNTER-NOPE'd (x${nextCounterCount})! ${actionLabel} back on unless ${nextName} counters!`;
          return {
            state: {
              ...state,
              players: nextPlayers,
              discardPile: nextDiscard,
              phase: 'PENDING_ACTION',
              pendingAction: {
                ...pending,
                counterCount: nextCounterCount,
                responderId: nextResponderId
              },
              lastEventText: msg,
              actionLog: appendLog(state.actionLog, msg)
            },
            sfx: ['nope', 'bomb_tick'],
            scheduleAlarmMs: PENDING_ACTION_TIMEOUT_MS
          };
        }

        if (nowBlocked) {
          const msg = `${actorName} played JUST SAY NO! ${actionLabel} was blocked!`;
          return {
            state: {
              ...state,
              players: nextPlayers,
              discardPile: nextDiscard,
              phase: 'PLAY',
              pendingAction: null,
              lastEventText: msg,
              actionLog: appendLog(state.actionLog, msg)
            },
            sfx: ['nope'],
            scheduleAlarmMs: null
          };
        }

        return executePendingAction(
          {
            ...state,
            players: nextPlayers,
            discardPile: nextDiscard
          },
          pending,
          players
        );
      }

      throw new Error('Respond to the incoming action first (Accept or Just Say No).');
    }

    // 2. Handle DEBT_DUE (including recursive Just Say No counter chains)
    if (state.phase === 'DEBT_DUE') {
      const debt = state.debtQueue[0];
      if (!debt) throw new Error('No pending debt.');
      const responderId = debt.responderId ?? debt.debtorId;
      const isDebtBlocked = (debt.counterCount ?? 0) % 2 === 1;

      if (playerId !== responderId) {
        throw new Error(`Waiting for ${playerName(players, responderId)} to respond.`);
      }

      if (isDebtBlocked && payload.type === 'ACCEPT_ACTION') {
        const msg = `${playerName(players, debt.creditorId)} accepted Just Say No — $${debt.amount}M debt cancelled!`;
        return advanceDebtQueue(
          {
            ...state,
            debtQueue: state.debtQueue.slice(1)
          },
          players,
          ['nope'],
          msg
        );
      }

      if (payload.type === 'PLAY_JUST_SAY_NO') {
        const nextPlayers = clonePlayers(state.players);
        const actor = nextPlayers.find((p) => p.playerId === playerId);
        if (!actor) throw new Error('Player not found.');
        const jsnIdx = actor.hand.findIndex((c) => c.action === 'just_say_no');
        if (jsnIdx === -1) {
          throw new Error('You do not have a Just Say No card.');
        }
        const [jsnCard] = actor.hand.splice(jsnIdx, 1);
        const nextCounterCount = (debt.counterCount ?? 0) + 1;
        const nextResponderId =
          playerId === debt.debtorId ? debt.creditorId : debt.debtorId;
        const nextResponder = nextPlayers.find((p) => p.playerId === nextResponderId);
        const responderHasJsn = Boolean(
          nextResponder?.hand.some((c) => c.action === 'just_say_no')
        );
        const nowBlocked = nextCounterCount % 2 === 1;
        const nextDiscard = [...state.discardPile, jsnCard];

        if (nowBlocked && !responderHasJsn) {
          const debtorName = playerName(players, debt.debtorId);
          const msg = `${debtorName} played JUST SAY NO! $${debt.amount}M debt cancelled!`;
          return advanceDebtQueue(
            {
              ...state,
              players: nextPlayers,
              discardPile: nextDiscard,
              debtQueue: state.debtQueue.slice(1)
            },
            players,
            ['nope'],
            msg
          );
        }

        const updatedDebt: DebtItem = {
          ...debt,
          counterCount: nextCounterCount,
          responderId: nextResponderId
        };
        const msg = nowBlocked
          ? `${playerName(players, playerId)} played JUST SAY NO on $${debt.amount}M debt! Counter or Accept?`
          : `${playerName(players, playerId)} COUNTER-NOPE'd! ${playerName(players, debt.debtorId)} still owes $${debt.amount}M!`;

        return {
          state: {
            ...state,
            players: nextPlayers,
            discardPile: nextDiscard,
            debtQueue: [updatedDebt, ...state.debtQueue.slice(1)],
            lastEventText: msg,
            actionLog: appendLog(state.actionLog, msg)
          },
          sfx: ['nope'],
          scheduleAlarmMs: nowBlocked ? PENDING_ACTION_TIMEOUT_MS : null
        };
      }

      if (isDebtBlocked) {
        throw new Error('Creditor must Accept or counter with Just Say No.');
      }

      if (payload.type === 'PAY_DEBT') {
        const nextPlayers = clonePlayers(state.players);
        const debtor = nextPlayers.find((p) => p.playerId === debt.debtorId);
        const creditor = nextPlayers.find((p) => p.playerId === debt.creditorId);
        if (!debtor || !creditor) throw new Error('Player not found.');

        const uniqueIds = Array.from(new Set(payload.cardIds));
        if (uniqueIds.length !== payload.cardIds.length) {
          throw new Error('Duplicate card IDs in payment.');
        }

        const allTable = getAllTableCards(debtor);
        const totalOwnedValue = sumValues(allTable);
        const selectedCards: Array<{ card: Card; fromBank: boolean; propColor?: PropertyColor }> = [];

        for (const id of uniqueIds) {
          const bankCard = debtor.bank.find((c) => c.id === id);
          if (bankCard) {
            selectedCards.push({ card: bankCard, fromBank: true });
            continue;
          }
          let foundProp: { card: Card; color: PropertyColor } | null = null;
          for (const color of PROPERTY_COLORS) {
            const pCard = debtor.properties[color].find((c) => c.id === id);
            if (pCard) {
              foundProp = { card: pCard, color };
              break;
            }
          }
          if (!foundProp) {
            throw new Error('Selected payment card is not on your table.');
          }
          selectedCards.push({ card: foundProp.card, fromBank: false, propColor: foundProp.color });
        }

        const paidValue = sumValues(selectedCards.map((s) => s.card));
        if (totalOwnedValue <= debt.amount) {
          if (selectedCards.length !== allTable.length) {
            throw new Error('You must pay all remaining table cards when total assets are at or below the debt.');
          }
        } else if (paidValue < debt.amount) {
          throw new Error(`Must pay at least $${debt.amount}M (selected $${paidValue}M).`);
        }

        const chosenSet = new Set(uniqueIds);
        debtor.bank = debtor.bank.filter((c) => {
          if (chosenSet.has(c.id)) {
            creditor.bank.push(c);
            return false;
          }
          return true;
        });

        for (const color of PROPERTY_COLORS) {
          debtor.properties[color] = debtor.properties[color].filter((c) => {
            if (chosenSet.has(c.id)) {
              const destColor = c.color ?? color;
              creditor.properties[destColor].push({ ...c, color: destColor });
              return false;
            }
            return true;
          });
        }

        const debtorName = playerName(players, debtor.playerId);
        const creditorName = playerName(players, creditor.playerId);
        const msg = `${debtorName} paid ${creditorName} $${paidValue}M for ${debt.reason}.`;

        const nextState: MonopolyDealState = {
          ...state,
          players: nextPlayers,
          debtQueue: state.debtQueue.slice(1)
        };

        const won = checkWinState(nextState, players, ['cash']);
        if (won) return won;

        return advanceDebtQueue(nextState, players, ['cash'], msg);
      }

      throw new Error('Pay your debt or play Just Say No.');
    }

    // 3. Handle DISCARD phase
    if (state.phase === 'DISCARD') {
      if (playerId !== activePlayer.playerId) {
        throw new Error('Not your turn.');
      }
      if (payload.type !== 'DISCARD_CARDS') {
        throw new Error('Discard down to 7 cards first.');
      }
      const nextPlayers = clonePlayers(state.players);
      const me = nextPlayers[state.turnIndex];
      const excess = me.hand.length - MAX_HAND_SIZE;
      const uniqueIds = Array.from(new Set(payload.cardIds));
      if (uniqueIds.length !== excess) {
        throw new Error(`Select exactly ${excess} card${excess === 1 ? '' : 's'} to discard.`);
      }
      const discarded: Card[] = [];
      for (const id of uniqueIds) {
        const idx = me.hand.findIndex((c) => c.id === id);
        if (idx === -1) throw new Error('Card not in your hand.');
        discarded.push(me.hand.splice(idx, 1)[0]);
      }

      const myName = playerName(players, me.playerId);
      return advanceToNextTurn(
        {
          ...state,
          players: nextPlayers,
          discardPile: [...state.discardPile, ...discarded]
        },
        players,
        rng,
        ['card_play'],
        `${myName} discarded ${discarded.length}.`
      );
    }

    // 4. Handle PLAY phase
    if (playerId !== activePlayer.playerId) {
      throw new Error('Not your turn!');
    }

    if (payload.type === 'END_TURN') {
      const nextPlayers = clonePlayers(state.players);
      const me = nextPlayers[state.turnIndex];
      let nextDiscard = [...state.discardPile];

      if (me.hand.length > MAX_HAND_SIZE) {
        const excess = me.hand.length - MAX_HAND_SIZE;
        if (payload.discardIds && payload.discardIds.length === excess) {
          const uniqueIds = Array.from(new Set(payload.discardIds));
          if (uniqueIds.length !== excess) {
            throw new Error('Duplicate discard card IDs.');
          }
          for (const id of uniqueIds) {
            const idx = me.hand.findIndex((c) => c.id === id);
            if (idx === -1) throw new Error('Discard card not in hand.');
            nextDiscard.push(me.hand.splice(idx, 1)[0]);
          }
        } else {
          const myName = playerName(players, me.playerId);
          return {
            state: {
              ...state,
              phase: 'DISCARD',
              lastEventText: `${myName} must discard ${excess} card${excess === 1 ? '' : 's'} down to 7.`
            },
            sfx: ['tick'],
            scheduleAlarmMs: null
          };
        }
      }

      const myName = playerName(players, me.playerId);
      return advanceToNextTurn(
        {
          ...state,
          players: nextPlayers,
          discardPile: nextDiscard
        },
        players,
        rng,
        [],
        `${myName} ended turn.`
      );
    }

    if (payload.type === 'MOVE_WILD') {
      const nextPlayers = clonePlayers(state.players);
      const me = nextPlayers[state.turnIndex];
      let movedCard: Card | undefined;
      for (const c of PROPERTY_COLORS) {
        const idx = me.properties[c].findIndex((card) => card.id === payload.cardId);
        if (idx !== -1) {
          const candidate = me.properties[c][idx];
          if (!candidate.isWild) {
            throw new Error('Only Wild property cards can be moved between sets.');
          }
          if (c === payload.toColor) return { state };
          [movedCard] = me.properties[c].splice(idx, 1);
          break;
        }
      }
      if (!movedCard) throw new Error('Wild card not found on your table.');
      movedCard.color = payload.toColor;
      me.properties[payload.toColor].push(movedCard);

      const myName = playerName(players, me.playerId);
      const msg = `${myName} moved a Wild Deed to ${PROPERTY_SETS[payload.toColor].label}.`;
      const nextState: MonopolyDealState = {
        ...state,
        players: nextPlayers,
        lastEventText: msg,
        actionLog: appendLog(state.actionLog, msg)
      };
      const won = checkWinState(nextState, players, ['card_play']);
      if (won) return won;
      return { state: nextState, sfx: ['card_play'], scheduleAlarmMs: null };
    }

    if (state.playsRemaining <= 0) {
      throw new Error('No plays remaining this turn. Click End Turn.');
    }

    if (payload.type === 'PLAY_TO_BANK') {
      const nextPlayers = clonePlayers(state.players);
      const me = nextPlayers[state.turnIndex];
      const idx = me.hand.findIndex((c) => c.id === payload.cardId);
      if (idx === -1) throw new Error('Card not in your hand.');
      const card = me.hand[idx];
      if (card.kind === 'property') {
        throw new Error('Property cards cannot be banked — play them to your property sets.');
      }
      me.hand.splice(idx, 1);
      me.bank.push(card);

      const myName = playerName(players, me.playerId);
      const msg = `${myName} banked ${card.name} (+$${card.value}M).`;
      return {
        state: {
          ...state,
          players: nextPlayers,
          playsRemaining: state.playsRemaining - 1,
          lastEventText: msg,
          actionLog: appendLog(state.actionLog, msg)
        },
        sfx: ['cash'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'PLAY_PROPERTY') {
      const nextPlayers = clonePlayers(state.players);
      const me = nextPlayers[state.turnIndex];
      const idx = me.hand.findIndex((c) => c.id === payload.cardId);
      if (idx === -1) throw new Error('Card not in your hand.');
      const card = me.hand[idx];
      if (card.kind !== 'property') {
        throw new Error('Only property cards can be placed into property sets.');
      }

      const targetColor: PropertyColor = card.isWild
        ? payload.color ?? card.color ?? 'darkBlue'
        : card.color!;

      me.hand.splice(idx, 1);
      const placedCard: Card = { ...card, color: targetColor };
      me.properties[targetColor].push(placedCard);

      const myName = playerName(players, me.playerId);
      const setMeta = PROPERTY_SETS[targetColor];
      const count = me.properties[targetColor].length;
      const isComplete = count >= setMeta.setSize;
      const msg = isComplete
        ? `${myName} played ${placedCard.name} and completed ${setMeta.label}!`
        : `${myName} played ${placedCard.name} (${setMeta.label} ${count}/${setMeta.setSize}).`;

      const nextState: MonopolyDealState = {
        ...state,
        players: nextPlayers,
        playsRemaining: state.playsRemaining - 1,
        lastEventText: msg,
        actionLog: appendLog(state.actionLog, msg)
      };

      const won = checkWinState(nextState, players, ['card_play']);
      if (won) return won;

      return {
        state: nextState,
        sfx: [isComplete ? 'defuse' : 'card_play'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'PLAY_ACTION') {
      const nextPlayers = clonePlayers(state.players);
      const me = nextPlayers[state.turnIndex];
      const idx = me.hand.findIndex((c) => c.id === payload.cardId);
      if (idx === -1) throw new Error('Card not in your hand.');
      const card = me.hand[idx];
      if (card.kind !== 'action' || !card.action) {
        throw new Error('That card is not an action card.');
      }
      if (card.action === 'just_say_no') {
        throw new Error('Just Say No can only be banked or played to block an opponent.');
      }

      const myName = playerName(players, me.playerId);

      // Validate target parameters BEFORE consuming the card
      if (card.action === 'pass_go') {
        me.hand.splice(idx, 1);
        const nextDiscard = [...state.discardPile, card];
        const drawnRes = drawFromDeck(state.deck, nextDiscard, 2, rng);
        me.hand.push(...drawnRes.drawn);
        const msg = `${myName} played Pass Go (+${drawnRes.drawn.length} cards).`;
        return {
          state: {
            ...state,
            players: nextPlayers,
            playsRemaining: state.playsRemaining - 1,
            deck: drawnRes.deck,
            discardPile: drawnRes.discardPile,
            lastEventText: msg,
            actionLog: appendLog(state.actionLog, msg)
          },
          sfx: ['card_play', 'card_draw'],
          scheduleAlarmMs: null
        };
      }

      if (card.action === 'birthday') {
        me.hand.splice(idx, 1);
        const nextDiscard = [...state.discardPile, card];
        const queue: DebtItem[] = [];
        for (let offset = 1; offset < nextPlayers.length; offset++) {
          const opp = nextPlayers[(state.turnIndex + offset) % nextPlayers.length];
          queue.push({
            debtorId: opp.playerId,
            creditorId: me.playerId,
            amount: 2,
            reason: "It's My Birthday"
          });
        }
        const msg = `${myName} played It's My Birthday! Everyone owes $2M!`;
        return advanceDebtQueue(
          {
            ...state,
            players: nextPlayers,
            playsRemaining: state.playsRemaining - 1,
            discardPile: nextDiscard,
            debtQueue: queue
          },
          players,
          ['card_play'],
          msg
        );
      }

      if (card.action === 'rent') {
        const color = payload.targetSetColor;
        if (!color) throw new Error('Choose one of your property colors for Rent.');
        const owned = me.properties[color];
        if (!owned || owned.length === 0) {
          throw new Error(`You do not own any ${PROPERTY_SETS[color].label} properties.`);
        }
        const meta = PROPERTY_SETS[color];
        const rentAmount = meta.rent[Math.min(owned.length, meta.setSize) - 1];

        me.hand.splice(idx, 1);
        const nextDiscard = [...state.discardPile, card];
        const queue: DebtItem[] = [];
        for (let offset = 1; offset < nextPlayers.length; offset++) {
          const opp = nextPlayers[(state.turnIndex + offset) % nextPlayers.length];
          queue.push({
            debtorId: opp.playerId,
            creditorId: me.playerId,
            amount: rentAmount,
            reason: `${meta.label} Rent`
          });
        }
        const msg = `${myName} charged $${rentAmount}M ${meta.label} Rent to all opponents!`;
        return advanceDebtQueue(
          {
            ...state,
            players: nextPlayers,
            playsRemaining: state.playsRemaining - 1,
            discardPile: nextDiscard,
            debtQueue: queue
          },
          players,
          ['card_play'],
          msg
        );
      }

      if (card.action === 'debt_collector') {
        const targetId = payload.targetPlayerId;
        if (!targetId || targetId === me.playerId) {
          throw new Error('Choose an opponent for Debt Collector.');
        }
        const target = nextPlayers.find((p) => p.playerId === targetId);
        if (!target) throw new Error('Target player not found.');

        me.hand.splice(idx, 1);
        const nextDiscard = [...state.discardPile, card];
        const tgtName = playerName(players, targetId);
        const msg = `${myName} hit ${tgtName} with Debt Collector ($5M)!`;

        return advanceDebtQueue(
          {
            ...state,
            players: nextPlayers,
            playsRemaining: state.playsRemaining - 1,
            discardPile: nextDiscard,
            debtQueue: [
              {
                debtorId: targetId,
                creditorId: me.playerId,
                amount: 5,
                reason: 'Debt Collector'
              }
            ]
          },
          players,
          ['card_play'],
          msg
        );
      }

      if (card.action === 'sly_deal') {
        const targetId = payload.targetPlayerId;
        const targetPropId = payload.targetPropId;
        if (!targetId || targetId === me.playerId || !targetPropId) {
          throw new Error('Choose an opponent and a property card to steal.');
        }
        const target = nextPlayers.find((p) => p.playerId === targetId);
        if (!target) throw new Error('Target player not found.');

        let targetCard: Card | undefined;
        let isComplete = false;
        for (const color of PROPERTY_COLORS) {
          const found = target.properties[color].find((c) => c.id === targetPropId);
          if (found) {
            targetCard = found;
            isComplete = target.properties[color].length >= PROPERTY_SETS[color].setSize;
            break;
          }
        }
        if (!targetCard) throw new Error('Target property not found on opponent table.');
        if (isComplete) throw new Error('Sly Deal cannot steal from a complete property set.');

        me.hand.splice(idx, 1);
        const nextDiscard = [...state.discardPile, card];
        const pending: PendingActionItem = {
          kind: 'sly_deal',
          sourcePlayerId: me.playerId,
          targetPlayerId: targetId,
          targetPropId
        };

        const targetHasJsn = target.hand.some((c) => c.action === 'just_say_no');
        const nextState: MonopolyDealState = {
          ...state,
          players: nextPlayers,
          playsRemaining: state.playsRemaining - 1,
          discardPile: nextDiscard
        };

        if (targetHasJsn) {
          const tgtName = playerName(players, targetId);
          const msg = `${myName} plays Sly Deal on ${tgtName}'s ${targetCard.name}! Waiting for response...`;
          return {
            state: {
              ...nextState,
              phase: 'PENDING_ACTION',
              pendingAction: pending,
              lastEventText: msg,
              actionLog: appendLog(nextState.actionLog, msg)
            },
            sfx: ['card_play', 'bomb_tick'],
            scheduleAlarmMs: PENDING_ACTION_TIMEOUT_MS
          };
        }

        return executePendingAction(nextState, pending, players);
      }

      if (card.action === 'deal_breaker') {
        const targetId = payload.targetPlayerId;
        const targetSetColor = payload.targetSetColor;
        if (!targetId || targetId === me.playerId || !targetSetColor) {
          throw new Error('Choose an opponent and a complete property set to steal.');
        }
        const target = nextPlayers.find((p) => p.playerId === targetId);
        if (!target) throw new Error('Target player not found.');

        const meta = PROPERTY_SETS[targetSetColor];
        if (target.properties[targetSetColor].length < meta.setSize) {
          throw new Error(`${meta.label} is not a complete set.`);
        }

        me.hand.splice(idx, 1);
        const nextDiscard = [...state.discardPile, card];
        const pending: PendingActionItem = {
          kind: 'deal_breaker',
          sourcePlayerId: me.playerId,
          targetPlayerId: targetId,
          targetSetColor
        };

        const targetHasJsn = target.hand.some((c) => c.action === 'just_say_no');
        const nextState: MonopolyDealState = {
          ...state,
          players: nextPlayers,
          playsRemaining: state.playsRemaining - 1,
          discardPile: nextDiscard
        };

        if (targetHasJsn) {
          const tgtName = playerName(players, targetId);
          const msg = `${myName} drops DEAL BREAKER on ${tgtName}'s ${meta.label} set! Waiting for response...`;
          return {
            state: {
              ...nextState,
              phase: 'PENDING_ACTION',
              pendingAction: pending,
              lastEventText: msg,
              actionLog: appendLog(nextState.actionLog, msg)
            },
            sfx: ['card_play', 'bomb_tick'],
            scheduleAlarmMs: PENDING_ACTION_TIMEOUT_MS
          };
        }

        return executePendingAction(nextState, pending, players);
      }
    }

    throw new Error('Unknown Monopoly Deal action.');
  },

  onTimer(state, players) {
    if (state.phase === 'PENDING_ACTION' && state.pendingAction) {
      if ((state.pendingAction.counterCount ?? 0) % 2 === 1) {
        const msg = 'Just Say No timed out — action cancelled!';
        return {
          state: {
            ...state,
            phase: 'PLAY',
            pendingAction: null,
            lastEventText: msg,
            actionLog: appendLog(state.actionLog, msg)
          },
          sfx: ['nope'],
          scheduleAlarmMs: null
        };
      }
      return executePendingAction(state, state.pendingAction, players);
    }
    if (
      state.phase === 'DEBT_DUE' &&
      state.debtQueue.length > 0 &&
      (state.debtQueue[0].counterCount ?? 0) % 2 === 1
    ) {
      const debt = state.debtQueue[0];
      return advanceDebtQueue(
        { ...state, debtQueue: state.debtQueue.slice(1) },
        players,
        ['nope'],
        `$${debt.amount}M debt cancelled by Just Say No!`
      );
    }
    return { state };
  },

  onForceSkip(state, players, rng) {
    if (state.phase === 'FINISHED') return { state };

    if (state.phase === 'PENDING_ACTION' && state.pendingAction) {
      if ((state.pendingAction.counterCount ?? 0) % 2 === 1) {
        return {
          state: {
            ...state,
            phase: 'PLAY',
            pendingAction: null,
            lastEventText: 'Just Say No stood — action cancelled!'
          },
          sfx: ['nope'],
          scheduleAlarmMs: null
        };
      }
      return executePendingAction(state, state.pendingAction, players);
    }

    if (state.phase === 'DEBT_DUE' && state.debtQueue.length > 0) {
      if ((state.debtQueue[0].counterCount ?? 0) % 2 === 1) {
        return advanceDebtQueue(
          { ...state, debtQueue: state.debtQueue.slice(1) },
          players,
          ['nope'],
          'Just Say No stood — debt cancelled!'
        );
      }
      return autoPayDebtForPlayer(state, state.debtQueue[0], players);
    }

    const nextPlayers = clonePlayers(state.players);
    const active = nextPlayers[state.turnIndex];
    const nextDiscard = [...state.discardPile];
    if (active && active.hand.length > MAX_HAND_SIZE) {
      const excess = active.hand.length - MAX_HAND_SIZE;
      const trimmed = active.hand.splice(active.hand.length - excess, excess);
      nextDiscard.push(...trimmed);
    }
    const skippedName = active ? playerName(players, active.playerId) : 'Player';

    return advanceToNextTurn(
      {
        ...state,
        players: nextPlayers,
        discardPile: nextDiscard
      },
      players,
      rng,
      [],
      `${skippedName}'s turn skipped.`
    );
  },

  onPlayerRemoved(state, removedPlayerId, players, rng) {
    const removed = state.players.find((p) => p.playerId === removedPlayerId);
    const remaining = clonePlayers(
      state.players.filter((p) => p.playerId !== removedPlayerId)
    );

    if (remaining.length <= 1) {
      const soleId = remaining[0]?.playerId ?? null;
      const msg = soleId
        ? `${playerName(players, soleId)} wins Deal Tycoon by default!`
        : 'Match ended.';
      return {
        state: {
          ...state,
          players: remaining,
          phase: 'FINISHED',
          winnerId: soleId,
          debtQueue: [],
          pendingAction: null,
          lastEventText: msg,
          actionLog: appendLog(state.actionLog, msg)
        },
        sfx: soleId ? ['win'] : [],
        scheduleAlarmMs: null
      };
    }

    const reclaimed = removed
      ? [...removed.hand, ...removed.bank, ...PROPERTY_COLORS.flatMap((c) => removed.properties[c])]
      : [];
    const nextDiscard = [...state.discardPile, ...reclaimed];

    const activePlayerId = state.players[state.turnIndex]?.playerId;
    const wasActiveRemoved = activePlayerId === removedPlayerId;

    const filteredDebtQueue = state.debtQueue.filter(
      (d) => d.debtorId !== removedPlayerId && d.creditorId !== removedPlayerId
    );
    const pendingInvalid =
      state.pendingAction &&
      (state.pendingAction.sourcePlayerId === removedPlayerId ||
        state.pendingAction.targetPlayerId === removedPlayerId);

    if (wasActiveRemoved) {
      const nextIdx = state.turnIndex % remaining.length;
      const nextActive = remaining[nextIdx];
      const drawCount = nextActive.hand.length === 0 ? 5 : 2;
      const drawRes = drawFromDeck(state.deck, nextDiscard, drawCount, rng);
      nextActive.hand.push(...drawRes.drawn);
      const nextName = playerName(players, nextActive.playerId);
      const msg = `Player left. ${nextName}'s turn (+${drawRes.drawn.length} cards).`;

      return {
        state: {
          ...state,
          players: remaining,
          turnIndex: nextIdx,
          playsRemaining: 3,
          phase: 'PLAY',
          deck: drawRes.deck,
          discardPile: drawRes.discardPile,
          debtQueue: [],
          pendingAction: null,
          lastEventText: msg,
          actionLog: appendLog(state.actionLog, msg)
        },
        sfx: ['turn'],
        scheduleAlarmMs: null
      };
    }

    const adjustedTurnIndex = Math.max(
      0,
      remaining.findIndex((p) => p.playerId === activePlayerId)
    );

    const nextState: MonopolyDealState = {
      ...state,
      players: remaining,
      turnIndex: adjustedTurnIndex,
      discardPile: nextDiscard,
      debtQueue: filteredDebtQueue,
      pendingAction: pendingInvalid ? null : state.pendingAction,
      phase:
        (state.phase === 'PENDING_ACTION' && pendingInvalid) ||
        (state.phase === 'DEBT_DUE' && filteredDebtQueue.length === 0)
          ? 'PLAY'
          : state.phase,
      lastEventText: 'A player left the table.'
    };

    if (nextState.phase === 'DEBT_DUE') {
      return advanceDebtQueue(nextState, players, []);
    }

    return {
      state: nextState,
      scheduleAlarmMs: nextState.phase === 'PENDING_ACTION' ? PENDING_ACTION_TIMEOUT_MS : null
    };
  },

  getPublicView(state) {
    return {
      phase: state.phase,
      setsToWin: state.settings.setsToWin,
      currentPlayerId: state.players[state.turnIndex]?.playerId ?? '',
      playsRemaining: state.playsRemaining,
      deckCount: state.deck.length,
      discardCount: state.discardPile.length,
      discardTop: state.discardPile[state.discardPile.length - 1] ?? null,
      players: state.players.map((p) => ({
        playerId: p.playerId,
        handCount: p.hand.length,
        bank: p.bank,
        bankTotal: sumValues(p.bank),
        properties: p.properties,
        completeSets: getCompleteSetColors(p)
      })),
      currentDebt: state.debtQueue[0] ?? null,
      pendingAction: state.pendingAction,
      actionLog: state.actionLog,
      lastEventText: state.lastEventText,
      winnerId: state.winnerId,
      turnCount: state.turnCount
    };
  },

  getPrivateView(state, playerId) {
    const me = state.players.find((p) => p.playerId === playerId);
    const activeId = state.players[state.turnIndex]?.playerId;
    const myHand = me?.hand ?? [];
    const myBank = me?.bank ?? [];
    const myProperties = me?.properties ?? emptyPropertyTable();

    const topDebt = state.debtQueue[0];
    const isDebtCountered = Boolean(topDebt && (topDebt.counterCount ?? 0) % 2 === 1);
    const pendingResponder =
      state.phase === 'PENDING_ACTION'
        ? state.pendingAction?.responderId ?? state.pendingAction?.targetPlayerId
        : isDebtCountered
        ? topDebt?.responderId
        : null;

    return {
      myHand,
      myBank,
      myBankTotal: sumValues(myBank),
      myProperties,
      myCompleteSets: me ? getCompleteSetColors(me) : [],
      isMyTurn: activeId === playerId && state.phase === 'PLAY',
      isMyDiscard: activeId === playerId && state.phase === 'DISCARD',
      isMyDebt:
        state.phase === 'DEBT_DUE' &&
        !isDebtCountered &&
        topDebt?.debtorId === playerId,
      isMyPendingResponse: pendingResponder === playerId,
      hasJustSayNo: myHand.some((c) => c.action === 'just_say_no'),
      mustDiscardCount:
        state.phase === 'DISCARD' && activeId === playerId
          ? Math.max(0, myHand.length - MAX_HAND_SIZE)
          : 0
    };
  },

  getWinners(state) {
    return state.winnerId ? [state.winnerId] : null;
  }
};
