export type CheckersColor = 'r' | 'b';

export interface CheckersPiece {
  color: CheckersColor;
  king: boolean;
}

export interface CheckersCoord {
  r: number;
  c: number;
}

export interface CheckersMove {
  from: CheckersCoord;
  to: CheckersCoord;
  captured?: CheckersCoord;
}

export interface CheckersSettings {
  forcedCapture: boolean;
}

export type CheckersPhase = 'PLAYING' | 'FINISHED';

export interface CheckersState {
  settings: CheckersSettings;
  phase: CheckersPhase;
  playerIds: [string, string]; // [redId, blackId]
  board: (CheckersPiece | null)[][];
  turn: CheckersColor;
  mustContinueFrom: CheckersCoord | null;
  lastMove: { from: CheckersCoord; to: CheckersCoord } | null;
  capturedByRed: number;
  capturedByBlack: number;
  winnerId: string | null;
  lastEventText: string;
}

export interface CheckersPublicView {
  phase: CheckersPhase;
  playerIds: [string, string];
  currentPlayerId: string;
  board: (CheckersPiece | null)[][];
  turn: CheckersColor;
  mustContinueFrom: CheckersCoord | null;
  lastMove: { from: CheckersCoord; to: CheckersCoord } | null;
  capturedByRed: number;
  capturedByBlack: number;
  winnerId: string | null;
  lastEventText: string;
}

export interface CheckersPrivateView {
  myColor: CheckersColor | null;
  isMyTurn: boolean;
  legalMoves: CheckersMove[];
}

export type CheckersAction = {
  type: 'MOVE_PIECE';
  from: CheckersCoord;
  to: CheckersCoord;
};
