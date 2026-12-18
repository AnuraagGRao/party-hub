import type { GameEngineModule } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import {
  MORRIS_ADJ,
  MORRIS_MILLS,
  type MorrisAction,
  type MorrisColor,
  type MorrisPrivateView,
  type MorrisPublicView,
  type MorrisSettings,
  type MorrisState
} from './types.ts';

function countOnBoard(nodes: (MorrisColor | null)[], color: MorrisColor): number {
  return nodes.filter((n) => n === color).length;
}

function isPartOfMill(nodes: (MorrisColor | null)[], node: number, color: MorrisColor): boolean {
  return MORRIS_MILLS.some(
    (mill) => mill.includes(node) && mill.every((idx) => nodes[idx] === color)
  );
}

export function getRemovableNodes(nodes: (MorrisColor | null)[], enemy: MorrisColor): number[] {
  const enemyNodes = nodes
    .map((v, i) => (v === enemy ? i : -1))
    .filter((i) => i >= 0);
  const nonMill = enemyNodes.filter((i) => !isPartOfMill(nodes, i, enemy));
  return nonMill.length > 0 ? nonMill : enemyNodes;
}

export function getValidDestinations(
  nodes: (MorrisColor | null)[],
  from: number,
  canFly: boolean
): number[] {
  if (canFly) {
    return nodes.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
  }
  return MORRIS_ADJ[from].filter((idx) => nodes[idx] === null);
}

function hasAnyMove(nodes: (MorrisColor | null)[], color: MorrisColor, canFly: boolean): boolean {
  for (let i = 0; i < 24; i++) {
    if (nodes[i] === color && getValidDestinations(nodes, i, canFly).length > 0) {
      return true;
    }
  }
  return false;
}

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Player';
}

export const nineMensMorrisEngine: GameEngineModule<
  MorrisState,
  MorrisPublicView,
  MorrisPrivateView,
  MorrisAction,
  MorrisSettings
