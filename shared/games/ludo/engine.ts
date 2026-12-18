import type { EngineOutput, GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  getAbsoluteTrackIndex,
  SAFE_TRACK_INDICES,
  type LudoAction,
  type LudoPlayerState,
  type LudoPrivateView,
  type LudoPublicView,
  type LudoSettings,
  type LudoState
} from './types.ts';

function pickCorners(count: number): number[] {
  if (count === 2) return [0, 2]; // Opposite diagonals for 2 players
  if (count === 3) return [0, 1, 2];
  return [0, 1, 2, 3];
}

function getMovableTokens(player: LudoPlayerState, roll: number): number[] {
  const movable: number[] = [];
  for (const token of player.tokens) {
    if (token.progress === -1) {
      if (roll === 6) movable.push(token.id);
    } else if (token.progress < 56 && token.progress + roll <= 56) {
      movable.push(token.id);
    }
  }
  return movable;
}

function playerDisplayName(players: Player[], playerId: string): string {
  return players.find((p) => p.id === playerId)?.name ?? 'Player';
}

function nextTurnIndex(state: LudoState): number {
  return (state.turnIndex + 1) % state.players.length;
}

function executeTokenMove(
  state: LudoState,
  tokenId: number,
  players: Player[]
): EngineOutput<LudoState> {
  const activeSeat = state.players[state.turnIndex];
  const roll = state.lastRoll ?? 0;
  const nextPlayers = state.players.map((p) => ({
    ...p,
    tokens: p.tokens.map((t) => ({ ...t }))
  }));
  const mover = nextPlayers[state.turnIndex];
  const token = mover.tokens.find((t) => t.id === tokenId);
  if (!token) throw new Error('Token not found');

  const sfx: SfxCue[] = ['hop'];
  const name = playerDisplayName(players, mover.playerId);
  let bonusRoll = roll === 6;
  let eventText = '';

  if (token.progress === -1) {
    token.progress = 0;
    eventText = `${name} deployed a token onto the board!`;
  } else {
    token.progress += roll;
    eventText = `${name} moved ${roll} step${roll > 1 ? 's' : ''}.`;
  }

  // Check capture on outer track (0..50)
  const landedTrack = getAbsoluteTrackIndex(mover.corner, token.progress);
  if (landedTrack !== null && !SAFE_TRACK_INDICES.has(landedTrack)) {
    let capturedCount = 0;
    for (let i = 0; i < nextPlayers.length; i++) {
      if (i === state.turnIndex) continue;
      const opp = nextPlayers[i];
      for (const oppToken of opp.tokens) {
        const oppTrack = getAbsoluteTrackIndex(opp.corner, oppToken.progress);
        if (oppTrack === landedTrack) {
          oppToken.progress = -1;
          capturedCount++;
        }
      }
    }
    if (capturedCount > 0) {
      bonusRoll = true;
      sfx.push('capture');
      eventText = `${name} captured ${capturedCount > 1 ? `${capturedCount} tokens` : 'a token'}! Bonus roll!`;
    }
  }

  if (token.progress === 56) {
    bonusRoll = true;
    sfx.push('defuse');
    eventText = `${name} got a token home! Bonus roll!`;
  }

  const allHome = mover.tokens.every((t) => t.progress === 56);
  if (allHome) {
    return {
      state: {
        ...state,
        players: nextPlayers,
        phase: 'FINISHED',
        movableTokenIds: [],
        bonusRollPending: false,
        winnerId: mover.playerId,
        lastEventText: `${name} wins Ludo!`,
        turnCount: state.turnCount + 1
      },
      sfx: [...sfx, 'win'],
      scheduleAlarmMs: null
    };
  }

  if (bonusRoll) {
    sfx.push('turn');
    return {
      state: {
        ...state,
        players: nextPlayers,
        phase: 'ROLL',
        movableTokenIds: [],
        bonusRollPending: true,
        lastEventText: eventText,
        turnCount: state.turnCount + 1
      },
      sfx,
      scheduleAlarmMs: null
    };
  }

  const nextIdx = nextTurnIndex(state);
  const nextName = playerDisplayName(players, nextPlayers[nextIdx].playerId);
  sfx.push('turn');
  return {
    state: {
      ...state,
      players: nextPlayers,
      turnIndex: nextIdx,
      phase: 'ROLL',
      lastRoll: null,
      consecutiveSixes: 0,
      movableTokenIds: [],
      bonusRollPending: false,
      lastEventText: `${eventText} Up next: ${nextName}`,
      turnCount: state.turnCount + 1
    },
    sfx,
    scheduleAlarmMs: null
  };
}

