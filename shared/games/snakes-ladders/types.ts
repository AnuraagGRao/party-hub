export interface SnakesLaddersSettings {
  exactFinish: boolean;
  sixBonusRoll: boolean;
}

export type SnakesLaddersPhase = 'ROLL' | 'FINISHED';

export type SnakesLaddersAction = { type: 'ROLL_DICE' };

export type MoveOutcomeKind = 'normal' | 'ladder' | 'snake' | 'bounce' | 'win';

export interface SnakesLaddersMoveDetail {
  playerId: string;
  roll: number;
  from: number;
  rawLanded: number;
  to: number;
  kind: MoveOutcomeKind;
}

export interface SnakesLaddersEvent {
  id: number;
  playerId: string;
  text: string;
  kind: MoveOutcomeKind;
}

export interface SnakesLaddersPlayerState {
  playerId: string;
  position: number; // 0 = start (off-board), 1..100 = board squares
}

export interface SnakesLaddersState {
  settings: SnakesLaddersSettings;
  players: SnakesLaddersPlayerState[];
  turnIndex: number;
  phase: SnakesLaddersPhase;
  lastRoll: number | null;
  bonusRollPending: boolean;
  lastMove: SnakesLaddersMoveDetail | null;
  lastEventText: string;
  eventLog: SnakesLaddersEvent[];
  winnerId: string | null;
  turnCount: number;
}

export interface SnakesLaddersPublicView {
  settings: SnakesLaddersSettings;
  phase: SnakesLaddersPhase;
  players: SnakesLaddersPlayerState[];
  currentPlayerId: string;
  lastRoll: number | null;
  bonusRollPending: boolean;
  lastMove: SnakesLaddersMoveDetail | null;
  lastEventText: string;
  eventLog: SnakesLaddersEvent[];
  winnerId: string | null;
  turnCount: number;
}

export interface SnakesLaddersPrivateView {
  isMyTurn: boolean;
  canRoll: boolean;
  myPosition: number;
  lastRoll: number | null;
  bonusRollPending: boolean;
}

/**
 * 7 balanced Ladders (base -> top). All 28 endpoints across LADDERS & SNAKES are unique.
 */
export const LADDERS: Record<number, number> = {
  4: 25,
  13: 46,
  33: 49,
  42: 63,
  50: 69,
  62: 81,
  74: 92
};

/**
 * 7 balanced Snakes (head -> tail). All 28 endpoints across LADDERS & SNAKES are unique.
 */
export const SNAKES: Record<number, number> = {
  27: 5,
  40: 3,
  43: 18,
  54: 31,
  66: 45,
  89: 53,
  97: 78
};

/**
 * Converts a square 1..100 into [rowFromTop (0..9), colFromLeft (0..9)]
 * on a classic boustrophedon zig-zag 10x10 board (1 bottom-left -> 10 bottom-right,
 * 11 right -> 20 left, ..., 100 top-left).
 */
export function squareToGridCoord(square: number): [number, number] {
  if (square <= 0) {
    // Staging dock at bottom-left entrance of Square 1
    return [9.28, 0.22];
  }
  const clamped = Math.min(100, Math.max(1, square));
  const idx = clamped - 1;
  const bottomRow = Math.floor(idx / 10);
  const rowFromTop = 9 - bottomRow;
  const posInRow = idx % 10;
  const col = bottomRow % 2 === 0 ? posInRow : 9 - posInRow;
  return [rowFromTop, col];
}
