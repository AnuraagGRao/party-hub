import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { monopolyDealEngine } from './engine.ts';
import type { Card } from './types.ts';

const PLAYERS: Player[] = [
  { id: 'p1', name: 'Radi', avatar: '🦊', color: '#22d3ee', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'p2', name: 'Kei', avatar: '🐉', color: '#fb7185', connected: true, seatIndex: 1, joinedAt: 2 },
  { id: 'p3', name: 'Sam', avatar: '👾', color: '#fbbf24', connected: true, seatIndex: 2, joinedAt: 3 }
];

function makeMoney(id: string, value: number): Card {
  return {
    id,
    kind: 'money',
    name: `$${value}M`,
    value,
    description: `Bank cash worth $${value}M`
  };
}

function makeProp(
  id: string,
  color: 'brown' | 'lightBlue' | 'pink' | 'orange' | 'red' | 'darkBlue',
  name: string,
  value: number,
  isWild = false
): Card {
  return {
    id,
    kind: 'property',
    name,
    value,
    color,
    isWild,
    description: 'Test deed'
  };
}

function makeAction(
  id: string,
  action:
    | 'pass_go'
    | 'birthday'
    | 'debt_collector'
    | 'sly_deal'
    | 'deal_breaker'
    | 'rent'
    | 'just_say_no',
  name: string,
  value: number
): Card {
  return {
    id,
    kind: 'action',
    action,
    name,
    value,
    description: 'Test action'
  };
}

