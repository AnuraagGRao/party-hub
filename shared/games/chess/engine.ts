import type { GameEngineModule } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import {
  create4PState,
  get4PPrivateView,
  get4PPublicView,
  get4PWinners,
  on4PForceSkip,
  on4PPlayerRemoved,
  reduce4P
} from './fourPlayer.ts';
import type {
  Chess2PState,
  ChessAction,
  ChessCastlingRights,
  ChessColor,
  ChessMove,
  ChessPiece,
  ChessPieceKind,
  ChessPrivateView,
  ChessPublicView,
  ChessSettings,
  ChessSquareCoord,
  ChessState
} from './types.ts';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function cloneBoard(board: (ChessPiece | null)[][]): (ChessPiece | null)[][] {
  return board.map((row) => row.map((p) => (p ? { ...p } : null)));
}

function createInitialBoard(): (ChessPiece | null)[][] {
  const back: ChessPieceKind[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board: (ChessPiece | null)[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => null)
  );
  for (let c = 0; c < 8; c++) {
    board[0][c] = { color: 'b', kind: back[c] };
    board[1][c] = { color: 'b', kind: 'p' };
    board[6][c] = { color: 'w', kind: 'p' };
    board[7][c] = { color: 'w', kind: back[c] };
  }
  return board;
}

function toAlg(coord: ChessSquareCoord): string {
  return `${FILES[coord.c]}${8 - coord.r}`;
}

function findKing(board: (ChessPiece | null)[][], color: ChessColor): ChessSquareCoord | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.kind === 'k') return { r, c };
    }
  }
  return null;
}

function isSquareAttacked(
  board: (ChessPiece | null)[][],
  target: ChessSquareCoord,
  byColor: ChessColor
): boolean {
  const { r, c } = target;
  // Pawns
  const pawnDir = byColor === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) {
    const pr = r + pawnDir;
    const pc = c + dc;
    if (inBounds(pr, pc)) {
      const p = board[pr][pc];
      if (p && p.color === byColor && p.kind === 'p') return true;
    }
  }
  // Knights
  const knightSteps = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1]
  ];
  for (const [dr, dc] of knightSteps) {
    const nr = r + dr;
    const nc = c + dc;
    if (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.kind === 'n') return true;
    }
  }
  // King
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const kr = r + dr;
      const kc = c + dc;
      if (inBounds(kr, kc)) {
        const p = board[kr][kc];
        if (p && p.color === byColor && p.kind === 'k') return true;
      }
    }
  }
  // Orthogonal (rook/queen)
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.kind === 'r' || p.kind === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  // Diagonal (bishop/queen)
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.kind === 'b' || p.kind === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  return false;
}

function isInCheck(board: (ChessPiece | null)[][], color: ChessColor): boolean {
  const king = findKing(board, color);
  if (!king) return false;
  return isSquareAttacked(board, king, color === 'w' ? 'b' : 'w');
}

interface RawMove {
  from: ChessSquareCoord;
  to: ChessSquareCoord;
  isCapture?: boolean;
  isCastle?: 'K' | 'Q';
  isEnPassant?: boolean;
  needsPromotion?: boolean;
}

function applyRawMove(
  board: (ChessPiece | null)[][],
  move: RawMove,
  promo: ChessPieceKind = 'q'
): (ChessPiece | null)[][] {
  const next = cloneBoard(board);
  const piece = next[move.from.r][move.from.c];
  if (!piece) return next;
  next[move.from.r][move.from.c] = null;

  if (move.isEnPassant) {
    next[move.from.r][move.to.c] = null;
  }

  if (move.isCastle === 'K') {
    const row = move.from.r;
    next[row][5] = next[row][7];
    next[row][7] = null;
  } else if (move.isCastle === 'Q') {
    const row = move.from.r;
    next[row][3] = next[row][0];
    next[row][0] = null;
  }

  next[move.to.r][move.to.c] = move.needsPromotion
    ? { color: piece.color, kind: promo }
    : piece;
  return next;
}

