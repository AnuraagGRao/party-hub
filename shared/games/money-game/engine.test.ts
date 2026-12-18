import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { moneyGameEngine } from './engine.ts';

const P: Player[] = [
  { id: 'p1', name: 'A', avatar: '💰', color: '#22c55e', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'p2', name: 'B', avatar: '🏦', color: '#3b82f6', connected: true, seatIndex: 1, joinedAt: 2 }
];

describe('moneyGameEngine', () => {
  it('plays through rounds, buying/upgrading, and ends with a net-worth winner', () => {
    const rng = createSeededRng(23);
    let state = moneyGameEngine.createInitialState(P, { maxRounds: 12 }, rng).state;
    let steps = 0;
    while (!moneyGameEngine.getWinners!(state) && steps < 200) {
      const pub = moneyGameEngine.getPublicView(state, P);
      const priv = moneyGameEngine.getPrivateView(state, pub.currentPlayerId, P);
      const payload = priv.canRoll
        ? { type: 'ROLL_DICE' as const }
        : priv.canBuyTile
        ? { type: 'BUY_PROPERTY' as const }
        : priv.canUpgradeTile
        ? { type: 'UPGRADE_PROPERTY' as const }
        : state.phase === 'BUY_OR_PASS'
        ? { type: 'SKIP_BUY' as const }
        : { type: 'END_TURN' as const };
      state = moneyGameEngine.reduce(state, { playerId: pub.currentPlayerId, payload }, P, rng).state;
      steps++;
    }
    expect(moneyGameEngine.getWinners!(state)?.length).toBeGreaterThan(0);
    expect(steps).toBeGreaterThan(5);
  });
});
