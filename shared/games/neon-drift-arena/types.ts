export const ARENA_RADIUS = 100;
export const MIN_ARENA_RADIUS = 42;
export const NEON_PLAYER_RADIUS = 8.5;
export const ROUND_SPAWN_RADIUS = 55;

export interface NeonPlayerState {
  playerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  boostEnergy: number; // 0..100
  alive: boolean;
  roundsWon: number;
  color: string;
}

export interface NeonDriftSettings {
  roundsToWin: number;
}

export type NeonDriftPhase = 'PLAYING' | 'ROUND_OVER' | 'FINISHED';

export interface NeonDriftState {
  settings: NeonDriftSettings;
  phase: NeonDriftPhase;
  round: number;
  arenaRadius: number;
  tick: number;
  roundOverTicks: number;
  playerOrder: string[];
  players: Record<string, NeonPlayerState>;
  roundsToWin: number;
  roundWinnerId: string | null;
  winners: string[] | null;
  lastEventText: string;
}

export interface NeonDriftPublicView {
  phase: NeonDriftPhase;
  round: number;
  arenaRadius: number;
  tick: number;
  roundOverTicks: number;
  playerOrder: string[];
  players: Record<string, NeonPlayerState>;
  roundsToWin: number;
  roundWinnerId: string | null;
  winners: string[] | null;
  lastEventText: string;
}

export interface NeonDriftPrivateView {
  me: NeonPlayerState | null;
  alive: boolean;
  boostEnergy: number;
  canBoost: boolean;
  phase: NeonDriftPhase;
  round: number;
  roundWinnerId: string | null;
}

export type NeonDriftAction =
  | { type: 'STEER_INPUT'; dx: number; dy: number; boost?: boolean }
  | { type: 'NEXT_ROUND' };
