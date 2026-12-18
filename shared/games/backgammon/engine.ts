import type { GameEngineModule } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import type {
  BgAction,
  BgColor,
  BgMoveOption,
  BgPrivateView,
  BgPublicView,
  BgSettings,
  BgState
} from './types.ts';

function initialPoints(): number[] {
  const pts = Array.from({ length: 24 }, () => 0);
  // White (positive, moving 23 -> 0)
  pts[23] = 2;
  pts[12] = 5;
  pts[7] = 3;
  pts[5] = 5;
  // Black (negative, moving 0 -> 23)
  pts[0] = -2;
  pts[11] = -5;
  pts[16] = -3;
  pts[18] = -5;
  return pts;
}

function canBearOff(points: number[], bar: Record<BgColor, number>, color: BgColor): boolean {
  if (bar[color] > 0) return false;
  if (color === 'w') {
    for (let i = 6; i < 24; i++) if (points[i] > 0) return false;
    return true;
  }
  for (let i = 0; i < 18; i++) if (points[i] < 0) return false;
  return true;
}

function isOpenFor(points: number[], idx: number, color: BgColor): boolean {
  const v = points[idx];
  return color === 'w' ? v >= -1 : v <= 1;
}

function isBlot(points: number[], idx: number, color: BgColor): boolean {
  return color === 'w' ? points[idx] === -1 : points[idx] === 1;
}

function highestHomeOccupied(points: number[], color: BgColor): number {
  if (color === 'w') {
    for (let i = 5; i >= 0; i--) if (points[i] > 0) return i;
    return -1;
  }
  for (let i = 18; i <= 23; i++) if (points[i] < 0) return i;
  return -1;
}

export function getLegalBgMoves(
  points: number[],
  bar: Record<BgColor, number>,
  color: BgColor,
  remainingDice: number[]
): BgMoveOption[] {
  const uniqueDice = Array.from(new Set(remainingDice));
  const moves: BgMoveOption[] = [];

  for (const die of uniqueDice) {
    if (bar[color] > 0) {
      const target = color === 'w' ? 24 - die : die - 1;
      if (target >= 0 && target < 24 && isOpenFor(points, target, color)) {
        moves.push({
          from: 'bar',
          to: target,
          die,
          hitsBlot: isBlot(points, target, color)
        });
      }
      continue;
    }

    const bearOk = canBearOff(points, bar, color);
    const highest = bearOk ? highestHomeOccupied(points, color) : -1;

    for (let i = 0; i < 24; i++) {
      const owns = color === 'w' ? points[i] > 0 : points[i] < 0;
      if (!owns) continue;

      const target = color === 'w' ? i - die : i + die;
      if (target >= 0 && target < 24) {
        if (isOpenFor(points, target, color)) {
          moves.push({
            from: i,
            to: target,
            die,
            hitsBlot: isBlot(points, target, color)
          });
        }
      } else if (bearOk) {
        const exact = color === 'w' ? target === -1 : target === 24;
        const overFromFurthest =
          color === 'w' ? target < -1 && i === highest : target > 24 && i === highest;
        if (exact || overFromFurthest) {
          moves.push({ from: i, to: 'off', die });
        }
      }
    }
  }

  return moves;
}

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Player';
}

export const backgammonEngine: GameEngineModule<
  BgState,
  BgPublicView,
  BgPrivateView,
  BgAction,
  BgSettings
