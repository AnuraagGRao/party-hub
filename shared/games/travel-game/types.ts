export type TravelTileKind = 'start' | 'normal' | 'flight' | 'ticket' | 'detour' | 'landmark' | 'finish';

export interface TravelTile {
  index: number;
  label: string;
  emoji: string;
  kind: TravelTileKind;
  flightTo?: number;
}

export interface TravelPlayerState {
  playerId: string;
  pos: number;
  stamps: string[];
  tickets: number;
  detourTurns: number;
}

export interface TravelSettings {
  exactFinish: boolean;
}

export type TravelPhase = 'ROLL' | 'DETOUR' | 'FINISHED';

export interface TravelState {
  settings: TravelSettings;
  phase: TravelPhase;
  playerOrder: string[];
  currentPlayerIndex: number;
  players: Record<string, TravelPlayerState>;
  lastRoll: number | null;
  lastEventText: string;
  winners: string[] | null;
}

export interface TravelPublicView {
  phase: TravelPhase;
  playerOrder: string[];
  currentPlayerId: string;
  players: Record<string, TravelPlayerState>;
  lastRoll: number | null;
  lastEventText: string;
  winners: string[] | null;
}

export interface TravelPrivateView {
  isMyTurn: boolean;
  me: TravelPlayerState | null;
  canRoll: boolean;
  canUseTicket: boolean;
  canClearDetour: boolean;
  mustSkipDetour: boolean;
}

export type TravelAction =
  | { type: 'ROLL_DICE'; useTicket?: boolean }
  | { type: 'CLEAR_DETOUR' }
  | { type: 'SKIP_DETOUR' };

export const TRAVEL_BOARD: TravelTile[] = [
  { index: 0, label: 'Home Port', emoji: '🏠', kind: 'start' },
  { index: 1, label: 'Lisbon', emoji: '🚋', kind: 'normal' },
  { index: 2, label: 'Paris', emoji: '🗼', kind: 'landmark' },
  { index: 3, label: 'Air Gate', emoji: '✈️', kind: 'flight', flightTo: 9 },
  { index: 4, label: 'Alps', emoji: '⛰️', kind: 'normal' },
  { index: 5, label: 'Rome', emoji: '🏛️', kind: 'landmark' },
  { index: 6, label: 'Customs', emoji: '🚧', kind: 'detour' },
  { index: 7, label: 'Athens', emoji: '🏺', kind: 'ticket' },
  { index: 8, label: 'Istanbul', emoji: '🕌', kind: 'normal' },
  { index: 9, label: 'Cairo', emoji: '🐪', kind: 'landmark' },
  { index: 10, label: 'Nairobi', emoji: '🦁', kind: 'normal' },
  { index: 11, label: 'Dubai', emoji: '🛫', kind: 'flight', flightTo: 17 },
  { index: 12, label: 'Oasis', emoji: '🌴', kind: 'ticket' },
  { index: 13, label: 'Storm', emoji: '🌧️', kind: 'detour' },
  { index: 14, label: 'Jaipur', emoji: '🕌', kind: 'normal' },
  { index: 15, label: 'Mumbai', emoji: '🌆', kind: 'landmark' },
  { index: 16, label: 'Goa', emoji: '🏖️', kind: 'normal' },
  { index: 17, label: 'Bangkok', emoji: '🛕', kind: 'landmark' },
  { index: 18, label: 'Express', emoji: '🎫', kind: 'ticket' },
  { index: 19, label: 'Hong Kong', emoji: '🌃', kind: 'normal' },
  { index: 20, label: 'Kyoto', emoji: '⛩️', kind: 'normal' },
  { index: 21, label: 'Tokyo', emoji: '🗾', kind: 'landmark' },
  { index: 22, label: 'Skybridge', emoji: '✈️', kind: 'flight', flightTo: 28 },
  { index: 23, label: 'Delayed', emoji: '⏳', kind: 'detour' },
  { index: 24, label: 'Seoul', emoji: '🏙️', kind: 'normal' },
  { index: 25, label: 'Bali', emoji: '🌺', kind: 'ticket' },
  { index: 26, label: 'Sydney', emoji: '🦘', kind: 'landmark' },
  { index: 27, label: 'Fiji', emoji: '🏝️', kind: 'normal' },
  { index: 28, label: 'Hawaii', emoji: '🌋', kind: 'landmark' },
  { index: 29, label: 'Border', emoji: '🚧', kind: 'detour' },
  { index: 30, label: 'Vancouver', emoji: '🌲', kind: 'normal' },
  { index: 31, label: 'Express', emoji: '🎫', kind: 'ticket' },
  { index: 32, label: 'Rio', emoji: '🎉', kind: 'landmark' },
  { index: 33, label: 'Red Eye', emoji: '✈️', kind: 'flight', flightTo: 37 },
  { index: 34, label: 'Lima', emoji: '🦙', kind: 'normal' },
  { index: 35, label: 'Havana', emoji: '🎺', kind: 'normal' },
  { index: 36, label: 'New York', emoji: '🗽', kind: 'landmark' },
  { index: 37, label: 'Reykjavik', emoji: '🌌', kind: 'normal' },
  { index: 38, label: 'Last Call', emoji: '🛂', kind: 'detour' },
  { index: 39, label: 'World Summit', emoji: '🏆', kind: 'finish' }
];
