import type { EngineOutput, GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import { FAKE_ARTIST_SUBJECTS } from './decks.ts';
import type {
  ArtistStroke,
  FakeArtistAction,
  FakeArtistPrivateView,
  FakeArtistPublicView,
  FakeArtistSettings,
  FakeArtistState,
  StrokePoint
} from './types.ts';

const VOTE_TIMER_MS = 45_000;
const MAX_STROKE_POINTS = 600;

function clampCoord(n: number): number {
  return Math.max(0, Math.min(1000, Math.round(n)));
}

function sanitizeStrokePoints(rawPoints: StrokePoint[]): StrokePoint[] {
  const valid: StrokePoint[] = [];
  for (const pt of rawPoints) {
    if (
      pt &&
      typeof pt.x === 'number' &&
      typeof pt.y === 'number' &&
      Number.isFinite(pt.x) &&
      Number.isFinite(pt.y)
    ) {
      valid.push({ x: clampCoord(pt.x), y: clampCoord(pt.y) });
      if (valid.length >= MAX_STROKE_POINTS) break;
    }
  }
  if (valid.length === 0) {
    throw new Error('Stroke must contain at least one valid point.');
  }
  if (valid.length === 1) {
    const p = valid[0];
    return [p, { x: clampCoord(p.x + 2), y: clampCoord(p.y + 2) }];
  }
  return valid;
}

function normalizePhrase(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(a|an|the)\s+/i, '')
    .trim();
}

function singularizeWord(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) {
    return word.slice(0, -3) + 'y';
  }
  if (word.length > 4 && word.endsWith('ves')) {
    return word.slice(0, -3) + 'f';
  }
  if (word.length > 4 && /(xes|ches|shes|sses|zes)$/.test(word)) {
    return word.slice(0, -2);
  }
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) {
    return word.slice(0, -1);
  }
  return word;
}

function singularizePhrase(phrase: string): string {
  return phrase
    .split(' ')
    .filter(Boolean)
    .map(singularizeWord)
    .join(' ');
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = Array.from({ length: n + 1 }, (_, j) => j);
  const curr = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) {
      prev[j] = curr[j];
    }
  }
  return prev[n];
}

