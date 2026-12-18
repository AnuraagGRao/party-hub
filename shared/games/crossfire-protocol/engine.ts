import type { GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  CROSSFIRE_MAPS,
  getMapSpawns,
  isSolidTile,
  LOADOUTS,
  LOADOUT_ORDER,
  MAP,
  MAP_SIZE,
  SPAWN_POINTS,
  type CrossfireAction,
  type CrossfireMapDef,
  type CrossfirePlayerState,
  type CrossfirePrivateView,
  type CrossfirePublicView,
  type CrossfireSettings,
  type CrossfireState,
  type CrossfireTracer,
  type LoadoutId,
  type Point2D
} from './types.ts';

export { CROSSFIRE_MAPS, getMapSpawns, MAP, LOADOUTS, LOADOUT_ORDER, MAP_SIZE, SPAWN_POINTS } from './types.ts';

const DEFAULT_MAP_ROTATE_KILLS = 10;

function pickRandomMap(rng: () => number, excludeId?: string): CrossfireMapDef {
  const pool = excludeId ? CROSSFIRE_MAPS.filter((m) => m.id !== excludeId) : CROSSFIRE_MAPS;
  const list = pool.length > 0 ? pool : CROSSFIRE_MAPS;
  return list[Math.floor(rng() * list.length)] ?? list[0];
}

const PLAYER_RADIUS = 0.26;
const RESPAWN_DELAY_TICKS = 14;
const TRACER_LIFETIME_TICKS = 12;
const KILL_FEED_LIMIT = 8;

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  const twoPi = Math.PI * 2;
  let a = angle % twoPi;
  if (a < 0) a += twoPi;
  return a;
}

function tileAt(map: number[][], tx: number, ty: number): number {
  if (ty < 0 || ty >= map.length) return 1;
  const row = map[ty];
  if (!row || tx < 0 || tx >= row.length) return 1;
  return row[tx] ?? 1;
}

function isWalkablePoint(map: number[][], x: number, y: number, radius = PLAYER_RADIUS): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (x - radius < 0 || y - radius < 0 || x + radius > MAP_SIZE || y + radius > MAP_SIZE) {
    return false;
  }
  const minX = Math.floor(x - radius);
  const maxX = Math.floor(x + radius);
  const minY = Math.floor(y - radius);
  const maxY = Math.floor(y + radius);
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      if (isSolidTile(tileAt(map, tx, ty))) return false;
    }
  }
  return true;
}

function clampPose(
  map: number[][],
  oldX: number,
  oldY: number,
  rawX: number,
  rawY: number
): Point2D {
  const margin = PLAYER_RADIUS + 0.02;
  const nx = Math.max(margin, Math.min(MAP_SIZE - margin, rawX));
  const ny = Math.max(margin, Math.min(MAP_SIZE - margin, rawY));
  if (isWalkablePoint(map, nx, ny)) return { x: nx, y: ny };
  if (isWalkablePoint(map, nx, oldY)) return { x: nx, y: oldY };
  if (isWalkablePoint(map, oldX, ny)) return { x: oldX, y: ny };
  return { x: oldX, y: oldY };
}

function centerDistanceFromSpawn(x: number, y: number): number {
  const cx = MAP_SIZE / 2;
  const cy = MAP_SIZE / 2;
  return Math.hypot(x - cx, y - cy);
}

function pickSpawn(
  map: number[][],
  players: Record<string, CrossfirePlayerState>,
  forPlayerId: string,
  rng: () => number
): Point2D {
  const mapSpawns = getMapSpawns(map);
  const fallback = mapSpawns[0] ?? SPAWN_POINTS[0] ?? { x: 1.5, y: 1.5 };
  const enemies = Object.values(players).filter((p) => p.playerId !== forPlayerId && p.alive);
  const candidates: { x: number; y: number; score: number }[] = [];

  for (const sp of mapSpawns) {
    if (!isWalkablePoint(map, sp.x, sp.y)) continue;
    let minEnemyDist = 999;
    for (const enemy of enemies) {
      minEnemyDist = Math.min(minEnemyDist, Math.hypot(enemy.x - sp.x, enemy.y - sp.y));
    }
    const occupiedPenalty = Object.values(players).some(
      (p) =>
        p.playerId !== forPlayerId &&
        p.alive &&
        Math.hypot(p.x - sp.x, p.y - sp.y) < 1.15
    )
      ? -1000
      : 0;
    candidates.push({
      x: sp.x,
      y: sp.y,
      score: minEnemyDist + occupiedPenalty + rng() * 0.2
    });
  }

  if (candidates.length === 0) return fallback;
  candidates.sort((a, b) => b.score - a.score);
  const top = candidates.slice(0, Math.min(3, candidates.length));
  const chosen = top[Math.floor(rng() * top.length)] ?? top[0];
  return { x: chosen.x, y: chosen.y };
}

