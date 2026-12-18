import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { codenamesEngine } from './engine.ts';

const PLAYERS_4: Player[] = [
  { id: 'p1', name: 'Radi', avatar: '🦊', color: '#22d3ee', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'p2', name: 'Kei', avatar: '🐉', color: '#fb7185', connected: true, seatIndex: 1, joinedAt: 2 },
  { id: 'p3', name: 'Sam', avatar: '👾', color: '#fbbf24', connected: true, seatIndex: 2, joinedAt: 3 },
  { id: 'p4', name: 'Nova', avatar: '⚡', color: '#34d399', connected: true, seatIndex: 3, joinedAt: 4 }
];

const PLAYERS_6: Player[] = [
  ...PLAYERS_4,
  { id: 'p5', name: 'Zed', avatar: '🦉', color: '#a78bfa', connected: true, seatIndex: 4, joinedAt: 5 },
  { id: 'p6', name: 'Luna', avatar: '🔥', color: '#fb923c', connected: true, seatIndex: 5, joinedAt: 6 }
];

function startLockedGame(players: Player[], seed = 42, clueSeconds = 0) {
  const rng = createSeededRng(seed);
  const init = codenamesEngine.createInitialState(players, { clueSeconds }, rng);
  const locked = codenamesEngine.reduce(
    init.state,
    { playerId: players[0].id, payload: { type: 'LOCK_TEAMS' } },
    players,
    rng
  );
  return { state: locked.state, rng };
}

