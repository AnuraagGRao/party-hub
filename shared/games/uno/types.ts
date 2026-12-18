export type UnoColor = 'red' | 'cyan' | 'amber' | 'emerald';
export type UnoCardColor = UnoColor | 'wild';

export type UnoValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'wild'
  | 'wild4';

export interface UnoCard {
  id: string;
  color: UnoCardColor;
  value: UnoValue;
}

export interface UnoSettings {
  stackDrawCards: boolean;
  drawUntilPlayable: boolean;
}

export type UnoPhase = 'PLAY' | 'FINISHED';

export interface UnoState {
  settings: UnoSettings;
  phase: UnoPhase;
  playerOrder: string[];
  turnIndex: number;
  direction: 1 | -1;
  drawPile: UnoCard[];
  discardPile: UnoCard[];
  hands: Record<string, UnoCard[]>;
  activeColor: UnoColor;
  pendingDrawCount: number;
  hasDrawnThisTurn: boolean;
  drawnCardId: string | null;
  unoCalledIds: string[];
  unoVulnerableId: string | null;
  lastEventText: string;
  winnerId: string | null;
  turnCount: number;
}

export interface UnoPublicView {
  phase: UnoPhase;
  playerOrder: string[];
  currentPlayerId: string;
  direction: 1 | -1;
  topCard: UnoCard;
  activeColor: UnoColor;
  drawPileCount: number;
  discardPileCount: number;
  cardCounts: Record<string, number>;
  pendingDrawCount: number;
  hasDrawnThisTurn: boolean;
  unoCalledIds: string[];
  unoVulnerableId: string | null;
  lastEventText: string;
  winnerId: string | null;
  turnCount: number;
}

export interface UnoPrivateView {
  isMyTurn: boolean;
  myHand: UnoCard[];
  playableCardIds: string[];
  canDraw: boolean;
  canPass: boolean;
  canCallUno: boolean;
  catchablePlayerIds: string[];
  pendingDrawCount: number;
  drawnCardId: string | null;
}

export type UnoAction =
  | { type: 'PLAY_CARD'; cardId: string; chosenColor?: UnoColor }
  | { type: 'DRAW_CARD' }
  | { type: 'PASS_TURN' }
  | { type: 'CALL_UNO' }
  | { type: 'CATCH_UNO'; targetPlayerId: string };

export const UNO_COLOR_META: Record<
  UnoColor,
  { label: string; hex: string; glow: string }
> = {
  red: { label: 'Crimson', hex: '#f43f5e', glow: 'rgba(244, 63, 94, 0.45)' },
  cyan: { label: 'Cyan', hex: '#22d3ee', glow: 'rgba(34, 211, 238, 0.45)' },
  amber: { label: 'Amber', hex: '#fbbf24', glow: 'rgba(251, 191, 36, 0.45)' },
  emerald: { label: 'Emerald', hex: '#34d399', glow: 'rgba(52, 211, 153, 0.45)' }
};
