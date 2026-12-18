import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { explodingBabesEngine } from './engine.ts';
import { CARD_METADATA, getCardDisplay, type CardInstance, type CardType, type ExplodingBabesTheme } from './types.ts';

const PLAYERS: Player[] = [
  { id: 'p1', name: 'Radi', avatar: '🦊', color: '#22d3ee', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'p2', name: 'Kei', avatar: '🐉', color: '#fb7185', connected: true, seatIndex: 1, joinedAt: 2 },
  { id: 'p3', name: 'Sam', avatar: '👾', color: '#fbbf24', connected: true, seatIndex: 2, joinedAt: 3 }
];

function card(id: string, type: CardInstance['type']): CardInstance {
  return { id, type };
}

describe('explodingBabesEngine', () => {
  it('deals 5 starting cards with 1 defuse each and hides N-1 bombs in the draw pile', () => {
    const rng = createSeededRng(42);
    const { state } = explodingBabesEngine.createInitialState(
      PLAYERS,
      explodingBabesEngine.defaultSettings,
      rng
    );

    expect(state.phase).toBe('TURN');
    expect(state.turnOrder).toEqual(['p1', 'p2', 'p3']);

    for (const p of PLAYERS) {
      const hand = state.hands[p.id];
      expect(hand).toHaveLength(5);
      expect(hand.filter((c) => c.type === 'defuse').length).toBe(1);
      expect(hand.some((c) => c.type === 'bomb')).toBe(false);
    }

    const bombsInDeck = state.drawPile.filter((c) => c.type === 'bomb').length;
    expect(bombsInDeck).toBe(PLAYERS.length - 1);
  });

  it('never leaks deck order, bomb positions, hands, or peekTopThree in getPublicView', () => {
    const rng = createSeededRng(99);
    let { state } = explodingBabesEngine.createInitialState(
      PLAYERS,
      { edition: 'spicy18', artTheme: 'fantasy', chaosPack: true, tvSafeCensor: true },
      rng
    );

    // Give p1 a peek card and play it
    state = {
      ...state,
      hands: {
        ...state.hands,
        p1: [card('test_peek', 'peek'), ...state.hands.p1]
      }
    };

    const playOut = explodingBabesEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'PLAY_CARD', cardId: 'test_peek' } },
      PLAYERS,
      rng
    );
    expect(playOut.state.phase).toBe('NOPE_WINDOW');
    expect(playOut.scheduleAlarmMs).toBe(4000);

    const resolved = explodingBabesEngine.onTimer!(playOut.state, PLAYERS, rng);
    state = resolved.state;
    expect(state.phase).toBe('TURN');

    const pub = explodingBabesEngine.getPublicView(state, PLAYERS);
    const pubJson = JSON.stringify(pub);
    expect(pub).not.toHaveProperty('drawPile');
    expect(pub).not.toHaveProperty('hands');
    expect(pub).not.toHaveProperty('peekState');
    expect(pub).not.toHaveProperty('peekTopThree');
    // Ensure individual hand card IDs are never in public view
    expect(pubJson).not.toContain(state.hands.p2[0].id);
    expect(pubJson).not.toContain(state.drawPile[0].id);

    // Private isolation for peekTopThree and hands
    const p1Priv = explodingBabesEngine.getPrivateView(state, 'p1', PLAYERS);
    const p2Priv = explodingBabesEngine.getPrivateView(state, 'p2', PLAYERS);
    expect(p1Priv.peekTopThree).toHaveLength(3);
    expect(p1Priv.peekTopThree).toEqual(state.drawPile.slice(0, 3));
    expect(p2Priv.peekTopThree).toBeNull();
    expect(p2Priv.myHand).toEqual(state.hands.p2);
    expect(p1Priv.myHand).toEqual(state.hands.p1);
  });

  it('supports NOPE cancellation and double-NOPE override within 4s NOPE_WINDOW', () => {
    const rng = createSeededRng(7);
    let { state } = explodingBabesEngine.createInitialState(
      PLAYERS,
      explodingBabesEngine.defaultSettings,
      rng
    );

    state = {
      ...state,
      hands: {
        p1: [card('p1_skip', 'skip'), card('p1_nope', 'nope')],
        p2: [card('p2_nope', 'nope')],
        p3: []
      }
    };

    // p1 plays skip -> NOPE_WINDOW
    let out = explodingBabesEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'PLAY_CARD', cardId: 'p1_skip' } },
      PLAYERS,
      rng
    );
    expect(out.state.phase).toBe('NOPE_WINDOW');
    expect(out.scheduleAlarmMs).toBe(4000);

    // p2 slams NOPE -> action is noped, timer resets to 4000ms
    out = explodingBabesEngine.reduce(
      out.state,
      { playerId: 'p2', payload: { type: 'PLAY_NOPE', cardId: 'p2_nope' } },
      PLAYERS,
      rng
    );
    expect(out.state.pendingAction?.noped).toBe(true);
    expect(out.scheduleAlarmMs).toBe(4000);

    // If timer expired now, skip would be cancelled (still p1's turn)
    const cancelledOut = explodingBabesEngine.onTimer!(out.state, PLAYERS, rng);
    expect(cancelledOut.state.phase).toBe('TURN');
    expect(cancelledOut.state.turnOrder[cancelledOut.state.currentPlayerIndex]).toBe('p1');

    // Now test double-NOPE: p1 NOPEs p2's NOPE!
    out = explodingBabesEngine.reduce(
      out.state,
      { playerId: 'p1', payload: { type: 'PLAY_NOPE', cardId: 'p1_nope' } },
      PLAYERS,
      rng
    );
    expect(out.state.pendingAction?.noped).toBe(false);
    expect(out.state.pendingAction?.nopeCount).toBe(2);

    const executedOut = explodingBabesEngine.onTimer!(out.state, PLAYERS, rng);
    expect(executedOut.state.phase).toBe('TURN');
    expect(
      executedOut.state.turnOrder[executedOut.state.currentPlayerIndex]
    ).toBe('p2');
  });

  it('stacks Attack turns (2 -> 4) and executes Babe Pair steal + Favor pick', () => {
    const rng = createSeededRng(12);
    let { state } = explodingBabesEngine.createInitialState(
      PLAYERS,
      explodingBabesEngine.defaultSettings,
      rng
    );

    state = {
      ...state,
      hands: {
        p1: [
          card('atk1', 'attack'),
          card('b1', 'babe_cyber'),
          card('b2', 'babe_cyber')
        ],
        p2: [card('atk2', 'attack'), card('p2_c1', 'shuffle')],
        p3: [card('p3_fav', 'favor'), card('p3_s', 'skip')]
      }
    };

    // p1 plays Attack -> p2 gets 2 turns
    let out = explodingBabesEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'PLAY_CARD', cardId: 'atk1' } },
      PLAYERS,
      rng
    );
    state = explodingBabesEngine.onTimer!(out.state, PLAYERS, rng).state;
    expect(state.turnOrder[state.currentPlayerIndex]).toBe('p2');
    expect(state.turnsRemaining).toBe(2);

    // p2 chains Attack -> p3 gets 4 turns!
    out = explodingBabesEngine.reduce(
      state,
      { playerId: 'p2', payload: { type: 'PLAY_CARD', cardId: 'atk2' } },
      PLAYERS,
      rng
    );
    state = explodingBabesEngine.onTimer!(out.state, PLAYERS, rng).state;
    expect(state.turnOrder[state.currentPlayerIndex]).toBe('p3');
    expect(state.turnsRemaining).toBe(4);

    // p3 plays Favor on p2
    out = explodingBabesEngine.reduce(
      state,
      {
        playerId: 'p3',
        payload: { type: 'PLAY_CARD', cardId: 'p3_fav', targetPlayerId: 'p2' }
      },
      PLAYERS,
      rng
    );
    state = explodingBabesEngine.onTimer!(out.state, PLAYERS, rng).state;
    expect(state.phase).toBe('FAVOR_PICK');

    out = explodingBabesEngine.reduce(
      state,
      { playerId: 'p2', payload: { type: 'GIVE_FAVOR_CARD', cardId: 'p2_c1' } },
      PLAYERS,
      rng
    );
    state = out.state;
    expect(state.phase).toBe('TURN');
    expect(state.hands.p3.some((c) => c.id === 'p2_c1')).toBe(true);
    expect(state.hands.p2).toHaveLength(0);

    // Force turn back to p1 to test PLAY_PAIR steal from p3
    state = { ...state, currentPlayerIndex: 0, turnsRemaining: 1 };
    out = explodingBabesEngine.reduce(
      state,
      {
        playerId: 'p1',
        payload: { type: 'PLAY_PAIR', cardIds: ['b1', 'b2'], targetPlayerId: 'p3' }
      },
      PLAYERS,
      rng
    );
    const prevP3Count = state.hands.p3.length;
    state = explodingBabesEngine.onTimer!(out.state, PLAYERS, rng).state;
    expect(state.hands.p1).toHaveLength(1);
    expect(state.hands.p3).toHaveLength(prevP3Count - 1);
  });

  it('defuses a drawn bomb with secret re-insert depth and eliminates players without defuse to crown winner', () => {
    const rng = createSeededRng(21);
    let { state } = explodingBabesEngine.createInitialState(
      PLAYERS,
      explodingBabesEngine.defaultSettings,
      rng
    );

    const bomb1 = card('bomb_1', 'bomb');
    const bomb2 = card('bomb_2', 'bomb');
    const safeCard = card('safe_1', 'skip');

    state = {
      ...state,
      hands: {
        p1: [card('p1_def', 'defuse')],
        p2: [card('p2_s', 'skip')],
        p3: []
      },
      drawPile: [bomb1, safeCard, bomb2]
    };

    // p1 draws bomb_1 -> DEFUSE_PENDING
    let out = explodingBabesEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'DRAW_CARD' } },
      PLAYERS,
      rng
    );
    expect(out.state.phase).toBe('DEFUSE_PENDING');
    expect(out.state.defusePlayerId).toBe('p1');

    // p1 defuses and puts bomb_1 at depth 0 (Top of deck -> p2 will draw it!)
    out = explodingBabesEngine.reduce(
      out.state,
      {
        playerId: 'p1',
        payload: { type: 'DEFUSE_BOMB', cardId: 'p1_def', depth: 0 }
      },
      PLAYERS,
      rng
    );
    state = out.state;
    expect(state.phase).toBe('TURN');
    expect(state.drawPile[0].id).toBe('bomb_1');
    expect(state.turnOrder[state.currentPlayerIndex]).toBe('p2');

    // p2 has no defuse and draws bomb_1 -> eliminated!
    out = explodingBabesEngine.reduce(
      state,
      { playerId: 'p2', payload: { type: 'DRAW_CARD' } },
      PLAYERS,
      rng
    );
    state = out.state;
    expect(state.eliminatedIds).toContain('p2');
    expect(state.phase).toBe('TURN');
    expect(state.turnOrder[state.currentPlayerIndex]).toBe('p3');

    // p3 draws safe_1 -> p1 turn
    out = explodingBabesEngine.reduce(
      state,
      { playerId: 'p3', payload: { type: 'DRAW_CARD' } },
      PLAYERS,
      rng
    );
    state = out.state;
    expect(state.turnOrder[state.currentPlayerIndex]).toBe('p1');

    // Force-skip p1 -> p3 draws bomb_2 with no defuse -> p1 wins!
    state = explodingBabesEngine.onForceSkip!(state, PLAYERS, rng).state;
    expect(state.turnOrder[state.currentPlayerIndex]).toBe('p3');

    out = explodingBabesEngine.reduce(
      state,
      { playerId: 'p3', payload: { type: 'DRAW_CARD' } },
      PLAYERS,
      rng
    );
    expect(out.state.phase).toBe('FINISHED');
    expect(out.state.winners).toEqual(['p1']);
    expect(explodingBabesEngine.getWinners!(out.state)).toEqual(['p1']);
  });

  it('recovers cleanly via onPlayerRemoved without soft-locking', () => {
    const rng = createSeededRng(55);
    let { state } = explodingBabesEngine.createInitialState(
      PLAYERS,
      explodingBabesEngine.defaultSettings,
      rng
    );

    // Remove p1 mid-turn -> p2 becomes current player
    let out = explodingBabesEngine.onPlayerRemoved!(state, 'p1', PLAYERS, rng);
    expect(out.state.eliminatedIds).toContain('p1');
    expect(out.state.turnOrder[out.state.currentPlayerIndex]).toBe('p2');
    expect(out.state.phase).toBe('TURN');

    // Remove p2 -> only p3 left -> p3 wins!
    out = explodingBabesEngine.onPlayerRemoved!(out.state, 'p2', PLAYERS, rng);
    expect(out.state.phase).toBe('FINISHED');
    expect(out.state.winners).toEqual(['p3']);
  });

  it('supports themed card art paths, Imploding Babe 2-draw rule, and Streaking Babe passive bomb hold', () => {
    expect(getCardDisplay('attack', 'pg13', false, 'futuristic').imageUrl).toBe(
      '/cards/exploding-babes/futuristic/attack.webp'
    );
    expect(getCardDisplay('bomb', 'pg13', false, 'fantasy').imageUrl).toBe(
      '/cards/exploding-babes/fantasy/bomb.webp'
    );
    expect(getCardDisplay('defuse', 'pg13', false, 'medieval').imageUrl).toBe(
      '/cards/exploding-babes/medieval/defuse.webp'
    );
    expect(getCardDisplay('babe_katana', 'spicy18', false, 'medieval', 'unclad').imageUrl).toBe(
      '/cards/exploding-babes/medieval/unclad/babe_katana.webp'
    );
    expect(getCardDisplay('babe_katana', 'spicy18', false, 'medieval', 'unclad').fallbackImageUrl).toBe(
      '/cards/exploding-babes/medieval/babe_katana.webp'
    );

    const rng = createSeededRng(77);
    let { state } = explodingBabesEngine.createInitialState(
      PLAYERS,
      { edition: 'pg13', artTheme: 'medieval', chaosPack: true, tvSafeCensor: true },
      rng
    );

    // Put streaking_babe in p1's hand, bomb then imploding_babe on top of deck
    state = {
      ...state,
      hands: {
        p1: [card('sb1', 'streaking_babe')],
        p2: [card('p2_def', 'defuse')],
        p3: []
      },
      drawPile: [card('b_top', 'bomb'), card('imp_1', 'imploding_babe')]
    };

    // p1 draws bomb safely thanks to Streaking Babe!
    let out = explodingBabesEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'DRAW_CARD' } },
      PLAYERS,
      rng
    );
    expect(out.state.phase).toBe('TURN');
    expect(out.state.hands.p1.some((c) => c.type === 'bomb')).toBe(true);
    expect(out.state.turnOrder[out.state.currentPlayerIndex]).toBe('p2');

    // p2 draws imploding_babe face-down -> IMPLODING_PENDING -> puts it back face-up on top
    out = explodingBabesEngine.reduce(
      out.state,
      { playerId: 'p2', payload: { type: 'DRAW_CARD' } },
      PLAYERS,
      rng
    );
    expect(out.state.phase).toBe('IMPLODING_PENDING');
    out = explodingBabesEngine.reduce(
      out.state,
      { playerId: 'p2', payload: { type: 'IMPLODING_INSERT', depth: 0 } },
      PLAYERS,
      rng
    );
    expect(out.state.drawPile[0].faceUp).toBe(true);
    expect(out.state.turnOrder[out.state.currentPlayerIndex]).toBe('p3');

    // p3 draws face-up imploding_babe -> instant explosion even if they had defuse!
    out = explodingBabesEngine.reduce(
      out.state,
      { playerId: 'p3', payload: { type: 'DRAW_CARD' } },
      PLAYERS,
      rng
    );
    expect(out.state.eliminatedIds).toContain('p3');
  });

  it('assigns unique themed webp art to every CardType across all 3 themes', () => {
    const themes: ExplodingBabesTheme[] = ['futuristic', 'fantasy', 'medieval'];
    for (const theme of themes) {
      const seen = new Set<string>();
      for (const cardType of Object.keys(CARD_METADATA) as CardType[]) {
        const display = getCardDisplay(cardType, 'spicy18', false, theme, 'standard');
        expect(display.imageUrl).toBe(`/cards/exploding-babes/${theme}/${cardType}.webp`);
        seen.add(display.imageUrl!);
      }
      expect(seen.size).toBe(Object.keys(CARD_METADATA).length);
    }
  });
});
