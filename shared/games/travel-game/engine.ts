import type { GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  TRAVEL_BOARD,
  type TravelAction,
  type TravelPlayerState,
  type TravelPrivateView,
  type TravelPublicView,
  type TravelSettings,
  type TravelState
} from './types.ts';

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Traveler';
}

function advanceTurn(state: TravelState): string {
  const nextIdx = (state.currentPlayerIndex + 1) % state.playerOrder.length;
  state.currentPlayerIndex = nextIdx;
  const nextId = state.playerOrder[nextIdx];
  const nextP = state.players[nextId];
  state.phase = nextP && nextP.detourTurns > 0 ? 'DETOUR' : 'ROLL';
  return nextId;
}

export const travelGameEngine: GameEngineModule<
  TravelState,
  TravelPublicView,
  TravelPrivateView,
  TravelAction,
  TravelSettings
> = {
  id: 'travel-game',
  name: 'Travel Game',
  tagline: 'Race across landmarks with flights & detours',
  description:
    'Roll across a 40-tile world map packed with flight shortcuts, passport landmarks, boost tickets, and customs detours.',
  category: 'board',
  accentColor: '#0ea5e9',
  minPlayers: 2,
  maxPlayers: 6,
  defaultSettings: {
    exactFinish: false
  },
  settingsSchema: [
    {
      key: 'exactFinish',
      label: 'Require Exact Roll to Finish',
      type: 'boolean'
    }
  ],

  createInitialState(players, settings) {
    const order = players.map((p) => p.id);
    const map: Record<string, TravelPlayerState> = {};
    for (const id of order) {
      map[id] = { playerId: id, pos: 0, stamps: [], tickets: 1, detourTurns: 0 };
    }
    return {
      state: {
        settings: { exactFinish: Boolean(settings?.exactFinish) },
        phase: 'ROLL',
        playerOrder: order,
        currentPlayerIndex: 0,
        players: map,
        lastRoll: null,
        lastEventText: `${playerName(players, order[0])} departs from Home Port!`,
        winners: null
      },
      sfx: ['start', 'turn'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players, rng) {
    if (state.phase === 'FINISHED') throw new Error('Race already finished.');
    const curId = state.playerOrder[state.currentPlayerIndex];
    if (action.playerId !== curId) throw new Error('Not your turn.');

    const next: TravelState = {
      ...state,
      players: Object.fromEntries(
        Object.entries(state.players).map(([k, v]) => [k, { ...v, stamps: [...v.stamps] }])
      )
    };
    const me = next.players[curId];
    const name = playerName(players, curId);

    if (next.phase === 'DETOUR') {
      if (action.payload.type === 'CLEAR_DETOUR') {
        if (me.tickets <= 0) throw new Error('No tickets available.');
        me.tickets -= 1;
        me.detourTurns = 0;
        next.phase = 'ROLL';
        next.lastEventText = `${name} spent a Ticket to skip the detour — roll now!`;
        return { state: next, sfx: ['card_play'] };
      }
      if (action.payload.type === 'SKIP_DETOUR') {
        me.detourTurns = Math.max(0, me.detourTurns - 1);
        const nextId = advanceTurn(next);
        next.lastEventText = `${name} sat out the detour. ${playerName(players, nextId)}'s turn.`;
        return { state: next, sfx: ['turn'] };
      }
      throw new Error('Clear or skip your detour first.');
    }

    if (action.payload.type !== 'ROLL_DICE') throw new Error('Roll the dice on your turn.');

    const die = Math.floor(rng() * 6) + 1;
    let bonus = 0;
    if (action.payload.useTicket && me.tickets > 0) {
      me.tickets -= 1;
      bonus = 2;
    }
    const total = die + bonus;
    next.lastRoll = die;

    const lastIdx = TRAVEL_BOARD.length - 1;
    let targetPos = me.pos + total;
    const sfx: SfxCue[] = ['dice', 'hop'];
    const notes: string[] = [`${name} rolled ${die}${bonus ? ` +2 Ticket` : ''}`];

    if (targetPos > lastIdx) {
      if (next.settings.exactFinish) {
        notes.push('overshot World Summit — stays put!');
        targetPos = me.pos;
      } else {
        targetPos = lastIdx;
      }
    }

    me.pos = targetPos;
    const tile = TRAVEL_BOARD[me.pos];

    if (tile.kind === 'finish') {
      next.phase = 'FINISHED';
      next.winners = [curId];
      next.lastEventText = `${notes.join(' • ')} and reached World Summit first!`;
      return { state: next, sfx: ['win'] };
    }

    if (tile.kind === 'flight' && tile.flightTo !== undefined) {
      me.pos = tile.flightTo;
      sfx.push('ladder');
      notes.push(`caught a flight to ${TRAVEL_BOARD[tile.flightTo].label}!`);
    } else if (tile.kind === 'ticket') {
      me.tickets = Math.min(4, me.tickets + 1);
      sfx.push('cash');
      notes.push(`picked up a +2 Ticket at ${tile.label}!`);
    } else if (tile.kind === 'detour') {
      me.detourTurns = 1;
      sfx.push('chute');
      notes.push(`hit a detour at ${tile.label}!`);
    } else if (tile.kind === 'landmark') {
      if (!me.stamps.includes(tile.label)) {
        me.stamps.push(tile.label);
        sfx.push('reveal');
        notes.push(`stamped ${tile.label}!`);
      } else {
        notes.push(`landed on ${tile.label}`);
      }
    } else {
      notes.push(`landed on ${tile.label}`);
    }

    const landedAfterFlight = TRAVEL_BOARD[me.pos];
    if (landedAfterFlight.kind === 'landmark' && !me.stamps.includes(landedAfterFlight.label)) {
      me.stamps.push(landedAfterFlight.label);
    }

    const nextId = advanceTurn(next);
    next.lastEventText = `${notes.join(' • ')}. ${playerName(players, nextId)}'s turn.`;
    sfx.push('turn');
    return { state: next, sfx };
  },

  onForceSkip(state, players) {
    if (state.phase === 'FINISHED') return { state };
    const next: TravelState = {
      ...state,
      players: Object.fromEntries(
        Object.entries(state.players).map(([k, v]) => [k, { ...v, stamps: [...v.stamps] }])
      )
    };
    const nextId = advanceTurn(next);
    next.lastEventText = `Turn skipped. ${playerName(players, nextId)}'s turn.`;
    return { state: next, sfx: ['turn'] };
  },

  onPlayerRemoved(state, removedId, players) {
    if (state.phase === 'FINISHED') return { state };
    const order = state.playerOrder.filter((id) => id !== removedId);
    if (order.length === 0) return { state };
    const nextPlayers = { ...state.players };
    delete nextPlayers[removedId];
    if (order.length === 1) {
      return {
        state: {
          ...state,
          playerOrder: order,
          currentPlayerIndex: 0,
          players: nextPlayers,
          phase: 'FINISHED',
          winners: [order[0]],
          lastEventText: `${playerName(players, order[0])} wins the race!`
        },
        sfx: ['win']
      };
    }
    const idx = state.currentPlayerIndex % order.length;
    return {
      state: {
        ...state,
        playerOrder: order,
        currentPlayerIndex: idx,
        players: nextPlayers,
        phase: nextPlayers[order[idx]].detourTurns > 0 ? 'DETOUR' : 'ROLL',
        lastEventText: `Traveler departed. ${playerName(players, order[idx])}'s turn.`
      },
      sfx: ['leave']
    };
  },

  getPublicView(state): TravelPublicView {
    return {
      phase: state.phase,
      playerOrder: [...state.playerOrder],
      currentPlayerId: state.playerOrder[state.currentPlayerIndex] ?? '',
      players: state.players,
      lastRoll: state.lastRoll,
      lastEventText: state.lastEventText,
      winners: state.winners
    };
  },

  getPrivateView(state, playerId): TravelPrivateView {
    const me = state.players[playerId] ?? null;
    const isMyTurn =
      state.phase !== 'FINISHED' && state.playerOrder[state.currentPlayerIndex] === playerId;
    return {
      isMyTurn,
      me,
      canRoll: isMyTurn && state.phase === 'ROLL',
      canUseTicket: isMyTurn && state.phase === 'ROLL' && Boolean(me && me.tickets > 0),
      canClearDetour: isMyTurn && state.phase === 'DETOUR' && Boolean(me && me.tickets > 0),
      mustSkipDetour: isMyTurn && state.phase === 'DETOUR'
    };
  },

  getWinners(state) {
    return state.winners;
  }
};
