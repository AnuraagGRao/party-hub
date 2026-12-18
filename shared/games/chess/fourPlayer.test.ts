import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { chessEngine } from './engine.ts';
import { isValid4PSquare } from './fourPlayer.ts';
import type { Chess4PPublicView } from './types.ts';

function make4Players(): Player[] {
  return [0, 1, 2, 3].map((i) => ({
    id: `p_${i + 1}`,
    name: `Player ${i + 1}`,
    avatar: ['🔴', '🔵', '🟡', '🟢'][i],
    color: ['#ef4444', '#3b82f6', '#eab308', '#22c55e'][i],
    connected: true,
    seatIndex: i,
    joinedAt: 100 + i
  }));
}

describe('4-player chess engine', () => {
  it('initializes a valid 14×14 cross board with 160 playable squares and 64 pieces', () => {
    const players = make4Players();
    const { state } = chessEngine.createInitialState(
      players,
      { highlightLegal: true, fourPlayerMode: 'ffa' },
      createSeededRng(1)
    );
    expect(state.variant).toBe('4p');
    const pub = chessEngine.getPublicView(state, players) as Chess4PPublicView;
    expect(pub.board).toHaveLength(14);
    expect(pub.board[0]).toHaveLength(14);

    let playable = 0;
    let pieceCount = 0;
    for (let r = 0; r < 14; r++) {
      for (let c = 0; c < 14; c++) {
        if (isValid4PSquare(r, c)) {
          playable++;
          if (pub.board[r][c]) pieceCount++;
        } else {
          expect(pub.board[r][c]).toBeNull();
        }
      }
    }
    expect(playable).toBe(160);
    expect(pieceCount).toBe(64);
    expect(pub.currentPlayerId).toBe('p_1');
  });

  it('cycles turns clockwise Red -> Blue -> Yellow -> Green and rejects out-of-turn moves', () => {
    const players = make4Players();
    const rng = createSeededRng(7);
    let { state } = chessEngine.createInitialState(
      players,
      { highlightLegal: true, fourPlayerMode: 'ffa' },
      rng
    );

    // Out of turn fails
    expect(() =>
      chessEngine.reduce(
        state,
        { playerId: 'p_2', payload: { type: 'MOVE_PIECE', from: { r: 6, c: 1 }, to: { r: 6, c: 2 } } },
        players,
        rng
      )
    ).toThrow();

    // Red pawn push (12,6) -> (10,6)
    state = chessEngine.reduce(
      state,
      { playerId: 'p_1', payload: { type: 'MOVE_PIECE', from: { r: 12, c: 6 }, to: { r: 10, c: 6 } } },
      players,
      rng
    ).state;
    expect((chessEngine.getPublicView(state, players) as Chess4PPublicView).turn).toBe('b');

    // Blue pawn push (6,1) -> (6,3)
    state = chessEngine.reduce(
      state,
      { playerId: 'p_2', payload: { type: 'MOVE_PIECE', from: { r: 6, c: 1 }, to: { r: 6, c: 3 } } },
      players,
      rng
    ).state;
    expect((chessEngine.getPublicView(state, players) as Chess4PPublicView).turn).toBe('y');

    // Yellow pawn push (1,7) -> (3,7)
    state = chessEngine.reduce(
      state,
      { playerId: 'p_3', payload: { type: 'MOVE_PIECE', from: { r: 1, c: 7 }, to: { r: 3, c: 7 } } },
      players,
      rng
    ).state;
    expect((chessEngine.getPublicView(state, players) as Chess4PPublicView).turn).toBe('g');

    // Green pawn push (7,12) -> (7,10)
    state = chessEngine.reduce(
      state,
      { playerId: 'p_4', payload: { type: 'MOVE_PIECE', from: { r: 7, c: 12 }, to: { r: 7, c: 10 } } },
      players,
      rng
    ).state;
    expect((chessEngine.getPublicView(state, players) as Chess4PPublicView).turn).toBe('r');
  });

  it('supports 2v2 teams elimination with dead-grey pieces and shared team victory', () => {
    const players = make4Players();
    const rng = createSeededRng(11);
    let { state } = chessEngine.createInitialState(
      players,
      { highlightLegal: true, fourPlayerMode: 'teams' },
      rng
    );

    // Removing Blue leaves Green alive — match continues
    state = chessEngine.onPlayerRemoved!(state, 'p_2', players, rng).state;
    expect(chessEngine.getWinners!(state)).toBeNull();
    const pubMid = chessEngine.getPublicView(state, players) as Chess4PPublicView;
    expect(pubMid.eliminated.b).toBe(true);
    // All remaining blue pieces frozen as dead grey
    for (let r = 0; r < 14; r++) {
      for (let c = 0; c < 14; c++) {
        const p = pubMid.board[r][c];
        if (p?.color === 'b') expect(p.dead).toBe(true);
      }
    }

    // Removing Green eliminates Team BG -> Red & Yellow (p_1, p_3) both win!
    state = chessEngine.onPlayerRemoved!(state, 'p_4', players, rng).state;
    expect(chessEngine.getWinners!(state)).toEqual(['p_1', 'p_3']);
  });

  it('runs 80 random 4P FFA moves cleanly without crashing or NaNs', () => {
    const players = make4Players();
    const rng = createSeededRng(42);
    let { state } = chessEngine.createInitialState(
      players,
      { highlightLegal: true, fourPlayerMode: 'ffa' },
      rng
    );
    for (let i = 0; i < 80; i++) {
      if (chessEngine.getWinners!(state)) break;
      const pub = chessEngine.getPublicView(state, players);
      const priv = chessEngine.getPrivateView(state, pub.currentPlayerId, players);
      expect(priv.legalMoves.length).toBeGreaterThan(0);
      const mv = priv.legalMoves[Math.floor(rng() * priv.legalMoves.length)];
      state = chessEngine.reduce(
        state,
        {
          playerId: pub.currentPlayerId,
          payload: {
            type: 'MOVE_PIECE',
            from: mv.from,
            to: mv.to,
            ...(mv.needsPromotion ? { promotion: 'q' } : {})
          }
        },
        players,
        rng
      ).state;
    }
    expect(state.variant).toBe('4p');
  });
});
