export type RoadTileKind = 'clear' | 'fuel' | 'boost' | 'hazard' | 'pit';

export const TRACK_LENGTH = 24;
export const LANE_COUNT = 3;

export interface CarPlayerState {
  playerId: string;
  lane: number; // 0 = left, 1 = center, 2 = right
  pos: number; // 0..TRACK_LENGTH
  fuel: number; // 0..6
  lastRoll: number | null;
  usedTurbo: boolean;
}

export interface DriveSettings {
  hazardsEnabled: boolean;
}

export type DrivePhase = 'RACING' | 'FINISHED';

export interface DriveState {
  settings: DriveSettings;
  phase: DrivePhase;
  playerOrder: string[];
  currentPlayerIndex: number;
  lanes: RoadTileKind[][]; // [lane 0..2][pos 0..TRACK_LENGTH]
  cars: Record<string, CarPlayerState>;
  lastEventText: string;
  winners: string[] | null;
}

export interface DrivePublicView {
  phase: DrivePhase;
  playerOrder: string[];
  currentPlayerId: string;
  lanes: RoadTileKind[][];
  cars: Record<string, CarPlayerState>;
  lastEventText: string;
  winners: string[] | null;
}

export interface DrivePrivateView {
  isMyTurn: boolean;
  me: CarPlayerState | null;
  canTurbo: boolean;
  aheadTiles: RoadTileKind[][]; // next 6 tiles per lane relative to me
}

export type DriveAction = {
  type: 'DRIVE_TURN';
  lane: number; // 0 | 1 | 2
  turbo?: boolean;
};