export function getLegalMovesForState(
  board: (ChessPiece | null)[][],
  turn: ChessColor,
  castling: ChessCastlingRights,
  enPassant: ChessSquareCoord | null
): RawMove[] {
  const moves: RawMove[] = [];
  const enemy: ChessColor = turn === 'w' ? 'b' : 'w';

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== turn) continue;
      const from = { r, c };

      if (p.kind === 'p') {
        const dir = turn === 'w' ? -1 : 1;
        const startRow = turn === 'w' ? 6 : 1;
        const promoRow = turn === 'w' ? 0 : 7;

        const r1 = r + dir;
        if (inBounds(r1, c) && !board[r1][c]) {
          moves.push({ from, to: { r: r1, c }, needsPromotion: r1 === promoRow });
          const r2 = r + dir * 2;
          if (r === startRow && inBounds(r2, c) && !board[r2][c]) {
            moves.push({ from, to: { r: r2, c } });
          }
        }
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (!inBounds(r1, nc)) continue;
          const target = board[r1][nc];
          if (target && target.color === enemy) {
            moves.push({
              from,
              to: { r: r1, c: nc },
              isCapture: true,
              needsPromotion: r1 === promoRow
            });
          } else if (enPassant && enPassant.r === r1 && enPassant.c === nc) {
            moves.push({
              from,
              to: { r: r1, c: nc },
              isCapture: true,
              isEnPassant: true
            });
          }
        }
      } else if (p.kind === 'n') {
        for (const [dr, dc] of [
          [-2, -1], [-2, 1], [-1, -2], [-1, 2],
          [1, -2], [1, 2], [2, -1], [2, 1]
        ]) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const t = board[nr][nc];
          if (!t || t.color === enemy) {
            moves.push({ from, to: { r: nr, c: nc }, isCapture: Boolean(t) });
          }
        }
      } else if (p.kind === 'b' || p.kind === 'r' || p.kind === 'q') {
        const dirs: [number, number][] = [];
        if (p.kind === 'b' || p.kind === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        if (p.kind === 'r' || p.kind === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (inBounds(nr, nc)) {
            const t = board[nr][nc];
            if (!t) {
              moves.push({ from, to: { r: nr, c: nc } });
            } else {
              if (t.color === enemy) {
                moves.push({ from, to: { r: nr, c: nc }, isCapture: true });
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      } else if (p.kind === 'k') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const t = board[nr][nc];
            if (!t || t.color === enemy) {
              moves.push({ from, to: { r: nr, c: nc }, isCapture: Boolean(t) });
            }
          }
        }
        // Castling
        const homeRow = turn === 'w' ? 7 : 0;
        if (r === homeRow && c === 4 && !isInCheck(board, turn)) {
          const canK = turn === 'w' ? castling.wK : castling.bK;
          const canQ = turn === 'w' ? castling.wQ : castling.bQ;
          if (
            canK &&
            board[homeRow][7]?.kind === 'r' &&
            board[homeRow][7]?.color === turn &&
            !board[homeRow][5] &&
            !board[homeRow][6] &&
            !isSquareAttacked(board, { r: homeRow, c: 5 }, enemy) &&
            !isSquareAttacked(board, { r: homeRow, c: 6 }, enemy)
          ) {
            moves.push({ from, to: { r: homeRow, c: 6 }, isCastle: 'K' });
          }
          if (
            canQ &&
            board[homeRow][0]?.kind === 'r' &&
            board[homeRow][0]?.color === turn &&
            !board[homeRow][1] &&
            !board[homeRow][2] &&
            !board[homeRow][3] &&
            !isSquareAttacked(board, { r: homeRow, c: 3 }, enemy) &&
            !isSquareAttacked(board, { r: homeRow, c: 2 }, enemy)
          ) {
            moves.push({ from, to: { r: homeRow, c: 2 }, isCastle: 'Q' });
          }
        }
      }
    }
  }

  return moves.filter((m) => !isInCheck(applyRawMove(board, m), turn));
}

