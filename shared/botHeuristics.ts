import type { BotDifficulty, BotPersonality } from './protocol.ts';
import { MORRIS_ADJ, MORRIS_MILLS } from './games/nine-mens-morris/types.ts';
import { TRAVEL_BOARD } from './games/travel-game/types.ts';
import { MONEY_BOARD } from './games/money-game/types.ts';

function pickRandom<T>(items: T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)];
}

/**
 * Choose among top-scoring candidate moves with controlled noise based on
 * bot difficulty and personality so Easy feels casual, Normal feels fair,
 * and Smart plays sharply.
 */
export function selectScoredMove<T>(
  scored: { item: T; score: number }[],
  difficulty: BotDifficulty,
  personality: BotPersonality,
  rng: () => number
): T {
  if (scored.length === 1) return scored[0].item;
  scored.sort((a, b) => b.score - a.score);

  if (difficulty === 'easy') {
    // Easy bots mix top moves with frequent casual blunders
    if (rng() < 0.55) return pickRandom(scored, rng).item;
    const band = Math.max(2, Math.ceil(scored.length * 0.5));
    return pickRandom(scored.slice(0, band), rng).item;
  }

  if (personality === 'chaotic' && rng() < (difficulty === 'smart' ? 0.14 : 0.3)) {
    const band = Math.min(scored.length, 4);
    return pickRandom(scored.slice(0, band), rng).item;
  }

  const bestScore = scored[0].score;
  const tol = difficulty === 'smart' ? 0.1 : 1.5;
  const top = scored.filter((s) => s.score >= bestScore - tol);
  if (difficulty === 'normal' && rng() < 0.16 && scored.length > 1) {
    return scored[Math.min(1, scored.length - 1)].item;
  }
  return pickRandom(top, rng).item;
}

/* -------------------------------------------------------------------------- */
/*                                 CONNECT 4                                  */
/* -------------------------------------------------------------------------- */

function c4DropRow(board: (string | null)[][], col: number): number {
  for (let r = 5; r >= 0; r--) {
    if (board[r]?.[col] === null) return r;
  }
  return -1;
}

function c4HasWinAt(board: (string | null)[][], row: number, col: number, id: string): boolean {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (const [dr, dc] of dirs) {
    let count = 1;
    for (const sign of [-1, 1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (r >= 0 && r < 6 && c >= 0 && c < 7 && board[r][c] === id) {
        count++;
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (count >= 4) return true;
  }
  return false;
}

function c4EvalBoard(board: (string | null)[][], myId: string, oppId: string): number {
  let score = 0;
  // Center column control
  for (let r = 0; r < 6; r++) {
    if (board[r][3] === myId) score += 6;
    else if (board[r][3] === oppId) score -= 6;
  }
  const scoreWindow = (w: (string | null)[]) => {
    const mine = w.filter((x) => x === myId).length;
    const opp = w.filter((x) => x === oppId).length;
    const empty = w.filter((x) => x === null).length;
    if (mine === 4) return 1000;
    if (opp === 4) return -1000;
    if (mine === 3 && empty === 1) return 22;
    if (mine === 2 && empty === 2) return 5;
    if (opp === 3 && empty === 1) return -28;
    if (opp === 2 && empty === 2) return -6;
    return 0;
  };
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 4; c++) {
      score += scoreWindow([board[r][c], board[r][c + 1], board[r][c + 2], board[r][c + 3]]);
    }
  }
  for (let c = 0; c < 7; c++) {
    for (let r = 0; r < 3; r++) {
      score += scoreWindow([board[r][c], board[r + 1][c], board[r + 2][c], board[r + 3][c]]);
    }
  }
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      score += scoreWindow([board[r][c], board[r + 1][c + 1], board[r + 2][c + 2], board[r + 3][c + 3]]);
      score += scoreWindow([board[r + 3][c], board[r + 2][c + 1], board[r + 1][c + 2], board[r][c + 3]]);
    }
  }
  return score;
}

