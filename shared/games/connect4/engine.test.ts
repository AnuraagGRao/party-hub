import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { connect4Engine } from './engine.ts';
import { CONNECT4_COLS, CONNECT4_ROWS, type Connect4State } from './types.ts';

const PLAYERS: Player[] = [
  {
    id: 'p1',
    name: 'Radi',
    avatar: '🦊',
    color: '#22d3ee',
    connected: true,
    seatIndex: 0,
    joinedAt: 1
  },
  {
    id: 'p2',
    name: 'Kei',
    avatar: '🐉',
    color: '#fbbf24',
    connected: true,
    seatIndex: 1,
    joinedAt: 2
  }
];

function drop(state: Connect4State, playerId: string, col: number, rng = createSeededRng(1)) {
  return connect4Engine.reduce(
    state,
    { playerId, payload: { type: 'DROP_DISC', col } },
    PLAYERS,
    rng
  );
}

describe('connect4Engine', () => {
  it('initializes a 7x6 empty board and default Best of 3 series', () => {
    const rng = createSeededRng(42);
    const out = connect4Engine.createInitialState(PLAYERS, connect4Engine.defaultSettings, rng);

    expect(out.state.board).toHaveLength(CONNECT4_ROWS);
    for (const row of out.state.board) {
      expect(row).toHaveLength(CONNECT4_COLS);
      expect(row.every((c) => c === null)).toBe(true);
    }
    expect(out.state.settings.bestOf).toBe(3);
    expect(out.state.winsNeeded).toBe(2);
    expect(out.state.roundWins).toEqual({ p1: 0, p2: 0 });
    expect(out.state.playerIds).toEqual(['p1', 'p2']);
    expect(connect4Engine.getWinners!(out.state)).toBeNull();
  });

  it('drops discs with gravity to the lowest empty row and blocks full columns or wrong turns', () => {
    const rng = createSeededRng(7);
    let state = connect4Engine.createInitialState(PLAYERS, { bestOf: 1 }, rng).state;

    // p1 drops in col 3 -> lands at row 5
    state = drop(state, 'p1', 3, rng).state;
    expect(state.board[5][3]).toBe('p1');
    expect(state.lastMove).toEqual({ row: 5, col: 3, playerId: 'p1' });

    // Out-of-turn error
    expect(() => drop(state, 'p1', 3, rng)).toThrow();

    // Fill col 3 up to row 0 (5 more discs)
    const seq: Array<[string, number]> = [
      ['p2', 3], // row 4
      ['p1', 3], // row 3
      ['p2', 3], // row 2
      ['p1', 3], // row 1
      ['p2', 3]  // row 0
    ];
    for (const [pid, col] of seq) {
      state = drop(state, pid, col, rng).state;
    }
    expect(state.board[0][3]).toBe('p2');

    // Column 3 is now full
    const privP1 = connect4Engine.getPrivateView(state, 'p1', PLAYERS);
    expect(privP1.isMyTurn).toBe(true);
    expect(privP1.availableCols).not.toContain(3);
    expect(() => drop(state, 'p1', 3, rng)).toThrow('full');
  });

  it('detects horizontal 4-in-a-row and records winningCells', () => {
    const rng = createSeededRng(10);
    let state = connect4Engine.createInitialState(PLAYERS, { bestOf: 1 }, rng).state;

    const moves: Array<[string, number]> = [
      ['p1', 1],
      ['p2', 1],
      ['p1', 2],
      ['p2', 2],
      ['p1', 3],
      ['p2', 3]
    ];
    for (const [pid, col] of moves) {
      state = drop(state, pid, col, rng).state;
    }
    const winOut = drop(state, 'p1', 4, rng);
    expect(winOut.state.phase).toBe('FINISHED');
    expect(winOut.state.winnerId).toBe('p1');
    expect(winOut.state.winningCells).toEqual([
      [5, 1],
      [5, 2],
      [5, 3],
      [5, 4]
    ]);
    expect(connect4Engine.getWinners!(winOut.state)).toEqual(['p1']);
    expect(winOut.sfx).toContain('win');
  });

  it('detects vertical 4-in-a-row and records winningCells', () => {
    const rng = createSeededRng(11);
    let state = connect4Engine.createInitialState(PLAYERS, { bestOf: 1 }, rng).state;

    const moves: Array<[string, number]> = [
      ['p1', 0],
      ['p2', 1],
      ['p1', 0],
      ['p2', 1],
      ['p1', 0],
      ['p2', 1]
    ];
    for (const [pid, col] of moves) {
      state = drop(state, pid, col, rng).state;
    }
    const winOut = drop(state, 'p1', 0, rng);
    expect(winOut.state.phase).toBe('FINISHED');
    expect(winOut.state.winnerId).toBe('p1');
    expect(winOut.state.winningCells).toEqual([
      [2, 0],
      [3, 0],
      [4, 0],
      [5, 0]
    ]);
  });

  it('detects both diagonal 4-in-a-rows (/ and \\) with exact winningCells', () => {
    const rng = createSeededRng(12);

    // 1. Up-right diagonal (/): (5,0), (4,1), (3,2), (2,3)
    let state1 = connect4Engine.createInitialState(PLAYERS, { bestOf: 1 }, rng).state;
    const diagUpRight: Array<[string, number]> = [
      ['p1', 0], // (5,0) p1
      ['p2', 1], // (5,1) p2
      ['p1', 1], // (4,1) p1
      ['p2', 2], // (5,2) p2
      ['p1', 2], // (4,2) p1
      ['p2', 3], // (5,3) p2
      ['p1', 2], // (3,2) p1
      ['p2', 3], // (4,3) p2
      ['p1', 4], // filler
      ['p2', 3]  // (3,3) p2
    ];
    for (const [pid, col] of diagUpRight) {
      state1 = drop(state1, pid, col, rng).state;
    }
    const win1 = drop(state1, 'p1', 3, rng); // (2,3) p1
    expect(win1.state.winnerId).toBe('p1');
    expect(win1.state.winningCells).toEqual([
      [2, 3],
      [3, 2],
      [4, 1],
      [5, 0]
    ]);

    // 2. Down-right diagonal (\): (2,0), (3,1), (4,2), (5,3)
    let state2 = connect4Engine.createInitialState(PLAYERS, { bestOf: 1 }, rng).state;
    const diagDownRight: Array<[string, number]> = [
      ['p1', 3], // (5,3) p1
      ['p2', 2], // (5,2) p2
      ['p1', 2], // (4,2) p1
      ['p2', 1], // (5,1) p2
      ['p1', 1], // (4,1) p1
      ['p2', 0], // (5,0) p2
      ['p1', 1], // (3,1) p1
      ['p2', 0], // (4,0) p2
      ['p1', 4], // filler
      ['p2', 0]  // (3,0) p2
    ];
    for (const [pid, col] of diagDownRight) {
      state2 = drop(state2, pid, col, rng).state;
    }
    const win2 = drop(state2, 'p1', 0, rng); // (2,0) p1
    expect(win2.state.winnerId).toBe('p1');
    expect(win2.state.winningCells).toEqual([
      [2, 0],
      [3, 1],
      [4, 2],
      [5, 3]
    ]);
  });

  it('handles full board draw and resets cleanly on NEXT_ROUND', () => {
    const rng = createSeededRng(99);
    const state = connect4Engine.createInitialState(PLAYERS, { bestOf: 3 }, rng).state;

    // Construct a full-board pattern with NO 4-in-a-row except top-right cell (0,6) left empty.
    // Standard draw pattern: repeat [p1, p1, p2, p2, p1, p1] / [p2, p2, p1, p1, p2, p2]
    // Wait: verify rows/cols/diags have no 4-in-a-row:
    // Columns 0,1 = A,B? Let's craft a guaranteed 4-free 6x7 board:
    // Row 0: p1 p2 p1 p2 p1 p2 [null]
    // Alternating pairs per 2 rows:
    // c0..c6:
    // r5: p1 p1 p2 p2 p1 p1 p2
    // r4: p1 p1 p2 p2 p1 p1 p2
    // r3: p2 p2 p1 p1 p2 p2 p1
    // r2: p2 p2 p1 p1 p2 p2 p1
    // r1: p1 p1 p2 p2 p1 p1 p2
    // r0: p1 p1 p2 p2 p1 p1 [null->p2]
    const drawBoard: (string | null)[][] = [
      ['p2', 'p2', 'p1', 'p1', 'p2', 'p2', null],
      ['p1', 'p1', 'p2', 'p2', 'p1', 'p1', 'p2'],
      ['p2', 'p2', 'p1', 'p1', 'p2', 'p2', 'p1'],
      ['p1', 'p1', 'p2', 'p2', 'p1', 'p1', 'p2'],
      ['p2', 'p2', 'p1', 'p1', 'p2', 'p2', 'p1'],
      ['p1', 'p1', 'p2', 'p2', 'p1', 'p1', 'p2']
    ];
    state.board = drawBoard;
    state.turnIndex = 0; // p1 drops last disc at (0, 6)

    const drawOut = drop(state, 'p1', 6, rng);
    expect(drawOut.state.phase).toBe('ROUND_END');
    expect(drawOut.state.isDraw).toBe(true);
    expect(drawOut.state.roundWinnerId).toBeNull();
    expect(drawOut.state.roundWins).toEqual({ p1: 0, p2: 0 });
    expect(connect4Engine.getWinners!(drawOut.state)).toBeNull();

    const nextOut = connect4Engine.reduce(
      drawOut.state,
      { playerId: 'p1', payload: { type: 'NEXT_ROUND' } },
      PLAYERS,
      rng
    );
    expect(nextOut.state.phase).toBe('PLAYING');
    expect(nextOut.state.roundNumber).toBe(2);
    expect(nextOut.state.isDraw).toBe(false);
    expect(nextOut.state.winningCells).toEqual([]);
    expect(nextOut.state.lastMove).toBeNull();
    expect(nextOut.state.turnIndex).toBe(1); // alternated starter to p2
    expect(nextOut.state.board.every((r) => r.every((c) => c === null))).toBe(true);
  });

  it('tracks multi-round Best of 3 and Best of 5 series until Math.ceil(bestOf / 2)', () => {
    const rng = createSeededRng(100);
    let state = connect4Engine.createInitialState(PLAYERS, { bestOf: 3 }, rng).state;
    expect(state.winsNeeded).toBe(2);

    // Round 1: p1 wins vertically in col 0
    for (let i = 0; i < 3; i++) {
      state = drop(state, 'p1', 0, rng).state;
      state = drop(state, 'p2', 1, rng).state;
    }
    const r1End = drop(state, 'p1', 0, rng).state;
    expect(r1End.phase).toBe('ROUND_END');
    expect(r1End.roundWins).toEqual({ p1: 1, p2: 0 });
    expect(r1End.winnerId).toBeNull();
    expect(connect4Engine.getWinners!(r1End)).toBeNull();

    // Advance to Round 2 (p2 starts)
    state = connect4Engine.reduce(
      r1End,
      { playerId: 'p1', payload: { type: 'NEXT_ROUND' } },
      PLAYERS,
      rng
    ).state;
    expect(state.roundNumber).toBe(2);
    expect(state.turnIndex).toBe(1);

    // Round 2: p1 wins again -> reaches 2 wins -> series FINISHED
    for (let i = 0; i < 3; i++) {
      state = drop(state, 'p2', 2, rng).state;
      state = drop(state, 'p1', 0, rng).state;
    }
    state = drop(state, 'p2', 2, rng).state; // p2 wins round 2? Wait: p2 had 4 in col 2!
    expect(state.phase).toBe('ROUND_END');
    expect(state.roundWins).toEqual({ p1: 1, p2: 1 });

    // Round 3 tiebreaker (p1 starts)
    state = connect4Engine.reduce(
      state,
      { playerId: 'p2', payload: { type: 'NEXT_ROUND' } },
      PLAYERS,
      rng
    ).state;
    expect(state.roundNumber).toBe(3);
    expect(state.turnIndex).toBe(0);

    for (let i = 0; i < 3; i++) {
      state = drop(state, 'p1', 5, rng).state;
      state = drop(state, 'p2', 6, rng).state;
    }
    const seriesEnd = drop(state, 'p1', 5, rng);
    expect(seriesEnd.state.phase).toBe('FINISHED');
    expect(seriesEnd.state.roundWins).toEqual({ p1: 2, p2: 1 });
    expect(seriesEnd.state.winnerId).toBe('p1');
    expect(connect4Engine.getWinners!(seriesEnd.state)).toEqual(['p1']);

    // Best of 5 requires 3 wins
    const bo5 = connect4Engine.createInitialState(PLAYERS, { bestOf: 5 }, rng).state;
    expect(bo5.winsNeeded).toBe(3);
  });

  it('handles onForceSkip and onPlayerRemoved without soft-lock', () => {
    const rng = createSeededRng(202);
    const init = connect4Engine.createInitialState(PLAYERS, { bestOf: 3 }, rng).state;
    expect(init.turnIndex).toBe(0);

    const skipped = connect4Engine.onForceSkip!(init, PLAYERS, rng);
    expect(skipped.state.turnIndex).toBe(1);

    const forfeited = connect4Engine.onPlayerRemoved!(skipped.state, 'p1', PLAYERS, rng);
    expect(forfeited.state.phase).toBe('FINISHED');
    expect(forfeited.state.winnerId).toBe('p2');
    expect(connect4Engine.getWinners!(forfeited.state)).toEqual(['p2']);
  });
});
