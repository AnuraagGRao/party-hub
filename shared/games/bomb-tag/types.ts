export const ARENA_WIDTH = 100;
export const ARENA_HEIGHT = 60;
export const PLAYER_RADIUS = 3.2;
export const BUMPER_RADIUS = 5.2;
export const BUMPER_PILLARS = [
  { x: 30, y: 20 },
  { x: 70, y: 20 },
  { x: 30, y: 40 },
  { x: 70, y: 40 }
] as const;

export const TAG_DISTANCE = 9;
export const BASE_MOVE_SPEED = 10;
export const DASH_MOVE_SPEED = 20;
export const DASH_COOLDOWN_STEPS = 3;
export const TAG_COOLDOWN_STEPS = 2;
export const BOMB_TICK_MS = 1200;
export const DEFAULT_FUSE_STEPS = 14;
export const MIN_FUSE_STEPS = 2;
export const MAX_FUSE_STEPS = 40;

export interface BombPlayerState {
  playerId: string;
  x: number;
  y: number;
  alive: boolean;
  /** Remaining actions before dash is ready again (0 = ready). */
  dashCooldown: number;
  color: string;
}

export interface BombTagSettings {
  fuseSteps: number;
}

export type BombTagPhase = 'PLAYING' | 'FINISHED';

export interface BombExplosion {
  playerId: string;
  x: number;
  y: number;
  explosionIndex: number;
}

export interface BombTagState {
  settings: BombTagSettings;
  phase: BombTagPhase;
  playerOrder: string[];
  players: Record<string, BombPlayerState>;
  bombHolderId: string;
  bombTicksLeft: number;
  fuseSteps: number;
  tagCooldown: number;
  tick: number;
  explosions: number;
  lastExplosion: BombExplosion | null;
  lastEventText: string;
  winners: string[] | null;
}

export interface BombTagPublicView {
  phase: BombTagPhase;
  playerOrder: string[];
  players: Record<string, BombPlayerState>;
  bombHolderId: string;
  bombTicksLeft: number;
  fuseSteps: number;
  tagCooldown: number;
  tick: number;
  explosions: number;
  lastExplosion: BombExplosion | null;
  lastEventText: string;
  winners: string[] | null;
}

export interface BombTagPrivateView {
  me: BombPlayerState | null;
  alive: boolean;
  hasBomb: boolean;
  canDash: boolean;
  dashCooldown: number;
  bombHolderId: string;
  bombTicksLeft: number;
  fuseSteps: number;
  phase: BombTagPhase;
}

export type BombTagAction =
  | { type: 'MOVE'; dx: number; dy: number; dash?: boolean }
  | { type: 'TICK_BOMB' };
