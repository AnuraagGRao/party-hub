import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { driveYourCarEngine } from './engine.ts';

const P: Player[] = [
  { id: 'p1', name: 'A', avatar: '🏎️', color: '#f97316', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'p2', name: 'B', avatar: '🚗', color: '#38bdf8', connected: true, seatIndex: 1, joinedAt: 2 }
];

describe('driveYourCarEngine', () => {
  it('completes a 3-lane highway race with lane switching and turbo fuel', () => {
    const rng = createSeededRng(31);
    let state = driveYourCarEngine.createInitialState(P, driveYourCarEngine.defaultSettings, rng).state;
    let steps = 0;
    while (!driveYourCarEngine.getWinners!(state) && steps < 80) {
      const pub = driveYourCarEngine.getPublicView(state, P);
      const priv = driveYourCarEngine.getPrivateView(state, pub.currentPlayerId, P);
      const safeLane = priv.aheadTiles.findIndex((lane) => lane[0] !== 'hazard');
      const lane = safeLane >= 0 ? safeLane : 1;
      state = driveYourCarEngine.reduce(
        state,
        { playerId: pub.currentPlayerId, payload: { type: 'DRIVE_TURN', lane, turbo: priv.canTurbo && steps % 2 === 0 } },
        P,
        rng
      ).state;
      steps++;
    }
    expect(driveYourCarEngine.getWinners!(state)?.length).toBe(1);
    expect(steps).toBeGreaterThan(2);
  });
});
