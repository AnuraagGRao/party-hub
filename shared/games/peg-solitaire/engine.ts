import type { GameEngineModule } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import type {
  PegCell,
  PegJumpMove,
  PegSolitaireAction,
  PegSolitairePrivateView,
  PegSolitairePublicView,
  PegSolitaireSettings,
  PegSolitaireState,
  PlayerPegBoard
} from './types.ts';

function isValidHole(r: number, c: number): boolean {
  if (r < 0 || r >= 7 || c < 0 || c >= 7) return false;
  return !((r < 2 || r > 4) && (c < 2 || c > 4));
}

function createClassicBoard(): PegCell[][] {
  return Array.from({ length: 7 }, (_, r) =>
    Array.from({ length: 7 }, (_, c) => {
      if (!isValidHole(r, c)) return -1 as PegCell;
      if (r === 3 && c === 3) return 0 as PegCell;
      return 1 as PegCell;
    })
  );
}

function cloneBoard(board: PegCell[][]): PegCell[][] {
  return board.map((row) => [...row]);
}

export function getPegMoves(board: PegCell[][]): PegJumpMove[] {
  const moves: PegJumpMove[] = [];
  const dirs: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      if (board[r][c] !== 1) continue;
      for (const [dr, dc] of dirs) {
        const mr = r + dr;
        const mc = c + dc;
        const tr = r + dr * 2;
        const tc = c + dc * 2;
        if (isValidHole(tr, tc) && board[mr][mc] === 1 && board[tr][tc] === 0) {
          moves.push({ fromR: r, fromC: c, toR: tr, toC: tc });
        }
      }
    }
  }
  return moves;
}

function countPegs(board: PegCell[][]): number {
  let n = 0;
  for (const row of board) for (const cell of row) if (cell === 1) n++;
  return n;
}

function rankWinners(boards: Record<string, PlayerPegBoard>, order: string[]): string[] {
  let best = Infinity;
  for (const id of order) {
    const b = boards[id];
    if (!b) continue;
    const score = b.pegsLeft * 2 - (b.centerFinish ? 1 : 0);
    if (score < best) best = score;
  }
  return order.filter((id) => {
    const b = boards[id];
    if (!b) return false;
    return b.pegsLeft * 2 - (b.centerFinish ? 1 : 0) === best;
  });
}

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Player';
}

export const pegSolitaireEngine: GameEngineModule<
  PegSolitaireState,
  PegSolitairePublicView,
  PegSolitairePrivateView,
  PegSolitaireAction,
  PegSolitaireSettings
