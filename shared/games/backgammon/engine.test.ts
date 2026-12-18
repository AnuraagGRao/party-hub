import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { backgammonEngine } from './engine.ts';

const P: Player[] = [
  { id: 'w', name: 'White', avatar: '⚪', color: '#fde047', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'b', name: 'Black', avatar: '⚫', color: '#a855f7', connected: true, seatIndex: 1, joinedAt: 2 }
];

describe('backgammonEngine', () => {
  it('initializes with 15 checkers each, rolls dice, and executes legal moves', () => {
    const rng = createSeededRng(5);
    let state = backgammonEngine.createInitialState(P, backgammonEngine.defaultSettings, rng).state;
    const whiteTotal = state.points.reduce((s, v) => s + (v > 0 ? v : 0), 0);
    const blackTotal = state.points.reduce((s, v) => s + (v < 0 ? -v : 0), 0);
    expect(whiteTotal).toBe(15);
    expect(blackTotal).toBe(15);

    state = backgammonEngine.reduce(state, { playerId: 'w', payload: { type: 'ROLL_DICE' } }, P, rng).state;
    expect(state.dice.length).toBe(2);
    const legal = backgammonEngine.getPrivateView(state, 'w', P).legalMoves;
    expect(legal.length).toBeGreaterThan(0);
    state = backgammonEngine.reduce(state, { playerId: 'w', payload: { type: 'MOVE_CHECKER', from: legal[0].from, to: legal[0].to, die: legal[0].die } }, P, rng).state;
    expect(state.lastMove).not.toBeNull();
  });
});