function isInsufficientMaterial(board: (ChessPiece | null)[][]): boolean {
  const pieces: ChessPiece[] = [];
  for (const row of board) {
    for (const p of row) {
      if (p && p.kind !== 'k') pieces.push(p);
    }
  }
  if (pieces.length === 0) return true;
  if (pieces.length === 1 && (pieces[0].kind === 'n' || pieces[0].kind === 'b')) return true;
  return false;
}

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Player';
}

export const chessEngine: GameEngineModule<
  ChessState,
  ChessPublicView,
  ChessPrivateView,
  ChessAction,
  ChessSettings
> = {
  id: 'chess',
  name: 'Chess',
  tagline: 'Classic 8×8 or 4-Player 14×14 Cross',
  description:
    '2 players launch classic 8×8 Chess; 3–4 players unlock the 14×14 Four-Player Cross board with FFA or 2v2 Teams, dead-grey checkmate blockers, and legal-move hints.',
  category: 'board',
  accentColor: '#eab308',
  minPlayers: 2,
  maxPlayers: 4,
  defaultSettings: {
    highlightLegal: true,
    fourPlayerMode: 'ffa'
  },
  settingsSchema: [
    {
      key: 'highlightLegal',
      label: 'Show Legal Moves on Phone',
      type: 'boolean'
    },
    {
      key: 'fourPlayerMode',
      label: '4-Player Mode (3–4P)',
      type: 'select',
      options: [
        { label: 'Free-For-All (Last King Standing)', value: 'ffa' },
        { label: '2v2 Teams (Opposite Allies)', value: 'teams' }
      ]
    }
  ],

  createInitialState(players, settings) {
    const mergedSettings: ChessSettings = {
      highlightLegal: settings?.highlightLegal ?? true,
      fourPlayerMode: settings?.fourPlayerMode === 'teams' ? 'teams' : 'ffa'
    };
    if (players.length >= 3) {
      return create4PState(players, mergedSettings);
    }
    const white = players[0]?.id ?? 'p_1';
    const black = players[1]?.id ?? 'p_2';
    return {
      state: {
        variant: '2p',
        settings: mergedSettings,
        phase: 'PLAYING',
        playerIds: [white, black],
        board: createInitialBoard(),
        turn: 'w',
        castling: { wK: true, wQ: true, bK: true, bQ: true },
        enPassant: null,
        halfmoveClock: 0,
        capturedByWhite: [],
        capturedByBlack: [],
        moveHistory: [],
        lastMove: null,
        inCheck: false,
        winnerId: null,
        isDraw: false,
        lastEventText: `${playerName(players, white)} (White) moves first.`
      } satisfies Chess2PState,
      sfx: ['start', 'turn'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players) {
    if (state.variant === '4p') {
      return reduce4P(state, action);
    }
    if (state.phase === 'FINISHED') {
      throw new Error('Match has already finished.');
    }
    const payload = action.payload;
    if (!payload || payload.type !== 'MOVE_PIECE') {
      throw new Error('Invalid Chess action.');
    }
    const activeId = state.turn === 'w' ? state.playerIds[0] : state.playerIds[1];
    if (action.playerId !== activeId) {
      throw new Error('Wait for your turn.');
    }

    const legal = getLegalMovesForState(
      state.board,
      state.turn,
      state.castling,
      state.enPassant
    );
    const match = legal.find(
      (m) =>
        m.from.r === payload.from?.r &&
        m.from.c === payload.from?.c &&
        m.to.r === payload.to?.r &&
        m.to.c === payload.to?.c
    );
    if (!match) {
      throw new Error('Illegal chess move.');
    }

    const movingPiece = state.board[match.from.r][match.from.c]!;
    const promo: ChessPieceKind =
      payload.promotion && ['q', 'r', 'b', 'n'].includes(payload.promotion)
        ? payload.promotion
        : 'q';

    const capturedPiece = match.isEnPassant
      ? state.board[match.from.r][match.to.c]
      : state.board[match.to.r][match.to.c];

    const nextBoard = applyRawMove(state.board, match, promo);

    // Update castling rights
    const nextCastling: ChessCastlingRights = { ...state.castling };
    if (movingPiece.kind === 'k') {
      if (movingPiece.color === 'w') {
        nextCastling.wK = false;
        nextCastling.wQ = false;
      } else {
        nextCastling.bK = false;
        nextCastling.bQ = false;
      }
    }
    if (match.from.r === 7 && match.from.c === 0) nextCastling.wQ = false;
    if (match.from.r === 7 && match.from.c === 7) nextCastling.wK = false;
    if (match.from.r === 0 && match.from.c === 0) nextCastling.bQ = false;
    if (match.from.r === 0 && match.from.c === 7) nextCastling.bK = false;
    if (match.to.r === 7 && match.to.c === 0) nextCastling.wQ = false;
    if (match.to.r === 7 && match.to.c === 7) nextCastling.wK = false;
    if (match.to.r === 0 && match.to.c === 0) nextCastling.bQ = false;
    if (match.to.r === 0 && match.to.c === 7) nextCastling.bK = false;

    // En passant square
    const nextEnPassant: ChessSquareCoord | null =
      movingPiece.kind === 'p' && Math.abs(match.to.r - match.from.r) === 2
        ? { r: (match.from.r + match.to.r) / 2, c: match.from.c }
        : null;

    const capturedByWhite = [...state.capturedByWhite];
    const capturedByBlack = [...state.capturedByBlack];
    if (capturedPiece) {
      if (state.turn === 'w') capturedByWhite.push(capturedPiece.kind);
      else capturedByBlack.push(capturedPiece.kind);
    }

    const nextTurn: ChessColor = state.turn === 'w' ? 'b' : 'w';
    const nextInCheck = isInCheck(nextBoard, nextTurn);
    const nextLegal = getLegalMovesForState(
      nextBoard,
      nextTurn,
      nextCastling,
      nextEnPassant
    );
    const nextHalfmove =
      movingPiece.kind === 'p' || capturedPiece ? 0 : state.halfmoveClock + 1;

    const baseNote = match.isCastle === 'K'
      ? 'O-O'
      : match.isCastle === 'Q'
      ? 'O-O-O'
      : `${movingPiece.kind === 'p' ? '' : movingPiece.kind.toUpperCase()}${toAlg(match.from)}${capturedPiece ? '×' : '-'}${toAlg(match.to)}${match.needsPromotion ? `=${promo.toUpperCase()}` : ''}`;
    const notation = `${baseNote}${nextInCheck ? (nextLegal.length === 0 ? '#' : '+') : ''}`;

    const recordedMove: ChessMove = {
      from: match.from,
      to: match.to,
      promotion: match.needsPromotion ? promo : undefined,
      isCapture: Boolean(capturedPiece),
      isCastle: match.isCastle,
      isEnPassant: match.isEnPassant,
      notation
    };

    const nextHistory = [...state.moveHistory, recordedMove];
    const moverName = playerName(players, activeId);
    const nextName = playerName(
      players,
      nextTurn === 'w' ? state.playerIds[0] : state.playerIds[1]
    );

    if (nextLegal.length === 0 && nextInCheck) {
      return {
        state: {
          ...state,
          phase: 'FINISHED',
          board: nextBoard,
          turn: nextTurn,
          castling: nextCastling,
          enPassant: nextEnPassant,
          halfmoveClock: nextHalfmove,
          capturedByWhite,
          capturedByBlack,
          moveHistory: nextHistory,
          lastMove: { from: match.from, to: match.to },
          inCheck: true,
          winnerId: activeId,
          isDraw: false,
          lastEventText: `Checkmate! ${moverName} wins with ${notation}!`
        },
        sfx: ['capture', 'win'],
        scheduleAlarmMs: null
      };
    }

    if (
      nextLegal.length === 0 ||
      isInsufficientMaterial(nextBoard) ||
      nextHalfmove >= 100
    ) {
      return {
        state: {
          ...state,
          phase: 'FINISHED',
          board: nextBoard,
          turn: nextTurn,
          castling: nextCastling,
          enPassant: nextEnPassant,
          halfmoveClock: nextHalfmove,
          capturedByWhite,
          capturedByBlack,
          moveHistory: nextHistory,
          lastMove: { from: match.from, to: match.to },
          inCheck: nextInCheck,
          winnerId: null,
          isDraw: true,
          lastEventText:
            nextLegal.length === 0
              ? 'Stalemate — match drawn!'
              : nextHalfmove >= 100
              ? '50-move rule — match drawn!'
              : 'Insufficient material — match drawn!'
        },
        sfx: ['reveal'],
        scheduleAlarmMs: null
      };
    }

    return {
      state: {
        ...state,
        board: nextBoard,
        turn: nextTurn,
        castling: nextCastling,
        enPassant: nextEnPassant,
        halfmoveClock: nextHalfmove,
        capturedByWhite,
        capturedByBlack,
        moveHistory: nextHistory,
        lastMove: { from: match.from, to: match.to },
        inCheck: nextInCheck,
        lastEventText: nextInCheck
          ? `${moverName} played ${notation} — CHECK on ${nextName}!`
          : `${moverName} played ${notation}. ${nextName}'s turn.`
      },
      sfx: capturedPiece ? ['capture', 'turn'] : ['hop', 'turn'],
      scheduleAlarmMs: null
    };
  },

  onForceSkip(state) {
    if (state.variant === '4p') {
      return on4PForceSkip(state);
    }
    return { state };
  },

  onPlayerRemoved(state, removedPlayerId, players) {
    if (state.variant === '4p') {
      return on4PPlayerRemoved(state, removedPlayerId);
    }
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

  getPublicView(state): ChessPublicView {
    if (state.variant === '4p') {
      return get4PPublicView(state);
    }
    return {
      variant: '2p',
      phase: state.phase,
      playerIds: [...state.playerIds] as [string, string],
      currentPlayerId: state.turn === 'w' ? state.playerIds[0] : state.playerIds[1],
      board: cloneBoard(state.board),
      turn: state.turn,
      capturedByWhite: [...state.capturedByWhite],
      capturedByBlack: [...state.capturedByBlack],
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      moveCount: state.moveHistory.length,
      inCheck: state.inCheck,
      winnerId: state.winnerId,
      isDraw: state.isDraw,
      lastEventText: state.lastEventText,
      recentMoves: state.moveHistory.slice(-8).map((m) => m.notation)
    };
  },

  getPrivateView(state, playerId): ChessPrivateView {
    if (state.variant === '4p') {
      return get4PPrivateView(state, playerId);
    }
    const myColor: ChessColor | null =
      state.playerIds[0] === playerId
        ? 'w'
        : state.playerIds[1] === playerId
        ? 'b'
        : null;
    const isMyTurn = state.phase === 'PLAYING' && myColor === state.turn;
    const legalMoves = isMyTurn
      ? getLegalMovesForState(
          state.board,
          state.turn,
          state.castling,
          state.enPassant
        ).map((m) => ({
          from: m.from,
          to: m.to,
          needsPromotion: Boolean(m.needsPromotion)
        }))
      : [];
    return {
      variant: '2p',
      myColor,
      isMyTurn,
      highlightLegal: state.settings.highlightLegal,
      legalMoves
    };
  },

  getWinners(state) {
    if (state.variant === '4p') {
      return get4PWinners(state);
    }
    if (state.phase !== 'FINISHED') return null;
    if (state.winnerId) return [state.winnerId];
    return [...state.playerIds];
  }
};
