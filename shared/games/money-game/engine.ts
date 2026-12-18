import type { GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  MONEY_BOARD,
  type MoneyAction,
  type MoneyPlayerState,
  type MoneyPrivateView,
  type MoneyPublicView,
  type MoneySettings,
  type MoneyState,
  type OwnedProperty
} from './types.ts';

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Tycoon';
}

function calcNetWorths(state: MoneyState): Record<string, number> {
  const worth: Record<string, number> = {};
  for (const id of state.playerOrder) {
    const p = state.players[id];
    let total = p ? p.cash : 0;
    for (const [idxStr, prop] of Object.entries(state.owned)) {
      if (prop.ownerId === id) {
        const tile = MONEY_BOARD[Number(idxStr)];
        total += (tile.price ?? 0) + prop.level * 100;
      }
    }
    worth[id] = p?.bankrupt ? -1 : total;
  }
  return worth;
}

function calcRent(state: MoneyState, tileIdx: number, prop: OwnedProperty): number {
  const tile = MONEY_BOARD[tileIdx];
  if (!tile.rent) return 0;
  if (tile.kind === 'rail') {
    const railsOwned = Object.entries(state.owned).filter(
      ([k, v]) => MONEY_BOARD[Number(k)].kind === 'rail' && v.ownerId === prop.ownerId
    ).length;
    return tile.rent * railsOwned;
  }
  const groupTiles = MONEY_BOARD.filter((t) => t.group === tile.group);
  const ownsFullSet = groupTiles.every((t) => state.owned[t.index]?.ownerId === prop.ownerId);
  const base = ownsFullSet ? tile.rent * 2 : tile.rent;
  return Math.round(base * (1 + prop.level * 0.6));
}

function finishByNetWorth(state: MoneyState, players: Player[], reason: string): MoneyState {
  const worths = calcNetWorths(state);
  const alive = state.playerOrder.filter((id) => !state.players[id]?.bankrupt);
  const pool = alive.length > 0 ? alive : state.playerOrder;
  const maxW = Math.max(...pool.map((id) => worths[id] ?? 0));
  const winners = pool.filter((id) => (worths[id] ?? 0) === maxW);
  return {
    ...state,
    phase: 'FINISHED',
    pendingTile: null,
    winners,
    lastEventText: `${reason} ${winners.map((w) => playerName(players, w)).join(' & ')} win ($${maxW})!`
  };
}

function bankruptIfNegative(state: MoneyState, p: MoneyPlayerState, notes: string[], name: string) {
  if (p.cash < 0 && !p.bankrupt) {
    p.bankrupt = true;
    p.cash = 0;
    for (const [k, v] of Object.entries(state.owned)) {
      if (v.ownerId === p.playerId) delete state.owned[Number(k)];
    }
    notes.push(`${name} went BANKRUPT!`);
  }
}

function advanceTurn(state: MoneyState, players: Player[]): MoneyState {
  const alive = state.playerOrder.filter((id) => !state.players[id]?.bankrupt);
  if (alive.length <= 1) {
    return finishByNetWorth(state, players, 'Last tycoon standing!');
  }

  let idx = state.currentPlayerIndex;
  for (let tries = 0; tries < state.playerOrder.length; tries++) {
    idx = (idx + 1) % state.playerOrder.length;
    if (idx === 0) state.round += 1;
    if (state.round > state.settings.maxRounds) {
      return finishByNetWorth(state, players, `Final Round ${state.settings.maxRounds} ended!`);
    }
    const cand = state.players[state.playerOrder[idx]];
    if (!cand || cand.bankrupt) continue;
    if (cand.skipTurn) {
      cand.skipTurn = false;
      continue;
    }
    state.currentPlayerIndex = idx;
    state.phase = 'ROLL';
    state.pendingTile = null;
    return state;
  }

  return finishByNetWorth(state, players, 'Match complete!');
}

export const moneyGameEngine: GameEngineModule<
  MoneyState,
  MoneyPublicView,
  MoneyPrivateView,
  MoneyAction,
  MoneySettings