> = {
  id: 'peg-solitaire',
  name: 'Peg Solitaire (Brainvita)',
  tagline: 'Jump pegs to leave just 1 in the center',
  description:
    'The classic 33-hole Brainvita cross board. Play solo or race friends side-by-side on the TV — fewest pegs left wins!',
  category: 'board',
  accentColor: '#14b8a6',
  minPlayers: 1,
  maxPlayers: 4,
  defaultSettings: {
    mode: 'classic'
  },
  settingsSchema: [],

  createInitialState(players) {
    const order = players.map((p) => p.id);
    const boards: Record<string, PlayerPegBoard> = {};
    for (const id of order) {
      boards[id] = {
        playerId: id,
        board: createClassicBoard(),
        pegsLeft: 32,
        movesMade: 0,
        finished: false,
        centerFinish: false
      };
    }
    return {
      state: {
        settings: { mode: 'classic' },
        phase: 'PLAYING',
        playerOrder: order,
        boards,
        winners: null,
        lastEventText:
          order.length === 1
            ? 'Jump pegs to clear the board down to 1 in the center!'
            : 'Race live! Fewest pegs left when everyone finishes wins!'
      },
      sfx: ['start'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players) {
    if (state.phase === 'FINISHED') throw new Error('Match already finished.');
    const pb = state.boards[action.playerId];
    if (!pb) throw new Error('You are not in this match.');

    const payload = action.payload;
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid Peg Solitaire action.');
    }

    if (payload.type === 'RESTART_BOARD') {
      const nextBoards = {
        ...state.boards,
        [action.playerId]: {
          playerId: action.playerId,
          board: createClassicBoard(),
          pegsLeft: 32,
          movesMade: 0,
          finished: false,
          centerFinish: false
        }
      };
      return {
        state: {
          ...state,
          boards: nextBoards,
          lastEventText: `${playerName(players, action.playerId)} reset their board.`
        },
        sfx: ['hop'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'FINISH_RUN') {
      const nextBoards = {
        ...state.boards,
        [action.playerId]: {
          ...pb,
          finished: true,
          centerFinish: pb.pegsLeft === 1 && pb.board[3][3] === 1
        }
      };
      const allDone = state.playerOrder.every((id) => nextBoards[id]?.finished);
      if (allDone) {
        const winners = rankWinners(nextBoards, state.playerOrder);
        return {
          state: {
            ...state,
            phase: 'FINISHED',
            boards: nextBoards,
            winners,
            lastEventText: `${playerName(players, winners[0])} finishes best with ${nextBoards[winners[0]].pegsLeft} peg(s) left!`
          },
          sfx: ['win'],
          scheduleAlarmMs: null
        };
      }
      return {
        state: {
          ...state,
          boards: nextBoards,
          lastEventText: `${playerName(players, action.playerId)} locked in ${pb.pegsLeft} peg(s) left.`
        },
        sfx: ['reveal'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'JUMP_PEG') {
      if (pb.finished) throw new Error('Your run is already finished.');
      const legal = getPegMoves(pb.board);
      const move = legal.find(
        (m) =>
          m.fromR === payload.fromR &&
          m.fromC === payload.fromC &&
          m.toR === payload.toR &&
          m.toC === payload.toC
      );
      if (!move) throw new Error('Illegal peg jump.');

      const nextGrid = cloneBoard(pb.board);
      nextGrid[move.fromR][move.fromC] = 0;
      nextGrid[(move.fromR + move.toR) / 2][(move.fromC + move.toC) / 2] = 0;
      nextGrid[move.toR][move.toC] = 1;

      const pegsLeft = countPegs(nextGrid);
      const moreMoves = getPegMoves(nextGrid).length > 0;
      const centerFinish = pegsLeft === 1 && nextGrid[3][3] === 1;
      const nextBoards: Record<string, PlayerPegBoard> = {
        ...state.boards,
        [action.playerId]: {
          playerId: action.playerId,
          board: nextGrid,
          pegsLeft,
          movesMade: pb.movesMade + 1,
          finished: !moreMoves,
          centerFinish
        }
      };

      const allDone = state.playerOrder.every((id) => nextBoards[id]?.finished);
      if (allDone) {
        const winners = rankWinners(nextBoards, state.playerOrder);
        const best = nextBoards[winners[0]];
        return {
          state: {
            ...state,
            phase: 'FINISHED',
            boards: nextBoards,
            winners,
            lastEventText: best.centerFinish
              ? `GENIUS! ${playerName(players, winners[0])} left 1 peg dead center!`
              : `${playerName(players, winners[0])} wins with ${best.pegsLeft} peg(s) left!`
          },
          sfx: ['win'],
          scheduleAlarmMs: null
        };
      }

      return {
        state: {
          ...state,
          boards: nextBoards,
          lastEventText: !moreMoves
            ? `${playerName(players, action.playerId)} stopped with ${pegsLeft} peg(s) left!`
            : `${playerName(players, action.playerId)}: ${pegsLeft} pegs left.`
        },
        sfx: !moreMoves ? ['reveal'] : ['hop'],
        scheduleAlarmMs: null
      };
    }

    throw new Error('Invalid Peg Solitaire action.');
  },

  onPlayerRemoved(state, removedPlayerId) {
    if (state.phase === 'FINISHED') return { state };
    const remaining = state.playerOrder.filter((id) => id !== removedPlayerId);
    if (remaining.length === 0) return { state: { ...state, phase: 'FINISHED', winners: [] } };
    const nextBoards = { ...state.boards };
    delete nextBoards[removedPlayerId];
    const allDone = remaining.every((id) => nextBoards[id]?.finished);
    return {
      state: {
        ...state,
        phase: allDone ? 'FINISHED' : 'PLAYING',
        playerOrder: remaining,
        boards: nextBoards,
        winners: allDone ? rankWinners(nextBoards, remaining) : null
      },
      scheduleAlarmMs: null
    };
  },

  getPublicView(state): PegSolitairePublicView {
    const cloned: Record<string, PlayerPegBoard> = {};
    for (const [k, b] of Object.entries(state.boards)) {
      cloned[k] = { ...b, board: cloneBoard(b.board) };
    }
    return {
      phase: state.phase,
      playerOrder: [...state.playerOrder],
      boards: cloned,
      winners: state.winners ? [...state.winners] : null,
      lastEventText: state.lastEventText
    };
  },

  getPrivateView(state, playerId): PegSolitairePrivateView {
    const b = state.boards[playerId];
    if (!b) return { myBoard: null, legalMoves: [] };
    return {
      myBoard: { ...b, board: cloneBoard(b.board) },
      legalMoves: b.finished ? [] : getPegMoves(b.board)
    };
  },

  getWinners(state) {
    return state.phase === 'FINISHED' ? state.winners ?? [] : null;
  }
};
