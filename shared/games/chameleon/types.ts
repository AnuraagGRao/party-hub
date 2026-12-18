export interface ChameleonSettings {
  roundsToWin: number;
  voteSeconds: number;
}

export type ChameleonPhase =
  | 'CLUES'
  | 'VOTING'
  | 'CHAMELEON_GUESS'
  | 'ROUND_END'
  | 'FINISHED';

export interface ChameleonDeck {
  id: string;
  topic: string;
  words: string[]; // 16 words in 4x4 grid
}

export interface ChameleonState {
  settings: ChameleonSettings;
  roundNumber: number;
  phase: ChameleonPhase;
  scores: Record<string, number>;
  topic: string;
  words: string[]; // 16 words
  secretWordIndex: number;
  chameleonId: string;
  turnOrder: string[];
  clueSpeakerIndex: number;
  votes: Record<string, string>; // voterId -> targetPlayerId
  accusedId: string | null;
  chameleonGuessedIndex: number | null;
  roundSummary: string;
  usedDeckIds: string[];
  winners: string[] | null;
}

export type ChameleonAction =
  | { type: 'DONE_CLUE' }
  | { type: 'REROLL_TOPIC' }
  | { type: 'CAST_VOTE'; targetPlayerId: string }
  | { type: 'GUESS_WORD'; wordIndex: number }
  | { type: 'NEXT_ROUND' };

export interface ChameleonPublicView {
  roundNumber: number;
  phase: ChameleonPhase;
  scores: Record<string, number>;
  roundsToWin: number;
  topic: string;
  words: string[];
  turnOrder: string[];
  currentSpeakerId: string | null;
  voteCount: number;
  totalVoters: number;
  revealedVotes: Record<string, string> | null;
  revealedChameleonId: string | null;
  revealedSecretWordIndex: number | null;
  accusedId: string | null;
  chameleonGuessedIndex: number | null;
  roundSummary: string;
  winners: string[] | null;
}

export interface ChameleonPrivateView {
  isChameleon: boolean;
  secretWord: string | null;
  secretWordIndex: number | null;
  topic: string;
  words: string[];
  isMyClueTurn: boolean;
  myVote: string | null;
  canGuessWord: boolean;
  canAdvanceRound: boolean;
}
