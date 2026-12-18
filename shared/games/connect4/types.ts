export const CONNECT4_ROWS = 6;
export const CONNECT4_COLS = 7;

export type Connect4Phase = 'PLAYING' | 'ROUND_END' | 'FINISHED';

export interface Connect4Settings {
  bestOf: 1 | 3 | 5;
}

export type Connect4Action =
  | { type: 'DROP_DISC'; col: number }
  | { type: 'NEXT_ROUND' };

export interface Connect4Move {
  row: number;
  col: number;
  playerId: string;
}

export interface Connect4State {
  phase: Connect4Phase;
  settings: Connect4Settings;
  playerIds: [string, string];
  turnIndex: number;
  roundStarterIndex: number;
  roundNumber: number;
  winsNeeded: number;
  roundWins: Record<string, number>;
  board: (string | null)[][]; // 6 rows (0 = top, 5 = bottom) x 7 cols (0..6)
  winningCells: [number, number][];
  lastMove: Connect4Move | null;
  roundWinnerId: string | null;
  winnerId: string | null;
  isDraw: boolean;
  lastEventText: string;
  turnCount: number;
}

export interface Connect4PublicView {
  phase: Connect4Phase;
  bestOf: 1 | 3 | 5;
  winsNeeded: number;
  roundNumber: number;
  playerIds: [string, string];
  currentPlayerId: string;
  roundWins: Record<string, number>;
  board: (string | null)[][];
  winningCells: [number, number][];
  lastMove: Connect4Move | null;
  roundWinnerId: string | null;
  winnerId: string | null;
  isDraw: boolean;
  lastEventText: string;
  turnCount: number;
}

export interface Connect4PrivateView {
  isMyTurn: boolean;
  canDrop: boolean;
  mySlotIndex: number;
  availableCols: number[];
}
