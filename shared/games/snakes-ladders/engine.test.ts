import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { snakesLaddersEngine } from './engine.ts';
import { LADDERS, SNAKES, squareToGridCoord } from './types.ts';

const PLAYERS: Player[] = [
  { id: 'p1', name: 'Radi', avatar: '🦊', color: '#22d3ee', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'p2', name: 'Kei', avatar: '🐉', color: '#fb7185', connected: true, seatIndex: 1, joinedAt: 2 },
  { id: 'p3', name: 'Nova', avatar: '⚡', color: '#fbbf24', connected: true, seatIndex: 2, joinedAt: 3 }
];

// Helper returning an rng value that yields exact die face 1..6 via Math.floor(rng * 6) + 1
const rngForFace = (face: number) => () => (face - 0.5) / 6;

describe('snakesLaddersEngine', () => {
  it('initializes players at square 0 and defines 7 unique ladders and 7 unique snakes', () => {
    const out = snakesLaddersEngine.createInitialState(
      PLAYERS,
      snakesLaddersEngine.defaultSettings,
      createSeededRng(42)
    );
    expect(out.state.phase).toBe('ROLL');
    expect(out.state.turnIndex).toBe(0);
    expect(out.state.players.map((p) => p.position)).toEqual([0, 0, 0]);
    expect(snakesLaddersEngine.getWinners?.(out.state)).toBeNull();

    const ladderEntries = Object.entries(LADDERS);
    const snakeEntries = Object.entries(SNAKES);
    expect(ladderEntries).toHaveLength(7);
    expect(snakeEntries).toHaveLength(7);

    const allEndpoints = [
      ...ladderEntries.flatMap(([k, v]) => [Number(k), v]),
      ...snakeEntries.flatMap(([k, v]) => [Number(k), v])
    ];
    expect(new Set(allEndpoints).size).toBe(28);
    expect(allEndpoints.every((sq) => sq > 1 && sq < 100)).toBe(true);
  });

  it('computes classic boustrophedon zig-zag coordinates', () => {
    expect(squareToGridCoord(1)).toEqual([9, 0]);
    expect(squareToGridCoord(10)).toEqual([9, 9]);
    expect(squareToGridCoord(11)).toEqual([8, 9]);
    expect(squareToGridCoord(20)).toEqual([8, 0]);
    expect(squareToGridCoord(91)).toEqual([0, 9]);
    expect(squareToGridCoord(100)).toEqual([0, 0]);
  });

  it('advances player and passes turn on normal roll', () => {
    const init = snakesLaddersEngine.createInitialState(
      PLAYERS,
      snakesLaddersEngine.defaultSettings,
      createSeededRng(1)
    );
    const res = snakesLaddersEngine.reduce(
      init.state,
      { playerId: 'p1', payload: { type: 'ROLL_DICE' } },
      PLAYERS,
      rngForFace(3)
    );

    expect(res.state.players[0].position).toBe(3);
    expect(res.state.lastRoll).toBe(3);
    expect(res.state.turnIndex).toBe(1);
    expect(res.sfx).toContain('dice');
    expect(res.sfx).toContain('hop');
  });

  it('climbs a ladder and emits ladder sfx', () => {
    const init = snakesLaddersEngine.createInitialState(
      PLAYERS,
      snakesLaddersEngine.defaultSettings,
      createSeededRng(1)
    );
    // Square 4 has ladder -> 25
    const res = snakesLaddersEngine.reduce(
      init.state,
      { playerId: 'p1', payload: { type: 'ROLL_DICE' } },
      PLAYERS,
      rngForFace(4)
    );

    expect(res.state.players[0].position).toBe(25);
    expect(res.state.lastMove?.kind).toBe('ladder');
    expect(res.sfx).toContain('ladder');
  });

  it('slides down a snake and emits chute sfx', () => {
    const init = snakesLaddersEngine.createInitialState(
      PLAYERS,
      snakesLaddersEngine.defaultSettings,
      createSeededRng(1)
    );
    init.state.players[0].position = 24;
    // 24 + 3 = 27 -> snake to 5
    const res = snakesLaddersEngine.reduce(
      init.state,
      { playerId: 'p1', payload: { type: 'ROLL_DICE' } },
      PLAYERS,
      rngForFace(3)
    );

    expect(res.state.players[0].position).toBe(5);
    expect(res.state.lastMove?.kind).toBe('snake');
    expect(res.sfx).toContain('chute');
  });

  it('grants bonus roll on 6 when sixBonusRoll is true, and passes turn when false', () => {
    const initBonus = snakesLaddersEngine.createInitialState(
      PLAYERS,
      { exactFinish: true, sixBonusRoll: true },
      createSeededRng(1)
    );
    const resBonus = snakesLaddersEngine.reduce(
      initBonus.state,
      { playerId: 'p1', payload: { type: 'ROLL_DICE' } },
      PLAYERS,
      rngForFace(6)
    );
    expect(resBonus.state.players[0].position).toBe(6);
    expect(resBonus.state.turnIndex).toBe(0);
    expect(resBonus.state.bonusRollPending).toBe(true);

    const initNoBonus = snakesLaddersEngine.createInitialState(
      PLAYERS,
      { exactFinish: true, sixBonusRoll: false },
      createSeededRng(1)
    );
    const resNoBonus = snakesLaddersEngine.reduce(
      initNoBonus.state,
      { playerId: 'p1', payload: { type: 'ROLL_DICE' } },
      PLAYERS,
      rngForFace(6)
    );
    expect(resNoBonus.state.players[0].position).toBe(6);
    expect(resNoBonus.state.turnIndex).toBe(1);
    expect(resNoBonus.state.bonusRollPending).toBe(false);
  });

  it('bounces back on overshoot when exactFinish is true and resolves snakes after bounce', () => {
    const init = snakesLaddersEngine.createInitialState(
      PLAYERS,
      { exactFinish: true, sixBonusRoll: true },
      createSeededRng(1)
    );
    // From 99 rolling 3 -> 102 -> bounces to 98
    init.state.players[0].position = 99;
    const bounced = snakesLaddersEngine.reduce(
      init.state,
      { playerId: 'p1', payload: { type: 'ROLL_DICE' } },
      PLAYERS,
      rngForFace(3)
    );
    expect(bounced.state.players[0].position).toBe(98);
    expect(bounced.state.phase).toBe('ROLL');
    expect(bounced.state.lastMove?.kind).toBe('bounce');

    // From 98 rolling 5 -> 103 -> bounces to 97 -> snake down to 78
    const initSnakeBounce = snakesLaddersEngine.createInitialState(
      PLAYERS,
      { exactFinish: true, sixBonusRoll: true },
      createSeededRng(1)
    );
    initSnakeBounce.state.players[0].position = 98;
    const snakeBounced = snakesLaddersEngine.reduce(
      initSnakeBounce.state,
      { playerId: 'p1', payload: { type: 'ROLL_DICE' } },
      PLAYERS,
      rngForFace(5)
    );
    expect(snakeBounced.state.players[0].position).toBe(78);
    expect(snakeBounced.sfx).toContain('chute');
  });

  it('allows overshoot win when exactFinish is false and declares winner at 100', () => {
    const init = snakesLaddersEngine.createInitialState(
      PLAYERS,
      { exactFinish: false, sixBonusRoll: true },
      createSeededRng(1)
    );
    init.state.players[0].position = 98;
    const won = snakesLaddersEngine.reduce(
      init.state,
      { playerId: 'p1', payload: { type: 'ROLL_DICE' } },
      PLAYERS,
      rngForFace(5)
    );
    expect(won.state.players[0].position).toBe(100);
    expect(won.state.phase).toBe('FINISHED');
    expect(won.state.winnerId).toBe('p1');
    expect(snakesLaddersEngine.getWinners?.(won.state)).toEqual(['p1']);
    expect(won.sfx).toContain('win');
  });

  it('handles onForceSkip and onPlayerRemoved without soft-locking', () => {
    const init = snakesLaddersEngine.createInitialState(
      PLAYERS,
      snakesLaddersEngine.defaultSettings,
      createSeededRng(1)
    );
    const skipped = snakesLaddersEngine.onForceSkip!(
      init.state,
      PLAYERS,
      createSeededRng(1)
    );
    expect(skipped.state.turnIndex).toBe(1);

    const removedCurrent = snakesLaddersEngine.onPlayerRemoved!(
      skipped.state,
      'p2',
      PLAYERS.filter((p) => p.id !== 'p2'),
      createSeededRng(1)
    );
    expect(removedCurrent.state.players.map((p) => p.playerId)).toEqual(['p1', 'p3']);
    expect(removedCurrent.state.phase).toBe('ROLL');
    expect(removedCurrent.state.players[removedCurrent.state.turnIndex].playerId).toBe('p3');

    const lastLeft = snakesLaddersEngine.onPlayerRemoved!(
      removedCurrent.state,
      'p3',
      [PLAYERS[0]],
      createSeededRng(1)
    );
    expect(lastLeft.state.phase).toBe('FINISHED');
    expect(snakesLaddersEngine.getWinners?.(lastLeft.state)).toEqual(['p1']);
  });

  it('plays a complete deterministic game to victory with seeded rng', () => {
    const rng = createSeededRng(999);
    let state = snakesLaddersEngine.createInitialState(
      PLAYERS.slice(0, 2),
      snakesLaddersEngine.defaultSettings,
      rng
    ).state;

    let safety = 0;
    while (state.phase !== 'FINISHED' && safety < 500) {
      const currentId = state.players[state.turnIndex].playerId;
      state = snakesLaddersEngine.reduce(
        state,
        { playerId: currentId, payload: { type: 'ROLL_DICE' } },
        PLAYERS.slice(0, 2),
        rng
      ).state;
      safety++;
    }

    expect(state.phase).toBe('FINISHED');
    expect(snakesLaddersEngine.getWinners?.(state)).toHaveLength(1);
    const winnerPos = state.players.find((p) => p.playerId === state.winnerId)?.position;
    expect(winnerPos).toBe(100);
  });
});