function containsWholePhrase(haystack: string, needle: string): boolean {
  if (!needle) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|\\s)${escaped}(\\s|$)`).test(haystack);
}

export function isSubjectGuessMatch(guess: string, secretWord: string): boolean {
  const normGuess = normalizePhrase(guess);
  const normSecret = normalizePhrase(secretWord);
  if (!normGuess || !normSecret) return false;

  if (normGuess === normSecret) return true;

  const singGuess = singularizePhrase(normGuess);
  const singSecret = singularizePhrase(normSecret);
  if (singGuess === singSecret) return true;

  const collapsedGuess = normGuess.replace(/\s+/g, '');
  const collapsedSecret = normSecret.replace(/\s+/g, '');
  const collapsedSingGuess = singGuess.replace(/\s+/g, '');
  const collapsedSingSecret = singSecret.replace(/\s+/g, '');

  if (
    collapsedGuess === collapsedSecret ||
    collapsedSingGuess === collapsedSingSecret
  ) {
    return true;
  }

  // Player wrote extra framing words around the exact secret (e.g., "a tall giraffe")
  if (
    containsWholePhrase(normGuess, normSecret) ||
    containsWholePhrase(singGuess, singSecret)
  ) {
    return true;
  }

  // Substantial substring match on multi-word subjects (e.g., "ice cream" for "Ice Cream Cone")
  const minSubLen = Math.max(5, Math.ceil(normSecret.length * 0.5));
  if (
    normGuess.length >= minSubLen &&
    (containsWholePhrase(normSecret, normGuess) ||
      containsWholePhrase(singSecret, singGuess))
  ) {
    return true;
  }

  // Gentle 1-character typo tolerance for words/phrases >= 5 chars
  if (
    collapsedSecret.length >= 5 &&
    Math.abs(collapsedGuess.length - collapsedSecret.length) <= 1
  ) {
    if (
      levenshtein(collapsedGuess, collapsedSecret) <= 1 ||
      levenshtein(collapsedSingGuess, collapsedSingSecret) <= 1
    ) {
      return true;
    }
  }

  return false;
}

function normalizeSettings(raw?: Partial<FakeArtistSettings>): FakeArtistSettings {
  const sr = Number(raw?.strokeRounds);
  const rtw = Number(raw?.roundsToWin);
  return {
    strokeRounds: Number.isFinite(sr) && sr >= 1 ? Math.min(3, Math.floor(sr)) : 2,
    roundsToWin: Number.isFinite(rtw) && rtw >= 1 ? Math.floor(rtw) : 3
  };
}

function pickRoundSetup(
  playerIds: string[],
  usedSubjectIds: string[],
  rng: () => number
) {
  let available = FAKE_ARTIST_SUBJECTS.filter((s) => !usedSubjectIds.includes(s.id));
  if (available.length === 0) {
    available = FAKE_ARTIST_SUBJECTS;
  }
  const subject = available[Math.floor(rng() * available.length)];
  const fakeArtistId = playerIds[Math.floor(rng() * playerIds.length)];

  const turnOrder = [...playerIds];
  for (let i = turnOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [turnOrder[i], turnOrder[j]] = [turnOrder[j], turnOrder[i]];
  }

  return {
    subject,
    fakeArtistId,
    turnOrder
  };
}

function findWinners(scores: Record<string, number>, target: number): string[] | null {
  const qualified = Object.entries(scores)
    .filter(([, s]) => s >= target)
    .sort((a, b) => b[1] - a[1]);
  if (qualified.length === 0) return null;
  const topScore = qualified[0][1];
  return qualified.filter(([, s]) => s === topScore).map(([id]) => id);
}

function getCurrentDrawerId(state: FakeArtistState): string | null {
  if (state.phase !== 'DRAWING' || state.turnOrder.length === 0) return null;
  const totalTurns = state.turnOrder.length * state.settings.strokeRounds;
  if (state.strokeTurnIndex >= totalTurns) return null;
  return state.turnOrder[state.strokeTurnIndex % state.turnOrder.length];
}

function resolveVotes(
  state: FakeArtistState,
  players: Player[]
): EngineOutput<FakeArtistState> {
  const counts: Record<string, number> = {};
  for (const target of Object.values(state.votes)) {
    counts[target] = (counts[target] ?? 0) + 1;
  }
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const topVotes = entries[0]?.[1] ?? 0;
  const tied = entries.filter(([, c]) => c === topVotes);

  const playerName = (id: string) =>
    players.find((p) => p.id === id)?.name ?? 'Player';
  const fakeName = playerName(state.fakeArtistId);

  // Tie or wrong accusation => Fake Artist escapes immediately (+2 pts)
  if (topVotes === 0 || tied.length !== 1 || tied[0][0] !== state.fakeArtistId) {
    const accusedId = topVotes > 0 && tied.length === 1 ? tied[0][0] : null;
    const nextScores = { ...state.scores };
    nextScores[state.fakeArtistId] = (nextScores[state.fakeArtistId] ?? 0) + 2;

    const winners = findWinners(nextScores, state.settings.roundsToWin);
    return {
      state: {
        ...state,
        phase: winners ? 'FINISHED' : 'ROUND_END',
        scores: nextScores,
        accusedId,
        roundSummary: accusedId
          ? `Crew accused ${playerName(accusedId)}! ${fakeName} was the Fake Artist and escaped (+2 pts).`
          : `Vote tied! ${fakeName} slipped away as the Fake Artist (+2 pts).`,
        winners
      },
      sfx: [winners ? 'win' : 'reveal'],
      scheduleAlarmMs: null
    };
  }

  // Fake Artist got strictly most votes => gets 1 shot to guess the secret word
  return {
    state: {
      ...state,
      phase: 'FAKE_GUESS',
      accusedId: state.fakeArtistId,
      roundSummary: `${fakeName} was caught! One shot to guess the secret subject and steal the round.`
    },
    sfx: ['reveal', 'bomb_tick'],
    scheduleAlarmMs: null
  };
}

function resolveFakeGuessResult(
  state: FakeArtistState,
  guess: string | null,
  players: Player[]
): EngineOutput<FakeArtistState> {
  const fakeName =
    players.find((p) => p.id === state.fakeArtistId)?.name ?? 'Fake Artist';
  const trimmed = guess?.trim() ?? '';
  const hit = trimmed.length > 0 && isSubjectGuessMatch(trimmed, state.secretWord);
  const nextScores = { ...state.scores };

  if (hit) {
    nextScores[state.fakeArtistId] = (nextScores[state.fakeArtistId] ?? 0) + 2;
  } else {
    for (const id of state.turnOrder) {
      if (id !== state.fakeArtistId) {
        nextScores[id] = (nextScores[id] ?? 0) + 1;
      }
    }
  }

  const winners = findWinners(nextScores, state.settings.roundsToWin);
  const sfx: SfxCue[] = [hit ? 'nope' : 'defuse'];
  if (winners) sfx.push('win');

  return {
    state: {
      ...state,
      phase: winners ? 'FINISHED' : 'ROUND_END',
      scores: nextScores,
      fakeGuess: trimmed || '(timed out)',
      fakeGuessCorrect: hit,
      roundSummary: hit
        ? `${fakeName} guessed "${trimmed}" and STOLE the round (+2 pts)!`
        : trimmed
        ? `${fakeName} guessed "${trimmed}" — WRONG! It was "${state.secretWord}". Crewmates get +1 pt!`
        : `${fakeName} didn't guess in time! Secret was "${state.secretWord}". Crewmates get +1 pt!`,
      winners
    },
    sfx,
    scheduleAlarmMs: null
  };
}