export function pickConnect4Col(
  board: (string | null)[][],
  myId: string,
  oppId: string,
  difficulty: BotDifficulty,
  personality: BotPersonality,
  rng: () => number
): number {
  const validCols: number[] = [];
  for (let c = 0; c < 7; c++) {
    if (board[0]?.[c] === null) validCols.push(c);
  }
  if (validCols.length === 0) return 3;

  // Immediate win check (always on normal/smart)
  if (difficulty !== 'easy') {
    for (const c of validCols) {
      const r = c4DropRow(board, c);
      if (c4HasWinAt(board, r, c, myId)) return c;
    }
    // Immediate block check
    for (const c of validCols) {
      const r = c4DropRow(board, c);
      if (c4HasWinAt(board, r, c, oppId)) return c;
    }
  }

  const scored = validCols.map((c) => {
    const r = c4DropRow(board, c);
    const clone = board.map((row) => [...row]);
    clone[r][c] = myId;
    let s = c4EvalBoard(clone, myId, oppId);

    // Avoid handing the opponent an immediate winning square directly above us
    if (r > 0 && c4HasWinAt(clone, r - 1, c, oppId)) {
      s -= 400;
    }
    if (difficulty === 'smart') {
      // 1-ply reply lookahead (worst opponent response)
      let worst = Infinity;
      for (let oc = 0; oc < 7; oc++) {
        const or = c4DropRow(clone, oc);
        if (or < 0) continue;
        if (c4HasWinAt(clone, or, oc, oppId)) {
          worst = -900;
          break;
        }
        const c2 = clone.map((row) => [...row]);
        c2[or][oc] = oppId;
        const val = c4EvalBoard(c2, myId, oppId);
        if (val < worst) worst = val;
      }
      if (Number.isFinite(worst)) s = worst;
    }
    if (personality === 'aggressive') s += c === 3 ? 4 : 0;
    return { item: c, score: s };
  });

  return selectScoredMove(scored, difficulty, personality, rng);
}

/* -------------------------------------------------------------------------- */
/*                                 BATTLESHIP                                 */
/* -------------------------------------------------------------------------- */

export function pickBattleshipShot(
  shotsGrid: string[][],
  difficulty: BotDifficulty,
  personality: BotPersonality,
  rng: () => number
): [number, number] | null {
  const empty: [number, number][] = [];
  const hits: [number, number][] = [];
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 10; c++) {
      const cell = shotsGrid[r]?.[c];
      if (cell === 'EMPTY') empty.push([r, c]);
      else if (cell === 'HIT') hits.push([r, c]);
    }
  }
  if (empty.length === 0) return null;

  // Easy bot fires mostly randomly
  if (difficulty === 'easy' && rng() < 0.7) {
    return pickRandom(empty, rng);
  }

  // Target mode: prioritize orthogonally adjacent to HIT, especially along a 2-hit line!
  if (hits.length > 0) {
    const scoredTargets: { item: [number, number]; score: number }[] = [];
    for (const [hr, hc] of hits) {
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = hr + dr;
        const nc = hc + dc;
        if (nr < 0 || nr >= 10 || nc < 0 || nc >= 10) continue;
        if (shotsGrid[nr][nc] !== 'EMPTY') continue;
        // Double score if the opposite side is also a HIT (aligned ship!)
        const oppR = hr - dr;
        const oppC = hc - dc;
        const aligned =
          oppR >= 0 && oppR < 10 && oppC >= 0 && oppC < 10 && shotsGrid[oppR][oppC] === 'HIT';
        scoredTargets.push({ item: [nr, nc], score: aligned ? 50 : 20 });
      }
    }
    if (scoredTargets.length > 0) {
      return selectScoredMove(scoredTargets, difficulty, personality, rng);
    }
  }

  // Hunt mode: checkerboard parity halves search space on Normal/Smart
  const parity = empty.filter(([r, c]) => (r + c) % 2 === 0);
  const pool = difficulty === 'smart' && parity.length > 0 ? parity : difficulty === 'normal' && parity.length > 0 && rng() < 0.75 ? parity : empty;
  return pickRandom(pool, rng);
}

/* -------------------------------------------------------------------------- */
/*                               CHESS (2P & 4P)                              */
/* -------------------------------------------------------------------------- */

const CHESS_MAT: Record<string, number> = {
  p: 100,
  n: 320,
  b: 335,
  r: 500,
  q: 900,
  k: 20000
};

