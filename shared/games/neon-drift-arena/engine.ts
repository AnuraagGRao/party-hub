import type { GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  ARENA_RADIUS,
  MIN_ARENA_RADIUS,
  NEON_PLAYER_RADIUS,
  ROUND_SPAWN_RADIUS,
  type NeonDriftAction,
  type NeonDriftPhase,
  type NeonDriftPrivateView,
  type NeonDriftPublicView,
  type NeonDriftSettings,
  type NeonDriftState,
  type NeonPlayerState
} from './types.ts';

export {
  ARENA_RADIUS,
  MIN_ARENA_RADIUS,
  NEON_PLAYER_RADIUS,
  ROUND_SPAWN_RADIUS
} from './types.ts';

export const NEON_TICK_MS = 100;
const ARENA_SHRINK_PER_TICK = 0.35;
const INPUT_ARENA_SHRINK = 0.04;
const BOOST_COST = 35;
const BOOST_IMPULSE = 24;
const STEER_IMPULSE = 7.5;
const MAX_SPEED = 92;
const FRICTION_RATE = 2.35;
const BOOST_REGEN_PER_SEC = 6.5;
const ROUND_OVER_AUTO_TICKS = 25;

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  const twoPi = Math.PI * 2;
  let a = angle % twoPi;
  if (a < 0) a += twoPi;
  return a;
}

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Drifter';
}

function clonePlayers(
  players: Record<string, NeonPlayerState>
): Record<string, NeonPlayerState> {
  const out: Record<string, NeonPlayerState> = {};
  for (const [id, p] of Object.entries(players)) out[id] = { ...p };
  return out;
}

function placeOnRing(
  players: Record<string, NeonPlayerState>,
  order: string[],
  roundSalt = 0
): void {
  const count = Math.max(1, order.length);
  order.forEach((id, i) => {
    const p = players[id];
    if (!p) return;
    const angle = normalizeAngle((i / count) * Math.PI * 2 + Math.PI * 0.25 + roundSalt);
    p.x = Math.cos(angle) * ROUND_SPAWN_RADIUS;
    p.y = Math.sin(angle) * ROUND_SPAWN_RADIUS;
    p.vx = 0;
    p.vy = 0;
    p.angle = normalizeAngle(Math.atan2(-p.y, -p.x));
    p.alive = true;
    p.boostEnergy = 100;
  });
}

interface PhysicsEvents {
  collided: boolean;
  eliminated: string[];
}

function runPhysics(
  players: Record<string, NeonPlayerState>,
  order: string[],
  dt: number,
  regenEnergy = false
): PhysicsEvents {
  const step = Math.max(0, Math.min(0.25, dt));
  const events: PhysicsEvents = { collided: false, eliminated: [] };

  for (const id of order) {
    const p = players[id];
    if (!p || !p.alive) continue;
    const drag = Math.exp(-FRICTION_RATE * step);
    p.vx *= drag;
    p.vy *= drag;
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > MAX_SPEED) {
      const scale = MAX_SPEED / speed;
      p.vx *= scale;
      p.vy *= scale;
    }
    if (speed < 0.02) {
      p.vx = 0;
      p.vy = 0;
    }
    p.x += p.vx * step;
    p.y += p.vy * step;
    if (regenEnergy) {
      p.boostEnergy = clamp(p.boostEnergy + BOOST_REGEN_PER_SEC * step, 0, 100);
    }
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      p.x = 0;
      p.y = 0;
    }
  }

  // Two gentle resolution passes for stable elastic bumper knockback.
  const minDist = NEON_PLAYER_RADIUS * 2;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < order.length; i++) {
      const a = players[order[i]];
      if (!a || !a.alive) continue;
      for (let j = i + 1; j < order.length; j++) {
        const b = players[order[j]];
        if (!b || !b.alive) continue;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        if (dist >= minDist) continue;
        events.collided = true;
        if (dist < 1e-6) {
          const fallbackAngle = ((i * 73 + j * 37) % 360) * (Math.PI / 180);
          dx = Math.cos(fallbackAngle);
          dy = Math.sin(fallbackAngle);
          dist = 1e-6;
        }
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        a.x -= nx * overlap * 0.5;
        a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.y += ny * overlap * 0.5;

        const rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rvn < 0) {
          // Equal-mass elastic impulse.
          const jImpulse = -(2 * rvn) / 2;
          a.vx -= jImpulse * nx;
          a.vy -= jImpulse * ny;
          b.vx += jImpulse * nx;
          b.vy += jImpulse * ny;
        }
      }
    }
  }

  return events;
}

