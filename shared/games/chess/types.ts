export type ChessColor = 'w' | 'b';
export type Chess4Color = 'r' | 'b' | 'y' | 'g';
export type ChessPieceKind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type Chess4Mode = 'ffa' | 'teams';

export interface ChessPiece {
  color: ChessColor;
  kind: ChessPieceKind;
}

export interface Chess4Piece {
  color: Chess4Color;
  kind: ChessPieceKind;
  dead?: boolean;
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

export type Chess4CastlingRights = Record<Chess4Color, { K: boolean; Q: boolean }>;

export interface ChessSettings {
  highlightLegal: boolean;
  fourPlayerMode: Chess4Mode;
}

export type ChessPhase = 'PLAYING' | 'FINISHED';

export interface Chess2PState {
  variant?: '2p';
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

export interface Chess4PState {
  variant: '4p';
  mode: Chess4Mode;
  settings: ChessSettings;
  phase: ChessPhase;
  playerIds: [string, string, string, string]; // [red(S), blue(W), yellow(N), green(E)]
  board: (Chess4Piece | null)[][]; // 14x14
  turn: Chess4Color;
  castling: Chess4CastlingRights;
  eliminated: Record<Chess4Color, boolean>;
  scores: Record<Chess4Color, number>;
  capturedBy: Record<Chess4Color, ChessPieceKind[]>;
  halfmoveClock: number;
  lastMove: { from: ChessSquareCoord; to: ChessSquareCoord; color: Chess4Color } | null;
  inCheck: boolean;
  lastEventText: string;
  recentMoves: string[];
  winners: string[] | null;
  isDraw: boolean;
}

export type ChessState = Chess2PState | Chess4PState;

export interface Chess2PPublicView {
  variant?: '2p';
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

export interface Chess4PPublicView {
  variant: '4p';
  mode: Chess4Mode;
  phase: ChessPhase;
  playerIds: [string, string, string, string];
  currentPlayerId: string;
  board: (Chess4Piece | null)[][];
  turn: Chess4Color;
  eliminated: Record<Chess4Color, boolean>;
  scores: Record<Chess4Color, number>;
  capturedBy: Record<Chess4Color, ChessPieceKind[]>;
  lastMove: { from: ChessSquareCoord; to: ChessSquareCoord; color: Chess4Color } | null;
  inCheck: boolean;
  winnerId: string | null;
  winners: string[] | null;
  isDraw: boolean;
  lastEventText: string;
  recentMoves: string[];
}

export type ChessPublicView = Chess2PPublicView | Chess4PPublicView;

export interface ChessPrivateView {
  variant?: '2p' | '4p';
  myColor: ChessColor | Chess4Color | null;
  isMyTurn: boolean;
  eliminated?: boolean;
  highlightLegal: boolean;
  legalMoves: { from: ChessSquareCoord; to: ChessSquareCoord; needsPromotion: boolean }[];
}

export type ChessAction = {
  type: 'MOVE_PIECE';
  from: ChessSquareCoord;
  to: ChessSquareCoord;
  promotion?: 'q' | 'r' | 'b' | 'n';
};
