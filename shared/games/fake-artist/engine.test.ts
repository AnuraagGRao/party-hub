import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import { PLAYER_COLORS, type Player } from '../../protocol.ts';
import { FAKE_ARTIST_SUBJECTS } from './decks.ts';
import { fakeArtistEngine, isSubjectGuessMatch } from './engine.ts';

function makePlayers(count = 4): Player[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `p${idx + 1}`,
    name: `Player ${idx + 1}`,
    avatar: '🎨',
    color: PLAYER_COLORS[idx].hex,
    connected: true,
    seatIndex: idx,
    joinedAt: 1000 + idx
  }));
}

describe('fakeArtistEngine', () => {
  it('has 40+ curated drawable subjects with categories', () => {
    expect(FAKE_ARTIST_SUBJECTS.length).toBeGreaterThanOrEqual(40);
    for (const s of FAKE_ARTIST_SUBJECTS) {
      expect(s.id.length).toBeGreaterThan(0);
      expect(s.category.trim().length).toBeGreaterThan(0);
      expect(s.word.trim().length).toBeGreaterThan(0);
    }
  });

  it('matches subject guesses smartly (case, plural, framing, minor typo)', () => {
    expect(isSubjectGuessMatch('giraffe', 'Giraffe')).toBe(true);
    expect(isSubjectGuessMatch('  GIRAFFES!! ', 'Giraffe')).toBe(true);
    expect(isSubjectGuessMatch('a giraffe', 'Giraffe')).toBe(true);
    expect(isSubjectGuessMatch('girafe', 'Giraffe')).toBe(true);
    expect(isSubjectGuessMatch('ice cream', 'Ice Cream Cone')).toBe(true);
    expect(isSubjectGuessMatch('icecream cone', 'Ice Cream Cone')).toBe(true);
    expect(isSubjectGuessMatch('banana', 'Giraffe')).toBe(false);
    expect(isSubjectGuessMatch('a', 'Giraffe')).toBe(false);
  });

  it('isolates secretWord and fakeArtistId from publicView during DRAWING, VOTING, and FAKE_GUESS', () => {
    const players = makePlayers(4);
    const rng = createSeededRng(42);
    const { state } = fakeArtistEngine.createInitialState(
      players,
      fakeArtistEngine.defaultSettings,
      rng
    );

    const pubDraw = fakeArtistEngine.getPublicView(state, players);
    expect(pubDraw.phase).toBe('DRAWING');
    expect(pubDraw.category).toBe(state.category);
    expect(pubDraw.revealedFakeArtistId).toBeNull();
    expect(pubDraw.revealedSecretWord).toBeNull();
    expect(pubDraw.revealedVotes).toBeNull();
    expect(JSON.stringify(pubDraw)).not.toContain(state.secretWord);

    // Private views give secretWord only to crewmates
    for (const p of players) {
      const priv = fakeArtistEngine.getPrivateView(state, p.id, players);
      if (p.id === state.fakeArtistId) {
        expect(priv.isFakeArtist).toBe(true);
        expect(priv.secretWord).toBeNull();
      } else {
        expect(priv.isFakeArtist).toBe(false);
        expect(priv.secretWord).toBe(state.secretWord);
      }
      expect(priv.myColor).toBe(p.color);
    }
  });

  it('enforces drawing turn order across 2 passes and transitions to VOTING', () => {
    const players = makePlayers(4);
    const rng = createSeededRng(7);
    let { state } = fakeArtistEngine.createInitialState(
      players,
      { strokeRounds: 2, roundsToWin: 3 },
      rng
    );

    const firstDrawer = state.turnOrder[0];
    const wrongDrawer = state.turnOrder[1];

    expect(() =>
      fakeArtistEngine.reduce(
        state,
        {
          playerId: wrongDrawer,
          payload: { type: 'SUBMIT_STROKE', points: [{ x: 100, y: 100 }, { x: 200, y: 200 }] }
        },
        players,
        rng
      )
    ).toThrow();

    // Draw 8 strokes (4 players x 2 passes)
    for (let turn = 0; turn < 8; turn++) {
      const drawerId = state.turnOrder[turn % 4];
      const drawer = players.find((p) => p.id === drawerId)!;
      const out = fakeArtistEngine.reduce(
        state,
        {
          playerId: drawerId,
          payload: {
            type: 'SUBMIT_STROKE',
            points: [
              { x: 100 + turn * 20, y: 100 },
              { x: 300 + turn * 20, y: 400 }
            ]
          }
        },
        players,
        rng
      );
      state = out.state;
      expect(state.strokes[state.strokes.length - 1].color).toBe(drawer.color);
      expect(state.strokes[state.strokes.length - 1].passNumber).toBe(
        turn < 4 ? 1 : 2
      );
    }

    expect(firstDrawer).toBeDefined();
    expect(state.phase).toBe('VOTING');
    expect(state.strokes).toHaveLength(8);

    const pubVote = fakeArtistEngine.getPublicView(state, players);
    expect(pubVote.revealedFakeArtistId).toBeNull();
    expect(pubVote.revealedSecretWord).toBeNull();
    expect(JSON.stringify(pubVote)).not.toContain(state.secretWord);
  });

  it('lets Fake Artist escape on tie vote (+2 pts) and reach win condition', () => {
    const players = makePlayers(4);
    const rng = createSeededRng(101);
    let { state } = fakeArtistEngine.createInitialState(
      players,
      { strokeRounds: 1, roundsToWin: 3 },
      rng
    );

    for (const drawerId of state.turnOrder) {
      state = fakeArtistEngine.reduce(
        state,
        {
          playerId: drawerId,
          payload: { type: 'SUBMIT_STROKE', points: [{ x: 50, y: 50 }, { x: 250, y: 250 }] }
        },
        players,
        rng
      ).state;
    }
    expect(state.phase).toBe('VOTING');

    // 2-2 tie
    const [a, b, c, d] = state.turnOrder;
    const votePairs: [string, string][] = [
      [a, b],
      [c, b],
      [b, a],
      [d, a]
    ];
    for (const [voter, target] of votePairs) {
      state = fakeArtistEngine.reduce(
        state,
        { playerId: voter, payload: { type: 'CAST_VOTE', targetPlayerId: target } },
        players,
        rng
      ).state;
    }

    expect(state.phase).toBe('ROUND_END');
    expect(state.scores[state.fakeArtistId]).toBe(2);
    expect(fakeArtistEngine.getWinners?.(state)).toBeNull();
  });

  it('catches Fake Artist, hides secretWord during FAKE_GUESS, and resolves smart guess vs miss to win', () => {
    const players = makePlayers(3);
    const rng = createSeededRng(19);
    let { state } = fakeArtistEngine.createInitialState(
      players,
      { strokeRounds: 1, roundsToWin: 2 },
      rng
    );

    // Round 1: Everyone draws, catches fake artist, fake artist guesses right (+2 -> wins immediately since roundsToWin = 2)
    for (const drawerId of state.turnOrder) {
      state = fakeArtistEngine.reduce(
        state,
        {
          playerId: drawerId,
          payload: { type: 'SUBMIT_STROKE', points: [{ x: 100, y: 200 }, { x: 400, y: 500 }] }
        },
        players,
        rng
      ).state;
    }

    const fakeId = state.fakeArtistId;
    const crewIds = state.turnOrder.filter((id) => id !== fakeId);
    for (const voter of crewIds) {
      state = fakeArtistEngine.reduce(
        state,
        { playerId: voter, payload: { type: 'CAST_VOTE', targetPlayerId: fakeId } },
        players,
        rng
      ).state;
    }
    state = fakeArtistEngine.reduce(
      state,
      { playerId: fakeId, payload: { type: 'CAST_VOTE', targetPlayerId: crewIds[0] } },
      players,
      rng
    ).state;

    expect(state.phase).toBe('FAKE_GUESS');
    const pubGuess = fakeArtistEngine.getPublicView(state, players);
    expect(pubGuess.revealedFakeArtistId).toBe(fakeId);
    expect(pubGuess.revealedSecretWord).toBeNull();
    expect(JSON.stringify(pubGuess)).not.toContain(state.secretWord);

    // Fake artist guesses with lowercase + plural/space variance
    state = fakeArtistEngine.reduce(
      state,
      {
        playerId: fakeId,
        payload: { type: 'GUESS_SUBJECT', guess: ` ${state.secretWord.toLowerCase()} ` }
      },
      players,
      rng
    ).state;

    expect(state.phase).toBe('FINISHED');
    expect(state.scores[fakeId]).toBe(2);
    expect(fakeArtistEngine.getWinners?.(state)).toEqual([fakeId]);
  });

  it('awards Crewmates +1 pt when caught Fake Artist misses guess and advances rounds', () => {
    const players = makePlayers(3);
    const rng = createSeededRng(55);
    let { state } = fakeArtistEngine.createInitialState(
      players,
      { strokeRounds: 1, roundsToWin: 3 },
      rng
    );

    for (const drawerId of state.turnOrder) {
      state = fakeArtistEngine.reduce(
        state,
        {
          playerId: drawerId,
          payload: { type: 'SUBMIT_STROKE', points: [{ x: 10, y: 10 }, { x: 90, y: 90 }] }
        },
        players,
        rng
      ).state;
    }

    const fakeId = state.fakeArtistId;
    const crewIds = state.turnOrder.filter((id) => id !== fakeId);
    for (const voter of crewIds) {
      state = fakeArtistEngine.reduce(
        state,
        { playerId: voter, payload: { type: 'CAST_VOTE', targetPlayerId: fakeId } },
        players,
        rng
      ).state;
    }
    state = fakeArtistEngine.reduce(
      state,
      { playerId: fakeId, payload: { type: 'CAST_VOTE', targetPlayerId: crewIds[0] } },
      players,
      rng
    ).state;

    expect(state.phase).toBe('FAKE_GUESS');

    state = fakeArtistEngine.reduce(
      state,
      {
        playerId: fakeId,
        payload: { type: 'GUESS_SUBJECT', guess: 'totally wrong xyzzy' }
      },
      players,
      rng
    ).state;

    expect(state.phase).toBe('ROUND_END');
    expect(state.fakeGuessCorrect).toBe(false);
    expect(state.scores[fakeId]).toBe(0);
    for (const cid of crewIds) {
      expect(state.scores[cid]).toBe(1);
    }

    const pubEnd = fakeArtistEngine.getPublicView(state, players);
    expect(pubEnd.revealedSecretWord).toBe(state.secretWord);

    state = fakeArtistEngine.reduce(
      state,
      { playerId: crewIds[0], payload: { type: 'NEXT_ROUND' } },
      players,
      rng
    ).state;

    expect(state.roundNumber).toBe(2);
    expect(state.phase).toBe('DRAWING');
    expect(state.strokes).toHaveLength(0);
  });

  it('handles onForceSkip and onPlayerRemoved cleanly without soft-locking', () => {
    const players = makePlayers(4);
    const rng = createSeededRng(88);
    let { state } = fakeArtistEngine.createInitialState(
      players,
      { strokeRounds: 1, roundsToWin: 3 },
      rng
    );

    // Force skip first drawer
    state = fakeArtistEngine.onForceSkip!(state, players, rng).state;
    expect(state.strokeTurnIndex).toBe(1);

    // Remove a crewmate mid-drawing
    const crewToRemove = state.turnOrder.find((id) => id !== state.fakeArtistId)!;
    const remaining = players.filter((p) => p.id !== crewToRemove);
    state = fakeArtistEngine.onPlayerRemoved!(state, crewToRemove, remaining, rng).state;
    expect(state.turnOrder).toHaveLength(3);
    expect(state.phase).toBe('DRAWING');

    // Remove another player -> drops below 3 -> FINISHED
    const secondRemove = state.turnOrder[0];
    state = fakeArtistEngine.onPlayerRemoved!(
      state,
      secondRemove,
      remaining.filter((p) => p.id !== secondRemove),
      rng
    ).state;
    expect(state.phase).toBe('FINISHED');
    expect(fakeArtistEngine.getWinners?.(state)?.length).toBeGreaterThanOrEqual(1);
  });
});
