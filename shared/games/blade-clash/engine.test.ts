import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { bladeClashEngine } from './engine.ts';
import {
  CLASH_TIMER_MS,
  STANCE_INFO,
  type BladeStance,
  type BladeState
} from './types.ts';

const ALL_PLAYERS: Player[] = [
  { id: 'p1', name: 'A', avatar: '🦊', color: '#22d3ee', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'p2', name: 'B', avatar: '🐉', color: '#fb7185', connected: true, seatIndex: 1, joinedAt: 2 },
  { id: 'p3', name: 'C', avatar: '👾', color: '#fbbf24', connected: true, seatIndex: 2, joinedAt: 3 },
  { id: 'p4', name: 'D', avatar: '⚡', color: '#34d399', connected: true, seatIndex: 3, joinedAt: 4 },
  { id: 'p5', name: 'E', avatar: '🎭', color: '#fb923c', connected: true, seatIndex: 4, joinedAt: 5 },
  { id: 'p6', name: 'F', avatar: '🦈', color: '#a3e635', connected: true, seatIndex: 5, joinedAt: 6 }
];

const DUO = ALL_PLAYERS.slice(0, 2);

function start(
  players: Player[] = DUO,
  settings: typeof bladeClashEngine.defaultSettings = bladeClashEngine.defaultSettings
): BladeState {
  return bladeClashEngine.createInitialState(players, settings, createSeededRng(7)).state;
}

function lock(state: BladeState, playerId: string, stance: BladeStance, players: Player[] = DUO) {
  return bladeClashEngine.reduce(
    state,
    { playerId, payload: { type: 'LOCK_STANCE', stance } },
    players,
    createSeededRng(11)
  );
}

function clash(
  state: BladeState,
  aStance: BladeStance,
  bStance: BladeStance,
  players: Player[] = DUO
) {
  const [aId, bId] = state.activeIds!;
  const first = lock(state, aId, aStance, players);
  expect(first.state.phase).toBe('DUEL');
  expect(first.state.lastClash?.clashId ?? 0).toBe(state.clashNumber);
  return lock(first.state, bId, bStance, players);
}

function withFighter(
  state: BladeState,
  id: string,
  patch: Partial<BladeState['fighters'][string]>
): BladeState {
  return {
    ...state,
    fighters: {
      ...state.fighters,
      [id]: { ...state.fighters[id], ...patch }
    }
  };
}