interface StepResult {
  eliminated: string[];
  collided: boolean;
  roundWinnerId: string | null;
  matchWinnerId: string | null;
  sfx: SfxCue[];
}

function applyRingOuts(
  state: NeonDriftState,
  alreadyEliminated: string[]
): { newlyEliminated: string[] } {
  const newlyEliminated: string[] = [];
  for (const id of state.playerOrder) {
    const p = state.players[id];
    if (!p || !p.alive) continue;
    const dist = Math.hypot(p.x, p.y);
    if (!Number.isFinite(dist)) {
      p.x = 0;
      p.y = 0;
      continue;
    }
    if (dist > state.arenaRadius) {
      p.alive = false;
      p.vx = 0;
      p.vy = 0;
      newlyEliminated.push(id);
      alreadyEliminated.push(id);
    }
  }
  return { newlyEliminated };
}

function settleRound(state: NeonDriftState): StepResult {
  const result: StepResult = {
    eliminated: [],
    collided: false,
    roundWinnerId: null,
    matchWinnerId: null,
    sfx: []
  };
  if (state.phase !== 'PLAYING') return result;

  const aliveIds = state.playerOrder.filter((id) => state.players[id]?.alive);
  if (aliveIds.length > 1) return result;

  const winnerId = aliveIds[0] ?? null;
  state.roundWinnerId = winnerId;
  state.roundOverTicks = 0;
  result.roundWinnerId = winnerId;

  if (winnerId) {
    const winner = state.players[winnerId];
    if (winner) {
      winner.roundsWon += 1;
      if (winner.roundsWon >= state.roundsToWin) {
        state.phase = 'FINISHED';
        state.winners = [winnerId];
        state.lastEventText = `${winnerId} wins Neon Drift Arena!`;
        result.matchWinnerId = winnerId;
        result.sfx.push('win');
        return result;
      }
      state.lastEventText = `Round ${state.round} won by ${winnerId}!`;
    }
    state.phase = 'ROUND_OVER';
    result.sfx.push('capture');
  } else {
    state.phase = 'ROUND_OVER';
    state.lastEventText = `Round ${state.round}: double ring-out!`;
    result.sfx.push('chute');
  }
  return result;
}

function resolveDisplayNames(state: NeonDriftState, players: Player[]): void {
  if (state.roundWinnerId) {
    state.lastEventText = `Round ${state.round} won by ${playerName(
      players,
      state.roundWinnerId
    )}!`;
  }
  if (state.phase === 'FINISHED' && state.winners?.[0]) {
    state.lastEventText = `${playerName(players, state.winners[0])} wins Neon Drift Arena!`;
  }
}

function createNextRoundState(state: NeonDriftState, players: Player[]): NeonDriftState {
  const next: NeonDriftState = {
    ...state,
    phase: 'PLAYING' as NeonDriftPhase,
    round: state.round + 1,
    arenaRadius: ARENA_RADIUS,
    roundOverTicks: 0,
    roundWinnerId: null,
    players: clonePlayers(state.players),
    tick: state.tick + 1
  };
  placeOnRing(next.players, next.playerOrder, next.round * 0.37);
  next.lastEventText = `Round ${next.round} — stay inside the ring!`;
  if (players.length > 0) resolveDisplayNames(next, players);
  return next;
}

function scheduleFor(phase: NeonDriftPhase): number | null {
  return phase === 'FINISHED' ? null : NEON_TICK_MS;
}

export const neonDriftArenaEngine: GameEngineModule<
  NeonDriftState,
  NeonDriftPublicView,
  NeonDriftPrivateView,
  NeonDriftAction,
  NeonDriftSettings
