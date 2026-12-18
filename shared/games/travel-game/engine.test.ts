import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { travelGameEngine } from './engine.ts';

const P: Player[] = [
  { id: 'p1', name: 'A', avatar: '✈️', color: '#0ea5e9', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'p2', name: 'B', avatar: '🧭', color: '#f59e0b', connected: true, seatIndex: 1, joinedAt: 2 }
];

describe('travelGameEngine', () => {
  it('completes a full race to World Summit cleanly', () => {
    const rng = createSeededRng(17);
    let state = travelGameEngine.createInitialState(P, travelGameEngine.defaultSettings, rng).state;
    let steps = 0;
    while (!travelGameEngine.getWinners!(state) && steps < 100) {
      const pub = travelGameEngine.getPublicView(state, P);
      const priv = travelGameEngine.getPrivateView(state, pub.currentPlayerId, P);
      const payload = priv.canClearDetour
        ? { type: 'CLEAR_DETOUR' as const }
        : priv.mustSkipDetour
        ? { type: 'SKIP_DETOUR' as const }
        : { type: 'ROLL_DICE' as const, useTicket: priv.canUseTicket };
      state = travelGameEngine.reduce(state, { playerId: pub.currentPlayerId, payload }, P, rng).state;
      steps++;
    }
    expect(travelGameEngine.getWinners!(state)?.length).toBe(1);
    expect(steps).toBeGreaterThan(2);
  });
});