> = {
  id: 'nine-mens-morris',
  name: "Nine Men's Morris",
  tagline: 'Form mills of 3 to capture opponent pieces',
  description:
    'Ancient 24-node strategy duel: place 9 pieces, slide along lines, fly at 3 pieces, and remove enemies whenever you complete a mill.',
  category: 'board',
  accentColor: '#d97706',
  minPlayers: 2,
  maxPlayers: 2,
  defaultSettings: {
    allowFlying: true
  },
  settingsSchema: [
    {
      key: 'allowFlying',
      label: 'Flying at 3 Pieces',
      type: 'boolean'
    }
  ],

  createInitialState(players, settings) {
    const w = players[0]?.id ?? 'p_1';
    const b = players[1]?.id ?? 'p_2';
    return {
      state: {
        settings: { allowFlying: settings?.allowFlying ?? true },
        phase: 'PLACE',
        playerIds: [w, b],
        nodes: Array.from({ length: 24 }, () => null),
        turn: 'w',
        unplaced: { w: 9, b: 9 },
        captured: { w: 0, b: 0 },
        lastNode: null,
        winnerId: null,
        lastEventText: `${playerName(players, w)} (Ivory) places the first piece.`
      },
      sfx: ['start', 'turn'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players) {
    if (state.phase === 'FINISHED') throw new Error('Match has already finished.');
    const activeId = state.turn === 'w' ? state.playerIds[0] : state.playerIds[1];
    if (action.playerId !== activeId) throw new Error('Wait for your turn.');

    const payload = action.payload;
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid Morris action.');
    }

    const enemy: MorrisColor = state.turn === 'w' ? 'b' : 'w';
    const enemyId = enemy === 'w' ? state.playerIds[0] : state.playerIds[1];
    const moverName = playerName(players, activeId);
    const enemyName = playerName(players, enemyId);

    const advanceTurn = (
      nodes: (MorrisColor | null)[],
      unplaced: Record<MorrisColor, number>,
      captured: Record<MorrisColor, number>,
      lastNode: number,
      msg: string,
      sfx: ('hop' | 'capture' | 'reveal' | 'turn' | 'win')[]
    ) => {
      const bothPlaced = unplaced.w === 0 && unplaced.b === 0;
      const enemyBoard = countOnBoard(nodes, enemy);
      const enemyCanFly = state.settings.allowFlying && bothPlaced && enemyBoard === 3;

      if (bothPlaced && (enemyBoard < 3 || !hasAnyMove(nodes, enemy, enemyCanFly))) {
        return {
          state: {
            ...state,
            phase: 'FINISHED' as const,
            nodes,
            unplaced,
            captured,
            lastNode,
            winnerId: activeId,
            lastEventText: `${moverName} wins! ${enemyName} ${enemyBoard < 3 ? 'is down to 2 pieces.' : 'has no legal moves.'}`
          },
          sfx: [...sfx, 'win' as const],
          scheduleAlarmMs: null
        };
      }

      const nextPhase = bothPlaced ? 'MOVE' : 'PLACE';
      return {
        state: {
          ...state,
          phase: nextPhase as 'PLACE' | 'MOVE',
          nodes,
          turn: enemy,
          unplaced,
          captured,
          lastNode,
          lastEventText: msg
        },
        sfx: [...sfx, 'turn' as const],
        scheduleAlarmMs: null
      };
    };

    if (state.phase === 'PLACE' && payload.type === 'PLACE_PIECE') {
      const idx = payload.node;
      if (!Number.isInteger(idx) || idx < 0 || idx >= 24 || state.nodes[idx] !== null) {
        throw new Error('Pick an empty intersection.');
      }
      if (state.unplaced[state.turn] <= 0) {
        throw new Error('All pieces already placed.');
      }
      const nextNodes = [...state.nodes];
      nextNodes[idx] = state.turn;
      const nextUnplaced = {
        ...state.unplaced,
        [state.turn]: state.unplaced[state.turn] - 1
      };
      if (isPartOfMill(nextNodes, idx, state.turn)) {
        return {
          state: {
            ...state,
            phase: 'REMOVE',
            nodes: nextNodes,
            unplaced: nextUnplaced,
            lastNode: idx,
            lastEventText: `${moverName} formed a MILL! Remove one of ${enemyName}'s pieces.`
          },
          sfx: ['reveal'],
          scheduleAlarmMs: null
        };
      }
      return advanceTurn(
        nextNodes,
        nextUnplaced,
        state.captured,
        idx,
        `${moverName} placed a piece. ${enemyName}'s turn.`,
        ['hop']
      );
    }

    if (state.phase === 'MOVE' && payload.type === 'MOVE_PIECE') {
      const { from, to } = payload;
      if (
        !Number.isInteger(from) ||
        !Number.isInteger(to) ||
        from < 0 ||
        from >= 24 ||
        to < 0 ||
        to >= 24
      ) {
        throw new Error('Invalid board nodes.');
      }
      if (state.nodes[from] !== state.turn || state.nodes[to] !== null) {
        throw new Error('Illegal move.');
      }
      const myCount = countOnBoard(state.nodes, state.turn);
      const canFly = state.settings.allowFlying && myCount === 3;
      if (!canFly && !MORRIS_ADJ[from].includes(to)) {
        throw new Error('Must move to an adjacent intersection.');
      }
      const nextNodes = [...state.nodes];
      nextNodes[from] = null;
      nextNodes[to] = state.turn;
      if (isPartOfMill(nextNodes, to, state.turn)) {
        return {
          state: {
            ...state,
            phase: 'REMOVE',
            nodes: nextNodes,
            lastNode: to,
            lastEventText: `${moverName} formed a MILL! Remove one of ${enemyName}'s pieces.`
          },
          sfx: ['reveal'],
          scheduleAlarmMs: null
        };
      }
      return advanceTurn(
        nextNodes,
        state.unplaced,
        state.captured,
        to,
        `${moverName} moved. ${enemyName}'s turn.`,
        ['hop']
      );
    }

    if (state.phase === 'REMOVE' && payload.type === 'REMOVE_PIECE') {
      const removable = getRemovableNodes(state.nodes, enemy);
      if (!removable.includes(payload.node)) {
        throw new Error('Cannot remove that piece (try one outside a mill).');
      }
      const nextNodes = [...state.nodes];
      nextNodes[payload.node] = null;
      const nextCaptured = {
        ...state.captured,
        [state.turn]: state.captured[state.turn] + 1
      };
      return advanceTurn(
        nextNodes,
        state.unplaced,
        nextCaptured,
        payload.node,
        `${moverName} captured ${enemyName}'s piece! ${enemyName}'s turn.`,
        ['capture']
      );
    }

    throw new Error('Action not valid in current phase.');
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

  getPublicView(state): MorrisPublicView {
    const wCount = countOnBoard(state.nodes, 'w');
    const bCount = countOnBoard(state.nodes, 'b');
    return {
      phase: state.phase,
      playerIds: [...state.playerIds] as [string, string],
      currentPlayerId: state.turn === 'w' ? state.playerIds[0] : state.playerIds[1],
      nodes: [...state.nodes],
      turn: state.turn,
      unplaced: { ...state.unplaced },
      onBoard: { w: wCount, b: bCount },
      captured: { ...state.captured },
      canFly: {
        w: state.settings.allowFlying && state.unplaced.w === 0 && wCount === 3,
        b: state.settings.allowFlying && state.unplaced.b === 0 && bCount === 3
      },
      lastNode: state.lastNode,
      winnerId: state.winnerId,
      lastEventText: state.lastEventText
    };
  },

  getPrivateView(state, playerId): MorrisPrivateView {
    const myColor: MorrisColor | null =
      state.playerIds[0] === playerId
        ? 'w'
        : state.playerIds[1] === playerId
        ? 'b'
        : null;
    const isMyTurn = state.phase !== 'FINISHED' && myColor === state.turn;
    const enemy: MorrisColor = state.turn === 'w' ? 'b' : 'w';
    const myCount = myColor ? countOnBoard(state.nodes, myColor) : 0;
    const canFly = Boolean(
      myColor && state.settings.allowFlying && state.unplaced[myColor] === 0 && myCount === 3
    );
    const movableFromNodes =
      isMyTurn && state.phase === 'MOVE'
        ? state.nodes
            .map((v, i) => (v === myColor && getValidDestinations(state.nodes, i, canFly).length > 0 ? i : -1))
            .filter((i) => i >= 0)
        : [];
    return {
      myColor,
      isMyTurn,
      phase: state.phase,
      canFly,
      removableNodes: isMyTurn && state.phase === 'REMOVE' ? getRemovableNodes(state.nodes, enemy) : [],
      movableFromNodes
    };
  },

  getWinners(state) {
    return state.phase === 'FINISHED' && state.winnerId ? [state.winnerId] : null;
  }
};
