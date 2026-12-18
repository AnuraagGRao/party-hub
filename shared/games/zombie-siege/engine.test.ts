import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import { zombieSiegeEngine } from './engine.ts';
import {
  ASCEND_BASE_COST,
  DRAFT_TIMER_MS,
  MYSTERY_BOX_COST,
  MYSTERY_BOX_WEAPONS,
  PERK_IDS,
  REPAIR_PAID_COST,
  WAVE_TICK_MS,
  WEAPONS,
  type PerkId,
  type SiegeAction,
  type SiegeState,
  type ZombieState
} from './types.ts';

const ALLOWED_SFX: SfxCue[] = [
  'join',
  'leave',
  'start',
  'dice',
  'hop',
  'capture',
  'ladder',
  'chute',
  'card_play',
  'card_draw',
  'nope',
  'bomb_tick',
  'explosion',
  'defuse',
  'cash',
  'turn',
  'reveal',
  'vote',
  'tick',
  'win',
  'error'
];

const P1: Player = {
  id: 'p1',
  name: 'Ada',
  avatar: '🦊',
  color: '#22d3ee',
  connected: true,
  seatIndex: 0,
  joinedAt: 1
};
const P2: Player = {
  id: 'p2',
  name: 'Bon',
  avatar: '🐉',
  color: '#fb7185',
  connected: true,
  seatIndex: 1,
  joinedAt: 2
};
const P3: Player = {
  id: 'p3',
  name: 'Cyd',
  avatar: '👾',
  color: '#fbbf24',
  connected: true,
  seatIndex: 2,
  joinedAt: 3
};
const DUO = [P1, P2];

function makeState(
  players: Player[] = DUO,
  settings = zombieSiegeEngine.defaultSettings,
  seed = 7
): SiegeState {
  return zombieSiegeEngine.createInitialState(players, settings, createSeededRng(seed)).state;
}

function act(
  state: SiegeState,
  playerId: string,
  payload: SiegeAction,
  players: Player[] = DUO,
  seed = 42
) {
  return zombieSiegeEngine.reduce(
    state,
    { playerId, payload },
    players,
    createSeededRng(seed)
  );
}

function zombie(overrides: Partial<ZombieState> = {}): ZombieState {
  const base: ZombieState = {
    id: 'z-test-1',
    kind: 'shambler',
    lane: 0,
    dist: 100,
    hp: 200,
    maxHp: 200,
    crippled: false
  };
  return { ...base, ...overrides };
}

function withZombies(state: SiegeState, zombies: ZombieState[]): SiegeState {
  return { ...state, zombies };
}

function withPlayer(
  state: SiegeState,
  id: string,
  patch: Partial<SiegeState['players'][string]>
): SiegeState {
  return {
    ...state,
    players: {
      ...state.players,
      [id]: { ...state.players[id], ...patch }
    }
  };
}

function clearToDraft(state: SiegeState, players: Player[] = DUO, seed = 19): SiegeState {
  const oneHp = withZombies(state, [zombie({ id: 'z-last', hp: 1, maxHp: 1, lane: 0 })]);
  const afterKill = act(oneHp, 'p1', { type: 'SHOOT', zombieId: 'z-last', aim: 'head' }, players, seed);
  expect(afterKill.state.phase).toBe('DRAFT');
  return afterKill.state;
}

function expectAllowedSfx(cues: SfxCue[] | undefined): void {
  for (const cue of cues ?? []) expect(ALLOWED_SFX).toContain(cue);
}