> = {
  id: 'neon-drift-arena',
  name: 'Neon Drift Arena',
  tagline: 'Top-down bumper sumo showdown',
  description:
    'Drift, boost-ram rivals and shove them past the pulsing plasma ring. The arena shrinks — be the last drifter standing.',
  category: 'party',
  accentColor: '#06b6d4',
  minPlayers: 2,
  maxPlayers: 6,
  defaultSettings: {
    roundsToWin: 3
  },
  settingsSchema: [
    {
      key: 'roundsToWin',
      label: 'Rounds to Win',
      type: 'number',
      min: 1,
      max: 7
    }
  ],

  createInitialState(players, settings, rng) {
    const order = players.map((p) => p.id);
    const rawRounds = Number(settings?.roundsToWin ?? 3);
    const roundsToWin = Number.isFinite(rawRounds)
      ? clamp(Math.round(rawRounds), 1, 9)
      : 3;
    const drifters: Record<string, NeonPlayerState> = {};

    order.forEach((id, i) => {
      const player = players[i];
      drifters[id] = {
        playerId: id,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        angle: 0,
        boostEnergy: 100,
        alive: true,
        roundsWon: 0,
        color: player?.color ?? '#06b6d4'
      };
    });
    placeOnRing(drifters, order, 0);

    return {
      state: {
        settings: { roundsToWin },
        phase: 'PLAYING',
        round: 1,
        arenaRadius: ARENA_RADIUS,
        tick: 0,
        roundOverTicks: 0,
        playerOrder: order,
        players: drifters,
        roundsToWin,
        roundWinnerId: null,
        winners: null,
        lastEventText: 'Round 1 — stay inside the ring!'
      },
      sfx: ['start'],
      scheduleAlarmMs: NEON_TICK_MS
    };
  },

  reduce(state, action, players) {
    if (!action || typeof action.playerId !== 'string') {
      throw new Error('Invalid action.');
    }
    const payload = action.payload;
    if (!payload || typeof payload.type !== 'string') {
      throw new Error('Invalid action payload.');
    }

    if (payload.type === 'NEXT_ROUND') {
      if (state.phase === 'FINISHED') throw new Error('Match already finished.');
      if (state.phase !== 'ROUND_OVER') throw new Error('Round still in progress.');
      const next = createNextRoundState(state, players);
      return {
        state: next,
        sfx: ['start'],
        scheduleAlarmMs: scheduleFor(next.phase)
      };
    }

    if (payload.type !== 'STEER_INPUT') throw new Error('Unknown action.');
    if (state.phase === 'FINISHED') throw new Error('Match already finished.');
    if (state.phase === 'ROUND_OVER') throw new Error('Round over — waiting for next round.');

    const base = state.players[action.playerId];
    if (!base) throw new Error('Unknown player.');
    if (!base.alive) throw new Error('Drifter eliminated.');
    if (
      typeof payload.dx !== 'number' ||
      typeof payload.dy !== 'number' ||
      !Number.isFinite(payload.dx) ||
      !Number.isFinite(payload.dy)
    ) {
      throw new Error('Invalid steer input.');
    }

    let dx = clamp(payload.dx, -1, 1);
    let dy = clamp(payload.dy, -1, 1);
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    const hasDirection = Math.hypot(dx, dy) > 0.01;

    const next: NeonDriftState = {
      ...state,
      players: clonePlayers(state.players),
      tick: state.tick + 1
    };
    const p = next.players[action.playerId];

    if (hasDirection) {
      p.angle = normalizeAngle(Math.atan2(dy, dx));
    }

    p.vx += dx * STEER_IMPULSE;
    p.vy += dy * STEER_IMPULSE;

    const sfx: SfxCue[] = [];
    let boosted = false;
    if (payload.boost === true && p.boostEnergy >= BOOST_COST) {
      p.boostEnergy = clamp(p.boostEnergy - BOOST_COST, 0, 100);
      const bdx = hasDirection ? dx / Math.max(1e-6, Math.hypot(dx, dy)) : Math.cos(p.angle);
      const bdy = hasDirection ? dy / Math.max(1e-6, Math.hypot(dx, dy)) : Math.sin(p.angle);
      p.vx += bdx * BOOST_IMPULSE;
      p.vy += bdy * BOOST_IMPULSE;
      boosted = true;
      sfx.push('ladder');
    }
    if (!Number.isFinite(p.vx) || !Number.isFinite(p.vy)) {
      p.vx = 0;
      p.vy = 0;
    }
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > MAX_SPEED) {
      const scale = MAX_SPEED / speed;
      p.vx *= scale;
      p.vy *= scale;
    }

    next.arenaRadius = Math.max(
      MIN_ARENA_RADIUS,
      finiteOr(next.arenaRadius - INPUT_ARENA_SHRINK, MIN_ARENA_RADIUS)
    );

    const events = runPhysics(next.players, next.playerOrder, 0.03);
    const ringOuts = applyRingOuts(next, events.eliminated);
    const settled = settleRound(next);

    if (settled.matchWinnerId) {
      const winnerName = playerName(players, settled.matchWinnerId);
      next.lastEventText = `${winnerName} wins Neon Drift Arena!`;
    } else if (settled.roundWinnerId) {
      const winnerName = playerName(players, settled.roundWinnerId);
      next.lastEventText = `Round ${next.round} won by ${winnerName}!`;
    } else if (ringOuts.newlyEliminated.length > 0) {
      const outName = playerName(players, ringOuts.newlyEliminated[0]);
      next.lastEventText = `${outName} drifted out of the ring!`;
    }

    if (ringOuts.newlyEliminated.length > 0 && !settled.roundWinnerId) {
      sfx.push('chute');
    }
    if (events.collided && !boosted && ringOuts.newlyEliminated.length === 0) {
      sfx.push('capture');
    }
    if (settled.matchWinnerId) {
      if (!sfx.includes('win')) sfx.push('win');
    } else if (settled.roundWinnerId) {
      sfx.push('capture');
    }

    return {
      state: next,
      sfx: sfx.filter((cue, idx) => sfx.indexOf(cue) === idx),
      scheduleAlarmMs: scheduleFor(next.phase)
    };
  },

  onTimer(state, players) {
    if (state.phase === 'FINISHED') {
      return { state, sfx: [], scheduleAlarmMs: null };
    }

    if (state.phase === 'ROUND_OVER') {
      const next: NeonDriftState = {
        ...state,
        tick: state.tick + 1,
        roundOverTicks: state.roundOverTicks + 1
      };
      if (next.roundOverTicks >= ROUND_OVER_AUTO_TICKS) {
        const autoNext = createNextRoundState(next, players);
        return {
          state: autoNext,
          sfx: ['start'],
          scheduleAlarmMs: scheduleFor(autoNext.phase)
        };
      }
      return { state: next, sfx: [], scheduleAlarmMs: NEON_TICK_MS };
    }

    const next: NeonDriftState = {
      ...state,
      players: clonePlayers(state.players),
      tick: state.tick + 1,
      arenaRadius: Math.max(
        MIN_ARENA_RADIUS,
        finiteOr(state.arenaRadius - ARENA_SHRINK_PER_TICK, MIN_ARENA_RADIUS)
      )
    };

    const events = runPhysics(next.players, next.playerOrder, 0.1, true);
    const ringOuts = applyRingOuts(next, events.eliminated);
    const settled = settleRound(next);
    const sfx: SfxCue[] = [];

    if (settled.matchWinnerId) {
      next.lastEventText = `${playerName(players, settled.matchWinnerId)} wins Neon Drift Arena!`;
    } else if (settled.roundWinnerId) {
      next.lastEventText = `Round ${next.round} won by ${playerName(
        players,
        settled.roundWinnerId
      )}!`;
    } else if (ringOuts.newlyEliminated.length > 0) {
      next.lastEventText = `${playerName(players, ringOuts.newlyEliminated[0])} drifted out of the ring!`;
    }

    if (ringOuts.newlyEliminated.length > 0) sfx.push('chute');
    if (events.collided && ringOuts.newlyEliminated.length === 0) sfx.push('capture');
    if (settled.matchWinnerId) {
      if (!sfx.includes('win')) sfx.push('win');
    } else if (settled.roundWinnerId) {
      sfx.push('capture');
    }

    return {
      state: next,
      sfx: sfx.filter((cue, idx) => sfx.indexOf(cue) === idx),
      scheduleAlarmMs: scheduleFor(next.phase)
    };
  },

  onPlayerRemoved(state, removedPlayerId, players) {
    const next: NeonDriftState = {
      ...state,
      players: clonePlayers(state.players),
      playerOrder: state.playerOrder.filter((id) => id !== removedPlayerId),
      tick: state.tick + 1
    };
    delete next.players[removedPlayerId];

    const sfx: SfxCue[] = ['leave'];
    if (next.playerOrder.length === 0) {
      next.phase = 'FINISHED';
      next.winners = [];
      next.lastEventText = 'Match cancelled.';
      return { state: next, sfx, scheduleAlarmMs: null };
    }

    if (state.phase === 'PLAYING') {
      const aliveIds = next.playerOrder.filter((id) => next.players[id]?.alive);
      if (aliveIds.length <= 1 && next.playerOrder.length <= 1) {
        const winner = aliveIds[0] ?? next.playerOrder[0];
        const winnerState = next.players[winner];
        if (winnerState) {
          winnerState.roundsWon += 1;
          if (winnerState.roundsWon >= next.roundsToWin) {
            next.phase = 'FINISHED';
            next.winners = [winner];
            next.lastEventText = `${playerName(players, winner)} wins by forfeit!`;
            sfx.push('win');
            return { state: next, sfx, scheduleAlarmMs: null };
          }
        }
        next.phase = 'ROUND_OVER';
        next.roundWinnerId = winner ?? null;
        next.roundOverTicks = 0;
        next.lastEventText = `${playerName(players, winner ?? '')} takes the round by forfeit!`;
        return { state: next, sfx, scheduleAlarmMs: NEON_TICK_MS };
      }
      if (aliveIds.length === 1) {
        // Continue normally: the remaining drifter can finish the round or match.
      }
    }

    if (state.phase === 'ROUND_OVER' && next.playerOrder.length === 1) {
      const winner = next.playerOrder[0];
      const winnerState = next.players[winner];
      if (winnerState) {
        if (state.roundWinnerId !== winner) winnerState.roundsWon += 1;
        if (winnerState.roundsWon >= next.roundsToWin) {
          next.phase = 'FINISHED';
          next.winners = [winner];
          next.lastEventText = `${playerName(players, winner)} wins by forfeit!`;
          sfx.push('win');
          return { state: next, sfx, scheduleAlarmMs: null };
        }
      }
      next.roundWinnerId = winner;
    }

    return {
      state: next,
      sfx,
      scheduleAlarmMs: scheduleFor(next.phase)
    };
  },

  getPublicView(state): NeonDriftPublicView {
    return {
      phase: state.phase,
      round: state.round,
      arenaRadius: state.arenaRadius,
      tick: state.tick,
      roundOverTicks: state.roundOverTicks,
      playerOrder: state.playerOrder,
      players: state.players,
      roundsToWin: state.roundsToWin,
      roundWinnerId: state.roundWinnerId,
      winners: state.winners,
      lastEventText: state.lastEventText
    };
  },

  getPrivateView(state, playerId): NeonDriftPrivateView {
    const me = state.players[playerId] ?? null;
    const boostEnergy = me?.boostEnergy ?? 0;
    return {
      me,
      alive: Boolean(me?.alive),
      boostEnergy,
      canBoost: Boolean(me?.alive && boostEnergy >= BOOST_COST && state.phase === 'PLAYING'),
      phase: state.phase,
      round: state.round,
      roundWinnerId: state.roundWinnerId
    };
  },

  getWinners(state) {
    return state.winners;
  }
};

export { BOOST_COST };
