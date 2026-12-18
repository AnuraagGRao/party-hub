import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { nineMensMorrisEngine } from './engine.ts';

const P: Player[] = [
  { id: 'w', name: 'Ivory', avatar: '⚪', color: '#fde047', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'b', name: 'Obsidian', avatar: '⚫', color: '#a855f7', connected: true, seatIndex: 1, joinedAt: 2 }
];

describe('nineMensMorrisEngine', () => {
  it('detects a mill during placement and allows capturing an enemy piece', () => {
    const rng = createSeededRng(3);
    let state = nineMensMorrisEngine.createInitialState(P, nineMensMorrisEngine.defaultSettings, rng).state;
    state = nineMensMorrisEngine.reduce(state, { playerId: 'w', payload: { type: 'PLACE_PIECE', node: 0 } }, P, rng).state;
    state = nineMensMorrisEngine.reduce(state, { playerId: 'b', payload: { type: 'PLACE_PIECE', node: 8 } }, P, rng).state;
    state = nineMensMorrisEngine.reduce(state, { playerId: 'w', payload: { type: 'PLACE_PIECE', node: 1 } }, P, rng).state;
    state = nineMensMorrisEngine.reduce(state, { playerId: 'b', payload: { type: 'PLACE_PIECE', node: 9 } }, P, rng).state;
    state = nineMensMorrisEngine.reduce(state, { playerId: 'w', payload: { type: 'PLACE_PIECE', node: 2 } }, P, rng).state;
    expect(state.phase).toBe('REMOVE');
    state = nineMensMorrisEngine.reduce(state, { playerId: 'w', payload: { type: 'REMOVE_PIECE', node: 8 } }, P, rng).state;
    expect(state.captured.w).toBe(1);
    expect(state.turn).toBe('b');
    expect(state.phase).toBe('PLACE');
  });
});
