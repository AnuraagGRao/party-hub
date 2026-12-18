export type LoadoutId = 'assault' | 'shotgun' | 'smg' | 'sniper';

export interface LoadoutSpec {
  id: LoadoutId;
  name: string;
  shortName: string;
  mag: number;
  damage: number;
  range: number;
  hitRadius: number;
  fireRateMs: number;
  accent: string;
}

export const LOADOUTS: Record<LoadoutId, LoadoutSpec> = {
  assault: {
    id: 'assault',
    name: 'Assault Rifle',
    shortName: 'AR',
    mag: 24,
    damage: 22,
    range: 14,
    hitRadius: 0.55,
    fireRateMs: 135,
    accent: '#ef4444'
  },
  shotgun: {
    id: 'shotgun',
    name: 'Tactical Shotgun',
    shortName: 'SG',
    mag: 6,
    damage: 48,
    range: 7,
    hitRadius: 0.95,
    fireRateMs: 620,
    accent: '#f59e0b'
  },
  smg: {
    id: 'smg',
    name: 'Rapid SMG',
    shortName: 'SMG',
    mag: 32,
    damage: 15,
    range: 10,
    hitRadius: 0.6,
    fireRateMs: 85,
    accent: '#38bdf8'
  },
  sniper: {
    id: 'sniper',
    name: 'Long-Range Sniper',
    shortName: 'SNP',
    mag: 5,
    damage: 75,
    range: 20,
    hitRadius: 0.42,
    fireRateMs: 880,
    accent: '#a78bfa'
  }
};

export const LOADOUT_ORDER: LoadoutId[] = ['assault', 'shotgun', 'smg', 'sniper'];

export const MAP_SIZE = 16;

/**
 * Classic tactical deathmatch arena.
 * 0 = open floor, 1 = solid wall, 2 = crate / cover, 3 = open spawn / pickup zone.
 * Layout: outer spawn corners, flanking corridors, cover blocks and a central courtyard.
 */
const MAP_ROWS = [
  '1111111111111111',
  '1300000000000031',
  '1000200000020001',
  '1000000000000001',
  '1000011001100001',
  '1020010000100201',
  '1000000000000001',
  '1300000220000031',
  '1300000220000031',
  '1000000000000001',
  '1020010000100201',
  '1000011001100001',
  '1000000000000001',
  '1000200000020001',
  '1300000000000031',
  '1111111111111111'
];

export const MAP: number[][] = MAP_ROWS.map((row) => row.split('').map((ch) => Number(ch)));

export interface Point2D {
  x: number;
  y: number;
}

export const SPAWN_POINTS: Point2D[] = [];

for (let y = 0; y < MAP.length; y++) {
  for (let x = 0; x < MAP[y].length; x++) {
    if (MAP[y][x] === 3) {
      SPAWN_POINTS.push({ x: x + 0.5, y: y + 0.5 });
    }
  }
}

export function isSolidTile(tile: number): boolean {
  return tile === 1 || tile === 2;
}

export interface CrossfireTracer {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  ts: number;
}

export interface CrossfirePlayerState {
  playerId: string;
  x: number;
  y: number;
  angle: number;
  hp: number;
  ammo: number;
  loadout: LoadoutId;
  kills: number;
  deaths: number;
  streak: number;
  alive: boolean;
  respawnAt: number;
  color: string;
}

export interface CrossfireSettings {
  scoreLimit: number;
}

export type CrossfirePhase = 'PLAYING' | 'FINISHED';

export interface CrossfireState {
  settings: CrossfireSettings;
  phase: CrossfirePhase;
  map: number[][];
  players: Record<string, CrossfirePlayerState>;
  playerOrder: string[];
  killFeed: string[];
  tracers: CrossfireTracer[];
  scoreLimit: number;
  tick: number;
  lastEventText: string;
  winners: string[] | null;
}

export interface CrossfirePublicView {
  phase: CrossfirePhase;
  map: number[][];
  players: Record<string, CrossfirePlayerState>;
  playerOrder: string[];
  killFeed: string[];
  tracers: CrossfireTracer[];
  scoreLimit: number;
  tick: number;
  lastEventText: string;
  winners: string[] | null;
}

export interface CrossfirePrivateView {
  me: CrossfirePlayerState | null;
  loadout: LoadoutId;
  ammo: number;
  hp: number;
  alive: boolean;
  canRespawn: boolean;
  tick: number;
}

export type CrossfireAction =
  | { type: 'SELECT_LOADOUT'; loadout: LoadoutId }
  | { type: 'MOVE_POSE'; x: number; y: number; angle: number }
  | { type: 'FIRE'; targetX?: number; targetY?: number; hitPlayerId?: string }
  | { type: 'RELOAD' }
  | { type: 'RESPAWN' }
  | { type: 'BOT_TICK' };