export const fakeArtistEngine: GameEngineModule<
  FakeArtistState,
  FakeArtistPublicView,
  FakeArtistPrivateView,
  FakeArtistAction,
  FakeArtistSettings
> = {
  id: 'fake-artist',
  name: 'Fake Artist',
  tagline: 'One imposter, one canvas, zero mercy',
  description:
    'Everyone takes turns adding a single continuous stroke to a shared neon masterpiece—except one Fake Artist who only knows the category and has to blend in.',
  category: 'party',
  accentColor: '#a3e635',
  minPlayers: 3,
  maxPlayers: 10,
  defaultSettings: {
    strokeRounds: 2,
    roundsToWin: 3
  },
  settingsSchema: [
    {
      key: 'strokeRounds',
      label: 'Drawing Passes',
      type: 'select',
      options: [
        { label: '1 Round', value: 1 },
        { label: '2 Rounds', value: 2 }
      ]
    },
    {
      key: 'roundsToWin',
      label: 'Points to Win',
      type: 'select',
      options: [
        { label: '3 pts', value: 3 },
        { label: '5 pts', value: 5 }
      ]
    }
  ],

  createInitialState(players, rawSettings, rng) {
    const settings = normalizeSettings(rawSettings);
    const ids = players.map((p) => p.id);
    const scores: Record<string, number> = {};
    for (const id of ids) scores[id] = 0;

    const setup = pickRoundSetup(ids, [], rng);
    const firstPlayer = players.find((p) => p.id === setup.turnOrder[0])?.name ?? 'Artist';

    return {
      state: {
        settings,
        roundNumber: 1,
        phase: 'DRAWING',
        scores,
        subjectId: setup.subject.id,
        category: setup.subject.category,
        secretWord: setup.subject.word,
        fakeArtistId: setup.fakeArtistId,
        turnOrder: setup.turnOrder,
        strokeTurnIndex: 0,
        strokes: [],
        votes: {},
        accusedId: null,
        fakeGuess: null,
        fakeGuessCorrect: null,
        roundSummary: `${firstPlayer} draws first! Add 1 continuous stroke.`,
        usedSubjectIds: [setup.subject.id],
        winners: null
      },
      sfx: ['start', 'turn'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players, rng) {
    const payload = action.payload;

    if (payload.type === 'REROLL_SUBJECT') {
      if (state.phase !== 'DRAWING' || state.strokes.length > 0 || state.strokeTurnIndex > 0) {
        throw new Error('Can only reroll subject before drawing starts.');
      }
      const setup = pickRoundSetup(state.turnOrder, state.usedSubjectIds, rng);
      const firstPlayer = players.find((p) => p.id === setup.turnOrder[0])?.name ?? 'Artist';
      return {
        state: {
          ...state,
          subjectId: setup.subject.id,
          category: setup.subject.category,
          secretWord: setup.subject.word,
          fakeArtistId: setup.fakeArtistId,
          turnOrder: setup.turnOrder,
          usedSubjectIds: [...state.usedSubjectIds.slice(-24), setup.subject.id],
          roundSummary: `New subject dealt! ${firstPlayer} draws first.`
        },
        sfx: ['card_draw'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'SUBMIT_STROKE') {
      if (state.phase !== 'DRAWING') {
        throw new Error('Not in drawing phase.');
      }
      const currentDrawerId = getCurrentDrawerId(state);
      if (action.playerId !== currentDrawerId) {
        throw new Error('Wait for your turn to draw.');
      }
      if (!Array.isArray(payload.points)) {
        throw new Error('Invalid stroke points.');
      }

      const points = sanitizeStrokePoints(payload.points);
      const drawer = players.find((p) => p.id === action.playerId);
      const passNumber = Math.floor(state.strokeTurnIndex / state.turnOrder.length) + 1;
      const stroke: ArtistStroke = {
        id: `s-${state.roundNumber}-${state.strokeTurnIndex}-${action.playerId}`,
        playerId: action.playerId,
        color: drawer?.color ?? '#a3e635',
        points,
        passNumber
      };

      const nextStrokes = [...state.strokes, stroke];
      const nextTurnIndex = state.strokeTurnIndex + 1;
      const totalTurns = state.turnOrder.length * state.settings.strokeRounds;

      if (nextTurnIndex >= totalTurns) {
        return {
          state: {
            ...state,
            phase: 'VOTING',
            strokeTurnIndex: nextTurnIndex,
            strokes: nextStrokes,
            votes: {},
            roundSummary: 'Masterpiece complete! Vote for who the Fake Artist is.'
          },
          sfx: ['card_play', 'vote'],
          scheduleAlarmMs: VOTE_TIMER_MS
        };
      }

      const nextDrawerId = state.turnOrder[nextTurnIndex % state.turnOrder.length];
      const nextDrawerName =
        players.find((p) => p.id === nextDrawerId)?.name ?? 'Next artist';
      const nextPass = Math.floor(nextTurnIndex / state.turnOrder.length) + 1;

      return {
        state: {
          ...state,
          strokeTurnIndex: nextTurnIndex,
          strokes: nextStrokes,
          roundSummary: `Pass ${nextPass}/${state.settings.strokeRounds} — ${nextDrawerName}'s turn to draw.`
        },
        sfx: ['card_play', 'turn'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'CAST_VOTE') {
      if (state.phase !== 'VOTING') {
        throw new Error('Not in voting phase.');
      }
      if (!state.turnOrder.includes(action.playerId)) {
        throw new Error('You are not in this round.');
      }
      if (!state.turnOrder.includes(payload.targetPlayerId)) {
        throw new Error('Invalid vote target.');
      }

      const nextVotes = {
        ...state.votes,
        [action.playerId]: payload.targetPlayerId
      };
      const updated: FakeArtistState = { ...state, votes: nextVotes };

      if (Object.keys(nextVotes).length >= state.turnOrder.length) {
        return resolveVotes(updated, players);
      }
      return {
        state: updated,
        sfx: ['vote']
      };
    }

    if (payload.type === 'GUESS_SUBJECT') {
      if (state.phase !== 'FAKE_GUESS') {
        throw new Error('Not in Fake Artist guess phase.');
      }
      if (action.playerId !== state.fakeArtistId) {
        throw new Error('Only the caught Fake Artist can submit a guess.');
      }
      if (typeof payload.guess !== 'string' || payload.guess.trim().length === 0) {
        throw new Error('Please enter a guess.');
      }
      return resolveFakeGuessResult(state, payload.guess, players);
    }

    if (payload.type === 'NEXT_ROUND') {
      if (state.phase !== 'ROUND_END') {
        throw new Error('Round is not ready to advance.');
      }
      const activeIds = players.filter((p) => p.connected).map((p) => p.id);
      const poolIds = activeIds.length >= 3 ? activeIds : state.turnOrder;
      const nextScores = { ...state.scores };
      for (const id of poolIds) {
        if (nextScores[id] === undefined) nextScores[id] = 0;
      }

      const setup = pickRoundSetup(poolIds, state.usedSubjectIds, rng);
      const firstPlayer =
        players.find((p) => p.id === setup.turnOrder[0])?.name ?? 'Artist';

      return {
        state: {
          ...state,
          roundNumber: state.roundNumber + 1,
          phase: 'DRAWING',
          scores: nextScores,
          subjectId: setup.subject.id,
          category: setup.subject.category,
          secretWord: setup.subject.word,
          fakeArtistId: setup.fakeArtistId,
          turnOrder: setup.turnOrder,
          strokeTurnIndex: 0,
          strokes: [],
          votes: {},
          accusedId: null,
          fakeGuess: null,
          fakeGuessCorrect: null,
          roundSummary: `Round ${state.roundNumber + 1}! ${firstPlayer} draws first.`,
          usedSubjectIds: [...state.usedSubjectIds.slice(-24), setup.subject.id]
        },
        sfx: ['start', 'turn'],
        scheduleAlarmMs: null
      };
    }

    throw new Error('Unknown Fake Artist action.');
  },

  onTimer(state, players) {
    if (state.phase === 'VOTING') {
      return resolveVotes(state, players);
    }
    return { state };
  },

  onForceSkip(state, players) {
    if (state.phase === 'DRAWING') {
      const nextTurnIndex = state.strokeTurnIndex + 1;
      const totalTurns = state.turnOrder.length * state.settings.strokeRounds;
      if (nextTurnIndex >= totalTurns) {
        return {
          state: {
            ...state,
            phase: 'VOTING',
            strokeTurnIndex: nextTurnIndex,
            votes: {},
            roundSummary: 'Drawing finished! Vote for who the Fake Artist is.'
          },
          sfx: ['vote'],
          scheduleAlarmMs: VOTE_TIMER_MS
        };
      }
      const nextDrawerId = state.turnOrder[nextTurnIndex % state.turnOrder.length];
      const nextDrawerName =
        players.find((p) => p.id === nextDrawerId)?.name ?? 'Next artist';
      const nextPass = Math.floor(nextTurnIndex / state.turnOrder.length) + 1;
      return {
        state: {
          ...state,
          strokeTurnIndex: nextTurnIndex,
          roundSummary: `Pass ${nextPass}/${state.settings.strokeRounds} — ${nextDrawerName}'s turn to draw.`
        },
        sfx: ['turn'],
        scheduleAlarmMs: null
      };
    }

    if (state.phase === 'VOTING') {
      return resolveVotes(state, players);
    }

    if (state.phase === 'FAKE_GUESS') {
      return resolveFakeGuessResult(state, null, players);
    }

    return { state };
  },

  onPlayerRemoved(state, removedPlayerId, players, rng) {
    const nextOrder = state.turnOrder.filter((id) => id !== removedPlayerId);

    if (nextOrder.length < 3) {
      const remainingScores = Object.entries(state.scores)
        .filter(([id]) => nextOrder.includes(id))
        .sort((a, b) => b[1] - a[1]);
      const topScore = remainingScores[0]?.[1] ?? 0;
      const winners =
        remainingScores.length > 0
          ? remainingScores.filter(([, s]) => s === topScore).map(([id]) => id)
          : Object.entries(state.scores)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 1)
              .map(([id]) => id);

      return {
        state: {
          ...state,
          turnOrder: nextOrder,
          phase: 'FINISHED',
          winners,
          roundSummary: 'Too few players remaining — match ended.'
        },
        scheduleAlarmMs: null
      };
    }

    if (
      removedPlayerId === state.fakeArtistId &&
      state.phase !== 'ROUND_END' &&
      state.phase !== 'FINISHED'
    ) {
      const setup = pickRoundSetup(nextOrder, state.usedSubjectIds, rng);
      const firstPlayer =
        players.find((p) => p.id === setup.turnOrder[0])?.name ?? 'Artist';
      return {
        state: {
          ...state,
          phase: 'DRAWING',
          subjectId: setup.subject.id,
          category: setup.subject.category,
          secretWord: setup.subject.word,
          fakeArtistId: setup.fakeArtistId,
          turnOrder: setup.turnOrder,
          strokeTurnIndex: 0,
          strokes: [],
          votes: {},
          accusedId: null,
          fakeGuess: null,
          fakeGuessCorrect: null,
          roundSummary: `Fake Artist left — fresh round dealt! ${firstPlayer} draws first.`,
          usedSubjectIds: [...state.usedSubjectIds.slice(-24), setup.subject.id]
        },
        sfx: ['card_draw'],
        scheduleAlarmMs: null
      };
    }

    if (state.phase === 'DRAWING') {
      const oldLen = state.turnOrder.length;
      const pass = Math.floor(state.strokeTurnIndex / oldLen);
      const oldPos = state.strokeTurnIndex % oldLen;
      const removedIdx = state.turnOrder.indexOf(removedPlayerId);
      const adjustedPos =
        removedIdx !== -1 && removedIdx < oldPos ? oldPos - 1 : oldPos;
      const nextTurnIndex = pass * nextOrder.length + adjustedPos;
      const totalTurns = nextOrder.length * state.settings.strokeRounds;

      if (nextTurnIndex >= totalTurns) {
        return {
          state: {
            ...state,
            turnOrder: nextOrder,
            phase: 'VOTING',
            strokeTurnIndex: nextTurnIndex,
            votes: {},
            roundSummary: 'Drawing finished! Vote for who the Fake Artist is.'
          },
          sfx: ['vote'],
          scheduleAlarmMs: VOTE_TIMER_MS
        };
      }

      const nextDrawerId = nextOrder[nextTurnIndex % nextOrder.length];
      const nextDrawerName =
        players.find((p) => p.id === nextDrawerId)?.name ?? 'Artist';
      const nextPass = Math.floor(nextTurnIndex / nextOrder.length) + 1;
      return {
        state: {
          ...state,
          turnOrder: nextOrder,
          strokeTurnIndex: nextTurnIndex,
          roundSummary: `Pass ${nextPass}/${state.settings.strokeRounds} — ${nextDrawerName}'s turn to draw.`
        },
        scheduleAlarmMs: null
      };
    }

    if (state.phase === 'VOTING') {
      const cleanedVotes: Record<string, string> = {};
      for (const [voterId, targetId] of Object.entries(state.votes)) {
        if (voterId !== removedPlayerId && targetId !== removedPlayerId) {
          cleanedVotes[voterId] = targetId;
        }
      }
      const updated: FakeArtistState = {
        ...state,
        turnOrder: nextOrder,
        votes: cleanedVotes
      };
      if (Object.keys(cleanedVotes).length >= nextOrder.length) {
        return resolveVotes(updated, players);
      }
      return { state: updated };
    }

    return {
      state: {
        ...state,
        turnOrder: nextOrder
      }
    };
  },

  getPublicView(state) {
    const revealIdentity =
      state.phase === 'FAKE_GUESS' ||
      state.phase === 'ROUND_END' ||
      state.phase === 'FINISHED';
    const revealWord = state.phase === 'ROUND_END' || state.phase === 'FINISHED';

    const totalPasses = state.settings.strokeRounds;
    const currentPass =
      state.phase === 'DRAWING' && state.turnOrder.length > 0
        ? Math.min(
            totalPasses,
            Math.floor(state.strokeTurnIndex / state.turnOrder.length) + 1
          )
        : totalPasses;

    return {
      roundNumber: state.roundNumber,
      phase: state.phase,
      scores: state.scores,
      roundsToWin: state.settings.roundsToWin,
      strokeRounds: state.settings.strokeRounds,
      category: state.category,
      turnOrder: state.turnOrder,
      currentPass,
      totalPasses,
      currentDrawerId: getCurrentDrawerId(state),
      strokes: state.strokes,
      voteCount: Object.keys(state.votes).length,
      totalVoters: state.turnOrder.length,
      revealedVotes: revealIdentity ? state.votes : null,
      revealedFakeArtistId: revealIdentity ? state.fakeArtistId : null,
      revealedSecretWord: revealWord ? state.secretWord : null,
      accusedId: state.accusedId,
      fakeGuess: state.fakeGuess,
      fakeGuessCorrect: state.fakeGuessCorrect,
      roundSummary: state.roundSummary,
      winners: state.winners
    };
  },

  getPrivateView(state, playerId, players) {
    const isFakeArtist = playerId === state.fakeArtistId;
    const player = players.find((p) => p.id === playerId);
    const currentDrawerId = getCurrentDrawerId(state);

    return {
      isFakeArtist,
      category: state.category,
      secretWord: isFakeArtist ? null : state.secretWord,
      isMyDrawTurn: state.phase === 'DRAWING' && currentDrawerId === playerId,
      myColor: player?.color ?? '#a3e635',
      myVote: state.votes[playerId] ?? null,
      canGuessSubject: state.phase === 'FAKE_GUESS' && isFakeArtist,
      canAdvanceRound: state.phase === 'ROUND_END'
    };
  },

  getWinners(state) {
    return state.winners;
  }
};
