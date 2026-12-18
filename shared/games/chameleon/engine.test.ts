import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { chameleonEngine } from './engine.ts';

const PLAYERS: Player[] = [
  { id: 'p1', name: 'Radi', avatar: '🦊', color: '#22d3ee', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'p2', name: 'Kei', avatar: '🐉', color: '#fb7185', connected: true, seatIndex: 1, joinedAt: 2 },
  { id: 'p3', name: 'Sam', avatar: '👾', color: '#fbbf24', connected: true, seatIndex: 2, joinedAt: 3 }
];

describe('chameleonEngine', () => {
  it('never leaks secret word to Chameleon or public view during CLUES', () => {
    const out = chameleonEngine.createInitialState(
      PLAYERS,
      chameleonEngine.defaultSettings,
      createSeededRng(42)
    );
    const pub = chameleonEngine.getPublicView(out.state, PLAYERS);
    expect(pub.revealedChameleonId).toBeNull();
    expect(pub.revealedSecretWordIndex).toBeNull();

    for (const p of PLAYERS) {
      const priv = chameleonEngine.getPrivateView(out.state, p.id, PLAYERS);
      if (p.id === out.state.chameleonId) {
        expect(priv.isChameleon).toBe(true);
        expect(priv.secretWord).toBeNull();
      } else {
        expect(priv.isChameleon).toBe(false);
        expect(priv.secretWord).toBe(out.state.words[out.state.secretWordIndex]);
      }
    }
  });

  it('transitions CLUES -> VOTING -> CHAMELEON_GUESS -> ROUND_END on catch + guess', () => {
    let state = chameleonEngine.createInitialState(
      PLAYERS,
      chameleonEngine.defaultSettings,
      createSeededRng(7)
    ).state;

    // 3 clues
    for (let i = 0; i < 3; i++) {
      const speaker = state.turnOrder[state.clueSpeakerIndex];
      state = chameleonEngine.reduce(
        state,
        { playerId: speaker, payload: { type: 'DONE_CLUE' } },
        PLAYERS,
        Math.random
      ).state;
    }
    expect(state.phase).toBe('VOTING');

    // All 3 vote for the actual chameleon
    for (const p of PLAYERS) {
      state = chameleonEngine.reduce(
        state,
        { playerId: p.id, payload: { type: 'CAST_VOTE', targetPlayerId: state.chameleonId } },
        PLAYERS,
        Math.random
      ).state;
    }
    expect(state.phase).toBe('CHAMELEON_GUESS');

    // Chameleon guesses the exact secret word -> steals +2 pts!
    state = chameleonEngine.reduce(
      state,
      {
        playerId: state.chameleonId,
        payload: { type: 'GUESS_WORD', wordIndex: state.secretWordIndex }
      },
      PLAYERS,
      Math.random
    ).state;

    expect(state.phase).toBe('ROUND_END');
    expect(state.scores[state.chameleonId]).toBe(2);
  });
});
