import { describe, expect, it } from 'vitest';
import { createSeededRng } from './engine.ts';
import { createBotPlayer, pickBotAction } from './bots.ts';
import type { Player } from './protocol.ts';
import { getEngine } from './serverRegistry.ts';

describe('lobby bots', () => {
  it('creates distinct bot personas up to room capacity', () => {
    const human: Player = {
      id: 'p_1',
      name: 'Radi',
      avatar: '🦄',
      color: '#22d3ee',
      connected: true,
      seatIndex: 0,
      joinedAt: 100
    };
    const b1 = createBotPlayer([human]);
    const b2 = createBotPlayer([human, b1]);
    expect(b1.isBot).toBe(true);
    expect(b2.isBot).toBe(true);
    expect(b1.id).not.toBe(b2.id);
    expect(b1.name).not.toBe(b2.name);
  });

  it('plays full bot-only matches cleanly for exploding-babes, uno, connect4, and battleship', () => {
    for (const gameId of ['exploding-babes', 'uno', 'connect4', 'battleship'] as const) {
      const rng = createSeededRng(101 + gameId.length);
      const engine = getEngine(gameId);
      const b1 = createBotPlayer([]);
      const b2 = createBotPlayer([b1]);
      const players = [b1, b2];

      let out = engine.createInitialState(players, engine.defaultSettings, rng);
      let state = out.state;
      let steps = 0;

      while (!engine.getWinners?.(state) && steps < 400) {
        steps++;
        const action = pickBotAction(gameId, state, players, rng);
        if (action) {
          out = engine.reduce(state, action, players, rng);
          state = out.state;
        } else if (engine.onTimer) {
          out = engine.onTimer(state, players, rng);
          state = out.state;
        } else {
          break;
        }
      }

      expect(steps).toBeGreaterThan(0);
      expect(engine.getWinners?.(state)).not.toBeNull();
    }
  });

  it('picks valid bot actions cleanly for chess, checkers, nine-mens-morris, peg-solitaire, backgammon, travel-game, money-game, and drive-your-car', () => {
    for (const gameId of [
      'chess',
      'checkers',
      'nine-mens-morris',
      'peg-solitaire',
      'backgammon',
      'travel-game',
      'money-game',
      'drive-your-car'
    ] as const) {
      const rng = createSeededRng(202 + gameId.length);
      const engine = getEngine(gameId);
      const b1 = createBotPlayer([]);
      const b2 = createBotPlayer([b1]);
      const players = [b1, b2];

      let out = engine.createInitialState(players, engine.defaultSettings, rng);
      let state = out.state;
      let steps = 0;

      while (!engine.getWinners?.(state) && steps < 40) {
        const action = pickBotAction(gameId, state, players, rng);
        expect(action).not.toBeNull();
        if (!action) break;
        out = engine.reduce(state, action, players, rng);
        state = out.state;
        steps++;
      }

      expect(steps).toBeGreaterThan(0);
    }
  });

  it('plays 4-player chess with bots cleanly across FFA and 2v2 teams', () => {
    for (const fourPlayerMode of ['ffa', 'teams'] as const) {
      const rng = createSeededRng(fourPlayerMode === 'ffa' ? 303 : 404);
      const engine = getEngine('chess');
      const bots: Player[] = [];
      for (let i = 0; i < 4; i++) bots.push(createBotPlayer(bots));
      let state = engine.createInitialState(
        bots,
        { highlightLegal: true, fourPlayerMode },
        rng
      ).state;
      let steps = 0;
      while (!engine.getWinners?.(state) && steps < 40) {
        const action = pickBotAction('chess', state, bots, rng);
        expect(action).not.toBeNull();
        if (!action) break;
        state = engine.reduce(state, action, bots, rng).state;
        steps++;
      }
      expect(steps).toBeGreaterThan(0);
    }
  });
});
