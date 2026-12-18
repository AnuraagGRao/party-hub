export type Team = 'RED' | 'BLUE';

export type CardRole = 'RED' | 'BLUE' | 'NEUTRAL' | 'ASSASSIN';

export type PlayerRole = 'SPYMASTER' | 'OPERATIVE';

export type CodenamesPhase = 'TEAM_SETUP' | 'GIVE_CLUE' | 'GUESSING' | 'FINISHED';

export interface CodenamesSettings {
  clueSeconds: number;
}

export interface CodenamesCard {
  word: string;
  role: CardRole;
  revealed: boolean;
  revealedByTeam: Team | null;
}

export interface PublicCodenamesCard {
  word: string;
  revealed: boolean;
  role: CardRole | null;
  revealedByTeam: Team | null;
}

export interface ClueState {
  word: string;
  count: number;
  maxGuesses: number | null;
  guessesUsed: number;
  spymasterId: string;
  team: Team;
}

export interface ClueLogEntry {
  team: Team;
  word: string;
  count: number;
  spymasterId: string;
}

export type LossReason = 'AGENTS_FOUND' | 'ASSASSIN' | 'FORFEIT';

export interface CodenamesState {
  phase: CodenamesPhase;
  settings: CodenamesSettings;
  board: CodenamesCard[];
  teams: Record<Team, string[]>;
  spymasters: Record<Team, string | null>;
  startingTeam: Team;
  activeTeam: Team;
  currentClue: ClueState | null;
  clueHistory: ClueLogEntry[];
  statusMessage: string;
  winningTeam: Team | null;
  lossReason: LossReason | null;
  winners: string[] | null;
}

export interface CodenamesPublicView {
  phase: CodenamesPhase;
  board: PublicCodenamesCard[];
  teams: Record<Team, string[]>;
  spymasters: Record<Team, string | null>;
  startingTeam: Team;
  activeTeam: Team;
  currentClue: ClueState | null;
  clueHistory: ClueLogEntry[];
  remaining: Record<Team, number>;
  statusMessage: string;
  winningTeam: Team | null;
  lossReason: LossReason | null;
  winners: string[] | null;
  clueSeconds: number;
}

export interface CodenamesPrivateView {
  myTeam: Team | null;
  myRole: PlayerRole | null;
  isSpymaster: boolean;
  isMyTurn: boolean;
  canGiveClue: boolean;
  canGuess: boolean;
  canLockTeams: boolean;
  keyMap: CardRole[] | null;
}

export type CodenamesAction =
  | { type: 'SWITCH_TEAM' }
  | { type: 'BECOME_SPYMASTER' }
  | { type: 'LOCK_TEAMS' }
  | { type: 'SUBMIT_CLUE'; word: string; count: number }
  | { type: 'TAP_CARD'; index: number }
  | { type: 'END_GUESSING' };
