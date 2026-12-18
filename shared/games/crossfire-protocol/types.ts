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

export interface CrossfireMapDef {
  id: string;
  name: string;
  rows: string[];
  grid: number[][];
  spawns: Point2D[];
}

export interface Point2D {
  x: number;
  y: number;
}

function buildMapDef(id: string, name: string, rows: string[]): CrossfireMapDef {
  const grid = rows.map((row) => row.split('').map((ch) => Number(ch)));
  const spawns: Point2D[] = [];
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] === 3) {
        spawns.push({ x: x + 0.5, y: y + 0.5 });
      }
    }
  }
  return { id, name, rows, grid, spawns };
}

/**
 * Classic tactical deathmatch arenas (16x16).
 * 0 = open floor, 1 = solid wall, 2 = crate / cover, 3 = open spawn / pickup zone.
 */
export const CROSSFIRE_MAPS: CrossfireMapDef[] = [
  buildMapDef('courtyard', 'Courtyard', [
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
  ]),
  buildMapDef('cross-alley', 'Cross Alley', [
    '1111111111111111',
    '1300001001000031',
    '1020001001000201',
    '1000000000000001',
    '1000110000110001',
    '1000100220010001',
    '1100000000000011',
    '1300020000200031',
    '1300020000200031',
    '1100000000000011',
    '1000100220010001',
    '1000110000110001',
    '1000000000000001',
    '1020001001000201',
    '1300001001000031',
    '1111111111111111'
  ]),
  buildMapDef('bunker-grid', 'Bunker Grid', [
    '1111111111111111',
    '1300000330000031',
    '1000000000000001',
    '1001110000111001',
    '1001000220001001',
    '1001000000001001',
    '1000002002000001',
    '1000000000000001',
    '1000000000000001',
    '1000002002000001',
    '1001000000001001',
    '1001000220001001',
    '1001110000111001',
    '1000000000000001',
    '1300000330000031',
    '1111111111111111'
  ]),
  buildMapDef('reactor-ring', 'Reactor Ring', [
    '1111111111111111',
    '1300000000000031',
    '1002000110002001',
    '1020000000000201',
    '1000011001100001',
    '1000100000010001',
    '1000100000010001',
    '1300000220000031',
    '1300000220000031',
    '1000100000010001',
    '1000100000010001',
    '1000011001100001',
    '1020000000000201',
    '1002000110002001',
    '1300000000000031',
    '1111111111111111'
  ]),
  buildMapDef('twin-towers', 'Twin Towers', [
    '1111111111111111',
    '1300000000000031',
    '1011000220001101',
    '1010000000000101',
    '1000000110000001',
    '1002000000002001',
    '1000000000000001',
    '1300110220110031',
    '1300110220110031',
    '1000000000000001',
    '1002000000002001',
    '1000000110000001',
    '1010000000000101',
    '1011000220001101',
    '1300000000000031',
    '1111111111111111'
  ])
];

export const MAP: number[][] = CROSSFIRE_MAPS[0].grid;
export const SPAWN_POINTS: Point2D[] = CROSSFIRE_MAPS[0].spawns;

export function getMapById(id: string | undefined): CrossfireMapDef {
  return CROSSFIRE_MAPS.find((m) => m.id === id) ?? CROSSFIRE_MAPS[0];
}

export function getMapSpawns(map: number[][]): Point2D[] {
  const spawns: Point2D[] = [];
  for (let y = 0; y < map.length; y++) {
    const row = map[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x++) {
      if (row[x] === 3) {
        spawns.push({ x: x + 0.5, y: y + 0.5 });
      }
    }
  }
  return spawns.length > 0 ? spawns : SPAWN_POINTS;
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
  mapRotateKills?: number;
}

export type CrossfirePhase = 'PLAYING' | 'FINISHED';

export interface CrossfireState {
  settings: CrossfireSettings;
  phase: CrossfirePhase;
  mapId: string;
  mapName: string;
  map: number[][];
  mapRotationKills: number;
  nextMapRotateAt: number;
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
  mapId: string;
  mapName: string;
  map: number[][];
  mapRotationKills: number;
  nextMapRotateAt: number;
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
