import type { EngineOutput, GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import { CHAMELEON_DECKS } from './decks.ts';
import type {
  ChameleonAction,
  ChameleonPrivateView,
  ChameleonPublicView,
  ChameleonSettings,
  ChameleonState
} from './types.ts';

function pickRoundSetup(
  playerIds: string[],
  usedDeckIds: string[],
  rng: () => number
) {
  let available = CHAMELEON_DECKS.filter((d) => !usedDeckIds.includes(d.id));
  if (available.length === 0) {
    available = CHAMELEON_DECKS;
  }
  const deck = available[Math.floor(rng() * available.length)];
  const secretWordIndex = Math.floor(rng() * deck.words.length);
  const chameleonId = playerIds[Math.floor(rng() * playerIds.length)];

  // Shuffle speaking order
  const turnOrder = [...playerIds];
  for (let i = turnOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [turnOrder[i], turnOrder[j]] = [turnOrder[j], turnOrder[i]];
  }

  return {
    deck,
    secretWordIndex,
    chameleonId,
    turnOrder
  };
}

function resolveVotes(state: ChameleonState, players: Player[]): EngineOutput<ChameleonState> {
  const counts: Record<string, number> = {};
  for (const target of Object.values(state.votes)) {
    counts[target] = (counts[target] ?? 0) + 1;
  }
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const topVotes = entries[0]?.[1] ?? 0;
  const tied = entries.filter(([, c]) => c === topVotes);

  const playerName = (id: string) => players.find((p) => p.id === id)?.name ?? 'Player';
  const chameleonName = playerName(state.chameleonId);

  // Tie or wrong accusation => Chameleon escapes immediately!
  if (tied.length !== 1 || tied[0][0] !== state.chameleonId) {
    const accusedId = tied.length === 1 ? tied[0][0] : null;
    const nextScores = { ...state.scores };
    nextScores[state.chameleonId] = (nextScores[state.chameleonId] ?? 0) + 2;

    const winners = findWinners(nextScores, state.settings.roundsToWin);
    return {
      state: {
        ...state,
        phase: winners ? 'FINISHED' : 'ROUND_END',
        scores: nextScores,
        accusedId,
        roundSummary: accusedId
          ? `Group accused ${playerName(accusedId)}! ${chameleonName} was the Chameleon and escaped (+2 pts).`
          : `Vote tied! ${chameleonName} slipped away as the Chameleon (+2 pts).`,
        winners
      },
      sfx: [winners ? 'win' : 'reveal'],
      scheduleAlarmMs: null
    };
  }

  // Chameleon was caught! Give them 1 chance to guess the secret word from the grid
  return {
    state: {
      ...state,
      phase: 'CHAMELEON_GUESS',
      accusedId: state.chameleonId,
      roundSummary: `${chameleonName} was caught! One blind shot to guess the secret word and steal the round.`
    },
    sfx: ['reveal', 'bomb_tick'],
    scheduleAlarmMs: null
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

export const chameleonEngine: GameEngineModule<
  ChameleonState,
  ChameleonPublicView,
  ChameleonPrivateView,
  ChameleonAction,
  ChameleonSettings
> = {
  id: 'chameleon',
  name: 'Chameleon',
  tagline: 'One imposter, sixteen words, pure bluff',
  description:
    'Everyone sees the 4x4 word grid on the TV. Crewmates get the secret word on their phone; one Chameleon gets nothing and has to bluff through 1-word clues.',
  category: 'social',
  accentColor: '#a855f7',
  minPlayers: 3,
  maxPlayers: 10,
  defaultSettings: {
    roundsToWin: 5,
    voteSeconds: 45
  },
  settingsSchema: [
    {
      key: 'roundsToWin',
      label: 'Points to Win',
      type: 'select',
      options: [
        { label: 'Quick (3 pts)', value: 3 },
        { label: 'Standard (5 pts)', value: 5 },
        { label: 'Party Marathon (8 pts)', value: 8 }
      ]
    },
    {
      key: 'voteSeconds',
      label: 'Vote Timer',
      type: 'select',
      options: [
        { label: '30 sec', value: 30 },
        { label: '45 sec', value: 45 },
        { label: '60 sec', value: 60 }
      ]
    }
  ],

  createInitialState(players, settings, rng) {
    const ids = players.map((p) => p.id);
    const scores: Record<string, number> = {};
    for (const id of ids) scores[id] = 0;

    const setup = pickRoundSetup(ids, [], rng);
    return {
      state: {
        settings,
        roundNumber: 1,
        phase: 'CLUES',
        scores,
        topic: setup.deck.topic,
        words: setup.deck.words,
        secretWordIndex: setup.secretWordIndex,
        chameleonId: setup.chameleonId,
        turnOrder: setup.turnOrder,
        clueSpeakerIndex: 0,
        votes: {},
        accusedId: null,
        chameleonGuessedIndex: null,
        roundSummary: 'Give a 1-word clue out loud! Tap Done when you speak.',
        usedDeckIds: [setup.deck.id],
        winners: null
      },
      sfx: ['turn'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players, rng) {
    const payload = action.payload;

    if (payload.type === 'REROLL_TOPIC') {
      if (state.phase !== 'CLUES' || state.clueSpeakerIndex > 0) {
        throw new Error('Can only reroll topic before clues start.');
      }
      const setup = pickRoundSetup(state.turnOrder, state.usedDeckIds, rng);
      return {
        state: {
          ...state,
          topic: setup.deck.topic,
          words: setup.deck.words,
          secretWordIndex: setup.secretWordIndex,
          chameleonId: setup.chameleonId,
          turnOrder: setup.turnOrder,
          usedDeckIds: [...state.usedDeckIds.slice(-10), setup.deck.id],
          roundSummary: 'New topic dealt! Give 1-word clues around the room.'
        },
        sfx: ['card_draw'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'DONE_CLUE') {
      if (state.phase !== 'CLUES') throw new Error('Not in clue phase.');
      const currentSpeaker = state.turnOrder[state.clueSpeakerIndex];
      if (action.playerId !== currentSpeaker) {
        throw new Error('Wait for your turn to speak.');
      }

      const nextSpeaker = state.clueSpeakerIndex + 1;
      if (nextSpeaker >= state.turnOrder.length) {
        return {
          state: {
            ...state,
            phase: 'VOTING',
            votes: {},
            roundSummary: 'All clues are in! Vote on your phones for who is the Chameleon.'
          },
          sfx: ['turn', 'vote'],
          scheduleAlarmMs: state.settings.voteSeconds * 1000
        };
      }

      return {
        state: {
          ...state,
          clueSpeakerIndex: nextSpeaker
        },
        sfx: ['tick'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'CAST_VOTE') {
      if (state.phase !== 'VOTING') throw new Error('Not in voting phase.');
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
      const updated: ChameleonState = { ...state, votes: nextVotes };

      if (Object.keys(nextVotes).length >= state.turnOrder.length) {
        return resolveVotes(updated, players);
      }
      return {
        state: updated,
        sfx: ['vote']
      };
    }

    if (payload.type === 'GUESS_WORD') {
      if (state.phase !== 'CHAMELEON_GUESS') {
        throw new Error('Not in final word guess phase.');
      }
      if (action.playerId !== state.chameleonId) {
        throw new Error('Only the caught Chameleon can guess the word.');
      }
      if (payload.wordIndex < 0 || payload.wordIndex >= state.words.length) {
        throw new Error('Invalid word index.');
      }

      const hit = payload.wordIndex === state.secretWordIndex;
      const nextScores = { ...state.scores };
      const chameleonName =
        players.find((p) => p.id === state.chameleonId)?.name ?? 'Chameleon';
      const secretWord = state.words[state.secretWordIndex];

      if (hit) {
        nextScores[state.chameleonId] = (nextScores[state.chameleonId] ?? 0) + 2;
      } else {
        for (const id of state.turnOrder) {
          if (id !== state.chameleonId) {
            nextScores[id] = (nextScores[id] ?? 0) + 2;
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
          chameleonGuessedIndex: payload.wordIndex,
          roundSummary: hit
            ? `${chameleonName} guessed "${secretWord}" and STOLE the round (+2 pts)!`
            : `${chameleonName} guessed "${state.words[payload.wordIndex]}" — WRONG! Secret was "${secretWord}". Crew gets +2 pts!`,
          winners
        },
        sfx,
        scheduleAlarmMs: null
      };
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
      const setup = pickRoundSetup(poolIds, state.usedDeckIds, rng);

      return {
        state: {
          ...state,
          roundNumber: state.roundNumber + 1,
          phase: 'CLUES',
          scores: nextScores,
          topic: setup.deck.topic,
          words: setup.deck.words,
          secretWordIndex: setup.secretWordIndex,
          chameleonId: setup.chameleonId,
          turnOrder: setup.turnOrder,
          clueSpeakerIndex: 0,
          votes: {},
          accusedId: null,
          chameleonGuessedIndex: null,
          roundSummary: `Round ${state.roundNumber + 1}! Give a 1-word clue around the room.`,
          usedDeckIds: [...state.usedDeckIds.slice(-10), setup.deck.id]
        },
        sfx: ['start', 'turn'],
        scheduleAlarmMs: null
      };
    }

    throw new Error('Unknown Chameleon action.');
  },

  onTimer(state, players) {
    if (state.phase === 'VOTING') {
      return resolveVotes(state, players);
    }
    return { state };
  },

  onForceSkip(state, players) {
    if (state.phase === 'CLUES') {
      const nextSpeaker = state.clueSpeakerIndex + 1;
      if (nextSpeaker >= state.turnOrder.length) {
        return {
          state: {
            ...state,
            phase: 'VOTING',
            votes: {},
            roundSummary: 'All clues are in! Vote for the Chameleon.'
          },
          sfx: ['vote'],
          scheduleAlarmMs: state.settings.voteSeconds * 1000
        };
      }
      return {
        state: { ...state, clueSpeakerIndex: nextSpeaker },
        sfx: ['turn']
      };
    }
    if (state.phase === 'VOTING') {
      return resolveVotes(state, players);
    }
    return { state };
  },

  onPlayerRemoved(state, removedPlayerId, players, rng) {
    const nextOrder = state.turnOrder.filter((id) => id !== removedPlayerId);
    if (nextOrder.length < 3) {
      return {
        state: {
          ...state,
          turnOrder: nextOrder,
          phase: 'FINISHED',
          winners: Object.entries(state.scores)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 1)
            .map(([id]) => id),
          roundSummary: 'Too few players left — match ended.'
        },
        scheduleAlarmMs: null
      };
    }

    // If the removed player WAS the Chameleon mid-round, cleanly reset the round
    if (removedPlayerId === state.chameleonId && state.phase !== 'ROUND_END') {
      const setup = pickRoundSetup(nextOrder, state.usedDeckIds, rng);
      return {
        state: {
          ...state,
          phase: 'CLUES',
          topic: setup.deck.topic,
          words: setup.deck.words,
          secretWordIndex: setup.secretWordIndex,
          chameleonId: setup.chameleonId,
          turnOrder: setup.turnOrder,
          clueSpeakerIndex: 0,
          votes: {},
          accusedId: null,
          chameleonGuessedIndex: null,
          roundSummary: 'Chameleon left — fresh round dealt!',
          usedDeckIds: [...state.usedDeckIds.slice(-10), setup.deck.id]
        },
        sfx: ['card_draw'],
        scheduleAlarmMs: null
      };
    }

    return {
      state: {
        ...state,
        turnOrder: nextOrder,
        clueSpeakerIndex: Math.min(state.clueSpeakerIndex, nextOrder.length - 1)
      }
    };
  },

  getPublicView(state) {
    const revealAll = state.phase === 'ROUND_END' || state.phase === 'FINISHED';
    return {
      roundNumber: state.roundNumber,
      phase: state.phase,
      scores: state.scores,
      roundsToWin: state.settings.roundsToWin,
      topic: state.topic,
      words: state.words,
      turnOrder: state.turnOrder,
      currentSpeakerId:
        state.phase === 'CLUES'
          ? state.turnOrder[state.clueSpeakerIndex] ?? null
          : null,
      voteCount: Object.keys(state.votes).length,
      totalVoters: state.turnOrder.length,
      revealedVotes:
        state.phase === 'CHAMELEON_GUESS' || revealAll ? state.votes : null,
      revealedChameleonId:
        state.phase === 'CHAMELEON_GUESS' || revealAll ? state.chameleonId : null,
      revealedSecretWordIndex: revealAll ? state.secretWordIndex : null,
      accusedId: state.accusedId,
      chameleonGuessedIndex: state.chameleonGuessedIndex,
      roundSummary: state.roundSummary,
      winners: state.winners
    };
  },

  getPrivateView(state, playerId) {
    const isChameleon = playerId === state.chameleonId;
    return {
      isChameleon,
      secretWord: isChameleon ? null : state.words[state.secretWordIndex],
      secretWordIndex: isChameleon ? null : state.secretWordIndex,
      topic: state.topic,
      words: state.words,
      isMyClueTurn:
        state.phase === 'CLUES' &&
        state.turnOrder[state.clueSpeakerIndex] === playerId,
      myVote: state.votes[playerId] ?? null,
      canGuessWord: state.phase === 'CHAMELEON_GUESS' && isChameleon,
      canAdvanceRound: state.phase === 'ROUND_END'
    };
  },

  getWinners(state) {
    return state.winners;
  }
};
