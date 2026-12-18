import type { GameEngineModule } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import type {
  CheckersAction,
  CheckersColor,
  CheckersCoord,
  CheckersMove,
  CheckersPiece,
  CheckersPrivateView,
  CheckersPublicView,
  CheckersSettings,
  CheckersState
} from './types.ts';

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function cloneBoard(board: (CheckersPiece | null)[][]): (CheckersPiece | null)[][] {
  return board.map((row) => row.map((p) => (p ? { ...p } : null)));
}

function createInitialBoard(): (CheckersPiece | null)[][] {
  const board: (CheckersPiece | null)[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => null)
  );
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) {
        if (r < 3) board[r][c] = { color: 'b', king: false };
        else if (r > 4) board[r][c] = { color: 'r', king: false };
      }
    }
  }
  return board;
}

function dirsFor(piece: CheckersPiece): [number, number][] {
  if (piece.king) return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  return piece.color === 'r' ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]];
}

export function getLegalCheckersMoves(
  board: (CheckersPiece | null)[][],
  turn: CheckersColor,
  forcedCapture: boolean,
  mustContinueFrom: CheckersCoord | null
): CheckersMove[] {
  const captures: CheckersMove[] = [];
  const simples: CheckersMove[] = [];
  const enemy: CheckersColor = turn === 'r' ? 'b' : 'r';

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (mustContinueFrom && (mustContinueFrom.r !== r || mustContinueFrom.c !== c)) {
        continue;
      }
      const p = board[r][c];
      if (!p || p.color !== turn) continue;
      for (const [dr, dc] of dirsFor(p)) {
        const mr = r + dr;
        const mc = c + dc;
        const jr = r + dr * 2;
        const jc = c + dc * 2;
        if (
          inBounds(jr, jc) &&
          board[mr][mc]?.color === enemy &&
          !board[jr][jc]
        ) {
          captures.push({
            from: { r, c },
            to: { r: jr, c: jc },
            captured: { r: mr, c: mc }
          });
        } else if (!mustContinueFrom && inBounds(mr, mc) && !board[mr][mc]) {
          simples.push({ from: { r, c }, to: { r: mr, c: mc } });
        }
      }
    }
  }

  if (mustContinueFrom) return captures;
  if (forcedCapture && captures.length > 0) return captures;
  return [...captures, ...simples];
}

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Player';
}

export const checkersEngine: GameEngineModule<
  CheckersState,
  CheckersPublicView,
  CheckersPrivateView,
  CheckersAction,
  CheckersSettings
