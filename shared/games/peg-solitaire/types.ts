/**
 * Classic 33-hole English Peg Solitaire / Brainvita cross board (7x7).
 * -1 = invalid corner, 0 = empty hole, 1 = peg present
 */
export type PegCell = -1 | 0 | 1;

export interface PegJumpMove {
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
}

export interface PlayerPegBoard {
  playerId: string;
  board: PegCell[][];
  pegsLeft: number;
  movesMade: number;
  finished: boolean;
  centerFinish: boolean;
}

export interface PegSolitaireSettings {
  mode: 'classic';
}

export type PegSolitairePhase = 'PLAYING' | 'FINISHED';

export interface PegSolitaireState {
  settings: PegSolitaireSettings;
  phase: PegSolitairePhase;
  playerOrder: string[];
  boards: Record<string, PlayerPegBoard>;
  winners: string[] | null;
  lastEventText: string;
}

export interface PegSolitairePublicView {
  phase: PegSolitairePhase;
  playerOrder: string[];
  boards: Record<string, PlayerPegBoard>;
  winners: string[] | null;
  lastEventText: string;
}

export interface PegSolitairePrivateView {
  myBoard: PlayerPegBoard | null;
  legalMoves: PegJumpMove[];
}

export type PegSolitaireAction =
  | { type: 'JUMP_PEG'; fromR: number; fromC: number; toR: number; toC: number }
  | { type: 'RESTART_BOARD' }
  | { type: 'FINISH_RUN' };
