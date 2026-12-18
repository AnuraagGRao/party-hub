export const GRID_SIZE = 10;

export type ShipId =
  | 'carrier'
  | 'battleship'
  | 'cruiser'
  | 'submarine'
  | 'destroyer';

export interface ShipSpec {
  id: ShipId;
  name: string;
  length: number;
}

export const SHIPS: ShipSpec[] = [
  { id: 'carrier', name: 'Carrier', length: 5 },
  { id: 'battleship', name: 'Battleship', length: 4 },
  { id: 'cruiser', name: 'Cruiser', length: 3 },
  { id: 'submarine', name: 'Submarine', length: 3 },
  { id: 'destroyer', name: 'Destroyer', length: 2 }
];

export type Orientation = 'H' | 'V';

export interface PlacedShip {
  id: ShipId;
  name: string;
  length: number;
  row: number;
  col: number;
  orientation: Orientation;
  cells: [number, number][];
}

export type PublicCellMark = 'EMPTY' | 'MISS' | 'HIT';
export type PrivateFleetCell = 'WATER' | 'SHIP' | 'MISS' | 'HIT' | 'SUNK';
export type PrivateShotCell = 'EMPTY' | 'MISS' | 'HIT' | 'SUNK';

export interface BattleshipSettings {
  salvoMode: boolean;
}

export type BattleshipPhase = 'SETUP' | 'BATTLE' | 'FINISHED';

export interface LastShotInfo {
  shooterId: string;
  targetId: string;
  row: number;
  col: number;
  hit: boolean;
  sunkShipId?: ShipId;
  sunkShipName?: string;
}

export interface BattleshipState {
  phase: BattleshipPhase;
  settings: BattleshipSettings;
  playerOrder: string[];
  currentPlayerId: string;
  fleets: Record<string, PlacedShip[]>;
  ready: Record<string, boolean>;
  shotsReceived: Record<string, PublicCellMark[][]>;
  lastShot: LastShotInfo | null;
  lastEventText: string;
  turnCount: number;
  winnerId: string | null;
}

export interface PublicSunkShip {
  id: ShipId;
  name: string;
  length: number;
  cells: [number, number][];
}

export interface PublicBoardView {
  grid: PublicCellMark[][];
  sunkShips: PublicSunkShip[];
  shipsRemaining: number;
  hitsTaken: number;
  placedCount: number;
}

export interface BattleshipPublicView {
  phase: BattleshipPhase;
  salvoMode: boolean;
  playerOrder: string[];
  currentPlayerId: string;
  ready: Record<string, boolean>;
  boards: Record<string, PublicBoardView>;
  lastShot: LastShotInfo | null;
  lastEventText: string;
  turnCount: number;
  winnerId: string | null;
}

export interface BattleshipPrivateView {
  phase: BattleshipPhase;
  isMyTurn: boolean;
  myReady: boolean;
  opponentId: string | null;
  myShips: PlacedShip[];
  myFleetGrid: PrivateFleetCell[][];
  myShotsGrid: PrivateShotCell[][];
  opponentSunkShips: PublicSunkShip[];
  canFire: boolean;
}

export type BattleshipAction =
  | {
      type: 'PLACE_SHIP';
      shipId: ShipId;
      row: number;
      col: number;
      orientation: Orientation;
    }
  | { type: 'REMOVE_SHIP'; shipId: ShipId }
  | { type: 'AUTO_PLACE' }
  | { type: 'CLEAR_FLEET' }
  | { type: 'READY_FLEET' }
  | { type: 'FIRE_SHOT'; row: number; col: number };
