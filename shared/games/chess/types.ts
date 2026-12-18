export type ChessColor = 'w' | 'b';
export type ChessPieceKind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface ChessPiece {
  color: ChessColor;
  kind: ChessPieceKind;
}

export interface ChessSquareCoord {
  r: number;
  c: number;
}

export interface ChessMove {
  from: ChessSquareCoord;
  to: ChessSquareCoord;
  promotion?: ChessPieceKind;
  isCapture?: boolean;
  isCastle?: 'K' | 'Q';
  isEnPassant?: boolean;
  notation: string;
}

export interface ChessCastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface ChessSettings {
  highlightLegal: boolean;
}

export type ChessPhase = 'PLAYING' | 'FINISHED';

export interface ChessState {
  settings: ChessSettings;
  phase: ChessPhase;
  playerIds: [string, string]; // [whiteId, blackId]
  board: (ChessPiece | null)[][];
  turn: ChessColor;
  castling: ChessCastlingRights;
  enPassant: ChessSquareCoord | null;
  halfmoveClock: number;
  capturedByWhite: ChessPieceKind[];
  capturedByBlack: ChessPieceKind[];
  moveHistory: ChessMove[];
  lastMove: { from: ChessSquareCoord; to: ChessSquareCoord } | null;
  inCheck: boolean;
  winnerId: string | null;
  isDraw: boolean;
  lastEventText: string;
}

export interface ChessPublicView {
  phase: ChessPhase;
  playerIds: [string, string];
  currentPlayerId: string;
  board: (ChessPiece | null)[][];
  turn: ChessColor;
  capturedByWhite: ChessPieceKind[];
  capturedByBlack: ChessPieceKind[];
  lastMove: { from: ChessSquareCoord; to: ChessSquareCoord } | null;
  moveCount: number;
  inCheck: boolean;
  winnerId: string | null;
  isDraw: boolean;
  lastEventText: string;
  recentMoves: string[];
}

export interface ChessPrivateView {
  myColor: ChessColor | null;
  isMyTurn: boolean;
  highlightLegal: boolean;
  legalMoves: { from: ChessSquareCoord; to: ChessSquareCoord; needsPromotion: boolean }[];
}

export type ChessAction = {
  type: 'MOVE_PIECE';
  from: ChessSquareCoord;
  to: ChessSquareCoord;
  promotion?: 'q' | 'r' | 'b' | 'n';
};
