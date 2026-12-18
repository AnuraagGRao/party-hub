export type PropertyColor =
  | 'brown'
  | 'lightBlue'
  | 'pink'
  | 'orange'
  | 'red'
  | 'darkBlue';

export interface PropertySetMeta {
  color: PropertyColor;
  label: string;
  setSize: number;
  rent: number[];
  value: number;
  hex: string;
}

export const PROPERTY_COLORS: PropertyColor[] = [
  'brown',
  'lightBlue',
  'pink',
  'orange',
  'red',
  'darkBlue'
];

export const PROPERTY_SETS: Record<PropertyColor, PropertySetMeta> = {
  brown: {
    color: 'brown',
    label: 'Brown',
    setSize: 2,
    rent: [1, 2],
    value: 1,
    hex: '#b45309'
  },
  lightBlue: {
    color: 'lightBlue',
    label: 'Sky Blue',
    setSize: 2,
    rent: [1, 3],
    value: 1,
    hex: '#38bdf8'
  },
  pink: {
    color: 'pink',
    label: 'Pink',
    setSize: 3,
    rent: [1, 2, 4],
    value: 2,
    hex: '#f472b6'
  },
  orange: {
    color: 'orange',
    label: 'Orange',
    setSize: 3,
    rent: [1, 3, 5],
    value: 2,
    hex: '#fb923c'
  },
  red: {
    color: 'red',
    label: 'Red',
    setSize: 3,
    rent: [2, 3, 6],
    value: 3,
    hex: '#f87171'
  },
  darkBlue: {
    color: 'darkBlue',
    label: 'Royal Blue',
    setSize: 2,
    rent: [3, 8],
    value: 4,
    hex: '#3b82f6'
  }
};

export type CardKind = 'money' | 'property' | 'action';

export type ActionKind =
  | 'pass_go'
  | 'birthday'
  | 'debt_collector'
  | 'sly_deal'
  | 'deal_breaker'
  | 'rent'
  | 'just_say_no';

export interface Card {
  id: string;
  kind: CardKind;
  name: string;
  value: number;
  color?: PropertyColor;
  isWild?: boolean;
  action?: ActionKind;
  description: string;
}

export type PropertyTable = Record<PropertyColor, Card[]>;

export interface MonopolyDealSettings {
  setsToWin: number;
}

export type MonopolyDealPhase =
  | 'PLAY'
  | 'DEBT_DUE'
  | 'PENDING_ACTION'
  | 'DISCARD'
  | 'FINISHED';

export interface DebtItem {
  debtorId: string;
  creditorId: string;
  amount: number;
  reason: string;
  counterCount?: number;
  responderId?: string;
}

export interface PendingActionItem {
  kind: 'sly_deal' | 'deal_breaker';
  sourcePlayerId: string;
  targetPlayerId: string;
  targetPropId?: string;
  targetSetColor?: PropertyColor;
  counterCount?: number;
  responderId?: string;
}

export interface MonopolyDealPlayerState {
  playerId: string;
  hand: Card[];
  bank: Card[];
  properties: PropertyTable;
}

export interface MonopolyDealState {
  settings: MonopolyDealSettings;
  players: MonopolyDealPlayerState[];
  turnIndex: number;
  playsRemaining: number;
  phase: MonopolyDealPhase;
  deck: Card[];
  discardPile: Card[];
  debtQueue: DebtItem[];
  pendingAction: PendingActionItem | null;
  actionLog: string[];
  lastEventText: string;
  winnerId: string | null;
  turnCount: number;
}

export interface PublicPlayerTableView {
  playerId: string;
  handCount: number;
  bank: Card[];
  bankTotal: number;
  properties: PropertyTable;
  completeSets: PropertyColor[];
}

export interface MonopolyDealPublicView {
  phase: MonopolyDealPhase;
  setsToWin: number;
  currentPlayerId: string;
  playsRemaining: number;
  deckCount: number;
  discardCount: number;
  discardTop: Card | null;
  players: PublicPlayerTableView[];
  currentDebt: DebtItem | null;
  pendingAction: PendingActionItem | null;
  actionLog: string[];
  lastEventText: string;
  winnerId: string | null;
  turnCount: number;
}

export interface MonopolyDealPrivateView {
  myHand: Card[];
  myBank: Card[];
  myBankTotal: number;
  myProperties: PropertyTable;
  myCompleteSets: PropertyColor[];
  isMyTurn: boolean;
  isMyDiscard: boolean;
  isMyDebt: boolean;
  isMyPendingResponse: boolean;
  hasJustSayNo: boolean;
  mustDiscardCount: number;
}

export type MonopolyDealAction =
  | { type: 'PLAY_TO_BANK'; cardId: string }
  | { type: 'PLAY_PROPERTY'; cardId: string; color?: PropertyColor }
  | { type: 'MOVE_WILD'; cardId: string; toColor: PropertyColor }
  | {
      type: 'PLAY_ACTION';
      cardId: string;
      targetPlayerId?: string;
      targetSetColor?: PropertyColor;
      targetPropId?: string;
    }
  | { type: 'PAY_DEBT'; cardIds: string[] }
  | { type: 'PLAY_JUST_SAY_NO' }
  | { type: 'ACCEPT_ACTION' }
  | { type: 'END_TURN'; discardIds?: string[] }
  | { type: 'DISCARD_CARDS'; cardIds: string[] };