> = {
  id: 'checkers',
  name: 'Checkers',
  tagline: 'Jump, capture chains, and crown kings',
  description:
    'Classic 8×8 Draughts with forced capture jumps, multi-jump combos, and king promotion on the far row.',
  category: 'board',
  accentColor: '#f43f5e',
  minPlayers: 2,
  maxPlayers: 2,
  defaultSettings: {
    forcedCapture: true
  },
  settingsSchema: [
    {
      key: 'forcedCapture',
      label: 'Forced Capture Rule',
      type: 'boolean'
    }
  ],

  createInitialState(players, settings) {
    const red = players[0]?.id ?? 'p_1';
    const black = players[1]?.id ?? 'p_2';
    return {
      state: {
        settings: { forcedCapture: settings?.forcedCapture ?? true },
        phase: 'PLAYING',
        playerIds: [red, black],
        board: createInitialBoard(),
        turn: 'r',
        mustContinueFrom: null,
        lastMove: null,
        capturedByRed: 0,
        capturedByBlack: 0,
        winnerId: null,
        lastEventText: `${playerName(players, red)} (Red) moves first!`
      },
      sfx: ['start', 'turn'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players) {
    if (state.phase === 'FINISHED') throw new Error('Match has already finished.');
    const payload = action.payload;
    if (!payload || payload.type !== 'MOVE_PIECE') {
      throw new Error('Invalid Checkers action.');
    }
    const activeId = state.turn === 'r' ? state.playerIds[0] : state.playerIds[1];
    if (action.playerId !== activeId) throw new Error('Wait for your turn.');

    const legal = getLegalCheckersMoves(
      state.board,
      state.turn,
      state.settings.forcedCapture,
      state.mustContinueFrom
    );
    const move = legal.find(
      (m) =>
        m.from.r === payload.from?.r &&
        m.from.c === payload.from?.c &&
        m.to.r === payload.to?.r &&
        m.to.c === payload.to?.c
    );
    if (!move) throw new Error('Illegal Checkers move.');

    const nextBoard = cloneBoard(state.board);
    const piece = { ...nextBoard[move.from.r][move.from.c]! };
    nextBoard[move.from.r][move.from.c] = null;

    let capturedByRed = state.capturedByRed;
    let capturedByBlack = state.capturedByBlack;
    if (move.captured) {
      nextBoard[move.captured.r][move.captured.c] = null;
      if (state.turn === 'r') capturedByRed++;
      else capturedByBlack++;
    }

    const becameKing =
      !piece.king &&
      ((piece.color === 'r' && move.to.r === 0) ||
        (piece.color === 'b' && move.to.r === 7));
    if (becameKing) piece.king = true;
    nextBoard[move.to.r][move.to.c] = piece;

    const moverName = playerName(players, activeId);

    // Multi-jump chain check (stops on crowning per classic American Checkers)
    if (move.captured && !becameKing) {
      const followUps = getLegalCheckersMoves(nextBoard, state.turn, true, move.to);
      if (followUps.length > 0) {
        return {
          state: {
            ...state,
            board: nextBoard,
            mustContinueFrom: move.to,
            lastMove: { from: move.from, to: move.to },
            capturedByRed,
            capturedByBlack,
            lastEventText: `${moverName} captured! Jump again!`
          },
          sfx: ['capture'],
          scheduleAlarmMs: null
        };
      }
    }

    const nextTurn: CheckersColor = state.turn === 'r' ? 'b' : 'r';
    const nextLegal = getLegalCheckersMoves(
      nextBoard,
      nextTurn,
      state.settings.forcedCapture,
      null
    );
    const nextId = nextTurn === 'r' ? state.playerIds[0] : state.playerIds[1];
    const nextName = playerName(players, nextId);

    if (nextLegal.length === 0) {
      return {
        state: {
          ...state,
          phase: 'FINISHED',
          board: nextBoard,
          turn: nextTurn,
          mustContinueFrom: null,
          lastMove: { from: move.from, to: move.to },
          capturedByRed,
          capturedByBlack,
          winnerId: activeId,
          lastEventText: `${moverName} wins! ${nextName} has no moves left.`
        },
        sfx: ['capture', 'win'],
        scheduleAlarmMs: null
      };
    }

    return {
      state: {
        ...state,
        board: nextBoard,
        turn: nextTurn,
        mustContinueFrom: null,
        lastMove: { from: move.from, to: move.to },
        capturedByRed,
        capturedByBlack,
        lastEventText: becameKing
          ? `${moverName} crowned a King! ${nextName}'s turn.`
          : move.captured
          ? `${moverName} captured a piece! ${nextName}'s turn.`
          : `${moverName} moved. ${nextName}'s turn.`
      },
      sfx: becameKing ? ['reveal', 'turn'] : move.captured ? ['capture', 'turn'] : ['hop', 'turn'],
      scheduleAlarmMs: null
    };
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

  getPublicView(state): CheckersPublicView {
    return {
      phase: state.phase,
      playerIds: [...state.playerIds] as [string, string],
      currentPlayerId: state.turn === 'r' ? state.playerIds[0] : state.playerIds[1],
      board: cloneBoard(state.board),
      turn: state.turn,
      mustContinueFrom: state.mustContinueFrom ? { ...state.mustContinueFrom } : null,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      capturedByRed: state.capturedByRed,
      capturedByBlack: state.capturedByBlack,
      winnerId: state.winnerId,
      lastEventText: state.lastEventText
    };
  },

  getPrivateView(state, playerId): CheckersPrivateView {
    const myColor: CheckersColor | null =
      state.playerIds[0] === playerId
        ? 'r'
        : state.playerIds[1] === playerId
        ? 'b'
        : null;
    const isMyTurn = state.phase === 'PLAYING' && myColor === state.turn;
    const legalMoves = isMyTurn
      ? getLegalCheckersMoves(
          state.board,
          state.turn,
          state.settings.forcedCapture,
          state.mustContinueFrom
        )
      : [];
    return { myColor, isMyTurn, legalMoves };
  },

  getWinners(state) {
    return state.phase === 'FINISHED' && state.winnerId ? [state.winnerId] : null;
  }
};
