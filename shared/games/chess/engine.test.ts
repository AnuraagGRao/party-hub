import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { chessEngine } from './engine.ts';

const P: Player[] = [
  { id: 'w', name: 'White', avatar: '♔', color: '#22d3ee', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'b', name: 'Black', avatar: '♚', color: '#fb7185', connected: true, seatIndex: 1, joinedAt: 2 }
];

describe('chessEngine', () => {
  it('starts with 20 legal opening moves for white and detects Fool’s Mate', () => {
    const rng = createSeededRng(1);
    let state = chessEngine.createInitialState(P, chessEngine.defaultSettings, rng).state;
    expect(chessEngine.getPrivateView(state, 'w', P).legalMoves.length).toBe(20);

    // 1. f3 e5 2. g4 Qh4#
    state = chessEngine.reduce(state, { playerId: 'w', payload: { type: 'MOVE_PIECE', from: { r: 6, c: 5 }, to: { r: 5, c: 5 } } }, P, rng).state;
    state = chessEngine.reduce(state, { playerId: 'b', payload: { type: 'MOVE_PIECE', from: { r: 1, c: 4 }, to: { r: 3, c: 4 } } }, P, rng).state;
    state = chessEngine.reduce(state, { playerId: 'w', payload: { type: 'MOVE_PIECE', from: { r: 6, c: 6 }, to: { r: 4, c: 6 } } }, P, rng).state;
    state = chessEngine.reduce(state, { playerId: 'b', payload: { type: 'MOVE_PIECE', from: { r: 0, c: 3 }, to: { r: 4, c: 7 } } }, P, rng).state;

    expect(state.phase).toBe('FINISHED');
    expect(state.variant).not.toBe('4p');
    if (state.variant !== '4p') {
      expect(state.winnerId).toBe('b');
    }
    expect(state.inCheck).toBe(true);
    expect(chessEngine.getWinners?.(state)).toEqual(['b']);
  });
});
