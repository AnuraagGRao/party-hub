export type BgColor = 'w' | 'b';

/**
 * 24 points indexed 0..23:
 * - White moves 23 -> 0 (home board 0..5), bears off past -1.
 * - Black moves 0 -> 23 (home board 18..23), bears off past 24.
 * Point value: positive = white count, negative = black count.
 */
export interface BgMoveOption {
  from: number | 'bar';
  to: number | 'off';
  die: number;
  hitsBlot?: boolean;
}

export interface BgSettings {
  doublesBonus: boolean;
}

export type BgPhase = 'ROLL' | 'MOVE' | 'FINISHED';

export interface BgState {
  settings: BgSettings;
  phase: BgPhase;
  playerIds: [string, string]; // [white, black]
  points: number[]; // length 24
  bar: Record<BgColor, number>;
  borneOff: Record<BgColor, number>;
  turn: BgColor;
  dice: number[];
  remainingDice: number[];
  lastMove: { from: number | 'bar'; to: number | 'off'; color: BgColor } | null;
  winnerId: string | null;
  lastEventText: string;
}

export interface BgPublicView {
  phase: BgPhase;
  playerIds: [string, string];
  currentPlayerId: string;
  points: number[];
  bar: Record<BgColor, number>;
  borneOff: Record<BgColor, number>;
  turn: BgColor;
  dice: number[];
  remainingDice: number[];
  lastMove: { from: number | 'bar'; to: number | 'off'; color: BgColor } | null;
  winnerId: string | null;
  lastEventText: string;
}

export interface BgPrivateView {
  myColor: BgColor | null;
  isMyTurn: boolean;
  canRoll: boolean;
  legalMoves: BgMoveOption[];
}

export type BgAction =
  | { type: 'ROLL_DICE' }
  | { type: 'MOVE_CHECKER'; from: number | 'bar'; to: number | 'off'; die: number };
