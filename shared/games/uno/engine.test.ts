import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { unoEngine } from './engine.ts';
import type { UnoCard, UnoState } from './types.ts';

const PLAYERS_2: Player[] = [
  { id: 'p1', name: 'Radi', avatar: '🦊', color: '#22d3ee', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'p2', name: 'Kei', avatar: '🐉', color: '#fb7185', connected: true, seatIndex: 1, joinedAt: 2 }
];

const PLAYERS_3: Player[] = [
  ...PLAYERS_2,
  { id: 'p3', name: 'Sora', avatar: '⚡', color: '#fbbf24', connected: true, seatIndex: 2, joinedAt: 3 }
];

describe('unoEngine', () => {
  it('deals 7 cards each and starts with a number card on discard pile', () => {
    const rng = createSeededRng(42);
    const out = unoEngine.createInitialState(PLAYERS_3, unoEngine.defaultSettings, rng);
    expect(out.state.phase).toBe('PLAY');
    expect(out.state.direction).toBe(1);
    expect(out.state.hands.p1).toHaveLength(7);
    expect(out.state.hands.p2).toHaveLength(7);
    expect(out.state.hands.p3).toHaveLength(7);
    expect(out.state.discardPile).toHaveLength(1);
    expect(out.state.discardPile[0].color).toBe(out.state.activeColor);
  });

  it('never leaks private hands in getPublicView and isolates private views', () => {
    const rng = createSeededRng(7);
    const { state } = unoEngine.createInitialState(PLAYERS_3, unoEngine.defaultSettings, rng);
    const pub = unoEngine.getPublicView(state, PLAYERS_3) as unknown as Record<string, unknown>;

    expect(pub.hands).toBeUndefined();
    expect(pub.drawPile).toBeUndefined();
    expect(pub.discardPile).toBeUndefined();
    expect(pub.cardCounts).toEqual({ p1: 7, p2: 7, p3: 7 });
    expect(pub.topCard).toBeDefined();
    expect(pub.activeColor).toBeDefined();
    expect(pub.direction).toBe(1);

    const priv1 = unoEngine.getPrivateView(state, 'p1', PLAYERS_3);
    const priv2 = unoEngine.getPrivateView(state, 'p2', PLAYERS_3);
    expect(priv1.myHand).toHaveLength(7);
    expect(priv2.myHand).toHaveLength(7);
    expect(priv1.myHand.map((c) => c.id)).not.toEqual(priv2.myHand.map((c) => c.id));
    expect(priv1.isMyTurn).toBe(true);
    expect(priv2.isMyTurn).toBe(false);
  });

  it('treats Reverse as Skip in 2-player games and flips direction in 3-player games', () => {
    const rng = createSeededRng(10);
    // 2-player Reverse -> current player goes again!
    const init2 = unoEngine.createInitialState(PLAYERS_2, unoEngine.defaultSettings, rng).state;
    const revCard: UnoCard = { id: 'test-rev', color: 'cyan', value: 'reverse' };
    const state2: UnoState = {
      ...init2,
      activeColor: 'cyan',
      discardPile: [{ id: 'top-1', color: 'cyan', value: '5' }],
      hands: {
        p1: [revCard, { id: 'p1-keep', color: 'red', value: '1' }],
        p2: [{ id: 'p2-keep', color: 'amber', value: '2' }]
      }
    };
    const afterRev2 = unoEngine.reduce(
      state2,
      { playerId: 'p1', payload: { type: 'PLAY_CARD', cardId: 'test-rev' } },
      PLAYERS_2,
      rng
    );
    expect(afterRev2.state.direction).toBe(-1);
    expect(afterRev2.state.turnIndex).toBe(0); // p1 keeps turn!

    // 3-player Reverse -> flips direction to p3
    const init3 = unoEngine.createInitialState(PLAYERS_3, unoEngine.defaultSettings, rng).state;
    const state3: UnoState = {
      ...init3,
      activeColor: 'cyan',
      discardPile: [{ id: 'top-1', color: 'cyan', value: '5' }],
      hands: {
        p1: [revCard, { id: 'p1-keep', color: 'red', value: '1' }],
        p2: [{ id: 'p2-keep', color: 'amber', value: '2' }],
        p3: [{ id: 'p3-keep', color: 'emerald', value: '3' }]
      }
    };
    const afterRev3 = unoEngine.reduce(
      state3,
      { playerId: 'p1', payload: { type: 'PLAY_CARD', cardId: 'test-rev' } },
      PLAYERS_3,
      rng
    );
    expect(afterRev3.state.direction).toBe(-1);
    expect(afterRev3.state.turnIndex).toBe(2); // wrapped backward to p3!
  });

  it('stacks +2 on +2 when stackDrawCards is enabled and forces draw on non-stacker', () => {
    const rng = createSeededRng(99);
    const base = unoEngine.createInitialState(PLAYERS_3, { stackDrawCards: true, drawUntilPlayable: false }, rng).state;
    const d2a: UnoCard = { id: 'd2-a', color: 'red', value: 'draw2' };
    const d2b: UnoCard = { id: 'd2-b', color: 'amber', value: 'draw2' };
    const state: UnoState = {
      ...base,
      activeColor: 'red',
      discardPile: [{ id: 'top-r', color: 'red', value: '4' }],
      hands: {
        p1: [d2a, { id: 'p1-b', color: 'cyan', value: '9' }],
        p2: [d2b, { id: 'p2-b', color: 'cyan', value: '8' }],
        p3: [{ id: 'p3-a', color: 'emerald', value: '7' }, { id: 'p3-b', color: 'red', value: '3' }]
      }
    };

    const step1 = unoEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'PLAY_CARD', cardId: 'd2-a' } },
      PLAYERS_3,
      rng
    );
    expect(step1.state.pendingDrawCount).toBe(2);
    expect(step1.state.turnIndex).toBe(1);

    // p2's private view should ONLY mark d2-b as playable!
    const priv2 = unoEngine.getPrivateView(step1.state, 'p2', PLAYERS_3);
    expect(priv2.playableCardIds).toEqual(['d2-b']);

    const step2 = unoEngine.reduce(
      step1.state,
      { playerId: 'p2', payload: { type: 'PLAY_CARD', cardId: 'd2-b' } },
      PLAYERS_3,
      rng
    );
    expect(step2.state.pendingDrawCount).toBe(4);
    expect(step2.state.turnIndex).toBe(2);

    // p3 has no +2, draws 4 cards and passes turn
    const step3 = unoEngine.reduce(
      step2.state,
      { playerId: 'p3', payload: { type: 'DRAW_CARD' } },
      PLAYERS_3,
      rng
    );
    expect(step3.state.hands.p3).toHaveLength(6);
    expect(step3.state.pendingDrawCount).toBe(0);
    expect(step3.state.turnIndex).toBe(0);
  });

  it('reshuffles discard pile automatically when draw pile runs out', () => {
    const rng = createSeededRng(12);
    const base = unoEngine.createInitialState(PLAYERS_2, unoEngine.defaultSettings, rng).state;
    const state: UnoState = {
      ...base,
      activeColor: 'amber',
      drawPile: [{ id: 'last-draw', color: 'cyan', value: '1' }],
      discardPile: [
        { id: 'old-1', color: 'red', value: '2' },
        { id: 'old-2', color: 'emerald', value: '3' },
        { id: 'old-3', color: 'amber', value: '4' },
        { id: 'top-card', color: 'amber', value: '9' }
      ],
      hands: {
        p1: [{ id: 'p1-x', color: 'red', value: '5' }, { id: 'p1-y', color: 'cyan', value: '6' }],
        p2: [{ id: 'p2-x', color: 'emerald', value: '7' }]
      }
    };

    // Force p1 to draw 3 cards via drawUntilPlayable or wild4 from p2; test drawFromPiles via DRAW_CARD + drawUntilPlayable
    const stateDrawUntil: UnoState = {
      ...state,
      settings: { stackDrawCards: true, drawUntilPlayable: true }
    };

    const res = unoEngine.reduce(
      stateDrawUntil,
      { playerId: 'p1', payload: { type: 'DRAW_CARD' } },
      PLAYERS_2,
      rng
    );
    // Should have drawn last-draw (cyan 1, not playable), reshuffled old-1/2/3, and stopped on old-3 (amber 4)
    expect(res.state.hasDrawnThisTurn).toBe(true);
    expect(res.state.drawnCardId).toBe('old-3');
    expect(res.state.discardPile).toHaveLength(1);
    expect(res.state.discardPile[0].id).toBe('top-card');
  });

  it('supports CALL_UNO protection and CATCH_UNO +2 penalty', () => {
    const rng = createSeededRng(55);
    const base = unoEngine.createInitialState(PLAYERS_2, unoEngine.defaultSettings, rng).state;
    const state: UnoState = {
      ...base,
      activeColor: 'red',
      discardPile: [{ id: 'top-r', color: 'red', value: '6' }],
      hands: {
        p1: [
          { id: 'p1-play', color: 'red', value: '7' },
          { id: 'p1-last', color: 'cyan', value: '2' }
        ],
        p2: [
          { id: 'p2-a', color: 'cyan', value: '4' },
          { id: 'p2-b', color: 'amber', value: '8' }
        ]
      }
    };

    // p1 plays down to 1 card WITHOUT calling UNO
    const afterPlay = unoEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'PLAY_CARD', cardId: 'p1-play' } },
      PLAYERS_2,
      rng
    );
    expect(afterPlay.state.unoVulnerableId).toBe('p1');
    const priv2 = unoEngine.getPrivateView(afterPlay.state, 'p2', PLAYERS_2);
    expect(priv2.catchablePlayerIds).toEqual(['p1']);

    // p2 catches p1 -> +2 penalty cards!
    const caught = unoEngine.reduce(
      afterPlay.state,
      { playerId: 'p2', payload: { type: 'CATCH_UNO', targetPlayerId: 'p1' } },
      PLAYERS_2,
      rng
    );
    expect(caught.state.hands.p1).toHaveLength(3);
    expect(caught.state.unoVulnerableId).toBeNull();
    expect(caught.state.turnIndex).toBe(1); // still p2's turn

    // Now test pre-calling UNO before playing down to 1 card
    const preCalled = unoEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'CALL_UNO' } },
      PLAYERS_2,
      rng
    );
    const safePlay = unoEngine.reduce(
      preCalled.state,
      { playerId: 'p1', payload: { type: 'PLAY_CARD', cardId: 'p1-play' } },
      PLAYERS_2,
      rng
    );
    expect(safePlay.state.unoVulnerableId).toBeNull();
    expect(safePlay.state.unoCalledIds).toContain('p1');
  });

  it('handles Wild +4 color selection, skip, win condition, and player removal cleanly', () => {
    const rng = createSeededRng(77);
    const base = unoEngine.createInitialState(PLAYERS_3, unoEngine.defaultSettings, rng).state;
    const state: UnoState = {
      ...base,
      activeColor: 'red',
      discardPile: [{ id: 'top-r', color: 'red', value: '1' }],
      hands: {
        p1: [
          { id: 'w4', color: 'wild', value: 'wild4' },
          { id: 'p1-win', color: 'emerald', value: '9' }
        ],
        p2: [{ id: 'p2-a', color: 'cyan', value: '3' }],
        p3: [{ id: 'p3-a', color: 'emerald', value: '5' }]
      }
    };

    // Missing chosenColor throws
    expect(() =>
      unoEngine.reduce(
        state,
        { playerId: 'p1', payload: { type: 'PLAY_CARD', cardId: 'w4' } },
        PLAYERS_3,
        rng
      )
    ).toThrow();

    // Playing Wild +4 -> emerald deals 4 to p2 and skips to p3
    const afterW4 = unoEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'PLAY_CARD', cardId: 'w4', chosenColor: 'emerald' } },
      PLAYERS_3,
      rng
    );
    expect(afterW4.state.activeColor).toBe('emerald');
    expect(afterW4.state.hands.p2).toHaveLength(5);
    expect(afterW4.state.turnIndex).toBe(2); // p3's turn

    // Remove p3 (current turn) -> advances cleanly to p1
    const afterRemove = unoEngine.onPlayerRemoved!(afterW4.state, 'p3', PLAYERS_2, rng);
    expect(afterRemove.state.playerOrder).toEqual(['p1', 'p2']);
    expect(afterRemove.state.turnIndex).toBe(0);

    // p1 plays last card (emerald 9) -> wins!
    const winOut = unoEngine.reduce(
      afterRemove.state,
      { playerId: 'p1', payload: { type: 'PLAY_CARD', cardId: 'p1-win' } },
      PLAYERS_2,
      rng
    );
    expect(winOut.state.phase).toBe('FINISHED');
    expect(unoEngine.getWinners!(winOut.state)).toEqual(['p1']);
  });
});