describe('bladeClashEngine', () => {
  it('starts a 2P duel with full vitals, settings, and an 8s clash alarm', () => {
    const out = bladeClashEngine.createInitialState(
      DUO,
      { startHp: 120 },
      createSeededRng(3)
    );
    expect(bladeClashEngine.id).toBe('blade-clash');
    expect(bladeClashEngine.minPlayers).toBe(2);
    expect(bladeClashEngine.maxPlayers).toBe(6);
    expect(bladeClashEngine.defaultSettings).toEqual({ startHp: 100 });
    expect(out.state.phase).toBe('DUEL');
    expect(out.state.activeIds).toEqual(['p1', 'p2']);
    expect(out.state.queue).toEqual([]);
    expect(out.state.fighters.p1.hp).toBe(120);
    expect(out.state.fighters.p2.hp).toBe(120);
    expect(out.state.fighters.p1.stamina).toBe(100);
    expect(out.state.kosToWin).toBe(3);
    expect(out.scheduleAlarmMs).toBe(CLASH_TIMER_MS);
    expect(out.sfx).toContain('start');

    // 3-6P: first two are active, rest wait on deck in order.
    const trio = bladeClashEngine.createInitialState(
      ALL_PLAYERS.slice(0, 4),
      bladeClashEngine.defaultSettings,
      createSeededRng(4)
    );
    expect(trio.state.activeIds).toEqual(['p1', 'p2']);
    expect(trio.state.queue).toEqual(['p3', 'p4']);
    expect(trio.state.fighters.p3.hp).toBe(100);
  });

  it('resolves the full triangle LIGHT > HEAVY > PARRY > LIGHT', () => {
    // LIGHT interrupts HEAVY for 18.
    const r1 = clash(start(), 'light', 'heavy');
    const s1 = r1.state;
    expect(s1.lastClash?.outcome).toBe('interrupt');
    expect(s1.lastClash?.winnerId).toBe('p1');
    expect(s1.lastClash?.damageToA).toBe(0);
    expect(s1.lastClash?.damageToB).toBe(18);
    expect(s1.fighters.p1.hp).toBe(100);
    expect(s1.fighters.p2.hp).toBe(82);
    expect(s1.fighters.p1.stamina).toBe(85);
    expect(s1.fighters.p2.stamina).toBe(70);
    expect(s1.fighters.p1.combo).toBe(1);
    expect(s1.fighters.p2.combo).toBe(0);
    expect(s1.fighters.p1.stance).toBeNull();
    expect(s1.fighters.p2.stance).toBeNull();
    expect(r1.sfx).toContain('capture');
    expect(r1.scheduleAlarmMs).toBe(CLASH_TIMER_MS);

    // Reversed sides: side B with LIGHT still wins.
    const rev = clash(start(), 'heavy', 'light').state;
    expect(rev.lastClash?.outcome).toBe('interrupt');
    expect(rev.lastClash?.winnerId).toBe('p2');
    expect(rev.fighters.p1.hp).toBe(82);
    expect(rev.fighters.p2.hp).toBe(100);

    // HEAVY guard-breaks PARRY for 34.
    const r2 = clash(start(), 'heavy', 'parry').state;
    expect(r2.lastClash?.outcome).toBe('guard_break');
    expect(r2.fighters.p1.hp).toBe(100);
    expect(r2.fighters.p2.hp).toBe(66);
    expect(r2.fighters.p1.stamina).toBe(70);
    expect(r2.fighters.p2.stamina).toBe(100); // 100 + 10 clamped
    expect(r2.lastClash?.winnerId).toBe('p1');

    // PARRY deflects LIGHT for a 22 counter.
    const r3 = clash(start(), 'parry', 'light').state;
    expect(r3.lastClash?.outcome).toBe('counter');
    expect(r3.fighters.p1.hp).toBe(100);
    expect(r3.fighters.p2.hp).toBe(78);
    expect(r3.fighters.p1.stamina).toBe(100);
    expect(r3.fighters.p2.stamina).toBe(85);
    expect(r3.lastClash?.winnerId).toBe('p1');

    // Reversed PARRY counter.
    const r4 = clash(start(), 'light', 'parry').state;
    expect(r4.lastClash?.outcome).toBe('counter');
    expect(r4.fighters.p1.hp).toBe(78);
    expect(r4.fighters.p2.hp).toBe(100);
    expect(r4.lastClash?.winnerId).toBe('p2');
  });

  it('handles DASH evades, whiff punish, mirror trades, and standoffs', () => {
    // DASH evades LIGHT with no damage and recovers stamina.
    const dodge = clash(start(), 'dash', 'light').state;
    expect(dodge.lastClash?.outcome).toBe('dodge');
    expect(dodge.lastClash?.winnerId).toBeNull();
    expect(dodge.fighters.p1.hp).toBe(100);
    expect(dodge.fighters.p2.hp).toBe(100);
    expect(dodge.fighters.p1.stamina).toBe(100);
    expect(dodge.fighters.p2.stamina).toBe(85);
    expect(dodge.fighters.p1.combo).toBe(0);

    // DASH slips HEAVY and counters for 10.
    const punish = clash(start(), 'dash', 'heavy');
    const p = punish.state;
    expect(p.lastClash?.outcome).toBe('dodge_counter');
    expect(p.lastClash?.winnerId).toBe('p1');
    expect(p.fighters.p1.hp).toBe(100);
    expect(p.fighters.p2.hp).toBe(90);
    expect(p.fighters.p1.stamina).toBe(100);
    expect(p.fighters.p2.stamina).toBe(70);
    expect(punish.sfx).toContain('hop');

    // DASH from a low stamina pool recovers +30, clamped at 100.
    let low = withFighter(start(), 'p1', { stamina: 40 });
    const recovered = clash(low, 'dash', 'parry').state;
    expect(recovered.lastClash?.outcome).toBe('standoff');
    expect(recovered.fighters.p1.stamina).toBe(70);
    expect(recovered.fighters.p2.stamina).toBe(100);
    expect(recovered.fighters.p1.hp).toBe(100);
    expect(recovered.fighters.p2.hp).toBe(100);

    // Mirrors: LIGHT trade 18 each, HEAVY trade 34 each, PARRY standoff.
    const lightTrade = clash(start(), 'light', 'light').state;
    expect(lightTrade.lastClash?.outcome).toBe('trade');
    expect(lightTrade.fighters.p1.hp).toBe(82);
    expect(lightTrade.fighters.p2.hp).toBe(82);
    expect(lightTrade.fighters.p1.combo).toBe(0);
    expect(lightTrade.fighters.p2.combo).toBe(0);

    const heavyTrade = clash(start(), 'heavy', 'heavy').state;
    expect(heavyTrade.lastClash?.outcome).toBe('trade');
    expect(heavyTrade.fighters.p1.hp).toBe(66);
    expect(heavyTrade.fighters.p2.hp).toBe(66);

    const parryOff = clash(start(), 'parry', 'parry').state;
    expect(parryOff.lastClash?.outcome).toBe('standoff');
    expect(parryOff.fighters.p1.hp).toBe(100);
    expect(parryOff.fighters.p2.hp).toBe(100);
  });

  it('falls back to PARRY when stamina is exhausted', () => {
    const tired = withFighter(start(), 'p1', { stamina: 5 });

    // Pending lock: the requested HEAVY becomes a PARRY guard immediately.
    const pending = lock(tired, 'p1', 'heavy');
    expect(pending.state.fighters.p1.stance).toBe('parry');
    expect(pending.state.fighters.p1.requestedStance).toBe('heavy');
    expect(pending.state.fighters.p1.exhausted).toBe(true);
    expect(pending.state.fighters.p1.stamina).toBe(15);
    const priv = bladeClashEngine.getPrivateView(pending.state, 'p1', DUO);
    expect(priv.isExhausted).toBe(true);
    expect(priv.lockedStance).toBe('parry');
    expect(priv.requestedStance).toBe('heavy');
    expect(priv.isMyTurn).toBe(false);

    // Resolves as PARRY: it counters the opponent's LIGHT instead of losing.
    const resolved = lock(pending.state, 'p2', 'light');
    expect(resolved.state.lastClash?.outcome).toBe('counter');
    expect(resolved.state.lastClash?.exhaustedIds).toEqual(['p1']);
    expect(resolved.state.fighters.p1.hp).toBe(100);
    expect(resolved.state.fighters.p2.hp).toBe(78);
    expect(resolved.state.fighters.p1.stamina).toBe(15);
    expect(resolved.state.fighters.p1.exhausted).toBe(false);
    expect(resolved.state.fighters.p1.lastStance).toBe('parry');

    // Unaffordable HEAVY (stamina 25) also falls back, and loses to a real HEAVY guard break.
    const almost = withFighter(start(), 'p1', { stamina: 25 });
    const broken = clash(almost, 'heavy', 'heavy').state;
    expect(broken.lastClash?.outcome).toBe('guard_break');
    expect(broken.lastClash?.exhaustedIds).toEqual(['p1']);
    expect(broken.fighters.p1.hp).toBe(66);
    expect(broken.fighters.p2.hp).toBe(100);
    expect(broken.fighters.p1.stamina).toBe(35); // 25 + 10 parry regen
  });

  it('hides pending stances from the public view and grows combos on win streaks', () => {
    let s = start();
    const r1 = lock(s, 'p1', 'light');
    expect(r1.state.fighters.p1.stance).toBe('light');

    const pub = bladeClashEngine.getPublicView(r1.state, DUO);
    expect(pub.fighters.p1.locked).toBe(true);
    expect(pub.fighters.p2.locked).toBe(false);
    expect((pub.fighters.p1 as unknown as Record<string, unknown>).stance).toBeUndefined();

    const p2Priv = bladeClashEngine.getPrivateView(r1.state, 'p2', DUO);
    expect(p2Priv.isMyTurn).toBe(true);
    expect(p2Priv.opponentId).toBe('p1');
    expect(p2Priv.opponentLocked).toBe(true);

    expect(() => lock(r1.state, 'p1', 'heavy')).toThrow();
    expect(() =>
      bladeClashEngine.reduce(
        r1.state,
        { playerId: 'p2', payload: { type: 'LOCK_STANCE', stance: 'spin' as BladeStance } },
        DUO,
        createSeededRng(1)
      )
    ).toThrow();

    const r2 = lock(r1.state, 'p2', 'heavy');
    expect(r2.state.clashNumber).toBe(1);
    expect(r2.state.lastClash?.clashId).toBe(1);
    expect(r2.state.lastClash?.aStance).toBe('light');
    expect(r2.state.lastClash?.bStance).toBe('heavy');
    expect(r2.state.fighters.p1.combo).toBe(1);
    expect(r2.state.fighters.p2.combo).toBe(0);
    expect(r2.state.fighters.p1.stance).toBeNull();
    expect(r2.state.fighters.p2.stance).toBeNull();

    // A second straight LIGHT > HEAVY win pushes the combo to 2.
    const r3 = clash(r2.state, 'light', 'heavy');
    expect(r3.state.fighters.p1.combo).toBe(2);
    expect(r3.state.fighters.p1.hp).toBe(100);
    expect(r3.state.fighters.p2.hp).toBe(64);

    // Losing resets the streak: p2's LIGHT interrupts p1's HEAVY.
    const r4 = clash(r3.state, 'heavy', 'light');
    expect(r4.state.lastClash?.winnerId).toBe('p2');
    expect(r4.state.fighters.p2.combo).toBe(1);
    expect(r4.state.fighters.p1.combo).toBe(0);
    expect(r4.state.fighters.p1.hp).toBe(82);
    expect(r4.state.fighters.p2.hp).toBe(64);
  });

  it('rotates KO losers into the queue and brings the next challenger in (3P+)', () => {
    const trio = ALL_PLAYERS.slice(0, 3);
    let s = start(trio);
    expect(s.activeIds).toEqual(['p1', 'p2']);
    expect(s.queue).toEqual(['p3']);

    // p1 holds PARRY at 10 HP, so p2's HEAVY guard-breaks and KOs them.
    s = withFighter(s, 'p1', { hp: 10 });
    const r1 = lock(s, 'p1', 'parry', trio);
    const out = lock(r1.state, 'p2', 'heavy', trio);
    const next = out.state;

    expect(next.phase).toBe('DUEL');
    expect(next.lastClash?.ko).toBe(true);
    expect(next.lastClash?.koWinnerId).toBe('p2');
    expect(next.fighters.p2.koCount).toBe(1);
    expect(next.fighters.p1.koCount).toBe(0);
    expect(next.activeIds).toEqual(['p2', 'p3']);
    expect(next.queue).toEqual(['p1']);
    // Both the winner and the queued loser are restored to full vitals.
    expect(next.fighters.p2.hp).toBe(100);
    expect(next.fighters.p2.stamina).toBe(100);
    expect(next.fighters.p2.combo).toBe(0);
    expect(next.fighters.p1.hp).toBe(100);
    expect(next.fighters.p1.stamina).toBe(100);
    expect(next.fighters.p3.hp).toBe(100);
    expect(out.sfx).toContain('explosion');
    expect(out.scheduleAlarmMs).toBe(CLASH_TIMER_MS);

    // Queued players cannot lock; the new challenger can.
    expect(() => lock(next, 'p1', 'light', trio)).toThrow();
    const p3Priv = bladeClashEngine.getPrivateView(next, 'p3', trio);
    expect(p3Priv.isActive).toBe(true);
    expect(p3Priv.isMyTurn).toBe(true);
    expect(p3Priv.opponentId).toBe('p2');
    const p1Priv = bladeClashEngine.getPrivateView(next, 'p1', trio);
    expect(p1Priv.isActive).toBe(false);
    expect(p1Priv.isMyTurn).toBe(false);
    expect(p1Priv.queuePosition).toBe(0);
    expect(p1Priv.nextUpId).toBe('p1');

    // The new challenger can immediately KO the incumbent and keep the carousel moving.
    const hurtChamp = withFighter(next, 'p2', { hp: 5 });
    const r2 = lock(hurtChamp, 'p2', 'parry', trio);
    const rotated = lock(r2.state, 'p3', 'heavy', trio).state;
    expect(rotated.lastClash?.koWinnerId).toBe('p3');
    expect(rotated.activeIds).toEqual(['p3', 'p1']);
    expect(rotated.queue).toEqual(['p2']);
    expect(rotated.fighters.p3.koCount).toBe(1);
  });

  it('handles double KOs deterministically and ends rematches when the queue is empty', () => {
    // 2P: both trade LIGHT at low HP; equal stamina sends side A through with the KO.
    let s = start();
    s = withFighter(s, 'p1', { hp: 10 });
    s = withFighter(s, 'p2', { hp: 10 });
    const out = clash(s, 'light', 'light');
    expect(out.state.lastClash?.ko).toBe(true);
    expect(out.state.lastClash?.koWinnerId).toBe('p1');
    expect(out.state.fighters.p1.koCount).toBe(1);
    expect(out.state.activeIds).toEqual(['p1', 'p2']);
    expect(out.state.queue).toEqual([]);
    expect(out.state.fighters.p1.hp).toBe(100);
    expect(out.state.fighters.p2.hp).toBe(100);
    expect(out.state.fighters.p1.stamina).toBe(100);

    // With more stamina remaining, side B survives the double KO instead.
    let s2 = start();
    s2 = withFighter(s2, 'p1', { hp: 10, stamina: 10 });
    s2 = withFighter(s2, 'p2', { hp: 10, stamina: 100 });
    // p1's LIGHT falls back to PARRY (50 stamina? no: light costs 15 > 10) → p2's LIGHT gets countered for 22 → only p2 dies? Use a real double-KO trade instead:
    s2 = withFighter(s2, 'p1', { hp: 10, stamina: 100 });
    s2 = withFighter(s2, 'p2', { hp: 10, stamina: 100 });
    s2 = withFighter(s2, 'p1', { stamina: 50 });
    // Both lock LIGHT: p1 ends at 35 stamina, p2 ends at 85 → p2 wins the double KO.
    const out2 = clash(s2, 'light', 'light');
    expect(out2.state.lastClash?.koWinnerId).toBe('p2');
    expect(out2.state.fighters.p2.koCount).toBe(1);
    expect(out2.state.fighters.p1.koCount).toBe(0);
    expect(out2.state.activeIds).toEqual(['p1', 'p2']);
  });

  it('crowns a winner at 3 KOs and shuts down cleanly afterwards', () => {
    let s = start();
    let lastOut: ReturnType<typeof clash> | null = null;
    for (let i = 0; i < 3; i++) {
      s = withFighter(s, 'p2', { hp: 10 }); // HEAVY (34) breaks PARRY and KOs p2
      lastOut = clash(s, 'heavy', 'parry');
      if (i < 2) {
        expect(lastOut.state.phase).toBe('DUEL');
        expect(lastOut.state.activeIds).toEqual(['p1', 'p2']);
        expect(lastOut.state.fighters.p1.koCount).toBe(i + 1);
        s = lastOut.state;
      }
    }
    expect(lastOut).not.toBeNull();
    const final = lastOut!.state;
    expect(final.phase).toBe('FINISHED');
    expect(final.winners).toEqual(['p1']);
    expect(final.fighters.p1.koCount).toBe(3);
    expect(final.fighters.p2.eliminated).toBe(true);
    expect(final.fighters.p1.eliminated).toBe(false);
    expect(lastOut!.scheduleAlarmMs).toBeNull();
    expect(lastOut!.sfx).toContain('win');
    expect(bladeClashEngine.getWinners!(final)).toEqual(['p1']);
    const pub = bladeClashEngine.getPublicView(final, DUO);
    expect(pub.winners).toEqual(['p1']);
    expect(pub.lastClash?.koWinnerId).toBe('p1');
    expect(pub.lastEventText).toContain('wins Blade Clash');

    expect(() => lock(final, 'p1', 'light')).toThrow();
    const timed = bladeClashEngine.onTimer!(final, DUO, createSeededRng(1));
    expect(timed.state.phase).toBe('FINISHED');
    expect(timed.scheduleAlarmMs).toBeNull();
    expect(timed.sfx).toEqual([]);
    const removed = bladeClashEngine.onPlayerRemoved!(final, 'p1', DUO, createSeededRng(1));
    expect(removed.state).toBe(final);
  });

  it('auto-locks idle fighters on the 8s timer and resolves the clash', () => {
    const fresh = start();
    const auto = bladeClashEngine.onTimer!(fresh, DUO, createSeededRng(5));
    expect(auto.state.clashNumber).toBe(1);
    expect(auto.state.lastClash?.outcome).toBe('trade'); // both auto-LIGHT
    expect(auto.state.lastClash?.aStance).toBe('light');
    expect(auto.state.lastClash?.bStance).toBe('light');
    expect(auto.state.fighters.p1.hp).toBe(82);
    expect(auto.state.fighters.p2.hp).toBe(82);
    expect(auto.state.fighters.p1.stance).toBeNull();
    expect(auto.state.fighters.p2.stance).toBeNull();
    expect(auto.scheduleAlarmMs).toBe(CLASH_TIMER_MS);

    // If one fighter already locked, the timer only fills in the idle rival.
    const half = lock(fresh, 'p1', 'heavy').state;
    const auto2 = bladeClashEngine.onTimer!(half, DUO, createSeededRng(5));
    expect(auto2.state.lastClash?.outcome).toBe('interrupt'); // auto-LIGHT beats HEAVY
    expect(auto2.state.fighters.p1.hp).toBe(82);
    expect(auto2.state.fighters.p2.hp).toBe(100);
    expect(auto2.state.fighters.p2.lastStance).toBe('light');
    expect(auto2.scheduleAlarmMs).toBe(CLASH_TIMER_MS);

    // With no stamina left, the auto-lock falls back to a PARRY guard.
    const drained = withFighter(fresh, 'p1', { stamina: 5 });
    const half2 = lock(drained, 'p2', 'light').state;
    const auto3 = bladeClashEngine.onTimer!(half2, DUO, createSeededRng(5));
    expect(auto3.state.fighters.p1.lastStance).toBe('parry');
    expect(auto3.state.lastClash?.exhaustedIds).toEqual([]); // auto-picked guard, not a winded fallback
    expect(auto3.state.lastClash?.outcome).toBe('counter');
    expect(auto3.state.fighters.p2.hp).toBe(78);
    expect(auto3.state.fighters.p1.hp).toBe(100);

    // Timer-only matches eventually finish instead of stalling forever.
    let s = fresh;
    let ticks = 0;
    while (s.phase === 'DUEL' && ticks < 60) {
      s = bladeClashEngine.onTimer!(s, DUO, createSeededRng(ticks)).state;
      ticks++;
    }
    expect(s.phase).toBe('FINISHED');
    expect(s.winners).toEqual(['p1']);
    expect(ticks).toBeLessThan(60);
  });

  it('promotes the next challenger when an active fighter leaves and forfeits in 2P', () => {
    const trio = ALL_PLAYERS.slice(0, 3);
    const s = start(trio);

    // A pending lock by the survivor is refunded when their opponent disconnects.
    const locked = lock(s, 'p2', 'heavy', trio).state;
    expect(locked.fighters.p2.stamina).toBe(70);
    const out = bladeClashEngine.onPlayerRemoved!(locked, 'p1', trio, createSeededRng(1));
    expect(out.state.phase).toBe('DUEL');
    expect(out.state.fighters.p1).toBeUndefined();
    expect(out.state.playerOrder).toEqual(['p2', 'p3']);
    expect(out.state.activeIds).toEqual(['p2', 'p3']);
    expect(out.state.queue).toEqual([]);
    expect(out.state.fighters.p2.stamina).toBe(100);
    expect(out.state.fighters.p2.stance).toBeNull();
    expect(out.scheduleAlarmMs).toBe(CLASH_TIMER_MS);
    expect(out.sfx).toEqual(['leave']);

    // Removing a queued player leaves the active duel untouched.
    const quad = ALL_PLAYERS.slice(0, 4);
    const s4 = start(quad);
    const qOut = bladeClashEngine.onPlayerRemoved!(s4, 'p4', quad, createSeededRng(1));
    expect(qOut.state.activeIds).toEqual(['p1', 'p2']);
    expect(qOut.state.queue).toEqual(['p3']);

    // 2P forfeit: the remaining fighter wins immediately.
    const forfeit = bladeClashEngine.onPlayerRemoved!(start(), 'p1', DUO, createSeededRng(1));
    expect(forfeit.state.phase).toBe('FINISHED');
    expect(forfeit.state.winners).toEqual(['p2']);
    expect(forfeit.scheduleAlarmMs).toBeNull();
    expect(forfeit.sfx).toContain('win');
  });

  it('completes a full 6-player match with random stances and rotating challengers', () => {
    const rng = createSeededRng(99);
    const stances: BladeStance[] = ['light', 'heavy', 'parry', 'dash'];
    let s = bladeClashEngine.createInitialState(
      ALL_PLAYERS,
      { startHp: 100 },
      rng
    ).state;
    expect(s.activeIds).toEqual(['p1', 'p2']);
    expect(s.queue).toEqual(['p3', 'p4', 'p5', 'p6']);

    let steps = 0;
    while (s.phase !== 'FINISHED' && steps < 4000) {
      const active = [...(s.activeIds ?? [])];
      for (const id of active) {
        if (s.phase === 'FINISHED') break;
        const priv = bladeClashEngine.getPrivateView(s, id, ALL_PLAYERS);
        const me = priv.me;
        if (!priv.isMyTurn || !me) continue;
        const affordable = stances.filter(
          (st) => st === 'parry' || st === 'dash' || me.stamina >= STANCE_INFO[st].cost
        );
        const pick = affordable[Math.floor(rng() * affordable.length)];
        s = bladeClashEngine.reduce(
          s,
          { playerId: id, payload: { type: 'LOCK_STANCE', stance: pick } },
          ALL_PLAYERS,
          rng
        ).state;
      }
      steps++;
      if (steps % 23 === 0 && s.phase === 'DUEL') {
        s = bladeClashEngine.onTimer!(s, ALL_PLAYERS, rng).state;
      }
      if (s.phase === 'DUEL') {
        expect(s.activeIds).toHaveLength(2);
        const everyone = [...(s.activeIds ?? []), ...s.queue];
        expect(new Set(everyone).size).toBe(6);
        expect(s.queue).toHaveLength(4);
      }
    }

    expect(s.phase).toBe('FINISHED');
    expect(s.winners).toHaveLength(1);
    expect(steps).toBeLessThan(4000);
    const champion = s.fighters[s.winners![0]];
    expect(champion.koCount).toBe(3);
  });
});
