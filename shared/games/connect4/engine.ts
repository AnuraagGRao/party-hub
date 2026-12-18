import type { EngineOutput, GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  CONNECT4_COLS,
  CONNECT4_ROWS,
  type Connect4Action,
  type Connect4PrivateView,
  type Connect4PublicView,
  type Connect4Settings,
  type Connect4State
} from './types.ts';

const WIN_DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],  // Horizontal
  [1, 0],  // Vertical
  [1, 1],  // Diagonal down-right
  [1, -1]  // Diagonal down-left
];

function createEmptyBoard(): (string | null)[][] {
  return Array.from({ length: CONNECT4_ROWS }, () =>
    Array<string | null>(CONNECT4_COLS).fill(null)
  );
}

function cloneBoard(board: (string | null)[][]): (string | null)[][] {
  return board.map((row) => [...row]);
}

function findLowestEmptyRow(board: (string | null)[][], col: number): number {
  for (let r = CONNECT4_ROWS - 1; r >= 0; r--) {
    if (board[r][col] === null) return r;
  }
  return -1;
}

function findWinningCells(
  board: (string | null)[][],
  playerId: string
): [number, number][] {
  for (let r = 0; r < CONNECT4_ROWS; r++) {
    for (let c = 0; c < CONNECT4_COLS; c++) {
      if (board[r][c] !== playerId) continue;
      for (const [dr, dc] of WIN_DIRECTIONS) {
        const endR = r + 3 * dr;
        const endC = c + 3 * dc;
        if (
          endR < 0 ||
          endR >= CONNECT4_ROWS ||
          endC < 0 ||
          endC >= CONNECT4_COLS
        ) {
          continue;
        }
        if (
          board[r + dr][c + dc] === playerId &&
          board[r + 2 * dr][c + 2 * dc] === playerId &&
          board[r + 3 * dr][c + 3 * dc] === playerId
        ) {
          return [
            [r, c],
            [r + dr, c + dc],
            [r + 2 * dr, c + 2 * dc],
            [r + 3 * dr, c + 3 * dc]
          ];
        }
      }
    }
  }
  return [];
}

function isBoardFull(board: (string | null)[][]): boolean {
  return board.every((row) => row.every((cell) => cell !== null));
}

function normalizeBestOf(raw: unknown): 1 | 3 | 5 {
  if (raw === 1 || raw === '1') return 1;
  if (raw === 5 || raw === '5') return 5;
  return 3;
}

function playerName(players: Player[], playerId: string): string {
  return players.find((p) => p.id === playerId)?.name ?? 'Player';
}

function advanceToNextRound(
  state: Connect4State,
  players: Player[]
): EngineOutput<Connect4State> {
  const nextRound = state.roundNumber + 1;
  const nextStarter = (state.roundStarterIndex + 1) % state.playerIds.length;
  const starterId = state.playerIds[nextStarter];
  const starterName = playerName(players, starterId);

  return {
    state: {
      ...state,
      phase: 'PLAYING',
      roundNumber: nextRound,
      roundStarterIndex: nextStarter,
      turnIndex: nextStarter,
      board: createEmptyBoard(),
      winningCells: [],
      lastMove: null,
      roundWinnerId: null,
      isDraw: false,
      lastEventText: `Round ${nextRound}! ${starterName} drops first.`
    },
    sfx: ['start', 'turn'],
    scheduleAlarmMs: null
  };
}

export const connect4Engine: GameEngineModule<
  Connect4State,
  Connect4PublicView,
  Connect4PrivateView,
  Connect4Action,
  Connect4Settings
