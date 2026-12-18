export type SiegePhase = 'WAVE' | 'DRAFT' | 'FINISHED';

export type SiegeLane = 0 | 1 | 2;

export type ZombieKind = 'shambler' | 'skitter' | 'lope' | 'juggernaut';

export type WeaponId = 'pistol' | 'smg' | 'shotgun' | 'rail_rifle' | 'plasma_lmg';

export type AimMode = 'head' | 'legs';

export type PerkId =
  | 'hollow_point'
  | 'rapid_mag'
  | 'welder'
  | 'juggernog_wall'
  | 'bounty_hunter'
  | 'auto_turret';

export type CoverTheme = 'Bunker' | 'Foundry' | 'Subway' | 'Courtyard';

export const WAVE_TICK_MS = 1800;
export const DRAFT_TIMER_MS = 15000;
export const MAX_GUN_LEVEL = 4;
export const ASCEND_BASE_COST = 120;
export const ASCEND_DAMAGE_BONUS = 0.35;
export const ASCEND_MAG_BONUS = 0.25;
export const MYSTERY_BOX_COST = 100;
export const REPAIR_PAID_COST = 25;
export const REPAIR_PAID_HEAL = 18;
export const REPAIR_FREE_HEAL = 12;
export const HIT_POINTS = 15;
export const HEAD_MULT = 1.45;
export const LEGS_MULT = 0.9;
export const TURRET_DAMAGE = 48;
export const JUGGERNOG_DAMAGE_MULT = 0.7;

export const LANE_LABELS: readonly [string, string, string] = ['Left', 'Center', 'Right'];
export const COVER_THEMES: readonly CoverTheme[] = ['Bunker', 'Foundry', 'Subway', 'Courtyard'];

export interface WeaponDef {
  id: WeaponId;
  label: string;
  mag: number;
  damage: number;
  pellets: number;
  glyph: string;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pistol: { id: 'pistol', label: 'M9 Pistol', mag: 12, damage: 24, pellets: 1, glyph: '🔫' },
  smg: { id: 'smg', label: 'Ripper SMG', mag: 32, damage: 16, pellets: 1, glyph: '🔫' },
  shotgun: { id: 'shotgun', label: 'Breacher Shotgun', mag: 6, damage: 14, pellets: 5, glyph: '💥' },
  rail_rifle: { id: 'rail_rifle', label: 'Rail Rifle', mag: 5, damage: 105, pellets: 1, glyph: '⚡' },
  plasma_lmg: { id: 'plasma_lmg', label: 'Plasma LMG', mag: 48, damage: 30, pellets: 1, glyph: '☢️' }
};

export const MYSTERY_BOX_WEAPONS: readonly WeaponId[] = [
  'smg',
  'shotgun',
  'rail_rifle',
  'plasma_lmg'
];

export interface ZombieKindInfo {
  kind: ZombieKind;
  label: string;
  tag: string;
  emoji: string;
  baseHp: number;
  speed: number;
  barricadeDamage: number;
  killPoints: number;
  glyph: string;
  color: string;
}

export const ZOMBIE_INFO: Record<ZombieKind, ZombieKindInfo> = {
  shambler: {
    kind: 'shambler',
    label: 'Shambler',
    tag: 'BALANCED',
    emoji: '🧟',
    baseHp: 65,
    speed: 7,
    barricadeDamage: 7,
    killPoints: 45,
    glyph: '☠️',
    color: '#84cc16'
  },
  skitter: {
    kind: 'skitter',
    label: 'Skitter',
    tag: 'FAST',
    emoji: '🏃',
    baseHp: 40,
    speed: 14,
    barricadeDamage: 5,
    killPoints: 60,
    glyph: '💨',
    color: '#facc15'
  },
  lope: {
    kind: 'lope',
    label: 'Lope',
    tag: 'FLANKER',
    emoji: '🦍',
    baseHp: 55,
    speed: 10,
    barricadeDamage: 6,
    killPoints: 75,
    glyph: '🔀',
    color: '#fb923c'
  },
  juggernaut: {
    kind: 'juggernaut',
    label: 'Juggernaut',
    tag: 'MINI-BOSS',
    emoji: '👹',
    baseHp: 340,
    speed: 4.5,
    barricadeDamage: 24,
    killPoints: 150,
    glyph: '🛡️',
    color: '#ef4444'
  }
};

export interface PerkInfo {
  id: PerkId;
  label: string;
  description: string;
  glyph: string;
  accent: string;
}

