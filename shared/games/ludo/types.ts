export interface LudoSettings {
  quickStart: boolean;
  tripleSixForfeit: boolean;
}

export interface LudoToken {
  id: number; // 0..3
  /** -1 = in yard, 0..50 = outer track progress, 51..55 = home column, 56 = finished */
  progress: number;
}

export interface LudoPlayerState {
  playerId: string;
  corner: number; // 0: Top-Left, 1: Top-Right, 2: Bottom-Right, 3: Bottom-Left
  tokens: LudoToken[];
}

export type LudoPhase = 'ROLL' | 'MOVE' | 'AUTO_ADVANCE' | 'FINISHED';

export interface LudoState {
  settings: LudoSettings;
  players: LudoPlayerState[];
  turnIndex: number;
  phase: LudoPhase;
  lastRoll: number | null;
  consecutiveSixes: number;
  movableTokenIds: number[];
  bonusRollPending: boolean;
  lastEventText: string;
  winnerId: string | null;
  turnCount: number;
}

export type LudoAction =
  | { type: 'ROLL_DICE' }
  | { type: 'MOVE_TOKEN'; tokenId: number };

export interface LudoPublicView {
  phase: LudoPhase;
  players: LudoPlayerState[];
  currentPlayerId: string;
  lastRoll: number | null;
  consecutiveSixes: number;
  movableTokenIds: number[];
  lastEventText: string;
  winnerId: string | null;
  turnCount: number;
}

export interface LudoPrivateView {
  isMyTurn: boolean;
  canRoll: boolean;
  movableTokenIds: number[];
  myCorner: number;
  lastRoll: number | null;
}

export const CORNER_START_TRACK_INDEX = [0, 13, 26, 39] as const;
export const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const STAR_TRACK_INDICES = new Set([8, 21, 34, 47]);

/**
 * Canonical 52-cell outer loop on a 15x15 Ludo grid (row, col from 0..14).
 * Index 0 is corner 0's start square (6, 1), moving clockwise.
 */
export const LUDO_TRACK_COORDS: readonly [number, number][] = [
  // Corner 0 (Red / Cyan Top-Left) exits at (6,1) -> right
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  // Up into top arm left column
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  // Top edge turn
  [0, 7], [0, 8],
  // Corner 1 start at [1,8] (index 13) -> down top arm right column
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  // Right into right arm top row
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  // Right edge turn
  [7, 14], [8, 14],
  // Corner 2 start at [8,13] (index 26) -> left along right arm bottom row
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  // Down into bottom arm right column
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  // Bottom edge turn
  [14, 7], [14, 6],
  // Corner 3 start at [13,6] (index 39) -> up bottom arm left column
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  // Left along left arm bottom row
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  // Left edge turn
  [7, 0], [6, 0]
];

export const LUDO_HOME_STRETCH_COORDS: Record<number, readonly [number, number][]> = {
  0: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  1: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  2: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  3: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]]
};

export const LUDO_HOME_GOAL_COORDS: Record<number, [number, number]> = {
  0: [7, 6],
  1: [6, 7],
  2: [7, 8],
  3: [8, 7]
};

export const LUDO_YARD_COORDS: Record<number, readonly [number, number][]> = {
  0: [[1.8, 1.8], [1.8, 3.2], [3.2, 1.8], [3.2, 3.2]],
  1: [[1.8, 10.8], [1.8, 12.2], [3.2, 10.8], [3.2, 12.2]],
  2: [[10.8, 10.8], [10.8, 12.2], [12.2, 10.8], [12.2, 12.2]],
  3: [[10.8, 1.8], [10.8, 3.2], [12.2, 1.8], [12.2, 3.2]]
};

export function getAbsoluteTrackIndex(corner: number, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (CORNER_START_TRACK_INDEX[corner] + progress) % 52;
}
