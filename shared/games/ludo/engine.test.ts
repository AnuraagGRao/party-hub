import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { ludoEngine } from './engine.ts';

const PLAYERS: Player[] = [
  { id: 'p1', name: 'Radi', avatar: '🦊', color: '#22d3ee', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'p2', name: 'Kei', avatar: '🐉', color: '#fb7185', connected: true, seatIndex: 1, joinedAt: 2 }
];

describe('ludoEngine', () => {
  it('places 2 players on opposite corners (0 and 2)', () => {
    const out = ludoEngine.createInitialState(PLAYERS, ludoEngine.defaultSettings, createSeededRng(1));
    expect(out.state.players[0].corner).toBe(0);
    expect(out.state.players[1].corner).toBe(2);
    expect(out.state.phase).toBe('ROLL');
  });

  it('deploys from yard on a 6 and keeps bonus roll', () => {
    const init = ludoEngine.createInitialState(PLAYERS, ludoEngine.defaultSettings, createSeededRng(1));
    // rng returning 0.99 yields roll = 6
    const rolled = ludoEngine.reduce(init.state, { playerId: 'p1', payload: { type: 'ROLL_DICE' } }, PLAYERS, () => 0.95);
    expect(rolled.state.players[0].tokens[0].progress).toBe(0);
    expect(rolled.state.turnIndex).toBe(0); // bonus roll!
    expect(rolled.state.phase).toBe('ROLL');
  });

  it('schedules auto-advance when rolling non-6 with all tokens in yard', () => {
    const init = ludoEngine.createInitialState(PLAYERS, ludoEngine.defaultSettings, createSeededRng(1));
    const rolled = ludoEngine.reduce(init.state, { playerId: 'p1', payload: { type: 'ROLL_DICE' } }, PLAYERS, () => 0.1);
    expect(rolled.state.phase).toBe('AUTO_ADVANCE');
    expect(rolled.scheduleAlarmMs).toBeGreaterThan(0);

    const timed = ludoEngine.onTimer!(rolled.state, PLAYERS, Math.random);
    expect(timed.state.turnIndex).toBe(1);
    expect(timed.state.phase).toBe('ROLL');
  });

  it('captures opponent token on non-safe track square', () => {
    const init = ludoEngine.createInitialState(PLAYERS, { quickStart: true, tripleSixForfeit: true }, createSeededRng(1));
    // Put p2 token on p1 corner+4 (absolute index 4 -> p2 corner 2 progress = (52 + 4 - 26) % 52 = 30)
    init.state.players[1].tokens[0].progress = 30;
    // p1 rolls 4 (rng = 0.55 -> floor(0.55*6)+1 = 4) and has only token 0 out (quickStart)
    const moved = ludoEngine.reduce(init.state, { playerId: 'p1', payload: { type: 'ROLL_DICE' } }, PLAYERS, () => 0.55);
    expect(moved.state.players[0].tokens[0].progress).toBe(4);
    expect(moved.state.players[1].tokens[0].progress).toBe(-1); // captured back to yard!
    expect(moved.state.turnIndex).toBe(0); // capture grants bonus roll!
    expect(moved.sfx).toContain('capture');
  });
});
