export type MoneyTileKind = 'go' | 'property' | 'rail' | 'chance' | 'tax' | 'audit' | 'parking';

export interface MoneyTile {
  index: number;
  name: string;
  kind: MoneyTileKind;
  group?: string;
  color?: string;
  price?: number;
  rent?: number;
  tax?: number;
}

export interface OwnedProperty {
  ownerId: string;
  level: number; // 0 = base, 1..3 = upgraded houses
}

export interface MoneyPlayerState {
  playerId: string;
  pos: number;
  cash: number;
  bankrupt: boolean;
  skipTurn: boolean;
}

export interface MoneySettings {
  maxRounds: number;
}

export type MoneyPhase = 'ROLL' | 'BUY_OR_PASS' | 'UPGRADE_OR_END' | 'FINISHED';

export interface MoneyState {
  settings: MoneySettings;
  phase: MoneyPhase;
  playerOrder: string[];
  currentPlayerIndex: number;
  round: number;
  pot: number;
  players: Record<string, MoneyPlayerState>;
  owned: Record<number, OwnedProperty>;
  pendingTile: number | null;
  lastRoll: [number, number] | null;
  lastEventText: string;
  winners: string[] | null;
}

export interface MoneyPublicView {
  phase: MoneyPhase;
  playerOrder: string[];
  currentPlayerId: string;
  round: number;
  maxRounds: number;
  pot: number;
  players: Record<string, MoneyPlayerState>;
  netWorths: Record<string, number>;
  owned: Record<number, OwnedProperty>;
  pendingTile: number | null;
  lastRoll: [number, number] | null;
  lastEventText: string;
  winners: string[] | null;
}

export interface MoneyPrivateView {
  isMyTurn: boolean;
  me: MoneyPlayerState | null;
  canRoll: boolean;
  canBuyTile: MoneyTile | null;
  canUpgradeTile: { tile: MoneyTile; cost: number; level: number } | null;
  canEndTurn: boolean;
}

export type MoneyAction =
  | { type: 'ROLL_DICE' }
  | { type: 'BUY_PROPERTY' }
  | { type: 'SKIP_BUY' }
  | { type: 'UPGRADE_PROPERTY' }
  | { type: 'END_TURN' };

export const MONEY_BOARD: MoneyTile[] = [
  { index: 0, name: 'START', kind: 'go' },
  { index: 1, name: 'Bistro', kind: 'property', group: 'amber', color: '#f59e0b', price: 120, rent: 30 },
  { index: 2, name: 'Chance', kind: 'chance' },
  { index: 3, name: 'Bakery', kind: 'property', group: 'amber', color: '#f59e0b', price: 140, rent: 35 },
  { index: 4, name: 'City Tax', kind: 'tax', tax: 100 },
  { index: 5, name: 'Metro Rail', kind: 'rail', group: 'rail', color: '#94a3b8', price: 180, rent: 50 },
  { index: 6, name: 'Audit', kind: 'audit' },
  { index: 7, name: 'Harbor', kind: 'property', group: 'cyan', color: '#06b6d4', price: 160, rent: 45 },
  { index: 8, name: 'Marina', kind: 'property', group: 'cyan', color: '#06b6d4', price: 180, rent: 50 },
  { index: 9, name: 'Pier', kind: 'property', group: 'cyan', color: '#06b6d4', price: 200, rent: 55 },
  { index: 10, name: 'Chance', kind: 'chance' },
  { index: 11, name: 'Arcade', kind: 'property', group: 'pink', color: '#ec4899', price: 220, rent: 65 },
  { index: 12, name: 'Free Lot', kind: 'parking' },
  { index: 13, name: 'Cinema', kind: 'property', group: 'pink', color: '#ec4899', price: 240, rent: 70 },
  { index: 14, name: 'Sky Rail', kind: 'rail', group: 'rail', color: '#94a3b8', price: 180, rent: 50 },
  { index: 15, name: 'Studio', kind: 'property', group: 'violet', color: '#8b5cf6', price: 260, rent: 80 },
  { index: 16, name: 'Tech Hub', kind: 'property', group: 'violet', color: '#8b5cf6', price: 280, rent: 85 },
  { index: 17, name: 'Luxury Tax', kind: 'tax', tax: 150 },
  { index: 18, name: 'Chance', kind: 'chance' },
  { index: 19, name: 'Resort', kind: 'property', group: 'emerald', color: '#10b981', price: 320, rent: 95 },
  { index: 20, name: 'Tower', kind: 'property', group: 'emerald', color: '#10b981', price: 350, rent: 110 },
  { index: 21, name: 'Penthouse', kind: 'property', group: 'emerald', color: '#10b981', price: 380, rent: 125 },
  { index: 22, name: 'Grand Plaza', kind: 'property', group: 'gold', color: '#eab308', price: 420, rent: 140 },
  { index: 23, name: 'Empire HQ', kind: 'property', group: 'gold', color: '#eab308', price: 460, rent: 160 }
];
