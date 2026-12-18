import type { EngineOutput } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import type {
  Chess4CastlingRights,
  Chess4Color,
  Chess4Mode,
  Chess4Piece,
  Chess4PPublicView,
  Chess4PState,
  ChessAction,
  ChessPieceKind,
  ChessPrivateView,
  ChessSettings,
  ChessSquareCoord
} from './types.ts';

export const CHESS4_SIZE = 14;
export const CHESS4_ORDER: Chess4Color[] = ['r', 'b', 'y', 'g'];

export const CHESS4_META: Record<
  Chess4Color,
  { name: string; hex: string; seat: number; team: 0 | 1; side: 'S' | 'W' | 'N' | 'E' }
> = {
  r: { name: 'Red', hex: '#ef4444', seat: 0, team: 0, side: 'S' },
  b: { name: 'Blue', hex: '#3b82f6', seat: 1, team: 1, side: 'W' },
  y: { name: 'Yellow', hex: '#eab308', seat: 2, team: 0, side: 'N' },
  g: { name: 'Green', hex: '#22c55e', seat: 3, team: 1, side: 'E' }
};

const PIECE_VALUE: Record<ChessPieceKind, number> = {
  p: 1,
  n: 3,
  b: 5,
  r: 5,
  q: 9,
  k: 20
};

const PAWN_CFG: Record<
  Chess4Color,
  {
    dr: number;
    dc: number;
    captureOffsets: [number, number][];
    isStart: (r: number, c: number) => boolean;
    isPromo: (r: number, c: number) => boolean;
  }
> = {
  // South -> North
  r: {
    dr: -1,
    dc: 0,
    captureOffsets: [[-1, -1], [-1, 1]],
    isStart: (r) => r === 12,
    isPromo: (r) => r <= 6
  },
  // West -> East
  b: {
    dr: 0,
    dc: 1,
    captureOffsets: [[-1, 1], [1, 1]],
    isStart: (_, c) => c === 1,
    isPromo: (_, c) => c >= 7
  },
  // North -> South
  y: {
    dr: 1,
    dc: 0,
    captureOffsets: [[1, -1], [1, 1]],
    isStart: (r) => r === 1,
    isPromo: (r) => r >= 7
  },
  // East -> West
  g: {
    dr: 0,
    dc: -1,
    captureOffsets: [[-1, -1], [1, -1]],
    isStart: (_, c) => c === 12,
    isPromo: (_, c) => c <= 6
  }
};

export function isValid4PSquare(r: number, c: number): boolean {
  if (r < 0 || r >= CHESS4_SIZE || c < 0 || c >= CHESS4_SIZE) return false;
  const inRowWing = r < 3 || r > 10;
  const inColWing = c < 3 || c > 10;
  return !(inRowWing && inColWing);
}

function areAllies(a: Chess4Color, b: Chess4Color, mode: Chess4Mode): boolean {
  if (a === b) return true;
  if (mode !== 'teams') return false;
  return CHESS4_META[a].team === CHESS4_META[b].team;
}

function cloneBoard(board: (Chess4Piece | null)[][]): (Chess4Piece | null)[][] {
  return board.map((row) => row.map((p) => (p ? { ...p } : null)));
}

function createInitial4PBoard(): (Chess4Piece | null)[][] {
  const board: (Chess4Piece | null)[][] = Array.from({ length: CHESS4_SIZE }, () =>
    Array.from({ length: CHESS4_SIZE }, () => null)
  );
  const backStd: ChessPieceKind[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const backRev: ChessPieceKind[] = ['r', 'n', 'b', 'k', 'q', 'b', 'n', 'r'];

  for (let i = 0; i < 8; i++) {
    const pos = 3 + i;
    // South (Red): Q at c=6, K at c=7
    board[13][pos] = { color: 'r', kind: backStd[i] };
    board[12][pos] = { color: 'r', kind: 'p' };
    // West (Blue): facing East, Q at r=6, K at r=7
    board[pos][0] = { color: 'b', kind: backStd[i] };
    board[pos][1] = { color: 'b', kind: 'p' };
    // North (Yellow): facing South, K at c=6, Q at c=7
    board[0][pos] = { color: 'y', kind: backRev[i] };
    board[1][pos] = { color: 'y', kind: 'p' };
    // East (Green): facing West, K at r=6, Q at r=7
    board[pos][13] = { color: 'g', kind: backRev[i] };
    board[pos][12] = { color: 'g', kind: 'p' };
  }
  return board;
}

function findKing(board: (Chess4Piece | null)[][], color: Chess4Color): ChessSquareCoord | null {
  for (let r = 0; r < CHESS4_SIZE; r++) {
    for (let c = 0; c < CHESS4_SIZE; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.kind === 'k' && !p.dead) return { r, c };
    }
  }
  return null;
}