> = {
  id: 'backgammon',
  name: 'Backgammon',
  tagline: 'Roll dice, hit blots, and bear off first',
  description:
    'Classic 24-point Backgammon with doubles (4 moves), bar re-entry, blotting, and bearing off all 15 checkers.',
  category: 'board',
  accentColor: '#a855f7',
  minPlayers: 2,
  maxPlayers: 2,
  defaultSettings: {
    doublesBonus: true
  },
  settingsSchema: [],

  createInitialState(players) {
    const w = players[0]?.id ?? 'p_1';
    const b = players[1]?.id ?? 'p_2';
    return {
      state: {
        settings: { doublesBonus: true },
        phase: 'ROLL',
        playerIds: [w, b],
        points: initialPoints(),
        bar: { w: 0, b: 0 },
        borneOff: { w: 0, b: 0 },
        turn: 'w',
        dice: [],
        remainingDice: [],
        lastMove: null,
        winnerId: null,
        lastEventText: `${playerName(players, w)} (Ivory) rolls first!`
      },
      sfx: ['start', 'turn'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players, rng) {
    if (state.phase === 'FINISHED') throw new Error('Match already finished.');
    const activeId = state.turn === 'w' ? state.playerIds[0] : state.playerIds[1];
    if (action.playerId !== activeId) throw new Error('Wait for your turn.');

    const enemy: BgColor = state.turn === 'w' ? 'b' : 'w';
    const enemyId = enemy === 'w' ? state.playerIds[0] : state.playerIds[1];
    const moverName = playerName(players, activeId);
    const enemyName = playerName(players, enemyId);
    const payload = action.payload;

    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid Backgammon action.');
    }

    if (payload.type === 'ROLL_DICE') {
      if (state.phase !== 'ROLL') throw new Error('Already rolled.');
      const d1 = 1 + Math.floor(rng() * 6);
      const d2 = 1 + Math.floor(rng() * 6);
      const dice = [d1, d2];
      const remaining = d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
      const legal = getLegalBgMoves(state.points, state.bar, state.turn, remaining);

      if (legal.length === 0) {
        return {
          state: {
            ...state,
            phase: 'ROLL',
            turn: enemy,
            dice,
            remainingDice: [],
            lastEventText: `${moverName} rolled ${d1}-${d2} (blocked) — ${enemyName}'s turn.`
          },
          sfx: ['dice', 'turn'],
          scheduleAlarmMs: null
        };
      }

      return {
        state: {
          ...state,
          phase: 'MOVE',
          dice,
          remainingDice: remaining,
          lastEventText:
            d1 === d2
              ? `${moverName} rolled DOUBLES ${d1}-${d2}! (4 moves)`
              : `${moverName} rolled ${d1}-${d2}. Move your checkers!`
        },
        sfx: ['dice'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'MOVE_CHECKER') {
      if (state.phase !== 'MOVE') throw new Error('Roll the dice first.');
      const legal = getLegalBgMoves(state.points, state.bar, state.turn, state.remainingDice);
      const move = legal.find(
        (m) => m.from === payload.from && m.to === payload.to && m.die === payload.die
      );
      if (!move) throw new Error('Illegal Backgammon move.');

      const nextPts = [...state.points];
      const nextBar = { ...state.bar };
      const nextOff = { ...state.borneOff };
      const sign = state.turn === 'w' ? 1 : -1;

      if (move.from === 'bar') nextBar[state.turn]--;
      else nextPts[move.from] -= sign;

      if (move.to === 'off') {
        nextOff[state.turn]++;
      } else {
        if (isBlot(nextPts, move.to, state.turn)) {
          nextPts[move.to] = 0;
          nextBar[enemy]++;
        }
        nextPts[move.to] += sign;
      }

      const dieIdx = state.remainingDice.indexOf(move.die);
      const nextDice = [...state.remainingDice];
      nextDice.splice(dieIdx, 1);

      if (nextOff[state.turn] >= 15) {
        return {
          state: {
            ...state,
            phase: 'FINISHED',
            points: nextPts,
            bar: nextBar,
            borneOff: nextOff,
            remainingDice: [],
            lastMove: { from: move.from, to: move.to, color: state.turn },
            winnerId: activeId,
            lastEventText: `${moverName} bore off all 15 checkers and wins!`
          },
          sfx: ['win'],
          scheduleAlarmMs: null
        };
      }

      const followUp = getLegalBgMoves(nextPts, nextBar, state.turn, nextDice);
      if (nextDice.length === 0 || followUp.length === 0) {
        return {
          state: {
            ...state,
            phase: 'ROLL',
            points: nextPts,
            bar: nextBar,
            borneOff: nextOff,
            turn: enemy,
            remainingDice: [],
            lastMove: { from: move.from, to: move.to, color: state.turn },
            lastEventText: move.hitsBlot
              ? `${moverName} hit a blot! ${enemyName}'s turn.`
              : nextDice.length > 0
              ? `${moverName} has no more legal moves. ${enemyName}'s turn.`
              : `${moverName} finished moving. ${enemyName}'s turn.`
          },
          sfx: move.hitsBlot ? ['capture', 'turn'] : ['hop', 'turn'],
          scheduleAlarmMs: null
        };
      }

      return {
        state: {
          ...state,
          points: nextPts,
          bar: nextBar,
          borneOff: nextOff,
          remainingDice: nextDice,
          lastMove: { from: move.from, to: move.to, color: state.turn },
          lastEventText: move.hitsBlot
            ? `${moverName} hit ${enemyName}'s checker! (${nextDice.length} die left)`
            : `${moverName} moved (${nextDice.join(', ')} left).`
        },
        sfx: move.hitsBlot ? ['capture'] : ['hop'],
        scheduleAlarmMs: null
      };
    }

    throw new Error('Invalid Backgammon action.');
  },

  onPlayerRemoved(state, removedPlayerId, players) {
    if (state.phase === 'FINISHED') return { state };
    const remaining = state.playerIds.find((id) => id !== removedPlayerId) ?? null;
    if (!remaining) return { state };
    return {
      state: {
        ...state,
        phase: 'FINISHED',
        winnerId: remaining,
        lastEventText: `${playerName(players, remaining)} wins by forfeit!`
      },
      sfx: ['win'],
      scheduleAlarmMs: null
    };
  },

  getPublicView(state): BgPublicView {
    return {
      phase: state.phase,
      playerIds: [...state.playerIds] as [string, string],
      currentPlayerId: state.turn === 'w' ? state.playerIds[0] : state.playerIds[1],
      points: [...state.points],
      bar: { ...state.bar },
      borneOff: { ...state.borneOff },
      turn: state.turn,
      dice: [...state.dice],
      remainingDice: [...state.remainingDice],
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      winnerId: state.winnerId,
      lastEventText: state.lastEventText
    };
  },

  getPrivateView(state, playerId): BgPrivateView {
    const myColor: BgColor | null =
      state.playerIds[0] === playerId
        ? 'w'
        : state.playerIds[1] === playerId
        ? 'b'
        : null;
    const isMyTurn = state.phase !== 'FINISHED' && myColor === state.turn;
    return {
      myColor,
      isMyTurn,
      canRoll: isMyTurn && state.phase === 'ROLL',
      legalMoves:
        isMyTurn && state.phase === 'MOVE'
          ? getLegalBgMoves(state.points, state.bar, state.turn, state.remainingDice)
          : []
    };
  },

  getWinners(state) {
    return state.phase === 'FINISHED' && state.winnerId ? [state.winnerId] : null;
  }
};
