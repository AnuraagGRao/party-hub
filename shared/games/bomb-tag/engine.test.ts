import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BASE_MOVE_SPEED,
  BOMB_TICK_MS,
  BUMPER_PILLARS,
  BUMPER_RADIUS,
  DASH_COOLDOWN_STEPS,
  DASH_MOVE_SPEED,
  PLAYER_RADIUS,
  TAG_COOLDOWN_STEPS,
  TAG_DISTANCE
} from './types.ts';
import { bombTagEngine } from './engine.ts';

function makePlayers(count: number): Player[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `p${idx + 1}`,
    name: `Player ${idx + 1}`,
    avatar: '??',
    color: ['#22d3ee', '#fb7185', '#fbbf24', '#34d399'][idx % 4],
    connected: true,
    seatIndex: idx,
    joinedAt: 1000 + idx
  }));
}

function freshGame(count = 2, fuseSteps?: number) {
  const players = makePlayers(count);
  const settings = { ...bombTagEngine.defaultSettings, ...(fuseSteps ? { fuseSteps } : {}) };
  const out = bombTagEngine.createInitialState(players, settings, createSeededRng(3));
  return { players, state: out.state, out };
}

function place(
  state: ReturnType<typeof freshGame>['state'],
  id: string,
  x: number,
  y: number
) {
  const p = state.players[id];
  p.x = x;
  p.y = y;
}

