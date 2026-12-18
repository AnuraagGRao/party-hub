import type { EngineOutput, GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BASE_MOVE_SPEED,
  BOMB_TICK_MS,
  BUMPER_PILLARS,
  BUMPER_RADIUS,
  DASH_COOLDOWN_STEPS,
  DASH_MOVE_SPEED,
  DEFAULT_FUSE_STEPS,
  MAX_FUSE_STEPS,
  MIN_FUSE_STEPS,
  PLAYER_RADIUS,
  TAG_COOLDOWN_STEPS,
  TAG_DISTANCE,
  type BombPlayerState,
  type BombTagAction,
  type BombTagPhase,
  type BombTagPrivateView,
  type BombTagPublicView,
  type BombTagSettings,
  type BombTagState
} from './types.ts';

export {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BASE_MOVE_SPEED,
  BOMB_TICK_MS,
  BUMPER_PILLARS,
  BUMPER_RADIUS,
  DASH_COOLDOWN_STEPS,
  DASH_MOVE_SPEED,
  DEFAULT_FUSE_STEPS,
  MAX_FUSE_STEPS,
  MIN_FUSE_STEPS,
  PLAYER_RADIUS,
  TAG_COOLDOWN_STEPS,
  TAG_DISTANCE
} from './types.ts';

const SPAWN_RADIUS_X = 40;
const SPAWN_RADIUS_Y = 22;
const COLLISION_SUBSTEP = 1.5;

interface Mover {
  playerId: string;
  dx: number;
  dy: number;
  dashRequested: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Player';
}

function clonePlayers(
  players: Record<string, BombPlayerState>
): Record<string, BombPlayerState> {
  const out: Record<string, BombPlayerState> = {};
  for (const [id, p] of Object.entries(players)) out[id] = { ...p };
  return out;
}

function pickRandomId(order: string[], rng: () => number): string {
  if (order.length === 0) return '';
  const roll = rng();
  const safeRoll = Number.isFinite(roll) ? roll : 0;
  const idx = clamp(Math.floor(safeRoll * order.length), 0, order.length - 1);
  return order[idx] ?? order[0];
}

/** Clamp to the arena walls and push out of any solid round bumper pillar. */
function resolveArenaPosition(x: number, y: number): { x: number; y: number } {
  let px = clamp(
    finiteOr(x, ARENA_WIDTH / 2),
    PLAYER_RADIUS,
    ARENA_WIDTH - PLAYER_RADIUS
  );
  let py = clamp(
    finiteOr(y, ARENA_HEIGHT / 2),
    PLAYER_RADIUS,
    ARENA_HEIGHT - PLAYER_RADIUS
  );
  const minDist = BUMPER_RADIUS + PLAYER_RADIUS;

  for (let pass = 0; pass < 2; pass++) {
    for (const pillar of BUMPER_PILLARS) {
      let dx = px - pillar.x;
      let dy = py - pillar.y;
      let dist = Math.hypot(dx, dy);
      if (dist < minDist) {
        if (dist < 1e-6) {
          dx = 1;
          dy = 0;
          dist = 1;
        }
        const nx = dx / dist;
        const ny = dy / dist;
        px = pillar.x + nx * (minDist + 0.001);
        py = pillar.y + ny * (minDist + 0.001);
        px = clamp(px, PLAYER_RADIUS, ARENA_WIDTH - PLAYER_RADIUS);
        py = clamp(py, PLAYER_RADIUS, ARENA_HEIGHT - PLAYER_RADIUS);
      }
    }
  }

  return { x: px, y: py };
}

/** Sub-stepped movement prevents dashes from tunneling through round bumpers. */
function moveWithBumpers(
  startX: number,
  startY: number,
  moveX: number,
  moveY: number
): { x: number; y: number } {
  const distance = Math.hypot(moveX, moveY);
  if (distance < 1e-9) return { x: startX, y: startY };

  const steps = Math.max(1, Math.ceil(distance / COLLISION_SUBSTEP));
  const stepX = moveX / steps;
  const stepY = moveY / steps;
  let pos = { x: startX, y: startY };

  for (let i = 0; i < steps; i++) {
    pos = resolveArenaPosition(pos.x + stepX, pos.y + stepY);
  }
  return pos;
}

