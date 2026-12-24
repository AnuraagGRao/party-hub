import { describe, expect, it } from 'vitest';
import { createSeededRng } from './engine.ts';
import { createBotPlayer, getBotThinkDelayMs, pickBotAction } from './bots.ts';
import { pickBattleshipShot, pickConnect4Col, pickMorrisPlace } from './botHeuristics.ts';
import { pickUniqueColor, PLAYER_COLORS, type Player } from './protocol.ts';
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

  it('picks valid bot actions cleanly for crossfire-protocol, neon-drift-arena, bomb-tag, blade-clash, and zombie-siege', () => {
    for (const gameId of [
      'crossfire-protocol',
      'neon-drift-arena',
      'bomb-tag',
      'blade-clash',
      'zombie-siege'
    ] as const) {
      const rng = createSeededRng(505 + gameId.length);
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

  it('plays smart tactics: Connect 4 win/block, Battleship target-mode, Morris mills, and natural pacing', () => {
    const rng = createSeededRng(777);

    // Connect 4: take immediate winning column (col 3)
    const c4Board: (string | null)[][] = Array.from({ length: 6 }, () => Array(7).fill(null));
    c4Board[5][0] = 'me';
    c4Board[5][1] = 'me';
    c4Board[5][2] = 'me';
    expect(pickConnect4Col(c4Board, 'me', 'opp', 'smart', 'strategist', rng)).toBe(3);

    // Connect 4: block immediate opponent win (col 4)
    const c4Block: (string | null)[][] = Array.from({ length: 6 }, () => Array(7).fill(null));
    c4Block[5][1] = 'opp';
    c4Block[5][2] = 'opp';
    c4Block[5][3] = 'opp';
    expect([0, 4]).toContain(pickConnect4Col(c4Block, 'me', 'opp', 'smart', 'strategist', rng));

    // Battleship: target orthogonally along aligned HITs
    const grid = Array.from({ length: 10 }, () => Array(10).fill('EMPTY'));
    grid[4][4] = 'HIT';
    grid[4][5] = 'HIT';
    const shot = pickBattleshipShot(grid, 'smart', 'strategist', rng);
    expect(shot).not.toBeNull();
    expect(shot![0]).toBe(4);
    expect([3, 6]).toContain(shot![1]);

    // Nine Men's Morris: complete mill [0,1,2] immediately
    const nodes: (string | null)[] = Array(24).fill(null);
    nodes[0] = 'w';
    nodes[1] = 'w';
    expect(pickMorrisPlace(nodes, 'w', 'smart', 'strategist', rng)).toBe(2);

    // Natural human-like pacing bounds
    const d = getBotThinkDelayMs('chess', 'normal', rng);
    expect(d).toBeGreaterThanOrEqual(700);
    expect(d).toBeLessThanOrEqual(1600);
  });

  it('enforces unique player colors across all 12 seats including bots', () => {
    expect(PLAYER_COLORS.length).toBeGreaterThanOrEqual(12);
    const human: Player = {
      id: 'p_1',
      name: 'Radi',
      avatar: '🦄',
      color: PLAYER_COLORS[0].hex,
      connected: true,
      seatIndex: 0,
      joinedAt: 0
    };
    const roster: Player[] = [human];
    for (let i = 1; i < 12; i++) {
      roster.push(createBotPlayer(roster));
    }
    const colors = new Set(roster.map((p) => p.color.toLowerCase()));
    expect(colors.size).toBe(12);
    // Requested taken color falls back to the first unused hex (case-insensitive)
    const picked = pickUniqueColor('#22D3EE', ['#22d3ee', '#fb7185']);
    expect(picked.toLowerCase()).not.toBe('#22d3ee');
    expect(picked.toLowerCase()).not.toBe('#fb7185');
  });
});