function isSquareAttackedBy(
  board: (Chess4Piece | null)[][],
  target: ChessSquareCoord,
  byColor: Chess4Color
): boolean {
  const { r, c } = target;
  // Pawns attacking target: reverse of pawn captureOffsets
  const pcfg = PAWN_CFG[byColor];
  for (const [dr, dc] of pcfg.captureOffsets) {
    const pr = r - dr;
    const pc = c - dc;
    if (isValid4PSquare(pr, pc)) {
      const p = board[pr][pc];
      if (p && !p.dead && p.color === byColor && p.kind === 'p') return true;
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
    if (isValid4PSquare(nr, nc)) {
      const p = board[nr][nc];
      if (p && !p.dead && p.color === byColor && p.kind === 'n') return true;
    }
  }
  // King
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const kr = r + dr;
      const kc = c + dc;
      if (isValid4PSquare(kr, kc)) {
        const p = board[kr][kc];
        if (p && !p.dead && p.color === byColor && p.kind === 'k') return true;
      }
    }
  }
  // Orthogonal (rook / queen)
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    let nr = r + dr;
    let nc = c + dc;
    while (isValid4PSquare(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (!p.dead && p.color === byColor && (p.kind === 'r' || p.kind === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  // Diagonal (bishop / queen)
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    let nr = r + dr;
    let nc = c + dc;
    while (isValid4PSquare(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (!p.dead && p.color === byColor && (p.kind === 'b' || p.kind === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  return false;
}

function getCheckingAttackers(
  board: (Chess4Piece | null)[][],
  victim: Chess4Color,
  mode: Chess4Mode,
  eliminated: Record<Chess4Color, boolean>
): Chess4Color[] {
  const king = findKing(board, victim);
  if (!king) return [];
  const attackers: Chess4Color[] = [];
  for (const c of CHESS4_ORDER) {
    if (eliminated[c] || areAllies(c, victim, mode)) continue;
    if (isSquareAttackedBy(board, king, c)) attackers.push(c);
  }
  return attackers;
}

function isInCheck(
  board: (Chess4Piece | null)[][],
  color: Chess4Color,
  mode: Chess4Mode,
  eliminated: Record<Chess4Color, boolean>
): boolean {
  return getCheckingAttackers(board, color, mode, eliminated).length > 0;
}

function isSquareAttackedByEnemies(
  board: (Chess4Piece | null)[][],
  target: ChessSquareCoord,
  victim: Chess4Color,
  mode: Chess4Mode,
  eliminated: Record<Chess4Color, boolean>
): boolean {
  for (const c of CHESS4_ORDER) {
    if (eliminated[c] || areAllies(c, victim, mode)) continue;
    if (isSquareAttackedBy(board, target, c)) return true;
  }
  return false;
}

function canOccupy(
  target: Chess4Piece | null,
  mover: Chess4Color,
  mode: Chess4Mode
): boolean {
  if (!target) return true;
  if (target.dead) return true;
  return !areAllies(target.color, mover, mode);
}

interface Raw4PMove {
  from: ChessSquareCoord;
  to: ChessSquareCoord;
  needsPromotion: boolean;
  isCastle?: 'K' | 'Q';
}

function getCastleDefs(color: Chess4Color): {
  side: 'K' | 'Q';
  kingFrom: ChessSquareCoord;
  kingTo: ChessSquareCoord;
  rookFrom: ChessSquareCoord;
  rookTo: ChessSquareCoord;
  emptySquares: ChessSquareCoord[];
  passThrough: ChessSquareCoord[];
}[] {
  // King always moves 2 squares toward rook; rook jumps next to king
  switch (color) {
    case 'r': // row 13, K at 7, R at 10 (K-side) and 3 (Q-side)
      return [
        {
          side: 'K',
          kingFrom: { r: 13, c: 7 },
          kingTo: { r: 13, c: 9 },
          rookFrom: { r: 13, c: 10 },
          rookTo: { r: 13, c: 8 },
          emptySquares: [{ r: 13, c: 8 }, { r: 13, c: 9 }],
          passThrough: [{ r: 13, c: 8 }, { r: 13, c: 9 }]
        },
        {
          side: 'Q',
          kingFrom: { r: 13, c: 7 },
          kingTo: { r: 13, c: 5 },
          rookFrom: { r: 13, c: 3 },
          rookTo: { r: 13, c: 6 },
          emptySquares: [{ r: 13, c: 4 }, { r: 13, c: 5 }, { r: 13, c: 6 }],
          passThrough: [{ r: 13, c: 6 }, { r: 13, c: 5 }]
        }
      ];
    case 'b': // col 0, K at r=7, R at r=10 (K-side) and r=3 (Q-side)
      return [
        {
          side: 'K',
          kingFrom: { r: 7, c: 0 },
          kingTo: { r: 9, c: 0 },
          rookFrom: { r: 10, c: 0 },
          rookTo: { r: 8, c: 0 },
          emptySquares: [{ r: 8, c: 0 }, { r: 9, c: 0 }],
          passThrough: [{ r: 8, c: 0 }, { r: 9, c: 0 }]
        },
        {
          side: 'Q',
          kingFrom: { r: 7, c: 0 },
          kingTo: { r: 5, c: 0 },
          rookFrom: { r: 3, c: 0 },
          rookTo: { r: 6, c: 0 },
          emptySquares: [{ r: 4, c: 0 }, { r: 5, c: 0 }, { r: 6, c: 0 }],
          passThrough: [{ r: 6, c: 0 }, { r: 5, c: 0 }]
        }
      ];
    case 'y': // row 0, K at c=6, R at c=3 (K-side) and c=10 (Q-side)
      return [
        {
          side: 'K',
          kingFrom: { r: 0, c: 6 },
          kingTo: { r: 0, c: 4 },
          rookFrom: { r: 0, c: 3 },
          rookTo: { r: 0, c: 5 },
          emptySquares: [{ r: 0, c: 4 }, { r: 0, c: 5 }],
          passThrough: [{ r: 0, c: 5 }, { r: 0, c: 4 }]
        },
        {
          side: 'Q',
          kingFrom: { r: 0, c: 6 },
          kingTo: { r: 0, c: 8 },
          rookFrom: { r: 0, c: 10 },
          rookTo: { r: 0, c: 7 },
          emptySquares: [{ r: 0, c: 7 }, { r: 0, c: 8 }, { r: 0, c: 9 }],
          passThrough: [{ r: 0, c: 7 }, { r: 0, c: 8 }]
        }
      ];
    case 'g': // col 13, K at r=6, R at r=3 (K-side) and r=10 (Q-side)
      return [
        {
          side: 'K',
          kingFrom: { r: 6, c: 13 },
          kingTo: { r: 4, c: 13 },
          rookFrom: { r: 3, c: 13 },
          rookTo: { r: 5, c: 13 },
          emptySquares: [{ r: 4, c: 13 }, { r: 5, c: 13 }],
          passThrough: [{ r: 5, c: 13 }, { r: 4, c: 13 }]
        },
        {
          side: 'Q',
          kingFrom: { r: 6, c: 13 },
          kingTo: { r: 8, c: 13 },
          rookFrom: { r: 10, c: 13 },
          rookTo: { r: 7, c: 13 },
          emptySquares: [{ r: 7, c: 13 }, { r: 8, c: 13 }, { r: 9, c: 13 }],
          passThrough: [{ r: 7, c: 13 }, { r: 8, c: 13 }]
        }
      ];
  }
}

function generatePseudoMoves(
  board: (Chess4Piece | null)[][],
  color: Chess4Color,
  mode: Chess4Mode,
  castling: Chess4CastlingRights,
  eliminated: Record<Chess4Color, boolean>
): Raw4PMove[] {
  const moves: Raw4PMove[] = [];
  const pcfg = PAWN_CFG[color];

  for (let r = 0; r < CHESS4_SIZE; r++) {
    for (let c = 0; c < CHESS4_SIZE; c++) {
      const p = board[r][c];
      if (!p || p.dead || p.color !== color) continue;

      if (p.kind === 'p') {
        const nr = r + pcfg.dr;
        const nc = c + pcfg.dc;
        if (isValid4PSquare(nr, nc) && !board[nr][nc]) {
          moves.push({
            from: { r, c },
            to: { r: nr, c: nc },
            needsPromotion: pcfg.isPromo(nr, nc)
          });
          if (pcfg.isStart(r, c)) {
            const nr2 = r + pcfg.dr * 2;
            const nc2 = c + pcfg.dc * 2;
            if (isValid4PSquare(nr2, nc2) && !board[nr2][nc2]) {
              moves.push({
                from: { r, c },
                to: { r: nr2, c: nc2 },
                needsPromotion: false
              });
            }
          }
        }
        for (const [cdr, cdc] of pcfg.captureOffsets) {
          const cr = r + cdr;
          const cc = c + cdc;
          if (!isValid4PSquare(cr, cc)) continue;
          const target = board[cr][cc];
          if (target && (target.dead || !areAllies(target.color, color, mode))) {
            moves.push({
              from: { r, c },
              to: { r: cr, c: cc },
              needsPromotion: pcfg.isPromo(cr, cc)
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
          if (isValid4PSquare(nr, nc) && canOccupy(board[nr][nc], color, mode)) {
            moves.push({ from: { r, c }, to: { r: nr, c: nc }, needsPromotion: false });
          }
        }
      } else if (p.kind === 'b' || p.kind === 'r' || p.kind === 'q') {
        const dirs: [number, number][] = [];
        if (p.kind === 'b' || p.kind === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        if (p.kind === 'r' || p.kind === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (isValid4PSquare(nr, nc)) {
            const target = board[nr][nc];
            if (!target) {
              moves.push({ from: { r, c }, to: { r: nr, c: nc }, needsPromotion: false });
            } else {
              if (target.dead || !areAllies(target.color, color, mode)) {
                moves.push({ from: { r, c }, to: { r: nr, c: nc }, needsPromotion: false });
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
            if (isValid4PSquare(nr, nc) && canOccupy(board[nr][nc], color, mode)) {
              moves.push({ from: { r, c }, to: { r: nr, c: nc }, needsPromotion: false });
            }
          }
        }
      }
    }
  }

  // Castling
  if (!isInCheck(board, color, mode, eliminated)) {
    for (const def of getCastleDefs(color)) {
      if (!castling[color][def.side]) continue;
      const kp = board[def.kingFrom.r][def.kingFrom.c];
      const rp = board[def.rookFrom.r][def.rookFrom.c];
      if (!kp || kp.dead || kp.color !== color || kp.kind !== 'k') continue;
      if (!rp || rp.dead || rp.color !== color || rp.kind !== 'r') continue;
      if (def.emptySquares.some((sq) => board[sq.r][sq.c] !== null)) continue;
      if (def.passThrough.some((sq) => isSquareAttackedByEnemies(board, sq, color, mode, eliminated))) {
        continue;
      }
      moves.push({
        from: def.kingFrom,
        to: def.kingTo,
        needsPromotion: false,
        isCastle: def.side
      });
    }
  }

  return moves;
}

function applyRawMove(
  board: (Chess4Piece | null)[][],
  mv: Raw4PMove,
  color: Chess4Color,
  promotion?: ChessPieceKind
): { nextBoard: (Chess4Piece | null)[][]; captured: Chess4Piece | null } {
  const nextBoard = cloneBoard(board);
  const piece = nextBoard[mv.from.r][mv.from.c]!;
  const captured = nextBoard[mv.to.r][mv.to.c];

  nextBoard[mv.from.r][mv.from.c] = null;
  nextBoard[mv.to.r][mv.to.c] = {
    color: piece.color,
    kind: mv.needsPromotion ? promotion ?? 'q' : piece.kind
  };

  if (mv.isCastle) {
    const def = getCastleDefs(color).find((d) => d.side === mv.isCastle);
    if (def) {
      const rook = nextBoard[def.rookFrom.r][def.rookFrom.c];
      nextBoard[def.rookFrom.r][def.rookFrom.c] = null;
      nextBoard[def.rookTo.r][def.rookTo.c] = rook;
    }
  }

  return { nextBoard, captured };
}

export function get4PLegalMoves(state: Chess4PState, color: Chess4Color): Raw4PMove[] {
  if (state.eliminated[color] || state.phase === 'FINISHED') return [];
  const pseudo = generatePseudoMoves(
    state.board,
    color,
    state.mode,
    state.castling,
    state.eliminated
  );
  return pseudo.filter((mv) => {
    const { nextBoard } = applyRawMove(state.board, mv, color, 'q');
    return !isInCheck(nextBoard, color, state.mode, state.eliminated);
  });
}

function freezePlayerPieces(board: (Chess4Piece | null)[][], color: Chess4Color) {
  for (let r = 0; r < CHESS4_SIZE; r++) {
    for (let c = 0; c < CHESS4_SIZE; c++) {
      const p = board[r][c];
      if (p && p.color === color) {
        board[r][c] = { ...p, dead: true };
      }
    }
  }
}

function checkWinCondition(state: Chess4PState): string[] | null {
  const alive = CHESS4_ORDER.filter((c) => !state.eliminated[c]);
  if (state.mode === 'teams') {
    const team0Alive = !state.eliminated.r || !state.eliminated.y;
    const team1Alive = !state.eliminated.b || !state.eliminated.g;
    if (!team0Alive) {
      return [state.playerIds[1], state.playerIds[3]];
    }
    if (!team1Alive) {
      return [state.playerIds[0], state.playerIds[2]];
    }
  } else {
    if (alive.length <= 1) {
      if (alive.length === 1) {
        return [state.playerIds[CHESS4_META[alive[0]].seat]];
      }
      // Fallback: highest score
      const sorted = [...CHESS4_ORDER].sort((a, b) => state.scores[b] - state.scores[a]);
      return [state.playerIds[CHESS4_META[sorted[0]].seat]];
    }
  }
  if (state.halfmoveClock >= 160) {
    // Score tiebreak draw limit
    if (state.mode === 'teams') {
      const s0 = state.scores.r + state.scores.y;
      const s1 = state.scores.b + state.scores.g;
      return s0 >= s1
        ? [state.playerIds[0], state.playerIds[2]]
        : [state.playerIds[1], state.playerIds[3]];
    }
    const sorted = [...CHESS4_ORDER].sort((a, b) => state.scores[b] - state.scores[a]);
    return [state.playerIds[CHESS4_META[sorted[0]].seat]];
  }
  return null;
}

function advanceTurn(state: Chess4PState, eventParts: string[]) {
  const win = checkWinCondition(state);
  if (win) {
    state.phase = 'FINISHED';
    state.winners = win;
    state.inCheck = false;
    state.lastEventText = `${eventParts.join(' • ')} • Game Over!`;
    return;
  }

  let idx = CHESS4_ORDER.indexOf(state.turn);
  for (let tries = 0; tries < 4; tries++) {
    idx = (idx + 1) % 4;
    const candidate = CHESS4_ORDER[idx];
    if (state.eliminated[candidate]) continue;

    const attackers = getCheckingAttackers(state.board, candidate, state.mode, state.eliminated);
    const legal = get4PLegalMoves({ ...state, turn: candidate }, candidate);

    if (legal.length === 0) {
      // Checkmate or stalemate eliminates the player and freezes their army in dead grey
      state.eliminated[candidate] = true;
      freezePlayerPieces(state.board, candidate);
      if (attackers.length > 0) {
        const credit = attackers[0];
        state.scores[credit] += PIECE_VALUE.k;
        eventParts.push(`${CHESS4_META[candidate].name} checkmated (+20 to ${CHESS4_META[credit].name})`);
      } else {
        eventParts.push(`${CHESS4_META[candidate].name} stalemated & eliminated`);
      }

      const afterElim = checkWinCondition(state);
      if (afterElim) {
        state.phase = 'FINISHED';
        state.winners = afterElim;
        state.inCheck = false;
        state.lastEventText = `${eventParts.join(' • ')} • Victory!`;
        return;
      }
      continue;
    }

    state.turn = candidate;
    state.inCheck = attackers.length > 0;
    if (state.inCheck) eventParts.push(`${CHESS4_META[candidate].name} in CHECK!`);
    state.lastEventText = eventParts.join(' • ');
    return;
  }

  // Safety fallback
  const fallbackWin = checkWinCondition(state);
  state.phase = 'FINISHED';
  state.winners = fallbackWin ?? [state.playerIds[0]];
  state.inCheck = false;
  state.lastEventText = eventParts.join(' • ');
}

function toCoordLabel(sq: ChessSquareCoord): string {
  const file = String.fromCharCode(97 + sq.c);
  return `${file}${14 - sq.r}`;
}

export function create4PState(
  players: Player[],
  settings: ChessSettings
): EngineOutput<Chess4PState> {
  const ids = [
    players[0]?.id ?? 'p1',
    players[1]?.id ?? 'p2',
    players[2]?.id ?? 'p3',
    players[3]?.id ?? 'p4'
  ] as [string, string, string, string];
  const mode: Chess4Mode = settings.fourPlayerMode === 'teams' ? 'teams' : 'ffa';

  const state: Chess4PState = {
    variant: '4p',
    mode,
    settings,
    phase: 'PLAYING',
    playerIds: ids,
    board: createInitial4PBoard(),
    turn: 'r',
    castling: {
      r: { K: true, Q: true },
      b: { K: true, Q: true },
      y: { K: true, Q: true },
      g: { K: true, Q: true }
    },
    eliminated: { r: false, b: false, y: false, g: false },
    scores: { r: 0, b: 0, y: 0, g: 0 },
    capturedBy: { r: [], b: [], y: [], g: [] },
    halfmoveClock: 0,
    lastMove: null,
    inCheck: false,
    lastEventText:
      mode === 'teams'
        ? '2v2 Teams: Red+Yellow vs Blue+Green • Red to move'
        : '4-Player FFA • Red to move',
    recentMoves: [],
    winners: null,
    isDraw: false
  };

  return { state, sfx: ['start'] };
}

export function reduce4P(
  state: Chess4PState,
  action: { playerId: string; payload: ChessAction }
): EngineOutput<Chess4PState> {
  if (state.phase === 'FINISHED') throw new Error('Game is already finished.');
  if (action.payload.type !== 'MOVE_PIECE') throw new Error('Invalid chess action.');

  const color = state.turn;
  const seatId = state.playerIds[CHESS4_META[color].seat];
  if (action.playerId !== seatId) throw new Error('Not your turn.');

  const { from, to, promotion } = action.payload;
  const legal = get4PLegalMoves(state, color);
  const mv = legal.find(
    (m) => m.from.r === from.r && m.from.c === from.c && m.to.r === to.r && m.to.c === to.c
  );
  if (!mv) throw new Error('Illegal move.');

  const next: Chess4PState = {
    ...state,
    board: cloneBoard(state.board),
    castling: {
      r: { ...state.castling.r },
      b: { ...state.castling.b },
      y: { ...state.castling.y },
      g: { ...state.castling.g }
    },
    eliminated: { ...state.eliminated },
    scores: { ...state.scores },
    capturedBy: {
      r: [...state.capturedBy.r],
      b: [...state.capturedBy.b],
      y: [...state.capturedBy.y],
      g: [...state.capturedBy.g]
    },
    recentMoves: [...state.recentMoves]
  };

  const movingPiece = next.board[from.r][from.c]!;
  const promoKind: ChessPieceKind =
    promotion && ['q', 'r', 'b', 'n'].includes(promotion) ? promotion : 'q';
  const { nextBoard, captured } = applyRawMove(next.board, mv, color, promoKind);
  next.board = nextBoard;
  next.lastMove = { from, to, color };

  // Update castling rights
  if (movingPiece.kind === 'k') {
    next.castling[color].K = false;
    next.castling[color].Q = false;
  }
  for (const c of CHESS4_ORDER) {
    for (const def of getCastleDefs(c)) {
      if (
        (from.r === def.rookFrom.r && from.c === def.rookFrom.c) ||
        (to.r === def.rookFrom.r && to.c === def.rookFrom.c)
      ) {
        next.castling[c][def.side] = false;
      }
    }
  }

  const eventParts: string[] = [];
  const label = `${CHESS4_META[color].name}: ${movingPiece.kind === 'p' ? '' : movingPiece.kind.toUpperCase()}${toCoordLabel(from)}→${toCoordLabel(to)}${mv.needsPromotion ? `=${promoKind.toUpperCase()}` : ''}`;
  eventParts.push(label);
  next.recentMoves = [...next.recentMoves.slice(-7), label];

  if (captured || movingPiece.kind === 'p') {
    next.halfmoveClock = 0;
  } else {
    next.halfmoveClock += 1;
  }

  if (captured) {
    if (!captured.dead) {
      next.scores[color] += PIECE_VALUE[captured.kind];
      next.capturedBy[color].push(captured.kind);
      if (captured.kind === 'k') {
        next.eliminated[captured.color] = true;
        freezePlayerPieces(next.board, captured.color);
        eventParts.push(`${CHESS4_META[captured.color].name} king captured!`);
      }
    }
  }

  advanceTurn(next, eventParts);

  const sfx: SfxCue[] =
    next.phase === 'FINISHED'
      ? ['win']
      : captured
      ? ['capture', 'turn']
      : next.inCheck
      ? ['bomb_tick', 'turn']
      : ['hop', 'turn'];
  return { state: next, sfx };
}

export function on4PForceSkip(state: Chess4PState): EngineOutput<Chess4PState> {
  if (state.phase === 'FINISHED') return { state };
  const next: Chess4PState = {
    ...state,
    board: cloneBoard(state.board),
    eliminated: { ...state.eliminated },
    scores: { ...state.scores }
  };
  advanceTurn(next, [`${CHESS4_META[state.turn].name} skipped`]);
  return { state: next, sfx: ['turn'] };
}

export function on4PPlayerRemoved(
  state: Chess4PState,
  removedId: string
): EngineOutput<Chess4PState> {
  if (state.phase === 'FINISHED') return { state };
  const seat = state.playerIds.indexOf(removedId);
  if (seat === -1) return { state };
  const color = CHESS4_ORDER[seat];
  if (state.eliminated[color]) return { state };

  const next: Chess4PState = {
    ...state,
    board: cloneBoard(state.board),
    eliminated: { ...state.eliminated, [color]: true },
    scores: { ...state.scores }
  };
  freezePlayerPieces(next.board, color);
  const win = checkWinCondition(next);
  if (win) {
    next.phase = 'FINISHED';
    next.winners = win;
    next.inCheck = false;
    next.lastEventText = `${CHESS4_META[color].name} left • Victory!`;
    return { state: next, sfx: ['win'] };
  }
  if (next.turn === color) {
    advanceTurn(next, [`${CHESS4_META[color].name} resigned`]);
  } else {
    next.lastEventText = `${CHESS4_META[color].name} resigned`;
  }
  return { state: next, sfx: ['leave'] };
}

export function get4PPublicView(state: Chess4PState): Chess4PPublicView {
  return {
    variant: '4p',
    mode: state.mode,
    phase: state.phase,
    playerIds: state.playerIds,
    currentPlayerId: state.playerIds[CHESS4_META[state.turn].seat],
    board: state.board,
    turn: state.turn,
    eliminated: state.eliminated,
    scores: state.scores,
    capturedBy: state.capturedBy,
    lastMove: state.lastMove,
    inCheck: state.inCheck,
    winnerId: state.winners?.[0] ?? null,
    winners: state.winners,
    isDraw: state.isDraw,
    lastEventText: state.lastEventText,
    recentMoves: state.recentMoves
  };
}

export function get4PPrivateView(state: Chess4PState, playerId: string): ChessPrivateView {
  const seat = state.playerIds.indexOf(playerId);
  const myColor = seat >= 0 ? CHESS4_ORDER[seat] : null;
  const isMyTurn = Boolean(myColor && state.phase === 'PLAYING' && state.turn === myColor);
  const legalMoves = isMyTurn && myColor ? get4PLegalMoves(state, myColor) : [];
  return {
    variant: '4p',
    myColor,
    isMyTurn,
    eliminated: myColor ? state.eliminated[myColor] : false,
    highlightLegal: state.settings.highlightLegal,
    legalMoves: legalMoves.map((m) => ({
      from: m.from,
      to: m.to,
      needsPromotion: m.needsPromotion
    }))
  };
}

export function get4PWinners(state: Chess4PState): string[] | null {
  return state.winners;
}