function spawnPositions(order: string[], players: Player[]): Record<string, BombPlayerState> {
  const out: Record<string, BombPlayerState> = {};
  const count = Math.max(1, order.length);
  order.forEach((id, idx) => {
    const angle = -Math.PI / 2 + (idx / count) * Math.PI * 2;
    const pos = resolveArenaPosition(
      ARENA_WIDTH / 2 + Math.cos(angle) * SPAWN_RADIUS_X,
      ARENA_HEIGHT / 2 + Math.sin(angle) * SPAWN_RADIUS_Y
    );
    const color = players.find((p) => p.id === id)?.color ?? players[idx]?.color ?? '#f97316';
    out[id] = {
      playerId: id,
      x: pos.x,
      y: pos.y,
      alive: true,
      dashCooldown: 0,
      color
    };
  });
  return out;
}

function findTagTarget(
  players: Record<string, BombPlayerState>,
  order: string[],
  holderId: string
): string | null {
  const holder = players[holderId];
  if (!holder || !holder.alive) return null;

  let bestId: string | null = null;
  let bestDist = Infinity;
  for (const id of order) {
    if (id === holderId) continue;
    const other = players[id];
    if (!other || !other.alive) continue;
    const dist = Math.hypot(other.x - holder.x, other.y - holder.y);
    if (dist <= TAG_DISTANCE && dist < bestDist - 1e-9) {
      bestId = id;
      bestDist = dist;
    }
  }
  return bestId;
}

function resolveSurvivorFinish(
  next: BombTagState,
  players: Player[],
  survivors: string[],
  sfx: SfxCue[],
  prefix: string
): void {
  next.phase = 'FINISHED';
  next.winners = survivors.length === 1 ? [survivors[0]] : [];
  next.bombHolderId = survivors[0] ?? '';
  next.bombTicksLeft = 0;
  next.tagCooldown = 0;
  if (survivors.length === 1) {
    next.lastEventText = `${prefix} ${playerName(players, survivors[0])} wins Bomb Tag!`;
    if (!sfx.includes('win')) sfx.push('win');
  } else {
    next.lastEventText = `${prefix} Match over.`;
  }
}

function advanceTick(
  state: BombTagState,
  players: Player[],
  rng: () => number,
  mover: Mover | null
): EngineOutput<BombTagState> {
  const next: BombTagState = {
    ...state,
    players: clonePlayers(state.players),
    tick: state.tick + 1,
    tagCooldown: Math.max(0, state.tagCooldown - 1)
  };
  const sfx: SfxCue[] = ['bomb_tick'];

  // Cooldowns tick down on every fuse step.
  for (const id of next.playerOrder) {
    const p = next.players[id];
    if (p && p.alive && p.dashCooldown > 0) {
      p.dashCooldown = Math.max(0, p.dashCooldown - 1);
    }
  }

  if (mover) {
    const p = next.players[mover.playerId];
    if (p && p.alive) {
      const hasDirection = Math.hypot(mover.dx, mover.dy) > 0.001;
      const useDash = mover.dashRequested && hasDirection && p.dashCooldown === 0;
      const speed = useDash ? DASH_MOVE_SPEED : BASE_MOVE_SPEED;
      if (useDash) {
        p.dashCooldown = DASH_COOLDOWN_STEPS;
        sfx.push('hop');
      }
      const dest = moveWithBumpers(p.x, p.y, mover.dx * speed, mover.dy * speed);
      p.x = dest.x;
      p.y = dest.y;
    }
  }

  const previousHolderId = state.bombHolderId;
  let taggedTarget: string | null = null;
  if (next.tagCooldown === 0) {
    const target = findTagTarget(next.players, next.playerOrder, next.bombHolderId);
    if (target) {
      next.bombHolderId = target;
      next.tagCooldown = TAG_COOLDOWN_STEPS;
      taggedTarget = target;
      sfx.push('capture');
    }
  }

  next.bombTicksLeft = state.bombTicksLeft - 1;

  if (next.bombTicksLeft <= 0) {
    const victimId = next.bombHolderId;
    const victim = next.players[victimId];
    const survivors = next.playerOrder.filter((id) => {
      if (id === victimId) return false;
      return Boolean(next.players[id]?.alive);
    });
    const victimName = playerName(players, victimId);

    if (victim && victim.alive) {
      victim.alive = false;
      next.explosions = state.explosions + 1;
      next.lastExplosion = {
        playerId: victimId,
        x: victim.x,
        y: victim.y,
        explosionIndex: next.explosions
      };
    } else {
      next.explosions = state.explosions + 1;
      next.lastExplosion = victim
        ? {
            playerId: victimId,
            x: victim.x,
            y: victim.y,
            explosionIndex: next.explosions
          }
        : next.lastExplosion;
    }

    sfx.push('explosion');

    if (survivors.length <= 1) {
      resolveSurvivorFinish(next, players, survivors, sfx, `${victimName} was vaporized!`);
    } else {
      const nextHolderId = pickRandomId(survivors, rng);
      next.bombHolderId = nextHolderId;
      next.bombTicksLeft = next.fuseSteps;
      next.tagCooldown = 0;
      next.lastEventText = `${victimName} was vaporized! ${playerName(
        players,
        nextHolderId
      )} grabs the core — ${survivors.length} survivors left.`;
    }
  } else if (taggedTarget) {
    next.lastEventText = `${playerName(players, previousHolderId)} tagged ${playerName(
      players,
      taggedTarget
    )}!`;
  }

  return {
    state: next,
    sfx,
    scheduleAlarmMs: next.phase === 'FINISHED' ? null : BOMB_TICK_MS
  };
}