export interface RaycastResult {
  dist: number;
  hit: boolean;
  tile: number;
  side: 0 | 1;
  x: number;
  y: number;
}

/** Standard grid DDA raycast. side 0 = crossed vertical (E/W) grid line, 1 = horizontal (N/S). */
export function castRay(
  map: number[][],
  originX: number,
  originY: number,
  dirX: number,
  dirY: number,
  maxDist: number
): RaycastResult {
  let dx = dirX;
  let dy = dirY;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) {
    dx = 1;
    dy = 0;
  } else {
    dx /= len;
    dy /= len;
  }

  let mapX = Math.floor(originX);
  let mapY = Math.floor(originY);
  const deltaDistX = Math.abs(dx) < 1e-9 ? 1e30 : Math.abs(1 / dx);
  const deltaDistY = Math.abs(dy) < 1e-9 ? 1e30 : Math.abs(1 / dy);

  let stepX: number;
  let stepY: number;
  let sideDistX: number;
  let sideDistY: number;

  if (dx < 0) {
    stepX = -1;
    sideDistX = (originX - mapX) * deltaDistX;
  } else {
    stepX = 1;
    sideDistX = (mapX + 1 - originX) * deltaDistX;
  }
  if (dy < 0) {
    stepY = -1;
    sideDistY = (originY - mapY) * deltaDistY;
  } else {
    stepY = 1;
    sideDistY = (mapY + 1 - originY) * deltaDistY;
  }

  let side: 0 | 1 = 0;
  let dist = 0;
  const limit = Math.max(0, finiteOr(maxDist, 20));

  for (let i = 0; i < 128; i++) {
    if (sideDistX < sideDistY) {
      dist = sideDistX;
      sideDistX += deltaDistX;
      mapX += stepX;
      side = 0;
    } else {
      dist = sideDistY;
      sideDistY += deltaDistY;
      mapY += stepY;
      side = 1;
    }

    if (dist > limit) {
      return {
        dist: limit,
        hit: false,
        tile: 0,
        side,
        x: originX + dx * limit,
        y: originY + dy * limit
      };
    }

    const tile = tileAt(map, mapX, mapY);
    if (isSolidTile(tile)) {
      return {
        dist,
        hit: true,
        tile,
        side,
        x: originX + dx * dist,
        y: originY + dy * dist
      };
    }
  }

  return {
    dist: limit,
    hit: false,
    tile: 0,
    side,
    x: originX + dx * limit,
    y: originY + dy * limit
  };
}

export function hasLineOfSight(
  map: number[][],
  x1: number,
  y1: number,
  x2: number,
  y2: number
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return true;
  const ray = castRay(map, x1, y1, dx, dy, dist + 0.2);
  return !ray.hit || ray.dist >= dist - 0.05;
}

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Operative';
}

function clonePlayers(
  players: Record<string, CrossfirePlayerState>
): Record<string, CrossfirePlayerState> {
  const out: Record<string, CrossfirePlayerState> = {};
  for (const [id, p] of Object.entries(players)) out[id] = { ...p };
  return out;
}

function pruneTracers(tracers: CrossfireTracer[], tick: number): CrossfireTracer[] {
  return tracers.filter((t) => tick - t.ts <= TRACER_LIFETIME_TICKS);
}

function respawnPlayer(
  next: CrossfireState,
  statePlayers: Record<string, CrossfirePlayerState>,
  playerId: string,
  rng: () => number
): void {
  const p = next.players[playerId];
  if (!p) return;
  const spawn = pickSpawn(next.map, statePlayers, playerId, rng);
  const spec = LOADOUTS[p.loadout];
  p.x = spawn.x;
  p.y = spawn.y;
  p.angle = normalizeAngle(Math.atan2(MAP_SIZE / 2 - spawn.y, MAP_SIZE / 2 - spawn.x));
  p.hp = 100;
  p.ammo = spec.mag;
  p.alive = true;
  p.respawnAt = 0;
}