describe('codenamesEngine', () => {
  it('deals 25 unique cards with 9/8/7/1 role distribution and splits teams evenly', () => {
    const rng = createSeededRng(101);
    const out = codenamesEngine.createInitialState(
      PLAYERS_6,
      codenamesEngine.defaultSettings,
      rng
    );
    const s = out.state;

    expect(s.phase).toBe('TEAM_SETUP');
    expect(s.board).toHaveLength(25);
    expect(new Set(s.board.map((c) => c.word)).size).toBe(25);

    const counts = s.board.reduce(
      (acc, card) => {
        acc[card.role] += 1;
        return acc;
      },
      { RED: 0, BLUE: 0, NEUTRAL: 0, ASSASSIN: 0 }
    );
    const other = s.startingTeam === 'RED' ? 'BLUE' : 'RED';
    expect(counts[s.startingTeam]).toBe(9);
    expect(counts[other]).toBe(8);
    expect(counts.NEUTRAL).toBe(7);
    expect(counts.ASSASSIN).toBe(1);

    expect(s.teams.RED).toHaveLength(3);
    expect(s.teams.BLUE).toHaveLength(3);
    expect(s.spymasters.RED).toBeTruthy();
    expect(s.spymasters.BLUE).toBeTruthy();
  });

  it('strictly isolates hidden keyMap from public view and operatives', () => {
    const rng = createSeededRng(42);
    const init = codenamesEngine.createInitialState(
      PLAYERS_4,
      codenamesEngine.defaultSettings,
      rng
    );

    // During TEAM_SETUP, nobody gets keyMap (prevents role-swap peek exploit)
    for (const p of PLAYERS_4) {
      const priv = codenamesEngine.getPrivateView(init.state, p.id, PLAYERS_4);
      expect(priv.keyMap).toBeNull();
    }
    const setupPub = codenamesEngine.getPublicView(init.state, PLAYERS_4);
    expect(setupPub.board.every((c) => c.role === null && !c.revealed)).toBe(true);

    // Lock teams -> GIVE_CLUE
    const locked = codenamesEngine.reduce(
      init.state,
      { playerId: 'p1', payload: { type: 'LOCK_TEAMS' } },
      PLAYERS_4,
      rng
    ).state;

    const pubBeforeReveal = codenamesEngine.getPublicView(locked, PLAYERS_4);
    expect(pubBeforeReveal.board.every((c) => c.role === null)).toBe(true);

    for (const p of PLAYERS_4) {
      const priv = codenamesEngine.getPrivateView(locked, p.id, PLAYERS_4);
      const isSpy =
        locked.spymasters.RED === p.id || locked.spymasters.BLUE === p.id;
      if (isSpy) {
        expect(priv.isSpymaster).toBe(true);
        expect(priv.keyMap).toHaveLength(25);
      } else {
        expect(priv.isSpymaster).toBe(false);
        expect(priv.keyMap).toBeNull();
      }
    }

    // Submit a clue and reveal 1 card -> only that card's role appears in publicView
    const activeTeam = locked.activeTeam;
    const spymasterId = locked.spymasters[activeTeam]!;
    const operativeId = locked.teams[activeTeam].find((id) => id !== spymasterId)!;

    const afterClue = codenamesEngine.reduce(
      locked,
      { playerId: spymasterId, payload: { type: 'SUBMIT_CLUE', word: 'ORBIT', count: 2 } },
      PLAYERS_4,
      rng
    ).state;

    const afterTap = codenamesEngine.reduce(
      afterClue,
      { playerId: operativeId, payload: { type: 'TAP_CARD', index: 5 } },
      PLAYERS_4,
      rng
    ).state;

    const pubAfterTap = codenamesEngine.getPublicView(afterTap, PLAYERS_4);
    pubAfterTap.board.forEach((card, idx) => {
      if (idx === 5) {
        expect(card.revealed).toBe(true);
        expect(card.role).toBe(afterTap.board[5].role);
      } else {
        expect(card.revealed).toBe(false);
        expect(card.role).toBeNull();
      }
    });
  });

  it('supports team/spymaster swapping in TEAM_SETUP and blocks locking unbalanced teams', () => {
    const rng = createSeededRng(9);
    let state = codenamesEngine.createInitialState(
      PLAYERS_4,
      codenamesEngine.defaultSettings,
      rng
    ).state;

    const redOp = state.teams.RED.find((id) => id !== state.spymasters.RED)!;
    state = codenamesEngine.reduce(
      state,
      { playerId: redOp, payload: { type: 'BECOME_SPYMASTER' } },
      PLAYERS_4,
      rng
    ).state;
    expect(state.spymasters.RED).toBe(redOp);

    // Move one player from RED to BLUE -> 1 vs 3 -> LOCK_TEAMS should throw
    state = codenamesEngine.reduce(
      state,
      { playerId: redOp, payload: { type: 'SWITCH_TEAM' } },
      PLAYERS_4,
      rng
    ).state;
    expect(state.teams.RED).toHaveLength(1);
    expect(state.teams.BLUE).toHaveLength(3);

    expect(() =>
      codenamesEngine.reduce(
        state,
        { playerId: redOp, payload: { type: 'LOCK_TEAMS' } },
        PLAYERS_4,
        rng
      )
    ).toThrow();
  });

  it('handles clue submission, count+1 guessing limit, neutral end-turn, and END_GUESSING', () => {
    let { state, rng } = startLockedGame(PLAYERS_4, 15);
    const firstTeam = state.activeTeam;
    const secondTeam = firstTeam === 'RED' ? 'BLUE' : 'RED';
    const spy1 = state.spymasters[firstTeam]!;
    const op1 = state.teams[firstTeam].find((id) => id !== spy1)!;

    // Reject clue matching an unrevealed board word
    expect(() =>
      codenamesEngine.reduce(
        state,
        { playerId: spy1, payload: { type: 'SUBMIT_CLUE', word: state.board[0].word, count: 1 } },
        PLAYERS_4,
        rng
      )
    ).toThrow();

    // Clue with count: 1 allows up to 2 guesses (count + 1)
    state = codenamesEngine.reduce(
      state,
      { playerId: spy1, payload: { type: 'SUBMIT_CLUE', word: 'GALAXY', count: 1 } },
      PLAYERS_4,
      rng
    ).state;
    expect(state.phase).toBe('GUESSING');

    const ownIndices = state.board
      .map((c, idx) => (c.role === firstTeam ? idx : -1))
      .filter((idx) => idx >= 0);

    // Guess #1 (own card) -> stays in GUESSING
    state = codenamesEngine.reduce(
      state,
      { playerId: op1, payload: { type: 'TAP_CARD', index: ownIndices[0] } },
      PLAYERS_4,
      rng
    ).state;
    expect(state.phase).toBe('GUESSING');
    expect(state.activeTeam).toBe(firstTeam);

    // Guess #2 (own card, reaches count + 1 = 2) -> auto-passes turn
    state = codenamesEngine.reduce(
      state,
      { playerId: op1, payload: { type: 'TAP_CARD', index: ownIndices[1] } },
      PLAYERS_4,
      rng
    ).state;
    expect(state.phase).toBe('GIVE_CLUE');
    expect(state.activeTeam).toBe(secondTeam);

    // Second team gives clue count 2, then hits neutral -> immediately ends turn
    const spy2 = state.spymasters[secondTeam]!;
    const op2 = state.teams[secondTeam].find((id) => id !== spy2)!;
    state = codenamesEngine.reduce(
      state,
      { playerId: spy2, payload: { type: 'SUBMIT_CLUE', word: 'OCEAN', count: 2 } },
      PLAYERS_4,
      rng
    ).state;
    const neutralIdx = state.board.findIndex((c) => c.role === 'NEUTRAL' && !c.revealed);
    state = codenamesEngine.reduce(
      state,
      { playerId: op2, payload: { type: 'TAP_CARD', index: neutralIdx } },
      PLAYERS_4,
      rng
    ).state;
    expect(state.phase).toBe('GIVE_CLUE');
    expect(state.activeTeam).toBe(firstTeam);

    // First team gives clue then explicitly END_GUESSING
    state = codenamesEngine.reduce(
      state,
      { playerId: spy1, payload: { type: 'SUBMIT_CLUE', word: 'TITAN', count: 3 } },
      PLAYERS_4,
      rng
    ).state;
    state = codenamesEngine.reduce(
      state,
      { playerId: op1, payload: { type: 'END_GUESSING' } },
      PLAYERS_4,
      rng
    ).state;
    expect(state.phase).toBe('GIVE_CLUE');
    expect(state.activeTeam).toBe(secondTeam);
  });

  it('ends game immediately when Assassin is tapped, awarding win to opposing team', () => {
    let { state, rng } = startLockedGame(PLAYERS_4, 21);
    const active = state.activeTeam;
    const opponent = active === 'RED' ? 'BLUE' : 'RED';
    const spy = state.spymasters[active]!;
    const op = state.teams[active].find((id) => id !== spy)!;

    state = codenamesEngine.reduce(
      state,
      { playerId: spy, payload: { type: 'SUBMIT_CLUE', word: 'NEBULA', count: 1 } },
      PLAYERS_4,
      rng
    ).state;

    const assassinIdx = state.board.findIndex((c) => c.role === 'ASSASSIN');
    const out = codenamesEngine.reduce(
      state,
      { playerId: op, payload: { type: 'TAP_CARD', index: assassinIdx } },
      PLAYERS_4,
      rng
    );

    expect(out.state.phase).toBe('FINISHED');
    expect(out.state.winningTeam).toBe(opponent);
    expect(out.state.lossReason).toBe('ASSASSIN');
    expect(codenamesEngine.getWinners?.(out.state)).toEqual(out.state.teams[opponent]);
    expect(out.sfx).toContain('explosion');
  });

  it('wins when all agents of a team are revealed', () => {
    let { state, rng } = startLockedGame(PLAYERS_4, 55);
    const active = state.activeTeam;
    const spy = state.spymasters[active]!;
    const op = state.teams[active].find((id) => id !== spy)!;

    // Count 0 gives unlimited guesses in a single turn
    state = codenamesEngine.reduce(
      state,
      { playerId: spy, payload: { type: 'SUBMIT_CLUE', word: 'SWEEP', count: 0 } },
      PLAYERS_4,
      rng
    ).state;

    const agentIndices = state.board
      .map((c, idx) => (c.role === active ? idx : -1))
      .filter((idx) => idx >= 0);

    for (const idx of agentIndices) {
      state = codenamesEngine.reduce(
        state,
        { playerId: op, payload: { type: 'TAP_CARD', index: idx } },
        PLAYERS_4,
        rng
      ).state;
    }

    expect(state.phase).toBe('FINISHED');
    expect(state.winningTeam).toBe(active);
    expect(state.lossReason).toBe('AGENTS_FOUND');
    expect(codenamesEngine.getWinners?.(state)).toEqual(state.teams[active]);
  });

  it('handles timer expiry, force skip, and player removal without soft-locking', () => {
    let { state, rng } = startLockedGame(PLAYERS_6, 77, 60);
    const firstTeam = state.activeTeam;
    const secondTeam = firstTeam === 'RED' ? 'BLUE' : 'RED';

    // Timer expires in GIVE_CLUE -> passes turn
    const timed = codenamesEngine.onTimer!(state, PLAYERS_6, rng);
    expect(timed.state.activeTeam).toBe(secondTeam);
    expect(timed.scheduleAlarmMs).toBe(60000);

    // Force skip passes turn back
    const skipped = codenamesEngine.onForceSkip!(timed.state, PLAYERS_6, rng);
    expect(skipped.state.activeTeam).toBe(firstTeam);

    // Removing a Spymaster from a 3-player team promotes a teammate instead of soft-locking
    const redSpy = skipped.state.spymasters.RED!;
    const afterSpyLeft = codenamesEngine.onPlayerRemoved!(
      skipped.state,
      redSpy,
      PLAYERS_6.filter((p) => p.id !== redSpy),
      rng
    ).state;
    expect(afterSpyLeft.phase).toBe('GIVE_CLUE');
    expect(afterSpyLeft.teams.RED).toHaveLength(2);
    expect(afterSpyLeft.spymasters.RED).toBeTruthy();
    expect(afterSpyLeft.spymasters.RED).not.toBe(redSpy);

    // Removing another player from RED drops it below 2 -> BLUE wins cleanly
    const redRem = afterSpyLeft.teams.RED[0];
    const afterForfeit = codenamesEngine.onPlayerRemoved!(
      afterSpyLeft,
      redRem,
      PLAYERS_6.filter((p) => p.id !== redSpy && p.id !== redRem),
      rng
    ).state;
    expect(afterForfeit.phase).toBe('FINISHED');
    expect(afterForfeit.winningTeam).toBe('BLUE');
    expect(afterForfeit.winners).toEqual(afterForfeit.teams.BLUE);
  });
});