export const bombTagEngine: GameEngineModule<
  BombTagState,
  BombTagPublicView,
  BombTagPrivateView,
  BombTagAction,
  BombTagSettings
> = {
  id: 'bomb-tag',
  name: 'Bomb Tag',
  tagline: 'Fast hot-potato plasma core arena',
  description:
    'Grab the ticking plasma core, dash around four bumper pillars, tag rivals before the fuse hits zero, and be the last survivor standing.',
  category: 'party',
  accentColor: '#f97316',
  minPlayers: 2,
  maxPlayers: 8,
  defaultSettings: {
    fuseSteps: DEFAULT_FUSE_STEPS
  },
  settingsSchema: [
    {
      key: 'fuseSteps',
      label: 'Fuse Steps',
      type: 'number',
      min: MIN_FUSE_STEPS,
      max: MAX_FUSE_STEPS
    }
  ],

  createInitialState(players, settings, rng) {
    const order = players.map((p) => p.id);
    const rawFuse = Number(settings?.fuseSteps ?? DEFAULT_FUSE_STEPS);
    const fuseSteps = Number.isFinite(rawFuse)
      ? clamp(Math.round(rawFuse), MIN_FUSE_STEPS, MAX_FUSE_STEPS)
      : DEFAULT_FUSE_STEPS;
    const spawns = spawnPositions(order, players);
    const bombHolderId = pickRandomId(order, rng);

    const state: BombTagState = {
      settings: { fuseSteps },
      phase: 'PLAYING',
      playerOrder: order,
      players: spawns,
      bombHolderId,
      bombTicksLeft: fuseSteps,
      fuseSteps,
      tagCooldown: 0,
      tick: 0,
      explosions: 0,
      lastExplosion: null,
      lastEventText: order.length
        ? `${playerName(players, bombHolderId)} starts with the plasma core — RUN!`
        : 'Waiting for players.',
      winners: null
    };

    return {
      state,
      sfx: ['start'],
      scheduleAlarmMs: BOMB_TICK_MS
    };
  },

  reduce(state, action, players, rng) {
    if (
      !action ||
      typeof action.playerId !== 'string' ||
      !action.payload ||
      typeof (action.payload as { type?: unknown }).type !== 'string'
    ) {
      throw new Error('Invalid action.');
    }
    if (state.phase === 'FINISHED') throw new Error('Match already finished.');
    const player = state.players[action.playerId];
    if (!player) throw new Error('Unknown player.');

    const payload = action.payload;
    if (payload.type === 'MOVE') {
      if (!player.alive) throw new Error('Eliminated players cannot move.');
      if (
        typeof payload.dx !== 'number' ||
        typeof payload.dy !== 'number' ||
        !Number.isFinite(payload.dx) ||
        !Number.isFinite(payload.dy)
      ) {
        throw new Error('Invalid move input.');
      }
      let dx = clamp(payload.dx, -1, 1);
      let dy = clamp(payload.dy, -1, 1);
      const mag = Math.hypot(dx, dy);
      if (mag > 1) {
        dx /= mag;
        dy /= mag;
      }
      return advanceTick(state, players, rng, {
        playerId: action.playerId,
        dx,
        dy,
        dashRequested: payload.dash === true
      });
    }

    if (payload.type === 'TICK_BOMB') {
      return advanceTick(state, players, rng, null);
    }

    throw new Error('Unknown action.');
  },

  onTimer(state, players, rng) {
    if (state.phase === 'FINISHED') {
      return { state, sfx: [], scheduleAlarmMs: null };
    }
    return advanceTick(state, players, rng, null);
  },

  onPlayerRemoved(state, removedPlayerId, players, rng) {
    const next: BombTagState = {
      ...state,
      playerOrder: state.playerOrder.filter((id) => id !== removedPlayerId),
      players: clonePlayers(state.players)
    };
    delete next.players[removedPlayerId];
    const sfx: SfxCue[] = ['leave'];

    if (next.playerOrder.length === 0) {
      next.phase = 'FINISHED';
      next.winners = [];
      next.bombHolderId = '';
      next.bombTicksLeft = 0;
      next.lastEventText = 'Match cancelled.';
      return { state: next, sfx, scheduleAlarmMs: null };
    }

    if (state.phase === 'FINISHED') {
      return { state: next, sfx, scheduleAlarmMs: null };
    }

    const aliveIds = next.playerOrder.filter((id) => next.players[id]?.alive);
    if (aliveIds.length <= 1) {
      resolveSurvivorFinish(
        next,
        players,
        aliveIds,
        sfx,
        `${playerName(players, removedPlayerId)} left the arena!`
      );
      return { state: next, sfx, scheduleAlarmMs: null };
    }

    if (next.bombHolderId === removedPlayerId || !next.players[next.bombHolderId]?.alive) {
      const nextHolderId = pickRandomId(aliveIds, rng);
      next.bombHolderId = nextHolderId;
      next.bombTicksLeft = next.fuseSteps;
      next.tagCooldown = 0;
      next.lastEventText = `${playerName(players, removedPlayerId)} left! ${playerName(
        players,
        nextHolderId
      )} grabs the core.`;
    }

    return { state: next, sfx, scheduleAlarmMs: BOMB_TICK_MS };
  },

  getPublicView(state): BombTagPublicView {
    return {
      phase: state.phase,
      playerOrder: [...state.playerOrder],
      players: state.players,
      bombHolderId: state.bombHolderId,
      bombTicksLeft: state.bombTicksLeft,
      fuseSteps: state.fuseSteps,
      tagCooldown: state.tagCooldown,
      tick: state.tick,
      explosions: state.explosions,
      lastExplosion: state.lastExplosion,
      lastEventText: state.lastEventText,
      winners: state.winners
    };
  },

  getPrivateView(state, playerId): BombTagPrivateView {
    const me = state.players[playerId] ?? null;
    const alive = Boolean(me?.alive);
    const dashCooldown = me?.dashCooldown ?? 0;
    const phase: BombTagPhase = state.phase;
    return {
      me,
      alive,
      hasBomb: Boolean(alive && state.bombHolderId === playerId),
      canDash: Boolean(alive && phase === 'PLAYING' && dashCooldown === 0),
      dashCooldown,
      bombHolderId: state.bombHolderId,
      bombTicksLeft: state.bombTicksLeft,
      fuseSteps: state.fuseSteps,
      phase
    };
  },

  getWinners(state) {
    return state.winners;
  }
};
