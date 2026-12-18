import type { EngineOutput, GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import type {
  CardRole,
  CodenamesAction,
  CodenamesCard,
  CodenamesPrivateView,
  CodenamesPublicView,
  CodenamesSettings,
  CodenamesState,
  Team
} from './types.ts';
import { CODENAMES_WORDS } from './words.ts';

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function otherTeam(team: Team): Team {
  return team === 'RED' ? 'BLUE' : 'RED';
}

function teamLabel(team: Team): string {
  return team === 'RED' ? 'Red Team' : 'Blue Team';
}

function countRemaining(board: CodenamesCard[]): Record<Team, number> {
  let red = 0;
  let blue = 0;
  for (const card of board) {
    if (!card.revealed) {
      if (card.role === 'RED') red++;
      else if (card.role === 'BLUE') blue++;
    }
  }
  return { RED: red, BLUE: blue };
}

function clueAlarmMs(settings: CodenamesSettings): number | null {
  return settings.clueSeconds > 0 ? settings.clueSeconds * 1000 : null;
}

function sanitizeSettings(settings: Partial<CodenamesSettings> | undefined): CodenamesSettings {
  const raw = Number(settings?.clueSeconds ?? 0);
  const clueSeconds = Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
  return { clueSeconds };
}

function splitPlayersIntoTeams(
  playerIds: string[],
  rng: () => number
): { teams: Record<Team, string[]>; spymasters: Record<Team, string | null> } {
  const shuffled = shuffle(playerIds, rng);
  const red: string[] = [];
  const blue: string[] = [];
  shuffled.forEach((id, idx) => {
    if (idx % 2 === 0) red.push(id);
    else blue.push(id);
  });
  return {
    teams: { RED: red, BLUE: blue },
    spymasters: {
      RED: red[0] ?? null,
      BLUE: blue[0] ?? null
    }
  };
}

function findPlayerTeam(teams: Record<Team, string[]>, playerId: string): Team | null {
  if (teams.RED.includes(playerId)) return 'RED';
  if (teams.BLUE.includes(playerId)) return 'BLUE';
  return null;
}

function buildBoard(startingTeam: Team, rng: () => number): CodenamesCard[] {
  const words = shuffle(CODENAMES_WORDS, rng).slice(0, 25);
  const secondTeam = otherTeam(startingTeam);
  const roles: CardRole[] = [
    ...Array<CardRole>(9).fill(startingTeam),
    ...Array<CardRole>(8).fill(secondTeam),
    ...Array<CardRole>(7).fill('NEUTRAL'),
    'ASSASSIN'
  ];
  const shuffledRoles = shuffle(roles, rng);
  return words.map((word, idx) => ({
    word,
    role: shuffledRoles[idx],
    revealed: false,
    revealedByTeam: null
  }));
}

function lockTeamsAndStart(state: CodenamesState): EngineOutput<CodenamesState> {
  const nextTeam = state.startingTeam;
  return {
    state: {
      ...state,
      phase: 'GIVE_CLUE',
      activeTeam: nextTeam,
      currentClue: null,
      statusMessage: `${teamLabel(nextTeam)} goes first! Waiting for Spymaster clue.`
    },
    sfx: ['start', 'turn'],
    scheduleAlarmMs: clueAlarmMs(state.settings)
  };
}

export const codenamesEngine: GameEngineModule<
  CodenamesState,
  CodenamesPublicView,
  CodenamesPrivateView,
  CodenamesAction,
  CodenamesSettings
> = {
  id: 'codenames',
  name: 'Codenames',
  tagline: 'Spymasters drop 1-word clues. Operatives decode the grid.',
  description:
    'Two rival spy teams race to contact all their agents on a 5x5 codename board while avoiding bystanders and the instant-loss Assassin.',
  category: 'social',
  accentColor: '#fb7185',
  minPlayers: 4,
  maxPlayers: 10,
  defaultSettings: {
    clueSeconds: 0
  },
  settingsSchema: [
    {
      key: 'clueSeconds',
      label: 'Clue Timer',
      type: 'select',
      options: [
        { label: 'Unlimited', value: 0 },
        { label: '60 seconds', value: 60 },
        { label: '90 seconds', value: 90 }
      ]
    }
  ],

  createInitialState(players, settings, rng) {
    const cleanSettings = sanitizeSettings(settings);
    const startingTeam: Team = rng() < 0.5 ? 'RED' : 'BLUE';
    const { teams, spymasters } = splitPlayersIntoTeams(
      players.map((p) => p.id),
      rng
    );
    const board = buildBoard(startingTeam, rng);

    const state: CodenamesState = {
      phase: 'TEAM_SETUP',
      settings: cleanSettings,
      board,
      teams,
      spymasters,
      startingTeam,
      activeTeam: startingTeam,
      currentClue: null,
      clueHistory: [],
      statusMessage: 'Confirm teams & Spymasters on your phones, then Lock Teams to start!',
      winningTeam: null,
      lossReason: null,
      winners: null
    };

    return {
      state,
      sfx: ['start'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action) {
    if (state.phase === 'FINISHED') {
      throw new Error('This match is already finished.');
    }

    const { playerId, payload } = action;
    const myTeam = findPlayerTeam(state.teams, playerId);

    if (payload.type === 'SWITCH_TEAM') {
      if (state.phase !== 'TEAM_SETUP') {
        throw new Error('Teams are already locked.');
      }
      if (!myTeam) {
        throw new Error('Player is not assigned to a team.');
      }
      const targetTeam = otherTeam(myTeam);
      const nextSource = state.teams[myTeam].filter((id) => id !== playerId);
      const nextTarget = [...state.teams[targetTeam], playerId];
      const nextSpymasters = { ...state.spymasters };

      if (nextSpymasters[myTeam] === playerId) {
        nextSpymasters[myTeam] = nextSource[0] ?? null;
      }
      if (!nextSpymasters[targetTeam]) {
        nextSpymasters[targetTeam] = playerId;
      }

      return {
        state: {
          ...state,
          teams: {
            ...state.teams,
            [myTeam]: nextSource,
            [targetTeam]: nextTarget
          } as Record<Team, string[]>,
          spymasters: nextSpymasters
        },
        sfx: ['hop']
      };
    }

    if (payload.type === 'BECOME_SPYMASTER') {
      if (state.phase !== 'TEAM_SETUP') {
        throw new Error('Roles are already locked.');
      }
      if (!myTeam) {
        throw new Error('Player is not assigned to a team.');
      }
      return {
        state: {
          ...state,
          spymasters: {
            ...state.spymasters,
            [myTeam]: playerId
          }
        },
        sfx: ['hop']
      };
    }

    if (payload.type === 'LOCK_TEAMS') {
      if (state.phase !== 'TEAM_SETUP') {
        throw new Error('Teams are already locked.');
      }
      if (state.teams.RED.length < 2 || state.teams.BLUE.length < 2) {
        throw new Error('Each team needs at least 2 players (1 Spymaster and 1 Operative).');
      }
      if (
        !state.spymasters.RED ||
        !state.teams.RED.includes(state.spymasters.RED) ||
        !state.spymasters.BLUE ||
        !state.teams.BLUE.includes(state.spymasters.BLUE)
      ) {
        throw new Error('Both teams must have a designated Spymaster.');
      }
      return lockTeamsAndStart(state);
    }

    if (payload.type === 'SUBMIT_CLUE') {
      if (state.phase !== 'GIVE_CLUE') {
        throw new Error('Not currently waiting for a clue.');
      }
      if (state.spymasters[state.activeTeam] !== playerId) {
        throw new Error('Only the active Spymaster can submit a clue.');
      }
      const trimmed = (payload.word ?? '').trim();
      if (!trimmed || /\s/.test(trimmed) || trimmed.length > 24) {
        throw new Error('Clue must be a single word (1-24 characters, no spaces).');
      }
      const clueWord = trimmed.toUpperCase();
      const clashesWithUnrevealed = state.board.some(
        (card) => !card.revealed && card.word.toUpperCase() === clueWord
      );
      if (clashesWithUnrevealed) {
        throw new Error('Clue cannot match an unrevealed word on the board.');
      }

      const count = payload.count;
      if (!Number.isInteger(count) || count < 0 || count > 9) {
        throw new Error('Clue count must be an integer from 0 to 9.');
      }

      const maxGuesses = count === 0 ? null : count + 1;
      const clueLabel = `${clueWord} : ${count}`;

      return {
        state: {
          ...state,
          phase: 'GUESSING',
          currentClue: {
            word: clueWord,
            count,
            maxGuesses,
            guessesUsed: 0,
            spymasterId: playerId,
            team: state.activeTeam
          },
          clueHistory: [
            ...state.clueHistory,
            {
              team: state.activeTeam,
              word: clueWord,
              count,
              spymasterId: playerId
            }
          ],
          statusMessage: `${teamLabel(state.activeTeam)} clue — ${clueLabel}. Operatives, tap your guesses!`
        },
        sfx: ['card_play', 'turn'],
        scheduleAlarmMs: null
      };
    }

    if (payload.type === 'TAP_CARD') {
      if (state.phase !== 'GUESSING') {
        throw new Error('Not currently in guessing phase.');
      }
      if (myTeam !== state.activeTeam) {
        throw new Error('Only the active team can guess.');
      }
      if (state.spymasters[state.activeTeam] === playerId) {
        throw new Error('Spymasters cannot tap cards.');
      }
      const idx = payload.index;
      if (!Number.isInteger(idx) || idx < 0 || idx >= state.board.length) {
        throw new Error('Invalid card index.');
      }
      const targetCard = state.board[idx];
      if (targetCard.revealed) {
        throw new Error('That codename has already been revealed.');
      }

      const nextBoard = state.board.map((card, i) =>
        i === idx
          ? { ...card, revealed: true, revealedByTeam: state.activeTeam }
          : card
      );
      const nextGuessesUsed = (state.currentClue?.guessesUsed ?? 0) + 1;

      // 1. Assassin -> Instant Loss
      if (targetCard.role === 'ASSASSIN') {
        const winnerTeam = otherTeam(state.activeTeam);
        return {
          state: {
            ...state,
            board: nextBoard,
            phase: 'FINISHED',
            currentClue: null,
            winningTeam: winnerTeam,
            lossReason: 'ASSASSIN',
            winners: [...state.teams[winnerTeam]],
            statusMessage: `${teamLabel(state.activeTeam)} hit the ASSASSIN (${targetCard.word})! ${teamLabel(winnerTeam)} wins!`
          },
          sfx: ['explosion', 'win'],
          scheduleAlarmMs: null
        };
      }

      // 2. Check if either team now has 0 agents left
      const remaining = countRemaining(nextBoard);
      if (remaining.RED === 0 || remaining.BLUE === 0) {
        const winnerTeam: Team = remaining.RED === 0 ? 'RED' : 'BLUE';
        return {
          state: {
            ...state,
            board: nextBoard,
            phase: 'FINISHED',
            currentClue: null,
            winningTeam: winnerTeam,
            lossReason: 'AGENTS_FOUND',
            winners: [...state.teams[winnerTeam]],
            statusMessage: `${teamLabel(winnerTeam)} uncovered all of their agents and claimed victory!`
          },
          sfx: ['win'],
          scheduleAlarmMs: null
        };
      }

      // 3. Correct own-team agent
      if (targetCard.role === state.activeTeam) {
        const maxGuesses = state.currentClue?.maxGuesses ?? null;
        if (maxGuesses !== null && nextGuessesUsed >= maxGuesses) {
          const nextTeam = otherTeam(state.activeTeam);
          return {
            state: {
              ...state,
              board: nextBoard,
              phase: 'GIVE_CLUE',
              activeTeam: nextTeam,
              currentClue: null,
              statusMessage: `${targetCard.word} was ${teamLabel(state.activeTeam)}! Max guesses reached — ${teamLabel(nextTeam)} Spymaster is up.`
            },
            sfx: ['reveal', 'turn'],
            scheduleAlarmMs: clueAlarmMs(state.settings)
          };
        }

        return {
          state: {
            ...state,
            board: nextBoard,
            currentClue: state.currentClue
              ? { ...state.currentClue, guessesUsed: nextGuessesUsed }
              : null,
            statusMessage: `${targetCard.word} is a ${teamLabel(state.activeTeam)} agent! Keep guessing or End Guessing.`
          },
          sfx: ['reveal']
        };
      }

      // 4. Neutral bystander or enemy agent -> Turn ends immediately
      const nextTeam = otherTeam(state.activeTeam);
      const reason =
        targetCard.role === 'NEUTRAL'
          ? `${targetCard.word} was an innocent Bystander.`
          : `${targetCard.word} belonged to ${teamLabel(nextTeam)}!`;

      return {
        state: {
          ...state,
          board: nextBoard,
          phase: 'GIVE_CLUE',
          activeTeam: nextTeam,
          currentClue: null,
          statusMessage: `${reason} Turn passes to ${teamLabel(nextTeam)}.`
        },
        sfx: ['nope', 'turn'],
        scheduleAlarmMs: clueAlarmMs(state.settings)
      };
    }

    if (payload.type === 'END_GUESSING') {
      if (state.phase !== 'GUESSING') {
        throw new Error('Not currently in guessing phase.');
      }
      if (myTeam !== state.activeTeam) {
        throw new Error('Only the active team can end guessing.');
      }
      if (state.spymasters[state.activeTeam] === playerId) {
        throw new Error('Spymasters cannot end guessing.');
      }
      const nextTeam = otherTeam(state.activeTeam);
      return {
        state: {
          ...state,
          phase: 'GIVE_CLUE',
          activeTeam: nextTeam,
          currentClue: null,
          statusMessage: `${teamLabel(state.activeTeam)} ended guessing. ${teamLabel(nextTeam)} Spymaster is up.`
        },
        sfx: ['turn'],
        scheduleAlarmMs: clueAlarmMs(state.settings)
      };
    }

    throw new Error('Unknown Codenames action.');
  },

  onTimer(state) {
    if (state.phase === 'GIVE_CLUE') {
      const nextTeam = otherTeam(state.activeTeam);
      return {
        state: {
          ...state,
          activeTeam: nextTeam,
          currentClue: null,
          statusMessage: `Time expired! ${teamLabel(state.activeTeam)} missed their clue — ${teamLabel(nextTeam)} is up.`
        },
        sfx: ['nope', 'turn'],
        scheduleAlarmMs: clueAlarmMs(state.settings)
      };
    }
    return { state };
  },

  onForceSkip(state, _players, rng) {
    if (state.phase === 'TEAM_SETUP') {
      let nextTeams = state.teams;
      let nextSpymasters = state.spymasters;
      // Ensure both teams have >= 2 players if possible before force-locking
      if (nextTeams.RED.length < 2 || nextTeams.BLUE.length < 2) {
        const allIds = [...nextTeams.RED, ...nextTeams.BLUE];
        const balanced = splitPlayersIntoTeams(allIds, rng);
        nextTeams = balanced.teams;
        nextSpymasters = balanced.spymasters;
      }
      return lockTeamsAndStart({
        ...state,
        teams: nextTeams,
        spymasters: nextSpymasters
      });
    }

    if (state.phase === 'GIVE_CLUE' || state.phase === 'GUESSING') {
      const nextTeam = otherTeam(state.activeTeam);
      return {
        state: {
          ...state,
          phase: 'GIVE_CLUE',
          activeTeam: nextTeam,
          currentClue: null,
          statusMessage: `Turn skipped! ${teamLabel(nextTeam)} Spymaster is up.`
        },
        sfx: ['turn'],
        scheduleAlarmMs: clueAlarmMs(state.settings)
      };
    }

    return { state };
  },

  onPlayerRemoved(state, removedPlayerId, _players, rng) {
    const nextRed = state.teams.RED.filter((id) => id !== removedPlayerId);
    const nextBlue = state.teams.BLUE.filter((id) => id !== removedPlayerId);
    const nextTeams: Record<Team, string[]> = { RED: nextRed, BLUE: nextBlue };

    if (state.phase === 'FINISHED') {
      return {
        state: {
          ...state,
          teams: nextTeams
        }
      };
    }

    if (state.phase === 'TEAM_SETUP') {
      const remaining = [...nextRed, ...nextBlue];
      if (remaining.length < 2) {
        return {
          state: {
            ...state,
            teams: nextTeams,
            phase: 'FINISHED',
            winningTeam: null,
            lossReason: 'FORFEIT',
            winners: remaining,
            statusMessage: 'Too few players left — match ended.'
          },
          scheduleAlarmMs: null
        };
      }
      if (nextRed.length === 0 || nextBlue.length === 0) {
        const rebalanced = splitPlayersIntoTeams(remaining, rng);
        return {
          state: {
            ...state,
            teams: rebalanced.teams,
            spymasters: rebalanced.spymasters,
            statusMessage: 'Player left — teams rebalanced.'
          }
        };
      }
      return {
        state: {
          ...state,
          teams: nextTeams,
          spymasters: {
            RED:
              state.spymasters.RED && nextRed.includes(state.spymasters.RED)
                ? state.spymasters.RED
                : nextRed[0] ?? null,
            BLUE:
              state.spymasters.BLUE && nextBlue.includes(state.spymasters.BLUE)
                ? state.spymasters.BLUE
                : nextBlue[0] ?? null
          }
        }
      };
    }

    // Active gameplay: both teams must keep >= 2 players (1 Spymaster + 1 Operative)
    if (nextRed.length < 2 || nextBlue.length < 2) {
      const winnerTeam: Team | null =
        nextBlue.length >= 2 ? 'BLUE' : nextRed.length >= 2 ? 'RED' : null;
      return {
        state: {
          ...state,
          teams: nextTeams,
          phase: 'FINISHED',
          currentClue: null,
          winningTeam: winnerTeam,
          lossReason: 'FORFEIT',
          winners: winnerTeam ? [...nextTeams[winnerTeam]] : [...nextRed, ...nextBlue],
          statusMessage: winnerTeam
            ? `${teamLabel(otherTeam(winnerTeam))} dropped below 2 players — ${teamLabel(winnerTeam)} wins!`
            : 'Too few players left — match ended.'
        },
        sfx: ['win'] as SfxCue[],
        scheduleAlarmMs: null
      };
    }

    // Promote a new Spymaster if a Spymaster disconnected
    const nextSpymasters: Record<Team, string | null> = {
      RED:
        state.spymasters.RED && nextRed.includes(state.spymasters.RED)
          ? state.spymasters.RED
          : nextRed[0] ?? null,
      BLUE:
        state.spymasters.BLUE && nextBlue.includes(state.spymasters.BLUE)
          ? state.spymasters.BLUE
          : nextBlue[0] ?? null
    };

    return {
      state: {
        ...state,
        teams: nextTeams,
        spymasters: nextSpymasters,
        statusMessage:
          removedPlayerId === state.spymasters.RED || removedPlayerId === state.spymasters.BLUE
            ? 'A Spymaster disconnected — a teammate was promoted to Spymaster!'
            : state.statusMessage
      }
    };
  },

  getPublicView(state) {
    const revealAll = state.phase === 'FINISHED';
    return {
      phase: state.phase,
      board: state.board.map((card) => ({
        word: card.word,
        revealed: card.revealed,
        role: card.revealed || revealAll ? card.role : null,
        revealedByTeam: card.revealedByTeam
      })),
      teams: state.teams,
      spymasters: state.spymasters,
      startingTeam: state.startingTeam,
      activeTeam: state.activeTeam,
      currentClue: state.currentClue,
      clueHistory: state.clueHistory,
      remaining: countRemaining(state.board),
      statusMessage: state.statusMessage,
      winningTeam: state.winningTeam,
      lossReason: state.lossReason,
      winners: state.winners,
      clueSeconds: state.settings.clueSeconds
    };
  },

  getPrivateView(state, playerId) {
    const myTeam = findPlayerTeam(state.teams, playerId);
    const isSpymaster =
      myTeam !== null && state.spymasters[myTeam] === playerId;
    const myRole = myTeam ? (isSpymaster ? 'SPYMASTER' : 'OPERATIVE') : null;

    const canGiveClue =
      state.phase === 'GIVE_CLUE' &&
      myTeam === state.activeTeam &&
      isSpymaster;

    const canGuess =
      state.phase === 'GUESSING' &&
      myTeam === state.activeTeam &&
      !isSpymaster;

    const canLockTeams =
      state.phase === 'TEAM_SETUP' &&
      state.teams.RED.length >= 2 &&
      state.teams.BLUE.length >= 2 &&
      Boolean(state.spymasters.RED) &&
      Boolean(state.spymasters.BLUE);

    const canSeeKeyMap =
      state.phase === 'FINISHED' ||
      (isSpymaster && state.phase !== 'TEAM_SETUP');

    return {
      myTeam,
      myRole,
      isSpymaster,
      isMyTurn: canGiveClue || canGuess,
      canGiveClue,
      canGuess,
      canLockTeams,
      keyMap: canSeeKeyMap ? state.board.map((c) => c.role) : null
    };
  },

  getWinners(state) {
    return state.winners;
  }
};