export const PERK_INFO: Record<PerkId, PerkInfo> = {
  hollow_point: {
    id: 'hollow_point',
    label: 'Hollow Point',
    description: '+25% weapon damage on every shot.',
    glyph: '🎯',
    accent: '#84cc16'
  },
  rapid_mag: {
    id: 'rapid_mag',
    label: 'Rapid Mag',
    description: '+50% magazine capacity and refills on pick.',
    glyph: '📦',
    accent: '#38bdf8'
  },
  welder: {
    id: 'welder',
    label: 'Welder',
    description: 'Barricade repairs heal +50% more.',
    glyph: '🔧',
    accent: '#f59e0b'
  },
  juggernog_wall: {
    id: 'juggernog_wall',
    label: 'Juggernog Wall',
    description: 'Barricade takes 30% less damage from every zombie.',
    glyph: '🧱',
    accent: '#a78bfa'
  },
  bounty_hunter: {
    id: 'bounty_hunter',
    label: 'Bounty Hunter',
    description: '+50% kill points on every zombie.',
    glyph: '💰',
    accent: '#f472b6'
  },
  auto_turret: {
    id: 'auto_turret',
    label: 'Auto Turret',
    description: 'Fires a 48-damage sentry shot at the closest zombie every tick.',
    glyph: '🤖',
    accent: '#22d3ee'
  }
};

export const PERK_IDS: readonly PerkId[] = [
  'hollow_point',
  'rapid_mag',
  'welder',
  'juggernog_wall',
  'bounty_hunter',
  'auto_turret'
];

export interface SiegeSettings {
  startBarricade: number;
}

export interface SiegeLayout {
  layoutSeed: number;
  lanes: [string, string, string];
  altarLane: SiegeLane;
  boxLane: SiegeLane;
  coverTheme: CoverTheme;
}

export interface ZombieState {
  id: string;
  kind: ZombieKind;
  lane: SiegeLane;
  /** 0 = barricade, 100 = spawn. */
  dist: number;
  hp: number;
  maxHp: number;
  crippled: boolean;
}

export interface SiegePlayerState {
  playerId: string;
  points: number;
  score: number;
  kills: number;
  weapon: WeaponId;
  ammo: number;
  gunLevel: number;
  perks: PerkId[];
}

export type FeedTone = 'hit' | 'kill' | 'turret' | 'repair' | 'barricade' | 'system' | 'draft';

export interface SiegeFeedEvent {
  id: number;
  text: string;
  tone: FeedTone;
}

export interface ShotFx {
  id: number;
  playerId: string;
  zombieId: string;
  lane: SiegeLane;
  aim: AimMode;
  damage: number;
  killed: boolean;
  dist: number;
  weapon: WeaponId;
}

export interface SiegeState {
  settings: SiegeSettings;
  phase: SiegePhase;
  playerOrder: string[];
  players: Record<string, SiegePlayerState>;
  wave: number;
  bestWave: number;
  barricade: number;
  maxBarricade: number;
  layout: SiegeLayout;
  zombies: ZombieState[];
  feed: SiegeFeedEvent[];
  nextEventId: number;
  lastShot: ShotFx | null;
  draftRound: number;
  draftOptions: Record<string, PerkId[]>;
  draftPicks: Record<string, PerkId | null>;
  tick: number;
  lastEventText: string;
  winners: string[] | null;
}

export interface SiegePublicView {
  phase: SiegePhase;
  settings: SiegeSettings;
  playerOrder: string[];
  players: Record<string, SiegePlayerState>;
  wave: number;
  bestWave: number;
  barricade: number;
  maxBarricade: number;
  layout: SiegeLayout;
  zombies: ZombieState[];
  feed: SiegeFeedEvent[];
  lastShot: ShotFx | null;
  draftRound: number;
  draftOptions: Record<string, PerkId[]>;
  draftPicks: Record<string, PerkId | null>;
  tick: number;
  lastEventText: string;
  winners: string[] | null;
}

export interface SiegePrivateView {
  me: SiegePlayerState | null;
  myLane: SiegeLane;
  weaponInfo: WeaponDef;
  effectiveMag: number;
  effectiveDamage: number;
  myDraftOptions: PerkId[];
  hasPickedPerk: boolean;
  canPickPerk: boolean;
  ascendCost: number | null;
  ascendMaxed: boolean;
  canAffordAscend: boolean;
  canAffordBox: boolean;
  hasAutoTurret: boolean;
}

export type SiegeAction =
  | { type: 'SHOOT'; zombieId?: string; lane?: number; aim: AimMode }
  | { type: 'RELOAD' }
  | { type: 'REPAIR_BARRICADE' }
  | { type: 'ASCEND_GUN' }
  | { type: 'MYSTERY_BOX' }
  | { type: 'PICK_PERK'; perkId: PerkId }
  | { type: 'TICK_WAVE' };