describe('monopolyDealEngine', () => {
  it('deals 5 cards per player plus 2 turn-start cards for player 1 and isolates hands', () => {
    const out = monopolyDealEngine.createInitialState(
      PLAYERS,
      { setsToWin: 2 },
      createSeededRng(101)
    );
    const state = out.state;
    expect(state.phase).toBe('PLAY');
    expect(state.settings.setsToWin).toBe(2);
    expect(state.players[0].hand).toHaveLength(7);
    expect(state.players[1].hand).toHaveLength(5);
    expect(state.players[2].hand).toHaveLength(5);

    const pub = monopolyDealEngine.getPublicView(state, PLAYERS);
    expect(pub.players[0].handCount).toBe(7);
    expect((pub.players[0] as any).hand).toBeUndefined();
    expect(JSON.stringify(pub)).not.toContain(state.players[0].hand[0].id);

    const priv1 = monopolyDealEngine.getPrivateView(state, 'p1', PLAYERS);
    const priv2 = monopolyDealEngine.getPrivateView(state, 'p2', PLAYERS);
    expect(priv1.isMyTurn).toBe(true);
    expect(priv2.isMyTurn).toBe(false);
    expect(priv1.myHand).toHaveLength(7);
    expect(priv2.myHand).toHaveLength(5);
  });

  it('supports banking, playing properties, Pass Go, discard down to 7, and 5-card empty-hand draw', () => {
    const rng = createSeededRng(42);
    const init = monopolyDealEngine.createInitialState(PLAYERS, { setsToWin: 3 }, rng);
    const state = init.state;

    // Inject deterministic hand for p1 (8 cards so END_TURN triggers DISCARD)
    state.players[0].hand = [
      makeMoney('m_5', 5),
      makeProp('p_br1', 'brown', 'Mediterranean Ave', 1),
      makeAction('a_pg', 'pass_go', 'Pass Go', 1),
      makeMoney('m_1a', 1),
      makeMoney('m_1b', 1),
      makeMoney('m_1c', 1),
      makeMoney('m_1d', 1),
      makeMoney('m_1e', 1),
      makeMoney('m_1f', 1)
    ];
    state.players[1].hand = []; // empty hand so p2 draws 5 on turn start

    // Play 1: bank $5M
    let res = monopolyDealEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'PLAY_TO_BANK', cardId: 'm_5' } },
      PLAYERS,
      rng
    );
    expect(res.state.playsRemaining).toBe(2);
    expect(res.state.players[0].bank).toHaveLength(1);

    // Play 2: play property
    res = monopolyDealEngine.reduce(
      res.state,
      { playerId: 'p1', payload: { type: 'PLAY_PROPERTY', cardId: 'p_br1' } },
      PLAYERS,
      rng
    );
    expect(res.state.playsRemaining).toBe(1);
    expect(res.state.players[0].properties.brown).toHaveLength(1);

    // Play 3: Pass Go -> draws 2 cards (6 left + 2 = 8 cards)
    res = monopolyDealEngine.reduce(
      res.state,
      { playerId: 'p1', payload: { type: 'PLAY_ACTION', cardId: 'a_pg' } },
      PLAYERS,
      rng
    );
    expect(res.state.playsRemaining).toBe(0);
    expect(res.state.players[0].hand).toHaveLength(8);

    // END_TURN without discardIds enters DISCARD
    res = monopolyDealEngine.reduce(
      res.state,
      { playerId: 'p1', payload: { type: 'END_TURN' } },
      PLAYERS,
      rng
    );
    expect(res.state.phase).toBe('DISCARD');

    // Discard 1 card -> advances to p2 who draws 5 cards since hand was empty
    res = monopolyDealEngine.reduce(
      res.state,
      { playerId: 'p1', payload: { type: 'DISCARD_CARDS', cardIds: ['m_1f'] } },
      PLAYERS,
      rng
    );
    expect(res.state.phase).toBe('PLAY');
    expect(res.state.turnIndex).toBe(1);
    expect(res.state.players[0].hand).toHaveLength(7);
    expect(res.state.players[1].hand).toHaveLength(5);
  });

  it('handles Rent and Debt Collector with auto-forfeit, payment, and Just Say No', () => {
    const rng = createSeededRng(7);
    const state = monopolyDealEngine.createInitialState(PLAYERS, { setsToWin: 3 }, rng).state;

    state.players[0].properties.darkBlue = [makeProp('db1', 'darkBlue', 'Park Place', 4)];
    state.players[0].hand = [
      makeAction('a_rent', 'rent', 'Rent', 2),
      makeAction('a_dc', 'debt_collector', 'Debt Collector', 3)
    ];

    // p2 has $4M + $2M in bank, p3 has nothing (auto-forfeits)
    state.players[1].bank = [makeMoney('p2_m4', 4), makeMoney('p2_m2', 2)];
    state.players[1].hand = [makeAction('p2_jsn', 'just_say_no', 'Just Say No', 4)];
    state.players[2].bank = [];

    // p1 charges Dark Blue rent ($3M) to all opponents -> p2 enters DEBT_DUE, p3 auto-forfeits
    let res = monopolyDealEngine.reduce(
      state,
      {
        playerId: 'p1',
        payload: { type: 'PLAY_ACTION', cardId: 'a_rent', targetSetColor: 'darkBlue' }
      },
      PLAYERS,
      rng
    );
    expect(res.state.phase).toBe('DEBT_DUE');
    expect(res.state.debtQueue).toHaveLength(1);
    expect(res.state.debtQueue[0].debtorId).toBe('p2');
    expect(res.state.debtQueue[0].amount).toBe(3);

    // p2 pays with $4M bank card
    res = monopolyDealEngine.reduce(
      res.state,
      { playerId: 'p2', payload: { type: 'PAY_DEBT', cardIds: ['p2_m4'] } },
      PLAYERS,
      rng
    );
    expect(res.state.phase).toBe('PLAY');
    expect(res.state.players[0].bank.map((c) => c.id)).toContain('p2_m4');

    // Now p1 plays Debt Collector ($5M) against p2, who still has Just Say No!
    res = monopolyDealEngine.reduce(
      res.state,
      {
        playerId: 'p1',
        payload: { type: 'PLAY_ACTION', cardId: 'a_dc', targetPlayerId: 'p2' }
      },
      PLAYERS,
      rng
    );
    expect(res.state.phase).toBe('DEBT_DUE');

    res = monopolyDealEngine.reduce(
      res.state,
      { playerId: 'p2', payload: { type: 'PLAY_JUST_SAY_NO' } },
      PLAYERS,
      rng
    );
    expect(res.state.phase).toBe('PLAY');
    expect(res.state.players[1].hand).toHaveLength(0);
    expect(res.sfx).toContain('nope');
  });

  it('handles Sly Deal and Deal Breaker with PENDING_ACTION counter window and win condition', () => {
    const rng = createSeededRng(9);
    const state = monopolyDealEngine.createInitialState(PLAYERS, { setsToWin: 2 }, rng).state;

    // p1 already has 1 complete Brown set
    state.players[0].properties.brown = [
      makeProp('b1', 'brown', 'Mediterranean Ave', 1),
      makeProp('b2', 'brown', 'Baltic Ave', 1)
    ];
    state.players[0].hand = [
      makeAction('a_sly', 'sly_deal', 'Sly Deal', 3),
      makeAction('a_db', 'deal_breaker', 'Deal Breaker', 5)
    ];

    // p2 has incomplete LightBlue (1/2) AND complete DarkBlue (2/2), plus Just Say No
    state.players[1].properties.lightBlue = [makeProp('lb1', 'lightBlue', 'Oriental Ave', 1)];
    state.players[1].properties.darkBlue = [
      makeProp('db1', 'darkBlue', 'Park Place', 4),
      makeProp('db2', 'darkBlue', 'Boardwalk', 4)
    ];
    state.players[1].hand = [makeAction('p2_jsn', 'just_say_no', 'Just Say No', 4)];

    // Cannot Sly Deal a card inside complete DarkBlue set
    expect(() =>
      monopolyDealEngine.reduce(
        state,
        {
          playerId: 'p1',
          payload: {
            type: 'PLAY_ACTION',
            cardId: 'a_sly',
            targetPlayerId: 'p2',
            targetPropId: 'db1'
          }
        },
        PLAYERS,
        rng
      )
    ).toThrow();

    // Sly Deal on incomplete LightBlue triggers PENDING_ACTION because p2 has JSN
    let res = monopolyDealEngine.reduce(
      state,
      {
        playerId: 'p1',
        payload: {
          type: 'PLAY_ACTION',
          cardId: 'a_sly',
          targetPlayerId: 'p2',
          targetPropId: 'lb1'
        }
      },
      PLAYERS,
      rng
    );
    expect(res.state.phase).toBe('PENDING_ACTION');

    // p2 blocks Sly Deal with Just Say No
    res = monopolyDealEngine.reduce(
      res.state,
      { playerId: 'p2', payload: { type: 'PLAY_JUST_SAY_NO' } },
      PLAYERS,
      rng
    );
    expect(res.state.phase).toBe('PLAY');
    expect(res.state.players[1].properties.lightBlue).toHaveLength(1);

    // Now p1 plays Deal Breaker on p2's complete DarkBlue set (p2 no longer has JSN -> instant steal + win!)
    res = monopolyDealEngine.reduce(
      res.state,
      {
        playerId: 'p1',
        payload: {
          type: 'PLAY_ACTION',
          cardId: 'a_db',
          targetPlayerId: 'p2',
          targetSetColor: 'darkBlue'
        }
      },
      PLAYERS,
      rng
    );
    expect(res.state.phase).toBe('FINISHED');
    expect(monopolyDealEngine.getWinners!(res.state)).toEqual(['p1']);
  });

  it('never soft-locks on onForceSkip or onPlayerRemoved', () => {
    const rng = createSeededRng(15);
    const state = monopolyDealEngine.createInitialState(PLAYERS, { setsToWin: 3 }, rng).state;

    state.players[0].hand = [makeAction('a_dc', 'debt_collector', 'Debt Collector', 3)];
    state.players[1].bank = [makeMoney('p2_m5', 5)];

    // Enter DEBT_DUE against p2
    const debtRes = monopolyDealEngine.reduce(
      state,
      {
        playerId: 'p1',
        payload: { type: 'PLAY_ACTION', cardId: 'a_dc', targetPlayerId: 'p2' }
      },
      PLAYERS,
      rng
    );
    expect(debtRes.state.phase).toBe('DEBT_DUE');

    // ForceSkip auto-settles debt back to PLAY
    const skipped = monopolyDealEngine.onForceSkip!(debtRes.state, PLAYERS, rng);
    expect(skipped.state.phase).toBe('PLAY');
    expect(skipped.state.players[0].bank.map((c) => c.id)).toContain('p2_m5');

    // Removing p2 leaves 2 players; removing p3 declares p1 winner
    const rem1 = monopolyDealEngine.onPlayerRemoved!(skipped.state, 'p2', PLAYERS, rng);
    expect(rem1.state.phase).toBe('PLAY');
    expect(rem1.state.players).toHaveLength(2);

    const rem2 = monopolyDealEngine.onPlayerRemoved!(rem1.state, 'p3', PLAYERS, rng);
    expect(rem2.state.phase).toBe('FINISHED');
    expect(monopolyDealEngine.getWinners!(rem2.state)).toEqual(['p1']);
  });
});