export const crossfireProtocolEngine: GameEngineModule<
  CrossfireState,
  CrossfirePublicView,
  CrossfirePrivateView,
  CrossfireAction,
  CrossfireSettings
> = {
  id: 'crossfire-protocol',
  name: 'Crossfire Protocol',
  tagline: '2.5D tactical raycaster deathmatch',
  description:
    'Pick a loadout, storm the courtyard, and win the firefight. First operative to the elimination limit takes the match.',
  category: 'party',
  accentColor: '#ef4444',
  minPlayers: 2,
  maxPlayers: 6,
  defaultSettings: {
    scoreLimit: 10,
    mapRotateKills: DEFAULT_MAP_ROTATE_KILLS
  },
  settingsSchema: [
    {
      key: 'scoreLimit',
      label: 'Kills to Win',
      type: 'number',
      min: 3,
      max: 30
    },
    {
      key: 'mapRotateKills',
      label: 'Map Rotate (Kills)',
      type: 'number',
      min: 0,
      max: 30
    }
  ],

  createInitialState(players, settings, rng) {
    const order = players.map((p) => p.id);
    const rawLimit = Number(settings?.scoreLimit ?? 10);
    const scoreLimit = Number.isFinite(rawLimit) ? Math.max(1, Math.round(rawLimit)) : 10;
    const rawRotate = Number(settings?.mapRotateKills ?? DEFAULT_MAP_ROTATE_KILLS);
    const mapRotationKills = Number.isFinite(rawRotate) ? Math.max(0, Math.round(rawRotate)) : DEFAULT_MAP_ROTATE_KILLS;
    const chosenMap = pickRandomMap(rng);
    const mapSpawns = chosenMap.spawns;
    const combatants: Record<string, CrossfirePlayerState> = {};

    order.forEach((id, i) => {
      const player = players[i];
      const sp = mapSpawns[i % Math.max(1, mapSpawns.length)] ?? { x: 1.5, y: 1.5 };
      const spec = LOADOUTS.assault;
      combatants[id] = {
        playerId: id,
        x: sp.x,
        y: sp.y,
        angle: normalizeAngle(Math.atan2(MAP_SIZE / 2 - sp.y, MAP_SIZE / 2 - sp.x)),
        hp: 100,
        ammo: spec.mag,
        loadout: 'assault',
        kills: 0,
        deaths: 0,
        streak: 0,
        alive: true,
        respawnAt: 0,
        color: player?.color ?? '#ef4444'
      };
    });

    return {
      state: {
        settings: { scoreLimit, mapRotateKills: mapRotationKills },
        phase: 'PLAYING',
        mapId: chosenMap.id,
        mapName: chosenMap.name,
        map: chosenMap.grid.map((row) => [...row]),
        mapRotationKills,
        nextMapRotateAt: mapRotationKills,
        players: combatants,
        playerOrder: order,
        killFeed: [],
        tracers: [],
        scoreLimit,
        tick: 0,
        lastEventText: `${chosenMap.name} live — first to ${scoreLimit}!`,
        winners: null
      },
      sfx: ['start'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players, rng) {
    if (!action || typeof action.playerId !== 'string') {
      throw new Error('Invalid action.');
    }
    const pid = action.playerId;
    const payload = action.payload;
    if (!payload || typeof payload.type !== 'string') {
      throw new Error('Invalid action payload.');
    }

    const basePlayer = state.players[pid];
    if (!basePlayer) throw new Error('Unknown player.');

    if (payload.type === 'BOT_TICK') {
      const next: CrossfireState = {
        ...state,
        players: clonePlayers(state.players),
        killFeed: [...state.killFeed]
      };
      next.tick += 1;
      next.tracers = pruneTracers(state.tracers, next.tick);

      let respawned = false;
      for (const id of next.playerOrder) {
        const p = next.players[id];
        if (p && !p.alive && next.tick >= p.respawnAt && next.phase === 'PLAYING') {
          respawnPlayer(next, state.players, id, rng);
          respawned = true;
        }
      }
      if (respawned) {
        next.lastEventText = 'Operatives redeployed.';
      }
      return {
        state: next,
        sfx: respawned ? ['hop'] : ['tick'],
        scheduleAlarmMs: null
      };
    }

    if (state.phase === 'FINISHED') throw new Error('Match already finished.');

    if (payload.type === 'SELECT_LOADOUT') {
      const loadout = payload.loadout as LoadoutId;
      const spec = LOADOUTS[loadout];
      if (!spec || !LOADOUT_ORDER.includes(loadout)) {
        throw new Error('Unknown loadout.');
      }
      const next: CrossfireState = {
        ...state,
        players: clonePlayers(state.players),
        tick: state.tick + 1
      };
      const p = next.players[pid];
      p.loadout = loadout;
      p.ammo = spec.mag;
      next.tracers = pruneTracers(state.tracers, next.tick);
      next.lastEventText = `${playerName(players, pid)} equipped ${spec.name}.`;
      return {
        state: next,
        sfx: ['card_draw'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'MOVE_POSE') {
      if (!basePlayer.alive) throw new Error('Cannot move while eliminated.');
      if (
        typeof payload.x !== 'number' ||
        typeof payload.y !== 'number' ||
        typeof payload.angle !== 'number' ||
        !Number.isFinite(payload.x) ||
        !Number.isFinite(payload.y) ||
        !Number.isFinite(payload.angle)
      ) {
        throw new Error('Invalid pose.');
      }

      const clamped = clampPose(
        state.map,
        basePlayer.x,
        basePlayer.y,
        payload.x,
        payload.y
      );
      const next: CrossfireState = {
        ...state,
        players: clonePlayers(state.players),
        tick: state.tick + 1
      };
      const p = next.players[pid];
      p.x = clamped.x;
      p.y = clamped.y;
      p.angle = normalizeAngle(payload.angle);
      next.tracers = pruneTracers(state.tracers, next.tick);
      return { state: next, sfx: [], scheduleAlarmMs: null };
    }

    if (payload.type === 'RELOAD') {
      if (!basePlayer.alive) throw new Error('Cannot reload while eliminated.');
      const spec = LOADOUTS[basePlayer.loadout];
      if (basePlayer.ammo >= spec.mag) throw new Error('Magazine already full.');
      const next: CrossfireState = {
        ...state,
        players: clonePlayers(state.players),
        tick: state.tick + 1
      };
      const p = next.players[pid];
      p.ammo = spec.mag;
      next.tracers = pruneTracers(state.tracers, next.tick);
      next.lastEventText = `${playerName(players, pid)} reloaded.`;
      return { state: next, sfx: ['card_play'], scheduleAlarmMs: null };
    }

    if (payload.type === 'RESPAWN') {
      if (basePlayer.alive) throw new Error('Already alive.');
      const next: CrossfireState = {
        ...state,
        players: clonePlayers(state.players),
        tick: state.tick + 1
      };
      const p = next.players[pid];
      p.streak = 0;
      respawnPlayer(next, state.players, pid, rng);
      next.tracers = pruneTracers(state.tracers, next.tick);
      next.lastEventText = `${playerName(players, pid)} redeployed.`;
      return { state: next, sfx: ['hop'], scheduleAlarmMs: null };
    }

    if (payload.type === 'FIRE') {
      if (!basePlayer.alive) throw new Error('Cannot fire while eliminated.');
      if (basePlayer.ammo <= 0) throw new Error('Out of ammo — reload.');

      const spec = LOADOUTS[basePlayer.loadout];
      const next: CrossfireState = {
        ...state,
        players: clonePlayers(state.players),
        killFeed: [...state.killFeed],
        tick: state.tick + 1
      };
      next.tracers = pruneTracers(state.tracers, next.tick);
      const shooter = next.players[pid];
      shooter.ammo -= 1;

      let dirX = Math.cos(shooter.angle);
      let dirY = Math.sin(shooter.angle);

      const hasCoords =
        typeof payload.targetX === 'number' &&
        typeof payload.targetY === 'number' &&
        Number.isFinite(payload.targetX) &&
        Number.isFinite(payload.targetY);
      const declaredVictimId =
        typeof payload.hitPlayerId === 'string' ? payload.hitPlayerId : undefined;
      const declaredVictim =
        declaredVictimId && declaredVictimId !== pid ? next.players[declaredVictimId] : undefined;

      if (hasCoords) {
        const tx = payload.targetX as number;
        const ty = payload.targetY as number;
        const adx = tx - shooter.x;
        const ady = ty - shooter.y;
        const alen = Math.hypot(adx, ady);
        if (alen > 1e-6) {
          dirX = adx / alen;
          dirY = ady / alen;
        }
      } else if (declaredVictim && declaredVictim.alive) {
        const adx = declaredVictim.x - shooter.x;
        const ady = declaredVictim.y - shooter.y;
        const alen = Math.hypot(adx, ady);
        if (alen > 1e-6) {
          dirX = adx / alen;
          dirY = ady / alen;
        }
      }

      const wallRay = castRay(next.map, shooter.x, shooter.y, dirX, dirY, spec.range);
      const maxReach = Math.min(spec.range, wallRay.hit ? wallRay.dist : spec.range);

      const findRayVictim = (): CrossfirePlayerState | null => {
        let best: CrossfirePlayerState | null = null;
        let bestDist = Infinity;
        for (const other of Object.values(next.players)) {
          if (other.playerId === pid || !other.alive) continue;
          const rx = other.x - shooter.x;
          const ry = other.y - shooter.y;
          const proj = rx * dirX + ry * dirY;
          if (proj <= 0.05 || proj > spec.range) continue;
          if (wallRay.hit && proj > wallRay.dist + 0.05) continue;
          const perp = Math.abs(rx * -dirY + ry * dirX);
          if (perp > spec.hitRadius) continue;
          if (proj < bestDist) {
            bestDist = proj;
            best = other;
          }
        }
        return best;
      };

      let victim: CrossfirePlayerState | null = null;
      if (declaredVictim && declaredVictim.alive) {
        const vDist = Math.hypot(declaredVictim.x - shooter.x, declaredVictim.y - shooter.y);
        if (
          vDist <= spec.range + 0.05 &&
          hasLineOfSight(next.map, shooter.x, shooter.y, declaredVictim.x, declaredVictim.y)
        ) {
          victim = declaredVictim;
        }
      }
      if (!victim) {
        victim = findRayVictim();
      }

      let endX: number;
      let endY: number;
      if (victim) {
        endX = victim.x;
        endY = victim.y;
      } else {
        endX = shooter.x + dirX * maxReach;
        endY = shooter.y + dirY * maxReach;
      }

      next.tracers.push({
        x1: shooter.x,
        y1: shooter.y,
        x2: endX,
        y2: endY,
        color: shooter.color,
        ts: next.tick
      });

      const sfx: SfxCue[] = [];
      if (!victim) {
        sfx.push('tick');
        next.lastEventText = `${playerName(players, pid)} fired ${spec.shortName} — miss.`;
        return { state: next, sfx, scheduleAlarmMs: null };
      }

      const hitDist = Math.hypot(victim.x - shooter.x, victim.y - shooter.y);
      let damage = spec.damage;
      if (spec.id === 'shotgun' && hitDist > 3.5) {
        damage = Math.round(damage * 0.5);
      }
      victim.hp = Math.max(0, victim.hp - damage);

      if (victim.hp <= 0) {
        victim.hp = 0;
        victim.alive = false;
        victim.deaths += 1;
        victim.streak = 0;
        victim.respawnAt = next.tick + RESPAWN_DELAY_TICKS;
        shooter.kills += 1;
        shooter.streak += 1;
        next.killFeed.push(
          `${playerName(players, pid)} [${spec.shortName}] ${playerName(players, victim.playerId)}`
        );
        if (next.killFeed.length > KILL_FEED_LIMIT) {
          next.killFeed = next.killFeed.slice(-KILL_FEED_LIMIT);
        }
        sfx.push('capture', 'explosion');
        next.lastEventText = `${playerName(players, pid)} eliminated ${playerName(
          players,
          victim.playerId
        )} with ${spec.shortName}!`;

        if (shooter.kills >= next.scoreLimit) {
          next.phase = 'FINISHED';
          next.winners = [pid];
          next.lastEventText = `${playerName(players, pid)} wins the match ${shooter.kills}-${
            next.scoreLimit
          }!`;
          sfx.push('win');
        } else if (next.mapRotationKills > 0) {
          let totalKills = 0;
          for (const pl of Object.values(next.players)) totalKills += pl.kills;
          if (totalKills >= next.nextMapRotateAt) {
            const nextMap = pickRandomMap(rng, next.mapId);
            next.mapId = nextMap.id;
            next.mapName = nextMap.name;
            next.map = nextMap.grid.map((row) => [...row]);
            next.nextMapRotateAt = totalKills + next.mapRotationKills;
            next.tracers = [];
            const spawns = nextMap.spawns;
            next.playerOrder.forEach((id, idx) => {
              const p = next.players[id];
              if (!p) return;
              const sp = spawns[idx % Math.max(1, spawns.length)] ?? { x: 1.5, y: 1.5 };
              const load = LOADOUTS[p.loadout];
              p.x = sp.x;
              p.y = sp.y;
              p.angle = normalizeAngle(Math.atan2(MAP_SIZE / 2 - sp.y, MAP_SIZE / 2 - sp.x));
              p.hp = 100;
              p.ammo = load.mag;
              p.alive = true;
              p.respawnAt = 0;
            });
            next.lastEventText = `MAP ROTATED -> ${nextMap.name}!`;
            sfx.push('start');
          }
        }
      } else {
        sfx.push('capture');
        next.lastEventText = `${playerName(players, pid)} hit ${playerName(
          players,
          victim.playerId
        )} for ${damage}.`;
      }

      return { state: next, sfx, scheduleAlarmMs: null };
    }

    throw new Error('Unknown action.');
  },

  onPlayerRemoved(state, removedPlayerId, players, rng) {
    const next: CrossfireState = {
      ...state,
      players: clonePlayers(state.players),
      playerOrder: state.playerOrder.filter((id) => id !== removedPlayerId),
      killFeed: [...state.killFeed],
      tick: state.tick + 1
    };
    delete next.players[removedPlayerId];
    next.tracers = pruneTracers(state.tracers, next.tick);
    if (next.phase === 'FINISHED') {
      return { state: next, sfx: ['leave'], scheduleAlarmMs: null };
    }
    const remainingAlive = next.playerOrder.filter((id) => next.players[id]?.alive);
    if (next.playerOrder.length <= 1) {
      const winner = remainingAlive[0] ?? next.playerOrder[0] ?? null;
      next.phase = 'FINISHED';
      next.winners = winner ? [winner] : [];
      next.lastEventText = winner
        ? `${playerName(players, winner)} wins by forfeit!`
        : 'Match cancelled.';
      return { state: next, sfx: ['leave', ...(winner ? (['win'] as SfxCue[]) : [])], scheduleAlarmMs: null };
    }
    return { state: next, sfx: ['leave'], scheduleAlarmMs: null };
  },

  onForceSkip(state, players, rng) {
    const fakeId = state.playerOrder[0] ?? '';
    if (!fakeId) return { state, sfx: [] };
    return crossfireProtocolEngine.reduce(
      state,
      { playerId: fakeId, payload: { type: 'BOT_TICK' } },
      players,
      rng
    );
  },

  getPublicView(state): CrossfirePublicView {
    return {
      phase: state.phase,
      mapId: state.mapId,
      mapName: state.mapName,
      map: state.map,
      mapRotationKills: state.mapRotationKills,
      nextMapRotateAt: state.nextMapRotateAt,
      players: state.players,
      playerOrder: state.playerOrder,
      killFeed: state.killFeed,
      tracers: state.tracers,
      scoreLimit: state.scoreLimit,
      tick: state.tick,
      lastEventText: state.lastEventText,
      winners: state.winners
    };
  },

  getPrivateView(state, playerId): CrossfirePrivateView {
    const me = state.players[playerId] ?? null;
    return {
      me,
      loadout: me?.loadout ?? 'assault',
      ammo: me?.ammo ?? 0,
      hp: me?.hp ?? 0,
      alive: Boolean(me?.alive),
      canRespawn: Boolean(me && !me.alive && state.phase === 'PLAYING'),
      tick: state.tick
    };
  },

  getWinners(state) {
    return state.winners;
  }
};