> = {
  id: 'money-game',
  name: 'Money Game',
  tagline: 'Buy properties, collect rent, bankrupt rivals',
  description:
    'Fast 24-tile board business tycoon: pass GO for cash, snag color monopolies, upgrade properties, collect Free Lot pots, and finish richest.',
  category: 'board',
  accentColor: '#22c55e',
  minPlayers: 2,
  maxPlayers: 6,
  defaultSettings: {
    maxRounds: 16
  },
  settingsSchema: [
    {
      key: 'maxRounds',
      label: 'Round Limit',
      type: 'select',
      options: [
        { label: 'Quick (12 rounds)', value: 12 },
        { label: 'Classic (16 rounds)', value: 16 },
        { label: 'Long (24 rounds)', value: 24 }
      ]
    }
  ],

  createInitialState(players, settings) {
    const order = players.map((p) => p.id);
    const map: Record<string, MoneyPlayerState> = {};
    for (const id of order) {
      map[id] = { playerId: id, pos: 0, cash: 1200, bankrupt: false, skipTurn: false };
    }
    return {
      state: {
        settings: { maxRounds: Number(settings?.maxRounds) || 16 },
        phase: 'ROLL',
        playerOrder: order,
        currentPlayerIndex: 0,
        round: 1,
        pot: 100,
        players: map,
        owned: {},
        pendingTile: null,
        lastRoll: null,
        lastEventText: `${playerName(players, order[0])} opens the market with $1,200!`,
        winners: null
      },
      sfx: ['start', 'cash'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players, rng) {
    if (state.phase === 'FINISHED') throw new Error('Game already finished.');
    const curId = state.playerOrder[state.currentPlayerIndex];
    if (action.playerId !== curId) throw new Error('Not your turn.');

    const next: MoneyState = {
      ...state,
      players: Object.fromEntries(
        Object.entries(state.players).map(([k, v]) => [k, { ...v }])
      ),
      owned: Object.fromEntries(
        Object.entries(state.owned).map(([k, v]) => [Number(k), { ...v }])
      )
    };
    const me = next.players[curId];
    const name = playerName(players, curId);

    if (next.phase === 'ROLL') {
      if (action.payload.type !== 'ROLL_DICE') throw new Error('Roll the dice first.');
      const d1 = Math.floor(rng() * 6) + 1;
      const d2 = Math.floor(rng() * 6) + 1;
      next.lastRoll = [d1, d2];
      const total = d1 + d2;
      const notes: string[] = [`${name} rolled ${d1}+${d2}=${total}`];
      const sfx: SfxCue[] = ['dice', 'hop'];

      const raw = me.pos + total;
      if (raw >= MONEY_BOARD.length) {
        me.cash += 200;
        notes.push('passed START (+$200)');
        sfx.push('cash');
      }
      me.pos = raw % MONEY_BOARD.length;
      const tile = MONEY_BOARD[me.pos];

      if (tile.kind === 'property' || tile.kind === 'rail') {
        const prop = next.owned[tile.index];
        if (!prop) {
          next.pendingTile = tile.index;
          next.phase = 'BUY_OR_PASS';
          next.lastEventText = `${notes.join(' • ')} — ${tile.name} is for sale ($${tile.price})!`;
          return { state: next, sfx };
        }
        if (prop.ownerId === curId) {
          if (tile.kind === 'property' && prop.level < 3 && me.cash >= 100) {
            next.pendingTile = tile.index;
            next.phase = 'UPGRADE_OR_END';
            next.lastEventText = `${notes.join(' • ')} — upgrade ${tile.name} for $100?`;
            return { state: next, sfx };
          }
          notes.push(`visited own ${tile.name}`);
        } else {
          const rent = calcRent(next, tile.index, prop);
          const owner = next.players[prop.ownerId];
          me.cash -= rent;
          if (owner && !owner.bankrupt) owner.cash += rent;
          notes.push(`paid $${rent} rent to ${playerName(players, prop.ownerId)} at ${tile.name}`);
          sfx.push('cash');
          bankruptIfNegative(next, me, notes, name);
        }
      } else if (tile.kind === 'tax') {
        const fee = tile.tax ?? 100;
        me.cash -= fee;
        next.pot += fee;
        notes.push(`paid $${fee} ${tile.name} into Free Lot`);
        bankruptIfNegative(next, me, notes, name);
      } else if (tile.kind === 'parking') {
        const payout = next.pot;
        me.cash += payout;
        next.pot = 100;
        notes.push(`jackpot at Free Lot (+$${payout})!`);
        sfx.push('cash');
      } else if (tile.kind === 'audit') {
        me.skipTurn = true;
        me.cash -= 50;
        next.pot += 50;
        notes.push('audited! -$50 & skips next turn');
        bankruptIfNegative(next, me, notes, name);
      } else if (tile.kind === 'chance') {
        const rollCard = Math.floor(rng() * 4);
        if (rollCard === 0) {
          me.cash += 150;
          notes.push('Chance: Dividend bonus (+$150)!');
          sfx.push('cash');
        } else if (rollCard === 1) {
          me.cash -= 80;
          next.pot += 80;
          notes.push('Chance: Repair fee (-$80 to pot)');
          bankruptIfNegative(next, me, notes, name);
        } else if (rollCard === 2) {
          me.cash += 100;
          notes.push('Chance: Startup grant (+$100)!');
          sfx.push('cash');
        } else {
          me.pos = 0;
          me.cash += 200;
          notes.push('Chance: Fly to START (+$200)!');
          sfx.push('ladder');
        }
      }

      const after = advanceTurn(next, players);
      if (after.phase !== 'FINISHED') {
        after.lastEventText = `${notes.join(' • ')}. ${playerName(players, after.playerOrder[after.currentPlayerIndex])}'s turn.`;
      }
      return { state: after, sfx: after.phase === 'FINISHED' ? ['win'] : [...sfx, 'turn'] };
    }

    if (next.phase === 'BUY_OR_PASS') {
      const tile = next.pendingTile !== null ? MONEY_BOARD[next.pendingTile] : null;
      if (action.payload.type === 'BUY_PROPERTY' && tile && tile.price) {
        if (me.cash < tile.price) throw new Error('Not enough cash.');
        me.cash -= tile.price;
        next.owned[tile.index] = { ownerId: curId, level: 0 };
        const after = advanceTurn(next, players);
        if (after.phase !== 'FINISHED') {
          after.lastEventText = `${name} bought ${tile.name} for $${tile.price}!`;
        }
        return { state: after, sfx: after.phase === 'FINISHED' ? ['win'] : ['cash', 'turn'] };
      }
      if (action.payload.type === 'SKIP_BUY') {
        const after = advanceTurn(next, players);
        if (after.phase !== 'FINISHED') {
          after.lastEventText = `${name} passed on ${tile?.name ?? 'property'}.`;
        }
        return { state: after, sfx: after.phase === 'FINISHED' ? ['win'] : ['turn'] };
      }
      throw new Error('Choose Buy or Pass.');
    }

    if (next.phase === 'UPGRADE_OR_END') {
      const tile = next.pendingTile !== null ? MONEY_BOARD[next.pendingTile] : null;
      if (action.payload.type === 'UPGRADE_PROPERTY' && tile) {
        const prop = next.owned[tile.index];
        if (!prop || prop.ownerId !== curId || prop.level >= 3) throw new Error('Cannot upgrade.');
        if (me.cash < 100) throw new Error('Need $100 to upgrade.');
        me.cash -= 100;
        prop.level += 1;
        const after = advanceTurn(next, players);
        if (after.phase !== 'FINISHED') {
          after.lastEventText = `${name} upgraded ${tile.name} to Lv.${prop.level}!`;
        }
        return { state: after, sfx: after.phase === 'FINISHED' ? ['win'] : ['cash', 'turn'] };
      }
      if (action.payload.type === 'END_TURN') {
        const after = advanceTurn(next, players);
        if (after.phase !== 'FINISHED') {
          after.lastEventText = `${name} ended turn.`;
        }
        return { state: after, sfx: after.phase === 'FINISHED' ? ['win'] : ['turn'] };
      }
      throw new Error('Choose Upgrade or End Turn.');
    }

    return { state: next };
  },

  onForceSkip(state, players) {
    if (state.phase === 'FINISHED') return { state };
    const next: MoneyState = {
      ...state,
      players: Object.fromEntries(
        Object.entries(state.players).map(([k, v]) => [k, { ...v }])
      ),
      owned: { ...state.owned }
    };
    const after = advanceTurn(next, players);
    return { state: after, sfx: ['turn'] };
  },

  onPlayerRemoved(state, removedId, players) {
    if (state.phase === 'FINISHED') return { state };
    const next: MoneyState = {
      ...state,
      players: Object.fromEntries(
        Object.entries(state.players).map(([k, v]) => [k, { ...v }])
      ),
      owned: Object.fromEntries(
        Object.entries(state.owned).map(([k, v]) => [Number(k), { ...v }])
      )
    };
    if (next.players[removedId]) {
      bankruptIfNegative(next, { ...next.players[removedId], cash: -1 }, [], '');
      next.players[removedId].bankrupt = true;
      for (const [k, v] of Object.entries(next.owned)) {
        if (v.ownerId === removedId) delete next.owned[Number(k)];
      }
    }
    const after = advanceTurn(next, players);
    return { state: after, sfx: ['leave'] };
  },

  getPublicView(state): MoneyPublicView {
    return {
      phase: state.phase,
      playerOrder: [...state.playerOrder],
      currentPlayerId: state.playerOrder[state.currentPlayerIndex] ?? '',
      round: state.round,
      maxRounds: state.settings.maxRounds,
      pot: state.pot,
      players: state.players,
      netWorths: calcNetWorths(state),
      owned: state.owned,
      pendingTile: state.pendingTile,
      lastRoll: state.lastRoll,
      lastEventText: state.lastEventText,
      winners: state.winners
    };
  },

  getPrivateView(state, playerId): MoneyPrivateView {
    const me = state.players[playerId] ?? null;
    const isMyTurn =
      state.phase !== 'FINISHED' && state.playerOrder[state.currentPlayerIndex] === playerId;
    const tile = state.pendingTile !== null ? MONEY_BOARD[state.pendingTile] : null;
    const prop = tile ? state.owned[tile.index] : null;
    return {
      isMyTurn,
      me,
      canRoll: isMyTurn && state.phase === 'ROLL',
      canBuyTile:
        isMyTurn && state.phase === 'BUY_OR_PASS' && tile && me && me.cash >= (tile.price ?? 0)
          ? tile
          : null,
      canUpgradeTile:
        isMyTurn && state.phase === 'UPGRADE_OR_END' && tile && prop && prop.level < 3 && me && me.cash >= 100
          ? { tile, cost: 100, level: prop.level }
          : null,
      canEndTurn: isMyTurn && (state.phase === 'BUY_OR_PASS' || state.phase === 'UPGRADE_OR_END')
    };
  },

  getWinners(state) {
    return state.winners;
  }
};