describe('zombieSiegeEngine', () => {
  it('declares Mortuus co-op metadata and settings schema', () => {
    expect(zombieSiegeEngine.id).toBe('zombie-siege');
    expect(zombieSiegeEngine.name).toBe('Zombie Siege');
    expect(zombieSiegeEngine.category).toBe('party');
    expect(zombieSiegeEngine.accentColor).toBe('#84cc16');
    expect(zombieSiegeEngine.minPlayers).toBe(1);
    expect(zombieSiegeEngine.maxPlayers).toBe(6);
    expect(zombieSiegeEngine.defaultSettings).toEqual({ startBarricade: 100 });
    expect(zombieSiegeEngine.settingsSchema).toEqual([
      {
        key: 'startBarricade',
        label: 'Starting Barricade',
        type: 'number',
        min: 80,
        max: 150
      }
    ]);
  });

  it('creates a procedural layout, player HUD, wave 1 zombies, and wave alarm', () => {
    const out = zombieSiegeEngine.createInitialState(DUO, { startBarricade: 120 }, createSeededRng(11));
    const s = out.state;
    expect(s.phase).toBe('WAVE');
    expect(s.wave).toBe(1);
    expect(s.bestWave).toBe(1);
    expect(s.barricade).toBe(120);
    expect(s.maxBarricade).toBe(120);
    expect(s.zombies.length).toBe(4);
    expect(s.zombies.every((z) => z.dist === 100 && z.lane >= 0 && z.lane <= 2 && z.hp === z.maxHp)).toBe(true);
    expect(s.layout.lanes).toEqual(['Left', 'Center', 'Right']);
    expect(s.layout.altarLane).not.toBe(s.layout.boxLane);
    expect(['Bunker', 'Foundry', 'Subway', 'Courtyard']).toContain(s.layout.coverTheme);
    expect(Number.isFinite(s.layout.layoutSeed)).toBe(true);
    expect(out.scheduleAlarmMs).toBe(WAVE_TICK_MS);
    expect(out.sfx).toContain('start');

    expect(s.players.p1).toMatchObject({
      playerId: 'p1',
      points: 0,
      score: 0,
      kills: 0,
      weapon: 'pistol',
      ammo: WEAPONS.pistol.mag,
      gunLevel: 0,
      perks: []
    });

    const other = zombieSiegeEngine.createInitialState(DUO, { startBarricade: 120 }, createSeededRng(12)).state;
    expect(other.layout.layoutSeed).not.toBe(s.layout.layoutSeed);

    // Settings clamp cleanly to 80..150 with a 100 fallback.
    expect(zombieSiegeEngine.createInitialState(DUO, { startBarricade: 999 }, createSeededRng(1)).state.barricade).toBe(150);
    expect(zombieSiegeEngine.createInitialState(DUO, { startBarricade: 1 }, createSeededRng(1)).state.barricade).toBe(80);
    expect(
      zombieSiegeEngine.createInitialState(DUO, { startBarricade: Number.NaN }, createSeededRng(1)).state.barricade
    ).toBe(100);

    // 1P solo is legal.
    const solo = zombieSiegeEngine.createInitialState([P1], zombieSiegeEngine.defaultSettings, createSeededRng(3));
    expect(solo.state.playerOrder).toEqual(['p1']);
  });

  it('resolves HEAD/LEGS shots, lane targets, ammo, cripple, points, and kill rewards', () => {
    const base = makeState();

    // LEGS: 0.9x damage, sets crippled, +15 hit points, consumes 1 ammo.
    const legs = act(
      withZombies(base, [zombie({ id: 'z1', hp: 200, maxHp: 200, lane: 0 })]),
      'p1',
      { type: 'SHOOT', zombieId: 'z1', aim: 'legs' }
    );
    expect(legs.state.zombies[0].hp).toBe(200 - Math.round(24 * 0.9));
    expect(legs.state.zombies[0].crippled).toBe(true);
    expect(legs.state.players.p1.ammo).toBe(WEAPONS.pistol.mag - 1);
    expect(legs.state.players.p1.points).toBe(15);
    expect(legs.state.players.p1.score).toBe(15);
    expect(legs.state.lastShot).toMatchObject({
      playerId: 'p1',
      zombieId: 'z1',
      lane: 0,
      aim: 'legs',
      killed: false,
      weapon: 'pistol'
    });
    expect(legs.state.lastShot?.damage).toBe(Math.round(24 * 0.9));
    expect(legs.sfx).toContain('capture');
    expectAllowedSfx(legs.sfx);
    expect(legs.scheduleAlarmMs).toBeUndefined(); // preserve wave alarm

    // HEAD: 1.45x damage.
    const head = act(
      withZombies(base, [zombie({ id: 'z1', hp: 200, maxHp: 200, lane: 0 })]),
      'p1',
      { type: 'SHOOT', zombieId: 'z1', aim: 'head' }
    );
    expect(head.state.zombies[0].hp).toBe(200 - Math.round(24 * 1.45));
    expect(head.state.zombies[0].crippled).toBe(false);
    expect(head.state.lastShot?.damage).toBe(Math.round(24 * 1.45));

    // Lane targeting hits the closest zombie (smallest dist) in that lane.
    const laneState = withZombies(base, [
      zombie({ id: 'far', lane: 1, dist: 80, hp: 100 }),
      zombie({ id: 'near', lane: 1, dist: 20, hp: 100 }),
      zombie({ id: 'other', lane: 2, dist: 5, hp: 100 })
    ]);
    const laneShot = act(laneState, 'p1', { type: 'SHOOT', lane: 1, aim: 'head' });
    expect(laneShot.state.zombies.find((z) => z.id === 'near')?.hp).toBe(100 - 35);
    expect(laneShot.state.zombies.find((z) => z.id === 'far')?.hp).toBe(100);

    // Default lane is seat order % 3; p2 fires down Center (lane 1).
    const defaultShot = act(
      withZombies(base, [
        zombie({ id: 'left', lane: 0, dist: 10, hp: 100 }),
        zombie({ id: 'mid', lane: 1, dist: 60, hp: 100 })
      ]),
      'p2',
      { type: 'SHOOT', aim: 'head' }
    );
    expect(defaultShot.state.zombies.find((z) => z.id === 'mid')?.hp).toBe(65);
    expect(defaultShot.state.zombies.find((z) => z.id === 'left')?.hp).toBe(100);

    // Kill awards hit points + kind kill points, removes zombie, emits explosion.
    const kill = act(
      withZombies(base, [zombie({ id: 'dying', kind: 'shambler', hp: 5, maxHp: 65, lane: 0 })]),
      'p1',
      { type: 'SHOOT', zombieId: 'dying', aim: 'head' }
    );
    expect(kill.state.zombies).toHaveLength(0);
    expect(kill.state.players.p1.points).toBe(15 + 45);
    expect(kill.state.players.p1.score).toBe(60);
    expect(kill.state.players.p1.kills).toBe(1);
    expect(kill.state.lastShot?.killed).toBe(true);
    expect(kill.sfx).toContain('explosion');
    expect(kill.state.phase).toBe('DRAFT');

    // Kill bonuses by kind: skitter 60, lope 75, juggernaut 150.
    for (const [kind, bonus] of [
      ['skitter', 60],
      ['lope', 75],
      ['juggernaut', 150]
    ] as const) {
      const s = withZombies(base, [zombie({ id: 'k', kind, hp: 1, maxHp: 1, lane: 0 }), zombie({ id: 'spare', lane: 2 })]);
      const res = act(s, 'p1', { type: 'SHOOT', zombieId: 'k', aim: 'head' });
      expect(res.state.players.p1.points).toBe(15 + bonus);
      expect(res.state.players.p1.kills).toBe(1);
      expect(res.state.phase).toBe('WAVE');
    }

    // Validation guards.
    expect(() =>
      act(withPlayer(base, 'p1', { ammo: 0 }), 'p1', { type: 'SHOOT', lane: 0, aim: 'head' })
    ).toThrow();
    expect(() =>
      act(withZombies(base, [zombie({ id: 'z1', lane: 0 })]), 'p1', {
        type: 'SHOOT',
        zombieId: 'nope',
        aim: 'head'
      })
    ).toThrow();
    expect(() =>
      act(withZombies(base, [zombie({ id: 'z1', lane: 0 })]), 'p1', { type: 'SHOOT', lane: 2, aim: 'head' })
    ).toThrow();
    expect(() =>
      act(withZombies(base, [zombie({ id: 'z1', lane: 0 })]), 'p1', { type: 'SHOOT', lane: 9, aim: 'head' })
    ).toThrow();
    expect(() =>
      act(withZombies(base, [zombie({ id: 'z1', lane: 0 })]), 'p1', {
        type: 'SHOOT',
        zombieId: 'z1',
        aim: 'toe' as never
      })
    ).toThrow();
  });

  it('enters DRAFT on clear, offers 3 unique perks per player, and spawns escalating waves', () => {
    let s = clearToDraft(makeState([P1], zombieSiegeEngine.defaultSettings, 5), [P1]);
    expect(s.phase).toBe('DRAFT');
    expect(s.wave).toBe(1);
    expect(s.draftOptions.p1).toHaveLength(3);
    expect(new Set(s.draftOptions.p1).size).toBe(3);
    expect(s.draftOptions.p1.every((p) => PERK_IDS.includes(p))).toBe(true);

    const priv = zombieSiegeEngine.getPrivateView(s, 'p1', [P1]);
    expect(priv.myDraftOptions).toEqual(s.draftOptions.p1);
    expect(priv.canPickPerk).toBe(true);
    expect(priv.hasPickedPerk).toBe(false);

    // Unoffered perk rejected.
    const unoffered = PERK_IDS.find((p) => !s.draftOptions.p1.includes(p))!;
    expect(() => act(s, 'p1', { type: 'PICK_PERK', perkId: unoffered }, [P1])).toThrow();

    const previousPoints = s.players.p1.points;
    const picked = act(s, 'p1', { type: 'PICK_PERK', perkId: s.draftOptions.p1[0] }, [P1]);
    expect(picked.state.phase).toBe('WAVE');
    expect(picked.state.wave).toBe(2);
    expect(picked.state.bestWave).toBe(2);
    expect(picked.state.zombies).toHaveLength(5);
    expect(picked.state.players.p1.perks).toContain(s.draftOptions.p1[0]);
    expect(picked.state.players.p1.points).toBe(previousPoints);
    expect(picked.scheduleAlarmMs).toBe(WAVE_TICK_MS);
    expect(picked.state.draftOptions).toEqual({});
    expect(picked.state.draftPicks).toEqual({});
    expectAllowedSfx(picked.sfx);

    // 2P draft waits until both have picked.
    const duoDraft = clearToDraft(makeState(DUO, zombieSiegeEngine.defaultSettings, 8));
    expect(duoDraft.draftOptions.p1).toHaveLength(3);
    expect(duoDraft.draftOptions.p2).toHaveLength(3);
    const first = act(duoDraft, 'p1', { type: 'PICK_PERK', perkId: duoDraft.draftOptions.p1[0] }, DUO);
    expect(first.state.phase).toBe('DRAFT');
    expect(first.scheduleAlarmMs).toBeUndefined();
    expect(first.state.draftPicks.p1).toBe(duoDraft.draftOptions.p1[0]);
    expect(() =>
      act(first.state, 'p1', { type: 'PICK_PERK', perkId: duoDraft.draftOptions.p1[1] }, DUO)
    ).toThrow();
    const second = act(
      first.state,
      'p2',
      { type: 'PICK_PERK', perkId: duoDraft.draftOptions.p2[0] },
      DUO
    );
    expect(second.state.phase).toBe('WAVE');
    expect(second.state.wave).toBe(2);
    expect(second.state.players.p2.perks).toContain(duoDraft.draftOptions.p2[0]);
    expect(second.scheduleAlarmMs).toBe(WAVE_TICK_MS);

    // Wave 3 introduces a Juggernaut mini-boss.
    const wave2Draft = clearToDraft(second.state, DUO);
    const w3 = act(wave2Draft, 'p1', { type: 'PICK_PERK', perkId: wave2Draft.draftOptions.p1[0] }, DUO);
    const w3b = act(w3.state, 'p2', { type: 'PICK_PERK', perkId: wave2Draft.draftOptions.p2[0] }, DUO);
    expect(w3b.state.wave).toBe(3);
    expect(w3b.state.zombies.some((z) => z.kind === 'juggernaut')).toBe(true);
    expect(w3b.state.zombies).toHaveLength(6);
    expect(() => act(w3b.state, 'p1', { type: 'PICK_PERK', perkId: 'welder' }, DUO)).toThrow();
  });

  it('handles RELOAD, paid/free/welder REPAIR, ASCEND_GUN costs and caps, and MYSTERY_BOX rolls', () => {
    const base = makeState();
    const keepZombie = withZombies(base, [zombie({ id: 'baby', hp: 9999, maxHp: 9999 })]);

    // RELOAD refills to effective magazine size.
    const reloaded = act(withPlayer(keepZombie, 'p1', { ammo: 2 }), 'p1', { type: 'RELOAD' });
    expect(reloaded.state.players.p1.ammo).toBe(WEAPONS.pistol.mag);
    expect(reloaded.sfx).toContain('chute');
    expectAllowedSfx(reloaded.sfx);

    // Paid repair: 25 pts -> +18.
    const paidRepair = act(
      withPlayer({ ...keepZombie, barricade: 50 }, 'p1', { points: 60 }),
      'p1',
      { type: 'REPAIR_BARRICADE' }
    );
    expect(paidRepair.state.barricade).toBe(68);
    expect(paidRepair.state.players.p1.points).toBe(60 - REPAIR_PAID_COST);
    expect(paidRepair.sfx).toContain('defuse');

    // Free repair when broke: +12, no point deduction.
    const freeRepair = act(
      withPlayer({ ...keepZombie, barricade: 50 }, 'p1', { points: 10 }),
      'p1',
      { type: 'REPAIR_BARRICADE' }
    );
    expect(freeRepair.state.barricade).toBe(62);
    expect(freeRepair.state.players.p1.points).toBe(10);

    // Welder amplifies paid (+27) and free (+18) repairs.
    const welderPaid = act(
      withPlayer({ ...keepZombie, barricade: 50 }, 'p1', { points: 30, perks: ['welder'] }),
      'p1',
      { type: 'REPAIR_BARRICADE' }
    );
    expect(welderPaid.state.barricade).toBe(50 + 27);
    expect(welderPaid.state.players.p1.points).toBe(5);

    const welderFree = act(
      withPlayer({ ...keepZombie, barricade: 50 }, 'p1', { points: 0, perks: ['welder'] }),
      'p1',
      { type: 'REPAIR_BARRICADE' }
    );
    expect(welderFree.state.barricade).toBe(50 + 18);

    // Full barricade rejects repair; healing clamps at max.
    expect(() =>
      act({ ...keepZombie, barricade: base.maxBarricade }, 'p1', { type: 'REPAIR_BARRICADE' })
    ).toThrow();
    const capped = act(
      withPlayer({ ...keepZombie, barricade: 95 }, 'p1', { points: 100 }),
      'p1',
      { type: 'REPAIR_BARRICADE' }
    );
    expect(capped.state.barricade).toBe(100);

    // ASCEND_GUN: costs 120 * nextLevel, max Lv.4, boosts damage and mag, refills ammo.
    expect(() => act(keepZombie, 'p1', { type: 'ASCEND_GUN' })).toThrow();
    const lv1 = act(withPlayer(keepZombie, 'p1', { points: 500 }), 'p1', { type: 'ASCEND_GUN' });
    expect(lv1.state.players.p1.gunLevel).toBe(1);
    expect(lv1.state.players.p1.points).toBe(500 - ASCEND_BASE_COST);
    expect(lv1.state.players.p1.ammo).toBe(Math.round(WEAPONS.pistol.mag * 1.25));
    expect(lv1.sfx).toContain('cash');

    // Damage at Lv.1: 24 * 1.35 * 1.45 = 46.98 -> 47.
    const lv1Shot = act(
      withZombies(lv1.state, [zombie({ id: 'z1', hp: 200, maxHp: 200, lane: 0 })]),
      'p1',
      { type: 'SHOOT', zombieId: 'z1', aim: 'head' }
    );
    expect(lv1Shot.state.lastShot?.damage).toBe(Math.round(24 * 1.35 * 1.45));

    let maxed = withPlayer(keepZombie, 'p1', { points: 5000 });
    for (let level = 1; level <= 4; level++) {
      const res = act(maxed, 'p1', { type: 'ASCEND_GUN' });
      maxed = res.state;
      expect(maxed.players.p1.gunLevel).toBe(level);
      expect(maxed.players.p1.ammo).toBe(Math.round(WEAPONS.pistol.mag * (1 + 0.25 * level)));
    }
    expect(maxed.players.p1.points).toBe(5000 - (120 + 240 + 360 + 480));
    expect(() => act(maxed, 'p1', { type: 'ASCEND_GUN' })).toThrow();
    const privMax = zombieSiegeEngine.getPrivateView(maxed, 'p1', DUO);
    expect(privMax.ascendMaxed).toBe(true);
    expect(privMax.ascendCost).toBeNull();

    // MYSTERY_BOX: costs 100, rolls from the stronger pool and refills ammo.
    expect(() =>
      act(withPlayer(keepZombie, 'p1', { points: MYSTERY_BOX_COST - 1 }), 'p1', {
        type: 'MYSTERY_BOX'
      })
    ).toThrow();
    const box = act(
      withPlayer(keepZombie, 'p1', { points: MYSTERY_BOX_COST + 40, ammo: 1 }),
      'p1',
      { type: 'MYSTERY_BOX' },
      DUO,
      99
    );
    expect(box.state.players.p1.points).toBe(40);
    expect(MYSTERY_BOX_WEAPONS).toContain(box.state.players.p1.weapon);
    expect(box.state.players.p1.weapon).not.toBe('pistol');
    expect(box.state.players.p1.ammo).toBe(WEAPONS[box.state.players.p1.weapon].mag);
    expect(box.sfx).toEqual(expect.arrayContaining(['cash', 'card_draw']));
    expectAllowedSfx(box.sfx);

    // Rapid Mag stacks with ascension on the rolled weapon.
    const boxMag = withPlayer(box.state, 'p1', { perks: ['rapid_mag'] });
    const boxPriv = zombieSiegeEngine.getPrivateView(boxMag, 'p1', DUO);
    expect(boxPriv.effectiveMag).toBe(Math.round(WEAPONS[boxMag.players.p1.weapon].mag * 1.5));
  });

  it('applies every roguelite perk effect during waves and ticks', () => {
    const base = makeState();
    const target = [zombie({ id: 'z1', hp: 300, maxHp: 300, lane: 0 })];

    // Hollow Point: +25% damage.
    const hpState = withPlayer(withZombies(base, target), 'p1', { perks: ['hollow_point'] });
    const hpShot = act(hpState, 'p1', { type: 'SHOOT', zombieId: 'z1', aim: 'head' });
    expect(hpShot.state.lastShot?.damage).toBe(Math.round(24 * 1.25 * 1.45));

    // Rapid Mag: +50% magazine size and refill on pick from draft.
    const rm = withPlayer(withZombies(base, target), 'p1', { perks: ['rapid_mag'], ammo: 1 });
    const rmPriv = zombieSiegeEngine.getPrivateView(rm, 'p1', DUO);
    expect(rmPriv.effectiveMag).toBe(Math.round(12 * 1.5));
    const rmReload = act(rm, 'p1', { type: 'RELOAD' });
    expect(rmReload.state.players.p1.ammo).toBe(18);

    // Bounty Hunter: +50% kill points (45 -> 68).
    const bh = withPlayer(
      withZombies(base, [zombie({ id: 'k', kind: 'shambler', hp: 5, maxHp: 65, lane: 0 }), zombie({ id: 'spare', lane: 2 })]),
      'p1',
      { perks: ['bounty_hunter'] }
    );
    const bhKill = act(bh, 'p1', { type: 'SHOOT', zombieId: 'k', aim: 'head' });
    expect(bhKill.state.players.p1.points).toBe(15 + Math.round(45 * 1.5));

    // Auto Turret: 48-damage shot on every tick, kill credit to owner.
    let turretState = withPlayer(
      withZombies(base, [zombie({ id: 't1', hp: 40, maxHp: 65, lane: 1, dist: 50 }), zombie({ id: 't2', hp: 200, maxHp: 200, lane: 2, dist: 90 })]),
      'p1',
      { perks: ['auto_turret'] }
    );
    const t1 = act(turretState, 'p1', { type: 'TICK_WAVE' });
    expect(t1.state.zombies.some((z) => z.id === 't1')).toBe(false); // 40 - 48 dies
    expect(t1.state.players.p1.points).toBe(45);
    expect(t1.state.players.p1.kills).toBe(1);
    expect(t1.state.feed.some((f) => f.text.includes('AUTO TURRET') && f.text.includes('Shambler'))).toBe(true);
    expectAllowedSfx(t1.sfx);

    turretState = withPlayer(
      withZombies(base, [zombie({ id: 't2', hp: 200, maxHp: 200, lane: 2, dist: 90 })]),
      'p1',
      { perks: ['auto_turret'] }
    );
    const t2 = act(turretState, 'p1', { type: 'TICK_WAVE' });
    expect(t2.state.zombies[0].hp).toBe(200 - 48);
    expect(t2.state.zombies[0].dist).toBe(83); // 90 - 7 shambler speed
    expect(t2.state.phase).toBe('WAVE');

    // Auto-turret killing the last zombie opens the draft immediately.
    const lastTurret = act(
      withPlayer(withZombies(base, [zombie({ id: 'last', hp: 20, maxHp: 65, dist: 99 })]), 'p1', {
        perks: ['auto_turret']
      }),
      'p1',
      { type: 'TICK_WAVE' }
    );
    expect(lastTurret.state.phase).toBe('DRAFT');
    expect(lastTurret.scheduleAlarmMs).toBe(DRAFT_TIMER_MS);
  });

  it('ticks zombie movement, crippling speed, lope lane swaps, barricade attacks, and Juggernog Wall', () => {
    const base = makeState();

    // Base speeds.
    const moving = act(
      withZombies(base, [
        zombie({ id: 'sh', kind: 'shambler', lane: 0, dist: 100, crippled: false }),
        zombie({ id: 'sk', kind: 'skitter', lane: 1, dist: 100, crippled: false }),
        zombie({ id: 'lo', kind: 'lope', lane: 2, dist: 100, crippled: false }),
        zombie({ id: 'ju', kind: 'juggernaut', lane: 1, dist: 100, crippled: false })
      ]),
      'p1',
      { type: 'TICK_WAVE' },
      DUO,
      1
    );
    expect(moving.state.zombies.find((z) => z.id === 'sh')?.dist).toBe(93);
    expect(moving.state.zombies.find((z) => z.id === 'sk')?.dist).toBe(86);
    expect(moving.state.zombies.find((z) => z.id === 'lo')?.dist).toBe(90);
    expect(moving.state.zombies.find((z) => z.id === 'ju')?.dist).toBe(95.5);
    expect(moving.scheduleAlarmMs).toBe(WAVE_TICK_MS);
    expect(moving.state.tick).toBe(1);

    // Crippled halves advance speed.
    const crippled = act(
      withZombies(base, [
        zombie({ id: 'sh', kind: 'shambler', dist: 100, crippled: true }),
        zombie({ id: 'sk', kind: 'skitter', dist: 100, crippled: true })
      ]),
      'p1',
      { type: 'TICK_WAVE' }
    );
    expect(crippled.state.zombies.find((z) => z.id === 'sh')?.dist).toBe(100 - 3.5);
    expect(crippled.state.zombies.find((z) => z.id === 'sk')?.dist).toBe(100 - 7);

    // Lope flanker switches lanes over repeated ticks.
    let lopeState = withZombies(base, [
      zombie({ id: 'lo', kind: 'lope', lane: 0, dist: 100 }),
      zombie({ id: 'dummy', kind: 'juggernaut', lane: 2, dist: 100, hp: 9999 })
    ]);
    const seenLanes = new Set<number>([lopeState.zombies[0].lane]);
    const rng = createSeededRng(31);
    for (let i = 0; i < 20; i++) {
      lopeState = zombieSiegeEngine.reduce(
        lopeState,
        { playerId: 'p1', payload: { type: 'TICK_WAVE' } },
        DUO,
        rng
      ).state;
      const lo = lopeState.zombies.find((z) => z.id === 'lo');
      if (lo) seenLanes.add(lo.lane);
    }
    expect(seenLanes.size).toBeGreaterThan(1);

    // Zombies at the barricade claw it each tick.
    const atWall = withZombies(base, [
      zombie({ id: 'sh', kind: 'shambler', lane: 0, dist: 0, hp: 9999 }),
      zombie({ id: 'ju', kind: 'juggernaut', lane: 1, dist: 0, hp: 9999 })
    ]);
    const wallTick = act(atWall, 'p1', { type: 'TICK_WAVE' });
    expect(wallTick.state.barricade).toBe(base.barricade - 7 - 24);
    expect(wallTick.state.zombies.find((z) => z.id === 'sh')?.dist).toBe(0);
    expect(wallTick.sfx).toContain('bomb_tick');
    expectAllowedSfx(wallTick.sfx);

    // Juggernog Wall reduces barricade damage by 30% (round(7*0.7)=5, round(24*0.7)=17).
    const juggWall = act(
      withPlayer(atWall, 'p1', { perks: ['juggernog_wall'] }),
      'p1',
      { type: 'TICK_WAVE' }
    );
    expect(juggWall.state.barricade).toBe(base.barricade - 5 - 17);
  });

  it('ends cleanly on a barricade breach with the top scorer as squad MVP', () => {
    let breached: SiegeState = withZombies(
      { ...makeState(), barricade: 4 },
      [zombie({ id: 'br', kind: 'shambler', lane: 0, dist: 0, hp: 9999 })]
    );
    breached = withPlayer(breached, 'p1', { score: 120 });
    breached = withPlayer(breached, 'p2', { score: 340 });
    const out = act(breached, 'p1', { type: 'TICK_WAVE' });
    expect(out.state.phase).toBe('FINISHED');
    expect(out.state.barricade).toBe(0);
    expect(out.state.winners).toEqual(['p2']);
    expect(out.scheduleAlarmMs).toBeNull();
    expect(out.sfx).toContain('win');
    expectAllowedSfx(out.sfx);
    expect(out.state.lastEventText).toContain('Bon');
    expect(zombieSiegeEngine.getWinners?.(out.state)).toEqual(['p2']);
    expect(zombieSiegeEngine.getPublicView(out.state, DUO).winners).toEqual(['p2']);

    // Score ties fall back to kills, then seat order.
    const tied = withPlayer(withPlayer(breached, 'p2', { score: 120, kills: 0 }), 'p1', {
      score: 120,
      kills: 0
    });
    expect(act(tied, 'p1', { type: 'TICK_WAVE' }).state.winners).toEqual(['p1']);

    // Finished states reject actions and timers are safe no-ops.
    expect(() => act(out.state, 'p1', { type: 'RELOAD' })).toThrow();
    expect(() => act(out.state, 'p1', { type: 'TICK_WAVE' })).toThrow();
    const timed = zombieSiegeEngine.onTimer!(out.state, DUO, createSeededRng(1));
    expect(timed.state).toBe(out.state);
    expect(timed.sfx).toEqual([]);
    expect(timed.scheduleAlarmMs).toBeNull();
    const removed = zombieSiegeEngine.onPlayerRemoved!(out.state, 'p1', [P2], createSeededRng(1));
    expect(removed.state).toBe(out.state);
  });

  it('runs safe 1800ms wave timers and 15000ms draft auto-pick timers', () => {
    const base = withZombies(makeState(), [
      zombie({ id: 'z1', kind: 'shambler', lane: 0, dist: 100, hp: 200, maxHp: 200 })
    ]);
    const ticked = zombieSiegeEngine.onTimer!(base, DUO, createSeededRng(2));
    expect(ticked.state.zombies[0].dist).toBe(93);
    expect(ticked.state.tick).toBe(1);
    expect(ticked.scheduleAlarmMs).toBe(WAVE_TICK_MS);
    expectAllowedSfx(ticked.sfx);

    // Draft timer auto-picks for every unpicked player and spawns the next wave.
    const draft = clearToDraft(makeState(), DUO);
    const auto = zombieSiegeEngine.onTimer!(draft, DUO, createSeededRng(3));
    expect(auto.state.phase).toBe('WAVE');
    expect(auto.state.wave).toBe(2);
    expect(auto.scheduleAlarmMs).toBe(WAVE_TICK_MS);
    expect(auto.state.players.p1.perks).toContain(draft.draftOptions.p1[0]);
    expect(auto.state.players.p2.perks).toContain(draft.draftOptions.p2[0]);
    expectAllowedSfx(auto.sfx);

    // If one player already drafted, timer only fills in the straggler.
    const half = act(draft, 'p1', { type: 'PICK_PERK', perkId: draft.draftOptions.p1[0] }, DUO).state;
    const autoHalf = zombieSiegeEngine.onTimer!(half, DUO, createSeededRng(4));
    expect(autoHalf.state.wave).toBe(2);
    expect(autoHalf.state.players.p1.perks).toEqual([draft.draftOptions.p1[0]]);
    expect(autoHalf.state.players.p2.perks).toEqual([draft.draftOptions.p2[0]]);

    // A timer-only run eventually breaches the barricade and finishes cleanly.
    let s = makeState([P1], { startBarricade: 100 }, 17);
    let ticks = 0;
    while (!zombieSiegeEngine.getWinners?.(s) && ticks < 200) {
      s = zombieSiegeEngine.onTimer!(s, [P1], createSeededRng(ticks + 1)).state;
      ticks++;
    }
    expect(ticks).toBeGreaterThan(0);
    expect(ticks).toBeLessThan(200);
    expect(s.phase).toBe('FINISHED');
    expect(s.winners).toEqual(['p1']);
  });

  it('removes disconnected survivors, advances drafts, and handles the last survivor leaving', () => {
    const base = makeState([P1, P2, P3]);
    const removed = zombieSiegeEngine.onPlayerRemoved!(base, 'p2', [P1, P3], createSeededRng(1));
    expect(removed.state.playerOrder).toEqual(['p1', 'p3']);
    expect(removed.state.players.p2).toBeUndefined();
    expect(removed.sfx).toContain('leave');
    expect(removed.scheduleAlarmMs).toBeUndefined();

    const unknown = zombieSiegeEngine.onPlayerRemoved!(base, 'ghost', [P1, P2, P3], createSeededRng(1));
    expect(unknown.state).toBe(base);

    // Removing the only un-picked player auto-advances the draft to wave 2.
    const draft = clearToDraft(makeState(DUO), DUO);
    const pickedP1 = act(draft, 'p1', { type: 'PICK_PERK', perkId: draft.draftOptions.p1[0] }, DUO).state;
    const advanced = zombieSiegeEngine.onPlayerRemoved!(pickedP1, 'p2', [P1], createSeededRng(1));
    expect(advanced.state.phase).toBe('WAVE');
    expect(advanced.state.wave).toBe(2);
    expect(advanced.scheduleAlarmMs).toBe(WAVE_TICK_MS);
    expect(advanced.state.draftOptions).toEqual({});
    expect(advanced.state.draftPicks).toEqual({});

    // Last survivor leaving closes the run cleanly.
    const empty = zombieSiegeEngine.onPlayerRemoved!(base, 'p1', [P2, P3], createSeededRng(1));
    const empty2 = zombieSiegeEngine.onPlayerRemoved!(empty.state, 'p2', [P3], createSeededRng(1));
    const empty3 = zombieSiegeEngine.onPlayerRemoved!(empty2.state, 'p3', [], createSeededRng(1));
    expect(empty3.state.phase).toBe('FINISHED');
    expect(empty3.state.winners).toEqual([]);
    expect(empty3.scheduleAlarmMs).toBeNull();
  });

  it('exposes derived HUD info through the private view and clamps public views safely', () => {
    const base = makeState([P1, P2, P3]);
    const priv0 = zombieSiegeEngine.getPrivateView(base, 'p1', [P1, P2, P3]);
    expect(priv0.myLane).toBe(0);
    expect(priv0.weaponInfo.id).toBe('pistol');
    expect(priv0.effectiveMag).toBe(12);
    expect(priv0.effectiveDamage).toBe(Math.round(24 * 1.45));
    expect(priv0.myDraftOptions).toEqual([]);
    expect(priv0.canPickPerk).toBe(false);
    expect(priv0.ascendCost).toBe(120);
    expect(priv0.ascendMaxed).toBe(false);
    expect(priv0.canAffordAscend).toBe(false);
    expect(priv0.canAffordBox).toBe(false);
    expect(priv0.hasAutoTurret).toBe(false);

    const priv1 = zombieSiegeEngine.getPrivateView(base, 'p2', [P1, P2, P3]);
    expect(priv1.myLane).toBe(1);
    const priv2 = zombieSiegeEngine.getPrivateView(base, 'p3', [P1, P2, P3]);
    expect(priv2.myLane).toBe(2);
    const unknown = zombieSiegeEngine.getPrivateView(base, 'ghost', [P1, P2, P3]);
    expect(unknown.me).toBeNull();
    expect(unknown.canPickPerk).toBe(false);

    const drafted = withPlayer(base, 'p1', { points: 250, perks: ['auto_turret'] });
    const rich = zombieSiegeEngine.getPrivateView(drafted, 'p1', [P1, P2, P3]);
    expect(rich.canAffordAscend).toBe(true);
    expect(rich.canAffordBox).toBe(true);
    expect(rich.hasAutoTurret).toBe(true);

    const pub = zombieSiegeEngine.getPublicView(base, [P1, P2, P3]);
    expect(pub.phase).toBe('WAVE');
    expect(pub.layout.lanes).toEqual(['Left', 'Center', 'Right']);
    expect(pub.players.p1).toEqual(base.players.p1);
    // Public view clones don't alias engine state.
    pub.zombies[0].hp = -1;
    expect(base.zombies[0].hp).not.toBe(-1);
  });

  it('keeps a full multi-wave co-op run coherent with only allowed SFX cues', () => {
    const rng = createSeededRng(321);
    const players = [P1, P2, P3];
    let state = makeState(players, { startBarricade: 150 }, 77);
    let steps = 0;

    while (state.phase !== 'FINISHED' && state.wave < 3 && steps < 3000) {
      steps++;
      if (state.phase === 'DRAFT') {
        let s = state;
        for (const id of state.playerOrder) {
          if (!s.draftPicks[id]) {
            const options = s.draftOptions[id] ?? [];
            const out = zombieSiegeEngine.reduce(
              s,
              { playerId: id, payload: { type: 'PICK_PERK', perkId: options[0] } },
              players,
              rng
            );
            expectAllowedSfx(out.sfx);
            s = out.state;
          }
        }
        state = s;
        continue;
      }

      // Keep players alive with occasional repairs; bots shoot the closest zombie.
      const actor = state.playerOrder[steps % state.playerOrder.length];
      const me = state.players[actor];
      if (me.ammo <= 0) {
        const out = zombieSiegeEngine.reduce(
          state,
          { playerId: actor, payload: { type: 'RELOAD' } },
          players,
          rng
        );
        expectAllowedSfx(out.sfx);
        state = out.state;
        continue;
      }
      if (state.barricade < 90 && me.points >= 25 && steps % 5 === 0) {
        const out = zombieSiegeEngine.reduce(
          state,
          { playerId: actor, payload: { type: 'REPAIR_BARRICADE' } },
          players,
          rng
        );
        expectAllowedSfx(out.sfx);
        state = out.state;
        continue;
      }
      const target = [...state.zombies].sort((a, b) => a.dist - b.dist)[0];
      if (!target) break;
      const out = zombieSiegeEngine.reduce(
        state,
        {
          playerId: actor,
          payload: {
            type: 'SHOOT',
            zombieId: target.id,
            aim: target.kind === 'juggernaut' ? 'head' : steps % 3 === 0 ? 'legs' : 'head'
          }
        },
        players,
        rng
      );
      expectAllowedSfx(out.sfx);
      state = out.state;
      if (steps % 7 === 0 && state.phase === 'WAVE') {
        const tickOut = zombieSiegeEngine.reduce(
          state,
          { playerId: state.playerOrder[0], payload: { type: 'TICK_WAVE' } },
          players,
          rng
        );
        expectAllowedSfx(tickOut.sfx);
        state = tickOut.state;
        if (state.phase === 'FINISHED' || state.phase === 'DRAFT') continue;
      }
    }

    expect(steps).toBeGreaterThan(0);
    expect(steps).toBeLessThan(3000);
    expect(state.wave).toBe(3);
    expect(state.bestWave).toBe(3);
    expect(state.zombies.some((z) => z.kind === 'juggernaut')).toBe(true);
    expect(state.players.p1.perks.length).toBeGreaterThanOrEqual(2);
  });
});