> = {
  id: 'connect4',
  name: 'Connect 4',
  tagline: 'Drop discs, claim four in a row',
  description:
    'Head-to-head vertical grid showdown. Take turns dropping discs down the 7x6 board to line up 4 horizontally, vertically, or diagonally.',
  category: 'board',
  accentColor: '#fbbf24',
  minPlayers: 2,
  maxPlayers: 2,
  defaultSettings: {
    bestOf: 3
  },
  settingsSchema: [
    {
      key: 'bestOf',
      label: 'Series Length',
      type: 'select',
      options: [
        { label: 'Single Game', value: 1 },
        { label: 'Best of 3', value: 3 },
        { label: 'Best of 5', value: 5 }
      ]
    }
  ],

  createInitialState(players, settings) {
    const ordered = [...players].sort(
      (a, b) => a.seatIndex - b.seatIndex || a.joinedAt - b.joinedAt
    );
    if (ordered.length < 2) {
      throw new Error('Connect 4 requires 2 players.');
    }

    const p1 = ordered[0];
    const p2 = ordered[1];
    const bestOf = normalizeBestOf(settings?.bestOf);
    const winsNeeded = Math.ceil(bestOf / 2);

    return {
      state: {
        phase: 'PLAYING',
        settings: { bestOf },
        playerIds: [p1.id, p2.id],
        turnIndex: 0,
        roundStarterIndex: 0,
        roundNumber: 1,
        winsNeeded,
        roundWins: {
          [p1.id]: 0,
          [p2.id]: 0
        },
        board: createEmptyBoard(),
        winningCells: [],
        lastMove: null,
        roundWinnerId: null,
        winnerId: null,
        isDraw: false,
        lastEventText: `Round 1! ${p1.name} drops first.`,
        turnCount: 0
      },
      sfx: ['start', 'turn'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players) {
    if (state.phase === 'FINISHED') {
      throw new Error('Match has already finished.');
    }

    const payload = action.payload;
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid Connect 4 action.');
    }

    if (payload.type === 'NEXT_ROUND') {
      if (state.phase !== 'ROUND_END') {
        throw new Error('Round is still in progress.');
      }
      if (!state.playerIds.includes(action.playerId)) {
        throw new Error('Only match players can advance to the next round.');
      }
      return advanceToNextRound(state, players);
    }

    if (payload.type === 'DROP_DISC') {
      if (state.phase !== 'PLAYING') {
        throw new Error('Round has ended. Start the next round first.');
      }

      const activePlayerId = state.playerIds[state.turnIndex];
      if (action.playerId !== activePlayerId) {
        throw new Error('Wait for your turn.');
      }

      const col = payload.col;
      if (!Number.isInteger(col) || col < 0 || col >= CONNECT4_COLS) {
        throw new Error('Column must be between 0 and 6.');
      }

      const row = findLowestEmptyRow(state.board, col);
      if (row === -1) {
        throw new Error('That column is already full.');
      }

      const nextBoard = cloneBoard(state.board);
      nextBoard[row][col] = activePlayerId;

      const activeName = playerName(players, activePlayerId);
      const winningCells = findWinningCells(nextBoard, activePlayerId);
      const sfx: SfxCue[] = ['hop'];

      if (winningCells.length > 0) {
        const nextRoundWins = {
          ...state.roundWins,
          [activePlayerId]: (state.roundWins[activePlayerId] ?? 0) + 1
        };
        const seriesWon = nextRoundWins[activePlayerId] >= state.winsNeeded;
        const oppId = state.playerIds.find((id) => id !== activePlayerId) ?? activePlayerId;
        const scoreLine = `${nextRoundWins[activePlayerId]}-${nextRoundWins[oppId] ?? 0}`;

        sfx.push(seriesWon ? 'win' : 'reveal');

        return {
          state: {
            ...state,
            phase: seriesWon ? 'FINISHED' : 'ROUND_END',
            board: nextBoard,
            roundWins: nextRoundWins,
            winningCells,
            lastMove: { row, col, playerId: activePlayerId },
            roundWinnerId: activePlayerId,
            winnerId: seriesWon ? activePlayerId : null,
            isDraw: false,
            lastEventText: seriesWon
              ? `${activeName} connects 4 and wins the series (${scoreLine})!`
              : `${activeName} wins Round ${state.roundNumber}! (${scoreLine})`,
            turnCount: state.turnCount + 1
          },
          sfx,
          scheduleAlarmMs: null
        };
      }

      if (isBoardFull(nextBoard)) {
        sfx.push('reveal');
        return {
          state: {
            ...state,
            phase: 'ROUND_END',
            board: nextBoard,
            winningCells: [],
            lastMove: { row, col, playerId: activePlayerId },
            roundWinnerId: null,
            isDraw: true,
            lastEventText: `Round ${state.roundNumber} is a draw — board full!`,
            turnCount: state.turnCount + 1
          },
          sfx,
          scheduleAlarmMs: null
        };
      }

      const nextTurnIndex = (state.turnIndex + 1) % state.playerIds.length;
      const nextName = playerName(players, state.playerIds[nextTurnIndex]);
      sfx.push('turn');

      return {
        state: {
          ...state,
          turnIndex: nextTurnIndex,
          board: nextBoard,
          lastMove: { row, col, playerId: activePlayerId },
          lastEventText: `${activeName} dropped in column ${col + 1}. ${nextName}'s turn!`,
          turnCount: state.turnCount + 1
        },
        sfx,
        scheduleAlarmMs: null
      };
    }

    throw new Error('Unknown Connect 4 action.');
  },

  onForceSkip(state, players) {
    if (state.phase === 'FINISHED') return { state };
    if (state.phase === 'ROUND_END') {
      return advanceToNextRound(state, players);
    }

    const skippedId = state.playerIds[state.turnIndex];
    const nextTurnIndex = (state.turnIndex + 1) % state.playerIds.length;
    const nextId = state.playerIds[nextTurnIndex];

    return {
      state: {
        ...state,
        turnIndex: nextTurnIndex,
        lastEventText: `${playerName(players, skippedId)}'s turn skipped. ${playerName(players, nextId)}'s turn!`,
        turnCount: state.turnCount + 1
      },
      sfx: ['turn'],
      scheduleAlarmMs: null
    };
  },

  onPlayerRemoved(state, removedPlayerId, players) {
    if (state.phase === 'FINISHED') return { state };
    if (!state.playerIds.includes(removedPlayerId)) return { state };

    const remaining = state.playerIds.filter((id) => id !== removedPlayerId);
    const soleWinner = remaining[0] ?? null;

    return {
      state: {
        ...state,
        phase: 'FINISHED',
        winnerId: soleWinner,
        lastEventText: soleWinner
          ? `${playerName(players, soleWinner)} wins by forfeit!`
          : 'Match ended.'
      },
      sfx: soleWinner ? ['win'] : [],
      scheduleAlarmMs: null
    };
  },

  getPublicView(state) {
    return {
      phase: state.phase,
      bestOf: state.settings.bestOf,
      winsNeeded: state.winsNeeded,
      roundNumber: state.roundNumber,
      playerIds: state.playerIds,
      currentPlayerId: state.playerIds[state.turnIndex] ?? '',
      roundWins: state.roundWins,
      board: state.board,
      winningCells: state.winningCells,
      lastMove: state.lastMove,
      roundWinnerId: state.roundWinnerId,
      winnerId: state.winnerId,
      isDraw: state.isDraw,
      lastEventText: state.lastEventText,
      turnCount: state.turnCount
    };
  },

  getPrivateView(state, playerId) {
    const activeId = state.playerIds[state.turnIndex];
    const isMyTurn = state.phase === 'PLAYING' && activeId === playerId;
    const availableCols: number[] = [];
    if (isMyTurn) {
      for (let c = 0; c < CONNECT4_COLS; c++) {
        if (state.board[0][c] === null) availableCols.push(c);
      }
    }

    return {
      isMyTurn,
      canDrop: isMyTurn && availableCols.length > 0,
      mySlotIndex: state.playerIds.indexOf(playerId),
      availableCols
    };
  },

  getWinners(state) {
    return state.winnerId ? [state.winnerId] : null;
  }
};
