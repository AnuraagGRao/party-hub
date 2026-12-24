import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import {
  ARENA_RADIUS,
  MIN_ARENA_RADIUS,
  neonDriftArenaEngine
} from './engine.ts';
import { NEON_PLAYER_RADIUS, ROUND_SPAWN_RADIUS } from './types.ts';

const P: Player[] = [
  { id: 'p1', name: 'Cyan', avatar: '🦊', color: '#22d3ee', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'p2', name: 'Rose', avatar: '🐉', color: '#fb7185', connected: true, seatIndex: 1, joinedAt: 2 }
];

function assertNoNaN(value: unknown, path = 'root') {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `Non-finite number at ${path}: ${value}`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoNaN(item, `${path}[${idx}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, val] of Object.entries(value)) assertNoNaN(val, `${path}.${key}`);
  }
}

function init(settings = neonDriftArenaEngine.defaultSettings, seed = 5) {
  const rng = createSeededRng(seed);
  return neonDriftArenaEngine.createInitialState(P, settings, rng).state;
}

describe('neonDriftArenaEngine', () => {
  it('initializes a 100-radius circular arena with distinct drifters and no NaN', () => {
    const state = init();
    expect(neonDriftArenaEngine.id).toBe('neon-drift-arena');
    expect(neonDriftArenaEngine.category).toBe('party');
    expect(neonDriftArenaEngine.accentColor).toBe('#06b6d4');
    expect(neonDriftArenaEngine.minPlayers).toBe(2);
    expect(neonDriftArenaEngine.maxPlayers).toBe(6);
    expect(ARENA_RADIUS).toBe(100);
    expect(MIN_ARENA_RADIUS).toBe(42);
    expect(state.arenaRadius).toBe(100);
    expect(state.phase).toBe('PLAYING');
    expect(state.round).toBe(1);
    expect(state.roundsToWin).toBe(3);
    expect(state.players.p1.alive).toBe(true);
    expect(state.players.p2.alive).toBe(true);
    expect(state.players.p1.boostEnergy).toBe(100);
    expect(state.players.p2.boostEnergy).toBe(100);
    expect(state.players.p1.roundsWon).toBe(0);
    const d1 = Math.hypot(state.players.p1.x, state.players.p1.y);
    const d2 = Math.hypot(state.players.p2.x, state.players.p2.y);
    expect(d1).toBeCloseTo(ROUND_SPAWN_RADIUS, 4);
    expect(d2).toBeCloseTo(ROUND_SPAWN_RADIUS, 4);
    expect(Math.hypot(state.players.p1.x - state.players.p2.x, state.players.p1.y - state.players.p2.y)).toBeGreaterThan(
      NEON_PLAYER_RADIUS * 2
    );
    expect(neonDriftArenaEngine.getPublicView(state, P).arenaRadius).toBe(100);
    expect(neonDriftArenaEngine.getPrivateView(state, 'p1', P).canBoost).toBe(true);
    assertNoNaN(state);
    assertNoNaN(neonDriftArenaEngine.getPublicView(state, P));
    assertNoNaN(neonDriftArenaEngine.getPrivateView(state, 'p1', P));
  });

  it('applies steering impulse, spends boost energy, and resolves elastic collision knockback', () => {
    const rng = createSeededRng(9);
    let state = init();
    // Place both bumpers overlapping with opposing velocities toward each other.
    state = {
      ...state,
      players: {
        ...state.players,
        p1: { ...state.players.p1, x: -4, y: 0, vx: 40, vy: 0 },
        p2: { ...state.players.p2, x: 4, y: 0, vx: -40, vy: 0 }
      }
    };
    const beforeEnergy = state.players.p1.boostEnergy;
    state = neonDriftArenaEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'STEER_INPUT', dx: 0, dy: 0, boost: true } },
      P,
      rng
    ).state;
    const a = state.players.p1;
    const b = state.players.p2;
    expect(a.boostEnergy).toBeLessThan(beforeEnergy - 34);
    expect(a.boostEnergy).toBeGreaterThanOrEqual(0);
    const sep = Math.hypot(b.x - a.x, b.y - a.y);
    expect(sep).toBeGreaterThanOrEqual(NEON_PLAYER_RADIUS * 2 - 0.05);
    // Elastic equal-mass collision reverses the approaching velocities.
    expect(a.vx).toBeLessThan(0);
    expect(b.vx).toBeGreaterThan(0);

    // Boost cannot be spammed when energy is gone.
    let s2 = init();
    s2 = neonDriftArenaEngine.reduce(
      s2,
      { playerId: 'p1', payload: { type: 'STEER_INPUT', dx: 1, dy: 0, boost: true } },
      P,
      rng
    ).state;
    expect(s2.players.p1.boostEnergy).toBeLessThan(70);
    expect(s2.players.p1.boostEnergy).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(s2.players.p1.x)).toBe(true);
    expect(Number.isFinite(s2.players.p1.y)).toBe(true);
    assertNoNaN(s2);
  });

  it('regenerates boost energy on timer ticks only, never in the input physics step', () => {
    const rng = createSeededRng(17);
    let state = init();
    state = neonDriftArenaEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'STEER_INPUT', dx: 1, dy: 0, boost: true } },
      P,
      rng
    ).state;
    // A boost costs 35 energy; the STEER_INPUT physics step must not refund any of it.
    expect(state.players.p1.boostEnergy).toBe(65);

    // Spamming inputs cannot farm energy because regen is skipped inside reduce.
    let spammed = state;
    for (let i = 0; i < 20; i++) {
      spammed = neonDriftArenaEngine.reduce(
        spammed,
        { playerId: 'p1', payload: { type: 'STEER_INPUT', dx: 1, dy: 0 } },
        P,
        createSeededRng(18 + i)
      ).state;
    }
    expect(spammed.players.p1.boostEnergy).toBe(65);

    // Server timer ticks (dt = 0.1s) apply the 6.5/sec regen.
    const ticked = neonDriftArenaEngine.onTimer!(state, P, createSeededRng(19)).state;
    expect(ticked.players.p1.boostEnergy).toBeCloseTo(65 + 6.5 * 0.1, 5);
  });

  it('eliminates ring-outs, awards rounds, advances rounds, and crowns the match winner', () => {
    const rng = createSeededRng(21);
    let state = init({ roundsToWin: 2 });
    expect(state.roundsToWin).toBe(2);

    const forceRingOutP2 = () => {
      state = {
        ...state,
        players: {
          ...state.players,
          p2: {
            ...state.players.p2,
            x: state.arenaRadius - 0.4,
            y: 0,
            vx: 70,
            vy: 0
          }
        }
      };
      state = neonDriftArenaEngine.reduce(
        state,
        { playerId: 'p2', payload: { type: 'STEER_INPUT', dx: 1, dy: 0 } },
        P,
        rng
      ).state;
    };

    forceRingOutP2();
    expect(state.players.p2.alive).toBe(false);
    expect(state.players.p1.alive).toBe(true);
    expect(state.players.p1.roundsWon).toBe(1);
    expect(state.phase).toBe('ROUND_OVER');
    expect(state.roundWinnerId).toBe('p1');
    expect(state.round).toBe(1);
    expect(neonDriftArenaEngine.getWinners?.(state)).toBeNull();
    expect(() =>
      neonDriftArenaEngine.reduce(
        state,
        { playerId: 'p2', payload: { type: 'STEER_INPUT', dx: 0, dy: 1 } },
        P,
        rng
      )
    ).toThrow();

    const nextOut = neonDriftArenaEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'NEXT_ROUND' } },
      P,
      rng
    );
    state = nextOut.state;
    expect(state.phase).toBe('PLAYING');
    expect(state.round).toBe(2);
    expect(state.arenaRadius).toBe(ARENA_RADIUS);
    expect(state.roundWinnerId).toBeNull();
    expect(state.players.p1.alive).toBe(true);
    expect(state.players.p2.alive).toBe(true);
    expect(state.players.p1.roundsWon).toBe(1);
    expect(state.players.p2.roundsWon).toBe(0);

    forceRingOutP2();
    expect(state.players.p1.roundsWon).toBe(2);
    expect(state.phase).toBe('FINISHED');
    expect(state.winners).toEqual(['p1']);
    expect(neonDriftArenaEngine.getWinners?.(state)).toEqual(['p1']);
    const pub = neonDriftArenaEngine.getPublicView(state, P);
    expect(pub.winners).toEqual(['p1']);
    expect(pub.phase).toBe('FINISHED');
    assertNoNaN(state);

    // Next round is rejected once the match is over.
    expect(() =>
      neonDriftArenaEngine.reduce(
        state,
        { playerId: 'p1', payload: { type: 'NEXT_ROUND' } },
        P,
        rng
      )
    ).toThrow();
  });

  it('shrinks the arena each tick from 100 down to 42 and auto-advances rounds', () => {
    const rng = createSeededRng(13);
    let state = init({ roundsToWin: 3 });
    let out = neonDriftArenaEngine.onTimer!(state, P, rng);
    expect(out.state.arenaRadius).toBeLessThan(ARENA_RADIUS);
    expect(out.state.arenaRadius).toBeGreaterThan(MIN_ARENA_RADIUS);
    expect(out.scheduleAlarmMs).toBeGreaterThan(0);

    // Keep both drifters safely near the center so we can observe the full shrink clamp.
    state = out.state;
    for (let i = 0; i < 240; i++) {
      state = {
        ...state,
        players: {
          ...state.players,
          p1: { ...state.players.p1, x: 0, y: -10, vx: 0, vy: 0, alive: true },
          p2: { ...state.players.p2, x: 0, y: 10, vx: 0, vy: 0, alive: true }
        }
      };
      out = neonDriftArenaEngine.onTimer!(state, P, rng);
      state = out.state;
      if (state.phase !== 'PLAYING') break;
    }
    expect(state.arenaRadius).toBeGreaterThanOrEqual(MIN_ARENA_RADIUS);
    expect(state.arenaRadius).toBeCloseTo(MIN_ARENA_RADIUS, 5);
    assertNoNaN(state);

    // Force a round over, then let the timer auto-advance after its countdown.
    let roundState = init({ roundsToWin: 2 });
    roundState = {
      ...roundState,
      players: {
        ...roundState.players,
        p2: { ...roundState.players.p2, x: 99.9, y: 0, vx: 80, vy: 0 }
      }
    };
    let timerOut = neonDriftArenaEngine.onTimer!(roundState, P, rng);
    roundState = timerOut.state;
    expect(roundState.phase).toBe('ROUND_OVER');
    for (let i = 0; i < 30; i++) {
      timerOut = neonDriftArenaEngine.onTimer!(roundState, P, rng);
      roundState = timerOut.state;
      if (roundState.phase === 'PLAYING') break;
    }
    expect(roundState.phase).toBe('PLAYING');
    expect(roundState.round).toBe(2);
    expect(roundState.arenaRadius).toBe(ARENA_RADIUS);
    assertNoNaN(roundState);
  });
});
