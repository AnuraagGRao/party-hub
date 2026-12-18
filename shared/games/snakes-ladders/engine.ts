import type { EngineOutput, GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  LADDERS,
  SNAKES,
  type MoveOutcomeKind,
  type SnakesLaddersAction,
  type SnakesLaddersEvent,
  type SnakesLaddersPlayerState,
  type SnakesLaddersPrivateView,
  type SnakesLaddersPublicView,
  type SnakesLaddersSettings,
  type SnakesLaddersState
} from './types.ts';

const MAX_EVENT_LOG = 8;

function playerDisplayName(players: Player[], playerId: string): string {
  return players.find((p) => p.id === playerId)?.name ?? 'Player';
}

function appendEvent(
  log: SnakesLaddersEvent[],
  event: SnakesLaddersEvent
): SnakesLaddersEvent[] {
  const next = [event, ...log];
  return next.slice(0, MAX_EVENT_LOG);
}

export const snakesLaddersEngine: GameEngineModule<
  SnakesLaddersState,
  SnakesLaddersPublicView,
  SnakesLaddersPrivateView,
  SnakesLaddersAction,
  SnakesLaddersSettings
> = {
  id: 'snakes-ladders',
  name: 'Snakes & Ladders',
  tagline: 'Climb the neon ladders, dodge the venomous snakes',
  description:
    'Race from 1 to 100 across a classic 10x10 zig-zag board. Hit glowing ladders to vault ahead, avoid crimson snakes, and nail the finish!',
  category: 'board',
  accentColor: '#10b981',
  minPlayers: 2,
  maxPlayers: 8,
  defaultSettings: {
    exactFinish: true,
    sixBonusRoll: true
  },
  settingsSchema: [
    {
      key: 'exactFinish',
      label: 'Exact Finish (Bounce back on overshoot)',
      type: 'boolean'
    },
    {
      key: 'sixBonusRoll',
      label: 'Rolling 6 Grants Bonus Roll',
      type: 'boolean'
    }
  ],

  createInitialState(players, settings) {
    const resolvedSettings: SnakesLaddersSettings = {
      exactFinish: settings?.exactFinish ?? true,
      sixBonusRoll: settings?.sixBonusRoll ?? true
    };

    const boardPlayers: SnakesLaddersPlayerState[] = players.map((p) => ({
      playerId: p.id,
      position: 0
    }));

    const firstName = players[0]?.name ?? 'Player 1';
    const initText = `${firstName} goes first! Roll to enter the board.`;

    return {
      state: {
        settings: resolvedSettings,
        players: boardPlayers,
        turnIndex: 0,
        phase: 'ROLL',
        lastRoll: null,
        bonusRollPending: false,
        lastMove: null,
        lastEventText: initText,
        eventLog: [],
        winnerId: null,
        turnCount: 0
      },
      sfx: ['turn'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players, rng) {
    if (state.phase === 'FINISHED') {
      throw new Error('Game is already finished.');
    }

    const active = state.players[state.turnIndex];
    if (!active || action.playerId !== active.playerId) {
      throw new Error('Not your turn!');
    }

    if (action.payload?.type !== 'ROLL_DICE') {
      throw new Error('Unknown Snakes & Ladders action.');
    }

    const roll = Math.floor(rng() * 6) + 1;
    const name = playerDisplayName(players, active.playerId);
    const from = active.position;
    const rawTarget = from + roll;

    let bounced = false;
    let landed = rawTarget;
    if (rawTarget > 100) {
      if (state.settings.exactFinish) {
        bounced = true;
        landed = 200 - rawTarget;
      } else {
        landed = 100;
      }
    }

    const sfx: SfxCue[] = ['dice', 'hop'];
    let finalPos = landed;
    let kind: MoveOutcomeKind = bounced ? 'bounce' : 'normal';
    let moveSummary = '';

    if (LADDERS[landed] !== undefined) {
      finalPos = LADDERS[landed];
      kind = 'ladder';
      sfx.push('ladder');
      moveSummary = bounced
        ? `${name} rolled ${roll}, bounced to ${landed}, and climbed a ladder to ${finalPos}!`
        : `${name} rolled ${roll} to ${landed} and climbed a ladder to ${finalPos}!`;
    } else if (SNAKES[landed] !== undefined) {
      finalPos = SNAKES[landed];
      kind = 'snake';
      sfx.push('chute');
      moveSummary = bounced
        ? `${name} rolled ${roll}, bounced to ${landed}, and slid down a snake to ${finalPos}!`
        : `${name} rolled ${roll} to ${landed} and slid down a snake to ${finalPos}!`;
    } else if (finalPos === 100) {
      kind = 'win';
      moveSummary = `${name} rolled ${roll} and reached Square 100!`;
    } else if (bounced) {
      moveSummary = `${name} rolled ${roll}, overshot 100, and bounced back to ${finalPos}.`;
    } else {
      moveSummary = `${name} rolled ${roll} and moved to Square ${finalPos}.`;
    }

    const nextPlayers = state.players.map((p, idx) =>
      idx === state.turnIndex ? { ...p, position: finalPos } : p
    );

    const nextTurnCount = state.turnCount + 1;
    const lastMove = {
      playerId: active.playerId,
      roll,
      from,
      rawLanded: landed,
      to: finalPos,
      kind
    };

    if (finalPos === 100) {
      const winText = `${name} wins Snakes & Ladders!`;
      return {
        state: {
          ...state,
          players: nextPlayers,
          phase: 'FINISHED',
          lastRoll: roll,
          bonusRollPending: false,
          lastMove,
          lastEventText: winText,
          eventLog: appendEvent(state.eventLog, {
            id: nextTurnCount,
            playerId: active.playerId,
            text: moveSummary,
            kind: 'win'
          }),
          winnerId: active.playerId,
          turnCount: nextTurnCount
        },
        sfx: [...sfx, 'win'],
        scheduleAlarmMs: null
      };
    }

    const bonusRoll = roll === 6 && state.settings.sixBonusRoll;
    if (bonusRoll) {
      sfx.push('turn');
      const bonusText = `${moveSummary} Rolled a 6 — bonus roll!`;
      return {
        state: {
          ...state,
          players: nextPlayers,
          phase: 'ROLL',
          lastRoll: roll,
          bonusRollPending: true,
          lastMove,
          lastEventText: bonusText,
          eventLog: appendEvent(state.eventLog, {
            id: nextTurnCount,
            playerId: active.playerId,
            text: bonusText,
            kind
          }),
          turnCount: nextTurnCount
        },
        sfx,
        scheduleAlarmMs: null
      };
    }

    const nextIdx = (state.turnIndex + 1) % nextPlayers.length;
    const nextName = playerDisplayName(players, nextPlayers[nextIdx].playerId);
    sfx.push('turn');

    return {
      state: {
        ...state,
        players: nextPlayers,
        turnIndex: nextIdx,
        phase: 'ROLL',
        lastRoll: roll,
        bonusRollPending: false,
        lastMove,
        lastEventText: `${moveSummary} Up next: ${nextName}`,
        eventLog: appendEvent(state.eventLog, {
          id: nextTurnCount,
          playerId: active.playerId,
          text: moveSummary,
          kind
        }),
        turnCount: nextTurnCount
      },
      sfx,
      scheduleAlarmMs: null
    };
  },

  onForceSkip(state, players) {
    if (state.phase === 'FINISHED') return { state };
    const skippedId = state.players[state.turnIndex]?.playerId ?? '';
    const skippedName = playerDisplayName(players, skippedId);
    const nextIdx = (state.turnIndex + 1) % state.players.length;
    const nextName = playerDisplayName(players, state.players[nextIdx].playerId);
    const nextTurnCount = state.turnCount + 1;
    const text = `${skippedName}'s turn skipped. Up next: ${nextName}`;

    return {
      state: {
        ...state,
        turnIndex: nextIdx,
        phase: 'ROLL',
        lastRoll: null,
        bonusRollPending: false,
        lastEventText: text,
        eventLog: appendEvent(state.eventLog, {
          id: nextTurnCount,
          playerId: skippedId,
          text: `${skippedName}'s turn was skipped.`,
          kind: 'normal'
        }),
        turnCount: nextTurnCount
      },
      sfx: ['turn'],
      scheduleAlarmMs: null
    };
  },

  onPlayerRemoved(state, removedPlayerId, players) {
    const remaining = state.players.filter((p) => p.playerId !== removedPlayerId);
    const removedName = playerDisplayName(players, removedPlayerId);

    if (remaining.length <= 1) {
      const sole = remaining[0]?.playerId ?? null;
      const winText = sole
        ? `${playerDisplayName(players, sole)} wins by default!`
        : 'Match ended.';
      return {
        state: {
          ...state,
          players: remaining,
          turnIndex: 0,
          phase: 'FINISHED',
          bonusRollPending: false,
          winnerId: sole,
          lastEventText: winText
        },
        sfx: sole ? ['win'] : [],
        scheduleAlarmMs: null
      };
    }

    const currentActiveId = state.players[state.turnIndex]?.playerId;
    const wasCurrent = currentActiveId === removedPlayerId;
    const adjustedTurnIdx = wasCurrent
      ? state.turnIndex % remaining.length
      : Math.max(
          0,
          remaining.findIndex((p) => p.playerId === currentActiveId)
        );
    const nextActiveName = playerDisplayName(
      players,
      remaining[adjustedTurnIdx].playerId
    );
    const nextTurnCount = state.turnCount + 1;
    const text = `${removedName} left the game. ${nextActiveName}'s turn.`;

    return {
      state: {
        ...state,
        players: remaining,
        turnIndex: adjustedTurnIdx,
        phase: 'ROLL',
        lastRoll: wasCurrent ? null : state.lastRoll,
        bonusRollPending: wasCurrent ? false : state.bonusRollPending,
        lastEventText: text,
        eventLog: appendEvent(state.eventLog, {
          id: nextTurnCount,
          playerId: removedPlayerId,
          text: `${removedName} left the board.`,
          kind: 'normal'
        }),
        turnCount: nextTurnCount
      },
      sfx: wasCurrent ? ['turn'] : [],
      scheduleAlarmMs: null
    };
  },

  getPublicView(state) {
    return {
      settings: state.settings,
      phase: state.phase,
      players: state.players,
      currentPlayerId: state.players[state.turnIndex]?.playerId ?? '',
      lastRoll: state.lastRoll,
      bonusRollPending: state.bonusRollPending,
      lastMove: state.lastMove,
      lastEventText: state.lastEventText,
      eventLog: state.eventLog,
      winnerId: state.winnerId,
      turnCount: state.turnCount
    };
  },

  getPrivateView(state, playerId) {
    const activeId = state.players[state.turnIndex]?.playerId;
    const me = state.players.find((p) => p.playerId === playerId);
    const isMyTurn = activeId === playerId && state.phase !== 'FINISHED';
    return {
      isMyTurn,
      canRoll: isMyTurn && state.phase === 'ROLL',
      myPosition: me?.position ?? 0,
      lastRoll: state.lastRoll,
      bonusRollPending: isMyTurn ? state.bonusRollPending : false
    };
  },

  getWinners(state) {
    return state.winnerId ? [state.winnerId] : null;
  }
};