function isSquareThreatenedOnBoard(
  board: ({ color: string; kind: string; dead?: boolean } | null)[][],
  r: number,
  c: number,
  myColor: string,
  size: number,
  allyColors: Set<string>
): boolean {
  const isEnemy = (p: { color: string; kind: string; dead?: boolean } | null) =>
    Boolean(p && !p.dead && p.color !== myColor && !allyColors.has(p.color));

  // Knights
  for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
    const nr = r + dr;
    const nc = c + dc;
    const p = nr >= 0 && nr < size && nc >= 0 && nc < size ? board[nr][nc] : null;
    if (isEnemy(p) && p!.kind === 'n') return true;
  }
  // Sliders (R/Q and B/Q)
  for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < size && nc >= 0 && nc < size) {
      const p = board[nr][nc];
      if (p) {
        if (isEnemy(p) && (p.kind === 'r' || p.kind === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < size && nc >= 0 && nc < size) {
      const p = board[nr][nc];
      if (p) {
        if (isEnemy(p) && (p.kind === 'b' || p.kind === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  // Adjacent kings
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      const p = nr >= 0 && nr < size && nc >= 0 && nc < size ? board[nr][nc] : null;
      if (isEnemy(p) && p!.kind === 'k') return true;
    }
  }
  return false;
}

export function pickChessMove(
  pub: any,
  legalMoves: any[],
  myColor: string,
  difficulty: BotDifficulty,
  personality: BotPersonality,
  rng: () => number
) {
  const board = pub.board as ({ color: string; kind: string; dead?: boolean } | null)[][];
  const size = board.length;
  const center = (size - 1) / 2;
  const allyColors = new Set<string>();
  if (pub.variant === '4p' && pub.mode === 'teams') {
    if (myColor === 'r') allyColors.add('y');
    if (myColor === 'y') allyColors.add('r');
    if (myColor === 'b') allyColors.add('g');
    if (myColor === 'g') allyColors.add('b');
  }

  const scored = legalMoves.map((mv) => {
    const mover = board[mv.from.r]?.[mv.from.c];
    const target = board[mv.to.r]?.[mv.to.c];
    let score = 0;

    if (target) {
      if (target.dead) {
        score += 10; // Dead-grey stones clear lanes
      } else {
        const capVal = CHESS_MAT[target.kind] ?? 100;
        const myVal = mover ? CHESS_MAT[mover.kind] ?? 100 : 100;
        score += capVal * 1.15 + (capVal - myVal) * (personality === 'aggressive' ? 0.1 : 0.25);
      }
    }
    if (mv.needsPromotion) score += 800;

    // Center control bonus
    const dBefore = Math.abs(mv.from.r - center) + Math.abs(mv.from.c - center);
    const dAfter = Math.abs(mv.to.r - center) + Math.abs(mv.to.c - center);
    score += (dBefore - dAfter) * 14;

    // Avoid blundering undefended pieces on Normal / Smart
    if (difficulty !== 'easy' && mover && mover.kind !== 'p') {
      const sim = board.map((row) => [...row]);
      sim[mv.from.r][mv.from.c] = null;
      sim[mv.to.r][mv.to.c] = mover;
      const threatened = isSquareThreatenedOnBoard(sim, mv.to.r, mv.to.c, myColor, size, allyColors);
      if (threatened) {
        const riskMult = personality === 'cautious' ? 0.95 : personality === 'aggressive' ? 0.5 : 0.72;
        score -= (CHESS_MAT[mover.kind] ?? 100) * riskMult;
      }
    }

    // Small opening development incentive for knights/bishops
    if (mover && (mover.kind === 'n' || mover.kind === 'b')) score += 12;
    if (mover && mover.kind === 'k' && Math.abs(mv.to.c - mv.from.c) === 2) score += 55; // Castling!

    return { item: mv, score };
  });

  return selectScoredMove(scored, difficulty, personality, rng);
}

/* -------------------------------------------------------------------------- */
/*                                  CHECKERS                                  */
/* -------------------------------------------------------------------------- */

export function pickCheckersMove(
  pub: any,
  legalMoves: any[],
  myColor: string,
  difficulty: BotDifficulty,
  personality: BotPersonality,
  rng: () => number
) {
  const forwardDir = myColor === 'r' ? -1 : 1;
  const targetRow = myColor === 'r' ? 0 : 7;

  const scored = legalMoves.map((mv) => {
    let score = 0;
    const dr = Math.abs(mv.to.r - mv.from.r);
    if (dr >= 2 || mv.isCapture || mv.captures?.length > 0) score += 120; // Capture!
    if (mv.to.r === targetRow) score += 80; // King promotion!
    if ((mv.to.r - mv.from.r) * forwardDir > 0) score += 10; // Advance forward
    if (mv.to.c === 0 || mv.to.c === 7) score += personality === 'cautious' ? 24 : 12; // Safe edge!
    // Center squares are strong on Smart
    if (mv.to.c >= 2 && mv.to.c <= 5 && mv.to.r >= 2 && mv.to.r <= 5) score += 8;
    // Keep back row defended early on Cautious
    if (personality === 'cautious' && (mv.from.r === (myColor === 'r' ? 7 : 0))) score -= 18;
    return { item: mv, score };
  });

  return selectScoredMove(scored, difficulty, personality, rng);
}

/* -------------------------------------------------------------------------- */
/*                             NINE MEN'S MORRIS                              */
/* -------------------------------------------------------------------------- */

function completesMill(nodes: (string | null)[], idx: number, color: string): boolean {
  for (const [a, b, c] of MORRIS_MILLS) {
    if (a !== idx && b !== idx && c !== idx) continue;
    const vals = [nodes[a], nodes[b], nodes[c]];
    const mine = vals.filter((v) => v === color).length;
    if (mine === 3) return true;
  }
  return false;
}

function makesTwoInRow(nodes: (string | null)[], idx: number, color: string): number {
  let threats = 0;
  for (const [a, b, c] of MORRIS_MILLS) {
    if (a !== idx && b !== idx && c !== idx) continue;
    const vals = [nodes[a], nodes[b], nodes[c]];
    const mine = vals.filter((v) => v === color).length;
    const empty = vals.filter((v) => v === null).length;
    if (mine === 2 && empty === 1) threats++;
  }
  return threats;
}

export function pickMorrisPlace(
  nodes: (string | null)[],
  myColor: string,
  difficulty: BotDifficulty,
  personality: BotPersonality,
  rng: () => number
): number {
  const opp = myColor === 'w' ? 'b' : 'w';
  const empties = nodes.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
  const scored = empties.map((idx) => {
    let score = MORRIS_ADJ[idx].length * 5; // High-degree junctions win games
    const simMe = [...nodes];
    simMe[idx] = myColor;
    if (completesMill(simMe, idx, myColor)) score += 200;
    score += makesTwoInRow(simMe, idx, myColor) * 20;

    const simOpp = [...nodes];
    simOpp[idx] = opp;
    if (completesMill(simOpp, idx, opp)) score += 160; // Block enemy mill!
    score += makesTwoInRow(simOpp, idx, opp) * 14;

    return { item: idx, score };
  });
  return selectScoredMove(scored, difficulty, personality, rng);
}

export function pickMorrisMove(
  nodes: (string | null)[],
  movableFrom: number[],
  canFly: boolean,
  myColor: string,
  difficulty: BotDifficulty,
  personality: BotPersonality,
  rng: () => number
): { from: number; to: number } | null {
  const opp = myColor === 'w' ? 'b' : 'w';
  const empties = nodes.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
  const all: { from: number; to: number }[] = [];
  for (const from of movableFrom) {
    const dests = canFly ? empties : MORRIS_ADJ[from].filter((idx) => nodes[idx] === null);
    for (const to of dests) all.push({ from, to });
  }
  if (all.length === 0) return null;

  const scored = all.map((mv) => {
    const sim = [...nodes];
    sim[mv.from] = null;
    sim[mv.to] = myColor;
    let score = MORRIS_ADJ[mv.to].length * 4;
    if (completesMill(sim, mv.to, myColor)) score += 220;
    score += makesTwoInRow(sim, mv.to, myColor) * 18;
    const simOpp = [...nodes];
    simOpp[mv.to] = opp;
    if (completesMill(simOpp, mv.to, opp)) score += 90;
    return { item: mv, score };
  });
  return selectScoredMove(scored, difficulty, personality, rng);
}

export function pickMorrisRemove(
  nodes: (string | null)[],
  removable: number[],
  difficulty: BotDifficulty,
  personality: BotPersonality,
  rng: () => number
): number {
  const oppColor = nodes[removable[0]] ?? 'b';
  const scored = removable.map((idx) => ({
    item: idx,
    score: MORRIS_ADJ[idx].length * 6 + makesTwoInRow(nodes, idx, oppColor) * 25
  }));
  return selectScoredMove(scored, difficulty, personality, rng);
}

/* -------------------------------------------------------------------------- */
/*                                 BACKGAMMON                                 */
/* -------------------------------------------------------------------------- */

export function pickBackgammonMove(
  pub: any,
  legalMoves: any[],
  myColor: 'w' | 'b',
  difficulty: BotDifficulty,
  personality: BotPersonality,
  rng: () => number
) {
  const pts: number[] = pub.points;
  const sign = myColor === 'w' ? 1 : -1;

  const scored = legalMoves.map((mv) => {
    let score = 0;
    if (mv.to === 'off') score += 180;
    if (mv.from === 'bar') score += 120;
    if (mv.hitsBlot) score += personality === 'aggressive' ? 110 : 75;

    if (typeof mv.to === 'number') {
      const destVal = pts[mv.to] * sign;
      if (destVal === 1) score += personality === 'cautious' ? 85 : 65; // Make a safe anchor/point!
      if (destVal === 0 && personality === 'cautious') score -= 18; // Avoid unnecessary blot
    }
    if (typeof mv.from === 'number') {
      const srcVal = pts[mv.from] * sign;
      if (srcVal === 2 && personality === 'cautious') score -= 22; // Don't break a made point casually
      // Advance rearmost checkers toward home
      const distHome = myColor === 'w' ? mv.from : 23 - mv.from;
      score += distHome * 1.4;
    }
    return { item: mv, score };
  });

  return selectScoredMove(scored, difficulty, personality, rng);
}

/* -------------------------------------------------------------------------- */
/*                               PEG SOLITAIRE                                */
/* -------------------------------------------------------------------------- */

export function pickPegJump(
  board: number[][],
  legalMoves: any[],
  difficulty: BotDifficulty,
  personality: BotPersonality,
  rng: () => number
) {
  const scored = legalMoves.map((mv) => {
    const midR = (mv.fromR + mv.toR) / 2;
    const midC = (mv.fromC + mv.toC) / 2;
    const sim = board.map((r) => [...r]);
    sim[mv.fromR][mv.fromC] = 0;
    sim[midR][midC] = 0;
    sim[mv.toR][mv.toC] = 1;

    // Mobility heuristic: count remaining jumps after this move!
    let mobility = 0;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        if (sim[r][c] !== 1) continue;
        for (const [dr, dc] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < 7 && nc >= 0 && nc < 7 && sim[nr][nc] === 0 && sim[r + dr / 2][c + dc / 2] === 1) {
            mobility++;
          }
        }
      }
    }
    const distCenter = Math.abs(mv.toR - 3) + Math.abs(mv.toC - 3);
    return { item: mv, score: mobility * 10 - distCenter * 3 };
  });
  return selectScoredMove(scored, difficulty, personality, rng);
}

/* -------------------------------------------------------------------------- */
/*                             TRAVEL & MONEY GAME                            */
/* -------------------------------------------------------------------------- */

export function pickTravelUseTicket(pos: number, tickets: number, personality: BotPersonality, rng: () => number): boolean {
  if (tickets <= 0) return false;
  // Sprint into World Summit or try to reach flight / clear detour danger
  if (pos >= 31) return true;
  if (TRAVEL_BOARD.slice(pos + 3, pos + 9).some((t) => t.kind === 'flight')) return true;
  if (personality === 'cautious' && tickets === 1) return false;
  return personality === 'aggressive' ? rng() < 0.75 : rng() < 0.45;
}

export function pickMoneyBuy(cash: number, price: number, group: string | undefined, owned: Record<number, { ownerId: string }>, myId: string, personality: BotPersonality): boolean {
  const reserve = personality === 'cautious' ? 240 : personality === 'aggressive' ? 40 : 120;
  const ownsPartner = Boolean(
    group &&
      MONEY_BOARD.some((t) => t.group === group && owned[t.index]?.ownerId === myId)
  );
  if (ownsPartner && cash >= price) return true; // Always lock monopolies!
  return cash - price >= reserve;
}
