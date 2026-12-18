export type MorrisColor = 'w' | 'b';

/**
 * Standard 24-node Nine Men's Morris board coordinates in a 7x7 grid (0..6):
 * Outer ring: 0..7, Middle ring: 8..15, Inner ring: 16..23
 */
export const MORRIS_NODE_COORDS: [number, number][] = [
  // Outer square (clockwise from top-left)
  [0, 0], [0, 3], [0, 6], [3, 6], [6, 6], [6, 3], [6, 0], [3, 0],
  // Middle square
  [1, 1], [1, 3], [1, 5], [3, 5], [5, 5], [5, 3], [5, 1], [3, 1],
  // Inner square
  [2, 2], [2, 3], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2], [3, 2]
];

export const MORRIS_ADJ: number[][] = [
  [1, 7], [0, 2, 9], [1, 3], [2, 4, 11], [3, 5], [4, 6, 13], [5, 7], [0, 6, 15],
  [9, 15], [1, 8, 10, 17], [9, 11], [3, 10, 12, 19], [11, 13], [5, 12, 14, 21], [13, 15], [7, 8, 14, 23],
  [17, 23], [9, 16, 18], [17, 19], [11, 18, 20], [19, 21], [13, 20, 22], [21, 23], [15, 16, 22]
];

export const MORRIS_MILLS: [number, number, number][] = [
  // Outer
  [0, 1, 2], [2, 3, 4], [4, 5, 6], [6, 7, 0],
  // Middle
  [8, 9, 10], [10, 11, 12], [12, 13, 14], [14, 15, 8],
  // Inner
  [16, 17, 18], [18, 19, 20], [20, 21, 22], [22, 23, 16],
  // Radial spokes
  [1, 9, 17], [3, 11, 19], [5, 13, 21], [7, 15, 23]
];

export type MorrisPhase = 'PLACE' | 'MOVE' | 'REMOVE' | 'FINISHED';

export interface MorrisSettings {
  allowFlying: boolean;
}

export interface MorrisState {
  settings: MorrisSettings;
  phase: MorrisPhase;
  playerIds: [string, string]; // [white, black]
  nodes: (MorrisColor | null)[];
  turn: MorrisColor;
  unplaced: Record<MorrisColor, number>;
  captured: Record<MorrisColor, number>;
  lastNode: number | null;
  winnerId: string | null;
  lastEventText: string;
}

export interface MorrisPublicView {
  phase: MorrisPhase;
  playerIds: [string, string];
  currentPlayerId: string;
  nodes: (MorrisColor | null)[];
  turn: MorrisColor;
  unplaced: Record<MorrisColor, number>;
  onBoard: Record<MorrisColor, number>;
  captured: Record<MorrisColor, number>;
  canFly: Record<MorrisColor, boolean>;
  lastNode: number | null;
  winnerId: string | null;
  lastEventText: string;
}

export interface MorrisPrivateView {
  myColor: MorrisColor | null;
  isMyTurn: boolean;
  phase: MorrisPhase;
  canFly: boolean;
  removableNodes: number[];
  movableFromNodes: number[];
}

export type MorrisAction =
  | { type: 'PLACE_PIECE'; node: number }
  | { type: 'MOVE_PIECE'; from: number; to: number }
  | { type: 'REMOVE_PIECE'; node: number };