export const ludoEngine: GameEngineModule<
  LudoState,
  LudoPublicView,
  LudoPrivateView,
  LudoAction,
  LudoSettings
> = {
  id: 'ludo',
  name: 'Ludo Royale',
  tagline: 'Move your tokens around the board',
  description:
    'Roll to move tokens onto the board, capture other tokens for extra rolls, and move all four of your tokens to the center to win.',
  category: 'board',
  accentColor: '#22d3ee',
  minPlayers: 2,
  maxPlayers: 4,
  defaultSettings: {
    quickStart: false,
    tripleSixForfeit: true
  },
  settingsSchema: [
    { key: 'quickStart', label: 'Quick Start (1 token on board)', type: 'boolean' },
    { key: 'tripleSixForfeit', label: 'Three 6s forfeit turn', type: 'boolean' }
  ],

  createInitialState(players, settings) {
    const corners = pickCorners(players.length);
    const ludoPlayers: LudoPlayerState[] = players.map((p, idx) => ({
      playerId: p.id,
      corner: corners[idx],
      tokens: [0, 1, 2, 3].map((id) => ({
        id,
        progress: settings.quickStart && id === 0 ? 0 : -1
      }))
    }));

    const firstName = players[0]?.name ?? 'Player 1';
    return {
      state: {
        settings,
        players: ludoPlayers,
        turnIndex: 0,
        phase: 'ROLL',
        lastRoll: null,
        consecutiveSixes: 0,
        movableTokenIds: [],
        bonusRollPending: false,
        lastEventText: `${firstName} goes first! Roll the dice.`,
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
    if (action.playerId !== active.playerId) {
      throw new Error('Not your turn!');
    }

    if (action.payload.type === 'ROLL_DICE') {
      if (state.phase !== 'ROLL') {
        throw new Error('Select a token to move first.');
      }
      const roll = Math.floor(rng() * 6) + 1;
      const sixes = roll === 6 ? state.consecutiveSixes + 1 : 0;
      const name = playerDisplayName(players, active.playerId);

      if (state.settings.tripleSixForfeit && sixes >= 3) {
        return {
          state: {
            ...state,
            phase: 'AUTO_ADVANCE',
            lastRoll: roll,
            consecutiveSixes: sixes,
            movableTokenIds: [],
            lastEventText: `${name} rolled three 6s in a row — turn forfeited!`
          },
          sfx: ['dice', 'nope'],
          scheduleAlarmMs: 1100
        };
      }

      const movable = getMovableTokens(active, roll);
      if (movable.length === 0) {
        return {
          state: {
            ...state,
            phase: 'AUTO_ADVANCE',
            lastRoll: roll,
            consecutiveSixes: sixes,
            movableTokenIds: [],
            lastEventText: `${name} rolled a ${roll} — no legal moves.`
          },
          sfx: ['dice'],
          scheduleAlarmMs: 950
        };
      }

      // If all movable tokens are in the yard (all progress === -1), auto-pick the first yard token to keep pace brisk
      const allInYard = movable.every(
        (id) => active.tokens.find((t) => t.id === id)?.progress === -1
      );
      if (movable.length === 1 || allInYard) {
        const intermediate: LudoState = {
          ...state,
          lastRoll: roll,
          consecutiveSixes: sixes,
          movableTokenIds: movable
        };
        const out = executeTokenMove(intermediate, movable[0], players);
        return {
          ...out,
          sfx: ['dice', ...(out.sfx ?? [])]
        };
      }

      return {
        state: {
          ...state,
          phase: 'MOVE',
          lastRoll: roll,
          consecutiveSixes: sixes,
          movableTokenIds: movable,
          lastEventText: `${name} rolled ${roll}! Pick a token.`
        },
        sfx: ['dice'],
        scheduleAlarmMs: null
      };
    }

    if (action.payload.type === 'MOVE_TOKEN') {
      if (state.phase !== 'MOVE') {
        throw new Error('Roll the dice first.');
      }
      if (!state.movableTokenIds.includes(action.payload.tokenId)) {
        throw new Error('That token cannot move right now.');
      }
      return executeTokenMove(state, action.payload.tokenId, players);
    }

    throw new Error('Unknown Ludo action.');
  },

  onTimer(state, players) {
    if (state.phase !== 'AUTO_ADVANCE') return { state };
    const nextIdx = nextTurnIndex(state);
    const nextName = playerDisplayName(players, state.players[nextIdx].playerId);
    return {
      state: {
        ...state,
        turnIndex: nextIdx,
        phase: 'ROLL',
        lastRoll: null,
        consecutiveSixes: 0,
        movableTokenIds: [],
        bonusRollPending: false,
        lastEventText: `Up next: ${nextName}`,
        turnCount: state.turnCount + 1
      },
      sfx: ['turn'],
      scheduleAlarmMs: null
    };
  },

  onForceSkip(state, players) {
    if (state.phase === 'FINISHED') return { state };
    const skipped = playerDisplayName(players, state.players[state.turnIndex].playerId);
    const nextIdx = nextTurnIndex(state);
    const nextName = playerDisplayName(players, state.players[nextIdx].playerId);
    return {
      state: {
        ...state,
        turnIndex: nextIdx,
        phase: 'ROLL',
        lastRoll: null,
        consecutiveSixes: 0,
        movableTokenIds: [],
        bonusRollPending: false,
        lastEventText: `${skipped}'s turn skipped. Up next: ${nextName}`,
        turnCount: state.turnCount + 1
      },
      sfx: ['turn'],
      scheduleAlarmMs: null
    };
  },

  onPlayerRemoved(state, removedPlayerId, players) {
    const remaining = state.players.filter((p) => p.playerId !== removedPlayerId);
    if (remaining.length <= 1) {
      const sole = remaining[0]?.playerId ?? null;
      return {
        state: {
          ...state,
          players: remaining,
          phase: 'FINISHED',
          winnerId: sole,
          lastEventText: sole
            ? `${playerDisplayName(players, sole)} wins by default!`
            : 'Match ended.'
        },
        sfx: sole ? ['win'] : [],
        scheduleAlarmMs: null
      };
    }

    const wasCurrent = state.players[state.turnIndex]?.playerId === removedPlayerId;
    const adjustedTurnIdx = wasCurrent
      ? state.turnIndex % remaining.length
      : Math.max(
          0,
          remaining.findIndex(
            (p) => p.playerId === state.players[state.turnIndex]?.playerId
          )
        );

    return {
      state: {
        ...state,
        players: remaining,
        turnIndex: adjustedTurnIdx,
        phase: wasCurrent ? 'ROLL' : state.phase,
        lastRoll: wasCurrent ? null : state.lastRoll,
        movableTokenIds: wasCurrent ? [] : state.movableTokenIds,
        lastEventText: `Player left. ${playerDisplayName(players, remaining[adjustedTurnIdx].playerId)}'s turn.`
      },
      scheduleAlarmMs: null
    };
  },

  getPublicView(state) {
    return {
      phase: state.phase,
      players: state.players,
      currentPlayerId: state.players[state.turnIndex]?.playerId ?? '',
      lastRoll: state.lastRoll,
      consecutiveSixes: state.consecutiveSixes,
      movableTokenIds: state.movableTokenIds,
      lastEventText: state.lastEventText,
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
      movableTokenIds: isMyTurn && state.phase === 'MOVE' ? state.movableTokenIds : [],
      myCorner: me?.corner ?? 0,
      lastRoll: state.lastRoll
    };
  },

  getWinners(state) {
    return state.winnerId ? [state.winnerId] : null;
  }
};
