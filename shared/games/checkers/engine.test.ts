import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { checkersEngine } from './engine.ts';

const P: Player[] = [
  { id: 'r', name: 'Red', avatar: '🔴', color: '#f43f5e', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'b', name: 'Black', avatar: '⚫', color: '#38bdf8', connected: true, seatIndex: 1, joinedAt: 2 }
];

describe('checkersEngine', () => {
  it('opens with 7 legal moves for Red and enforces forced capture', () => {
    const rng = createSeededRng(2);
    let state = checkersEngine.createInitialState(P, checkersEngine.defaultSettings, rng).state;
    expect(checkersEngine.getPrivateView(state, 'r', P).legalMoves.length).toBe(7);

    // Move Red and Black into capture range
    state = checkersEngine.reduce(state, { playerId: 'r', payload: { type: 'MOVE_PIECE', from: { r: 5, c: 0 }, to: { r: 4, c: 1 } } }, P, rng).state;
    state = checkersEngine.reduce(state, { playerId: 'b', payload: { type: 'MOVE_PIECE', from: { r: 2, c: 3 }, to: { r: 3, c: 2 } } }, P, rng).state;
    const redMoves = checkersEngine.getPrivateView(state, 'r', P).legalMoves;
    expect(redMoves.every((m) => Boolean(m.captured))).toBe(true);
    expect(redMoves.length).toBe(1);
    state = checkersEngine.reduce(state, { playerId: 'r', payload: { type: 'MOVE_PIECE', from: redMoves[0].from, to: redMoves[0].to } }, P, rng).state;
    expect(state.capturedByRed).toBe(1);
  });
});