describe('bombTagEngine', () => {
  it('initializes a live 2–8 player arena with a random holder and alarm', () => {
    const { players, state, out } = freshGame(4);
    expect(bombTagEngine.id).toBe('bomb-tag');
    expect(bombTagEngine.minPlayers).toBe(2);
    expect(bombTagEngine.maxPlayers).toBe(8);
    expect(bombTagEngine.defaultSettings.fuseSteps).toBe(14);
    expect(state.phase).toBe('PLAYING');
    expect(state.playerOrder).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(state.bombTicksLeft).toBe(14);
    expect(state.playerOrder).toContain(state.bombHolderId);
    expect(state.fuseSteps).toBe(14);
    expect(state.players.p1.alive).toBe(true);
    expect(out.sfx).toContain('start');
    expect(out.scheduleAlarmMs).toBe(BOMB_TICK_MS);

    for (const id of state.playerOrder) {
      const p = state.players[id];
      expect(p.x).toBeGreaterThanOrEqual(PLAYER_RADIUS);
      expect(p.x).toBeLessThanOrEqual(ARENA_WIDTH - PLAYER_RADIUS);
      expect(p.y).toBeGreaterThanOrEqual(PLAYER_RADIUS);
      expect(p.y).toBeLessThanOrEqual(ARENA_HEIGHT - PLAYER_RADIUS);
      for (const pillar of BUMPER_PILLARS) {
        expect(Math.hypot(p.x - pillar.x, p.y - pillar.y)).toBeGreaterThanOrEqual(
          BUMPER_RADIUS + PLAYER_RADIUS - 1e-6
        );
      }
    }
    expect(bombTagEngine.getPublicView(state, players).bombHolderId).toBe(state.bombHolderId);
    expect(bombTagEngine.getPrivateView(state, state.bombHolderId, players).hasBomb).toBe(true);
  });

  it('moves, ticks the fuse, dashes with a cooldown, and clamps to arena walls', () => {
    const { players, state } = freshGame(2);
    state.bombHolderId = 'p2';
    state.bombTicksLeft = 14;
    state.tagCooldown = 0;
    place(state, 'p1', 10, 10);
    place(state, 'p2', 90, 52);

    const moved = bombTagEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'MOVE', dx: 1, dy: 0 } },
      players,
      createSeededRng(1)
    );
    expect(moved.state.players.p1.x).toBeCloseTo(10 + BASE_MOVE_SPEED, 5);
    expect(moved.state.players.p1.y).toBeCloseTo(10, 5);
    expect(moved.state.bombTicksLeft).toBe(13);
    expect(moved.sfx).toContain('bomb_tick');
    expect(moved.sfx).not.toContain('hop');

    const dashed = bombTagEngine.reduce(
      moved.state,
      { playerId: 'p1', payload: { type: 'MOVE', dx: 0, dy: 1, dash: true } },
      players,
      createSeededRng(1)
    );
    expect(dashed.state.players.p1.x).toBeCloseTo(20, 5);
    expect(dashed.state.players.p1.y).toBeCloseTo(10 + DASH_MOVE_SPEED, 5);
    expect(dashed.state.players.p1.dashCooldown).toBe(DASH_COOLDOWN_STEPS);
    expect(dashed.state.bombTicksLeft).toBe(12);
    expect(dashed.sfx).toContain('hop');

    // Dash is ignored while on cooldown, so this is a normal-speed step.
    const cooling = bombTagEngine.reduce(
      dashed.state,
      { playerId: 'p1', payload: { type: 'MOVE', dx: 1, dy: 0, dash: true } },
      players,
      createSeededRng(1)
    );
    expect(cooling.state.players.p1.x).toBeCloseTo(20 + BASE_MOVE_SPEED, 5);
    expect(cooling.state.players.p1.y).toBeCloseTo(30, 5);
    expect(cooling.state.players.p1.dashCooldown).toBe(DASH_COOLDOWN_STEPS - 1);

    // Walls clamp the player inside the arena.
    const wallState = cooling.state;
    place(wallState, 'p1', ARENA_WIDTH - 5, 10);
    const wallHit = bombTagEngine.reduce(
      wallState,
      { playerId: 'p1', payload: { type: 'MOVE', dx: 1, dy: -1 } },
      players,
      createSeededRng(1)
    );
    expect(wallHit.state.players.p1.x).toBeCloseTo(ARENA_WIDTH - PLAYER_RADIUS, 5);
    expect(wallHit.state.players.p1.y).toBeCloseTo(PLAYER_RADIUS, 5);

    const priv = bombTagEngine.getPrivateView(wallHit.state, 'p1', players);
    expect(priv.alive).toBe(true);
    expect(priv.hasBomb).toBe(false);
  });

  it('clamps against round bumper pillars and prevents dash tunneling', () => {
    const { players, state } = freshGame(2);
    const pillar = BUMPER_PILLARS[0];
    const minDist = BUMPER_RADIUS + PLAYER_RADIUS;
    state.bombHolderId = 'p2';
    state.bombTicksLeft = 14;
    place(state, 'p1', pillar.x - BUMPER_RADIUS - PLAYER_RADIUS - 2, pillar.y);
    place(state, 'p2', 95, 55);

    const bumped = bombTagEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'MOVE', dx: 1, dy: 0 } },
      players,
      createSeededRng(1)
    );
    const afterBump = bumped.state.players.p1;
    expect(Math.hypot(afterBump.x - pillar.x, afterBump.y - pillar.y)).toBeGreaterThanOrEqual(
      minDist - 1e-6
    );
    expect(afterBump.x).toBeLessThan(pillar.x);

    // Start well to the left and dash straight at the pillar: must not pass through it.
    const tunnelState = bumped.state;
    place(tunnelState, 'p1', pillar.x - 15, pillar.y);
    const dashed = bombTagEngine.reduce(
      tunnelState,
      { playerId: 'p1', payload: { type: 'MOVE', dx: 1, dy: 0, dash: true } },
      players,
      createSeededRng(1)
    );
    const afterDash = dashed.state.players.p1;
    expect(Math.hypot(afterDash.x - pillar.x, afterDash.y - pillar.y)).toBeGreaterThanOrEqual(
      minDist - 1e-6
    );
    expect(afterDash.x).toBeLessThan(pillar.x);
  });

  it('transfers the bomb on proximity with a cooldown preventing instant ping-pong', () => {
    const { players, state } = freshGame(2);
    state.bombHolderId = 'p1';
    state.bombTicksLeft = 14;
    state.tagCooldown = 0;
    place(state, 'p1', 20, 30);
    place(state, 'p2', 38, 30);

    // p2 steps into tag range (distance 8 <= 9).
    const tagged = bombTagEngine.reduce(
      state,
      { playerId: 'p2', payload: { type: 'MOVE', dx: -1, dy: 0 } },
      players,
      createSeededRng(1)
    );
    expect(tagged.state.bombHolderId).toBe('p2');
    expect(tagged.state.tagCooldown).toBe(TAG_COOLDOWN_STEPS);
    expect(tagged.state.bombTicksLeft).toBe(13);
    expect(tagged.sfx).toContain('capture');
    expect(tagged.state.players.p1.alive && tagged.state.players.p2.alive).toBe(true);

    // p1 stays in range, but the tag cooldown blocks an immediate transfer back.
    const blocked = bombTagEngine.reduce(
      tagged.state,
      { playerId: 'p1', payload: { type: 'MOVE', dx: 1, dy: 0 } },
      players,
      createSeededRng(1)
    );
    expect(blocked.state.bombHolderId).toBe('p2');
    expect(blocked.state.tagCooldown).toBe(TAG_COOLDOWN_STEPS - 1);
    expect(Math.hypot(
      blocked.state.players.p1.x - blocked.state.players.p2.x,
      blocked.state.players.p1.y - blocked.state.players.p2.y
    )).toBeLessThanOrEqual(TAG_DISTANCE);

    // Once the cooldown expires, proximity tags it right back.
    const back = bombTagEngine.reduce(
      blocked.state,
      { playerId: 'p1', payload: { type: 'TICK_BOMB' } },
      players,
      createSeededRng(1)
    );
    expect(back.state.bombHolderId).toBe('p1');
    expect(back.state.tagCooldown).toBe(TAG_COOLDOWN_STEPS);
    expect(back.sfx).toContain('capture');
  });

  it('explodes on zero ticks, eliminates the holder, resets fuse, and picks a survivor', () => {
    const { players, state } = freshGame(3, 8);
    state.bombHolderId = 'p1';
    state.bombTicksLeft = 1;
    place(state, 'p1', 10, 10);
    place(state, 'p2', 50, 52);
    place(state, 'p3', 92, 10);

    const out = bombTagEngine.onTimer!(state, players, () => 0);
    expect(out.state.players.p1.alive).toBe(false);
    expect(out.state.players.p2.alive).toBe(true);
    expect(out.state.players.p3.alive).toBe(true);
    expect(out.state.phase).toBe('PLAYING');
    expect(out.state.winners).toBeNull();
    expect(out.state.bombTicksLeft).toBe(8);
    expect(out.state.bombHolderId).toBe('p2');
    expect(out.state.explosions).toBe(1);
    expect(out.state.lastExplosion?.playerId).toBe('p1');
    expect(out.state.lastExplosion?.x).toBe(10);
    expect(out.state.lastExplosion?.y).toBe(10);
    expect(out.sfx).toContain('explosion');
    expect(out.sfx).toContain('bomb_tick');
    expect(out.sfx).not.toContain('win');
    expect(out.scheduleAlarmMs).toBe(BOMB_TICK_MS);
    expect(out.state.lastEventText).toContain('Player 1');
    expect(out.state.lastEventText).toContain('Player 2');

    // The TICK_BOMB action uses the same fuse path.
    const ticked = bombTagEngine.reduce(
      out.state,
      { playerId: 'p3', payload: { type: 'TICK_BOMB' } },
      players,
      createSeededRng(2)
    );
    expect(ticked.state.bombTicksLeft).toBe(7);
    expect(ticked.sfx).toContain('bomb_tick');
  });

  it('ends when one survivor remains and safely ignores alarms after finish', () => {
    const { players, state } = freshGame(2, 3);
    state.bombHolderId = 'p1';
    state.bombTicksLeft = 1;
    place(state, 'p1', 10, 10);
    place(state, 'p2', 90, 52);

    const out = bombTagEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'MOVE', dx: 0, dy: 0 } },
      players,
      createSeededRng(1)
    );
    expect(out.state.players.p1.alive).toBe(false);
    expect(out.state.players.p2.alive).toBe(true);
    expect(out.state.phase).toBe('FINISHED');
    expect(out.state.winners).toEqual(['p2']);
    expect(out.state.bombHolderId).toBe('p2');
    expect(out.state.bombTicksLeft).toBe(0);
    expect(out.sfx).toContain('explosion');
    expect(out.sfx).toContain('win');
    expect(out.scheduleAlarmMs).toBeNull();
    expect(bombTagEngine.getWinners?.(out.state)).toEqual(['p2']);
    expect(out.state.lastEventText).toContain('Player 2 wins');

    const afterFinish = bombTagEngine.onTimer!(out.state, players, createSeededRng(9));
    expect(afterFinish.state).toBe(out.state);
    expect(afterFinish.sfx).toEqual([]);
    expect(afterFinish.scheduleAlarmMs).toBeNull();

    expect(() =>
      bombTagEngine.reduce(
        out.state,
        { playerId: 'p2', payload: { type: 'MOVE', dx: 1, dy: 0 } },
        players,
        createSeededRng(1)
      )
    ).toThrow();
  });

  it('reassigns the core or awards a forfeit win when a player is removed', () => {
    const { players, state } = freshGame(3);
    state.bombHolderId = 'p1';
    state.bombTicksLeft = 5;
    place(state, 'p1', 10, 10);
    place(state, 'p2', 90, 10);
    place(state, 'p3', 90, 52);

    const remaining2 = players.filter((p) => p.id !== 'p1');
    const reassigned = bombTagEngine.onPlayerRemoved!(
      state,
      'p1',
      remaining2,
      () => 0
    );
    expect(reassigned.state.playerOrder).toEqual(['p2', 'p3']);
    expect(reassigned.state.players.p1).toBeUndefined();
    expect(reassigned.state.bombHolderId).toBe('p2');
    expect(reassigned.state.bombTicksLeft).toBe(14);
    expect(reassigned.state.phase).toBe('PLAYING');
    expect(reassigned.sfx).toContain('leave');
    expect(reassigned.scheduleAlarmMs).toBe(BOMB_TICK_MS);

    // Removing another player leaves one survivor and ends the match.
    const remaining1 = remaining2.filter((p) => p.id !== 'p2');
    const forfeit = bombTagEngine.onPlayerRemoved!(
      reassigned.state,
      'p2',
      remaining1,
      () => 0
    );
    expect(forfeit.state.phase).toBe('FINISHED');
    expect(forfeit.state.winners).toEqual(['p3']);
    expect(forfeit.sfx).toContain('win');
    expect(forfeit.scheduleAlarmMs).toBeNull();
  });
});
