import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { pegSolitaireEngine } from './engine.ts';

const P: Player[] = [
  { id: 'p1', name: 'Radi', avatar: '🦄', color: '#14b8a6', connected: true, seatIndex: 0, joinedAt: 1 }
];

describe('pegSolitaireEngine', () => {
  it('supports solo play, jumps over pegs cleanly, and allows board reset', () => {
    const rng = createSeededRng(4);
    let state = pegSolitaireEngine.createInitialState(P, pegSolitaireEngine.defaultSettings, rng).state;
    expect(state.boards.p1.pegsLeft).toBe(32);
    const priv = pegSolitaireEngine.getPrivateView(state, 'p1', P);
    expect(priv.legalMoves.length).toBe(4);
    const mv = priv.legalMoves[0];
    state = pegSolitaireEngine.reduce(state, { playerId: 'p1', payload: { type: 'JUMP_PEG', ...mv } }, P, rng).state;
    expect(state.boards.p1.pegsLeft).toBe(31);
    state = pegSolitaireEngine.reduce(state, { playerId: 'p1', payload: { type: 'RESTART_BOARD' } }, P, rng).state;
    expect(state.boards.p1.pegsLeft).toBe(32);
  });
});
