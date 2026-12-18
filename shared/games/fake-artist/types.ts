export type FakeArtistPhase =
  | 'DRAWING'
  | 'VOTING'
  | 'FAKE_GUESS'
  | 'ROUND_END'
  | 'FINISHED';

export interface FakeArtistSettings {
  strokeRounds: number;
  roundsToWin: number;
}

export interface SubjectCard {
  id: string;
  category: string;
  word: string;
}

export interface StrokePoint {
  x: number;
  y: number;
}

export interface ArtistStroke {
  id: string;
  playerId: string;
  color: string;
  points: StrokePoint[];
  passNumber: number;
}

export interface FakeArtistState {
  settings: FakeArtistSettings;
  roundNumber: number;
  phase: FakeArtistPhase;
  scores: Record<string, number>;
  subjectId: string;
  category: string;
  secretWord: string;
  fakeArtistId: string;
  turnOrder: string[];
  strokeTurnIndex: number;
  strokes: ArtistStroke[];
  votes: Record<string, string>;
  accusedId: string | null;
  fakeGuess: string | null;
  fakeGuessCorrect: boolean | null;
  roundSummary: string;
  usedSubjectIds: string[];
  winners: string[] | null;
}

export interface FakeArtistPublicView {
  roundNumber: number;
  phase: FakeArtistPhase;
  scores: Record<string, number>;
  roundsToWin: number;
  strokeRounds: number;
  category: string;
  turnOrder: string[];
  currentPass: number;
  totalPasses: number;
  currentDrawerId: string | null;
  strokes: ArtistStroke[];
  voteCount: number;
  totalVoters: number;
  revealedVotes: Record<string, string> | null;
  revealedFakeArtistId: string | null;
  revealedSecretWord: string | null;
  accusedId: string | null;
  fakeGuess: string | null;
  fakeGuessCorrect: boolean | null;
  roundSummary: string;
  winners: string[] | null;
}

export interface FakeArtistPrivateView {
  isFakeArtist: boolean;
  category: string;
  secretWord: string | null;
  isMyDrawTurn: boolean;
  myColor: string;
  myVote: string | null;
  canGuessSubject: boolean;
  canAdvanceRound: boolean;
}

export type FakeArtistAction =
  | { type: 'REROLL_SUBJECT' }
  | { type: 'SUBMIT_STROKE'; points: StrokePoint[] }
  | { type: 'CAST_VOTE'; targetPlayerId: string }
  | { type: 'GUESS_SUBJECT'; guess: string }
  | { type: 'NEXT_ROUND' };
