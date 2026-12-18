import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { CROSSFIRE_MAPS, crossfireProtocolEngine, hasLineOfSight, MAP, SPAWN_POINTS } from './engine.ts';
import { isSolidTile, LOADOUTS, MAP_SIZE } from './types.ts';

const P: Player[] = [
  { id: 'p1', name: 'Alpha', avatar: '🦊', color: '#22d3ee', connected: true, seatIndex: 0, joinedAt: 1 },
  { id: 'p2', name: 'Bravo', avatar: '🐉', color: '#fb7185', connected: true, seatIndex: 1, joinedAt: 2 }
];

function assertNoNaN(value: unknown, path = 'root') {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `Non-finite number at ${path}: ${value}`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoNaN(item, `${path}[${idx}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, val] of Object.entries(value)) assertNoNaN(val, `${path}.${key}`);
  }
}

function setup(settings = crossfireProtocolEngine.defaultSettings, seed = 11) {
  const rng = createSeededRng(seed);
  let state = crossfireProtocolEngine.createInitialState(P, settings, rng).state;
  const move = (playerId: string, x: number, y: number, angle: number) => {
    state = crossfireProtocolEngine.reduce(
      state,
      { playerId, payload: { type: 'MOVE_POSE', x, y, angle } },
      P,
      rng
    ).state;
  };
  const act = (playerId: string, payload: any) => {
    return crossfireProtocolEngine.reduce(state, { playerId, payload }, P, rng).state;
  };
  return { rng, get state() { return state; }, setState: (s: typeof state) => { state = s; }, move, act };
}

describe('crossfireProtocolEngine', () => {
  it('initializes the 16x16 tactical map, spawns, and full loadout/ammo state', () => {
    const rng = createSeededRng(3);
    const out = crossfireProtocolEngine.createInitialState(P, crossfireProtocolEngine.defaultSettings, rng);
    const s = out.state;
    expect(crossfireProtocolEngine.id).toBe('crossfire-protocol');
    expect(crossfireProtocolEngine.category).toBe('party');
    expect(crossfireProtocolEngine.accentColor).toBe('#ef4444');
    expect(crossfireProtocolEngine.minPlayers).toBe(2);
    expect(crossfireProtocolEngine.maxPlayers).toBe(6);
    expect(MAP).toHaveLength(MAP_SIZE);
    for (const row of MAP) expect(row).toHaveLength(MAP_SIZE);
    expect(SPAWN_POINTS.length).toBeGreaterThanOrEqual(2);
    expect(LOADOUTS.assault.mag).toBe(24);
    expect(LOADOUTS.assault.damage).toBe(22);
    expect(LOADOUTS.shotgun.mag).toBe(6);
    expect(LOADOUTS.shotgun.damage).toBe(48);
    expect(LOADOUTS.smg.mag).toBe(32);
    expect(LOADOUTS.smg.damage).toBe(15);
    expect(LOADOUTS.sniper.mag).toBe(5);
    expect(LOADOUTS.sniper.damage).toBe(75);

    const pub = crossfireProtocolEngine.getPublicView(s, P);
    expect(CROSSFIRE_MAPS.some((m) => m.id === pub.mapId)).toBe(true);
    expect(pub.map).toHaveLength(MAP_SIZE);
    for (const row of pub.map) expect(row).toHaveLength(MAP_SIZE);
    expect(pub.mapRotationKills).toBe(10);
    expect(pub.nextMapRotateAt).toBe(10);
    expect(pub.scoreLimit).toBe(10);
    expect(pub.tracers).toEqual([]);
    expect(pub.killFeed).toEqual([]);
    expect(pub.phase).toBe('PLAYING');
    for (const id of ['p1', 'p2']) {
      const p = pub.players[id];
      expect(p.hp).toBe(100);
      expect(p.ammo).toBe(24);
      expect(p.loadout).toBe('assault');
      expect(p.alive).toBe(true);
      expect(p.kills).toBe(0);
      expect(p.deaths).toBe(0);
      expect(p.streak).toBe(0);
      expect(p.respawnAt).toBe(0);
      const tile = pub.map[Math.floor(p.y)][Math.floor(p.x)];
      expect(tile).toBe(3);
      expect(isSolidTile(tile)).toBe(false);
    }
    const priv = crossfireProtocolEngine.getPrivateView(s, 'p1', P);
    expect(priv.loadout).toBe('assault');
    expect(priv.ammo).toBe(24);
    expect(priv.hp).toBe(100);
    expect(priv.alive).toBe(true);
    assertNoNaN(s);
    assertNoNaN(pub);
    assertNoNaN(priv);
  });

  it('swaps loadouts with matching magazine sizes and rejects invalid loadouts', () => {
    const h = setup();
    let next = h.act('p1', { type: 'SELECT_LOADOUT', loadout: 'shotgun' });
    expect(next.players.p1.loadout).toBe('shotgun');
    expect(next.players.p1.ammo).toBe(6);
    next = crossfireProtocolEngine.reduce(
      next,
      { playerId: 'p1', payload: { type: 'SELECT_LOADOUT', loadout: 'sniper' } },
      P,
      h.rng
    ).state;
    expect(next.players.p1.loadout).toBe('sniper');
    expect(next.players.p1.ammo).toBe(5);
    expect(() =>
      crossfireProtocolEngine.reduce(
        next,
        { playerId: 'p1', payload: { type: 'SELECT_LOADOUT', loadout: 'bazooka' as any } },
        P,
        h.rng
      )
    ).toThrow();
  });

  it('clamps MOVE_POSE to open map cells and rejects non-finite poses', () => {
    const h = setup();
    h.move('p1', -50, 99, 7.5);
    const p = h.state.players.p1;
    expect(p.x).toBeGreaterThan(0);
    expect(p.x).toBeLessThan(MAP_SIZE);
    expect(p.y).toBeGreaterThan(0);
    expect(p.y).toBeLessThan(MAP_SIZE);
    expect(isSolidTile(h.state.map[Math.floor(p.y)][Math.floor(p.x)])).toBe(false);
    expect(Number.isFinite(p.angle)).toBe(true);
    expect(p.angle).toBeGreaterThanOrEqual(0);
    expect(p.angle).toBeLessThan(Math.PI * 2);

    // Attempt to walk straight into the central crate cluster at (7,7).
    h.move('p1', 7.5, 7.5, 0);
    expect(isSolidTile(h.state.map[Math.floor(h.state.players.p1.y)][Math.floor(h.state.players.p1.x)])).toBe(false);

    const before = h.state;
    expect(() =>
      crossfireProtocolEngine.reduce(
        before,
        { playerId: 'p1', payload: { type: 'MOVE_POSE', x: Number.NaN, y: 4, angle: 0 } },
        P,
        h.rng
      )
    ).toThrow();
    assertNoNaN(h.state);
  });

  it('raycasts fire damage, kills, kill feed, reload/respawn, and respects walls', () => {
    const h = setup({ scoreLimit: 10 }, 11);
    // Force Courtyard map for deterministic LOS coordinates in this unit test.
    h.setState({
      ...h.state,
      mapId: CROSSFIRE_MAPS[0].id,
      mapName: CROSSFIRE_MAPS[0].name,
      map: MAP.map((r) => [...r])
    });
    h.move('p1', 3.5, 6.5, 0);
    h.move('p2', 5.5, 6.5, Math.PI);
    expect(hasLineOfSight(MAP, 3.5, 6.5, 5.5, 6.5)).toBe(true);

    // Sniper: 75 dmg, 5-round magazine.
    // Force Courtyard map for deterministic LOS coordinates.
    h.setState({
      ...h.state,
      mapId: CROSSFIRE_MAPS[0].id,
      mapName: CROSSFIRE_MAPS[0].name,
      map: MAP.map((r) => [...r])
    });
    h.setState(h.act('p1', { type: 'SELECT_LOADOUT', loadout: 'sniper' }));

    // Shot through crate cover must miss.
    h.setState(h.act('p2', { type: 'SELECT_LOADOUT', loadout: 'assault' }));
    h.move('p2', 9.5, 7.5, Math.PI);
    h.move('p1', 5.5, 7.5, 0);
    expect(hasLineOfSight(MAP, 5.5, 7.5, 9.5, 7.5)).toBe(false);
    const miss = h.act('p1', { type: 'FIRE', targetX: 9.5, targetY: 7.5, hitPlayerId: 'p2' });
    expect(miss.players.p2.hp).toBe(100);
    expect(miss.players.p2.alive).toBe(true);
    expect(miss.players.p1.ammo).toBe(4);
    expect(miss.tracers).toHaveLength(1);
    h.setState(miss);

    // Clear sightline in row 6 courtyard: two sniper shots eliminate Bravo.
    h.move('p1', 3.5, 6.5, 0);
    h.move('p2', 5.5, 6.5, Math.PI);
    const hit1 = h.act('p1', { type: 'FIRE', targetX: 5.5, targetY: 6.5 });
    expect(hit1.players.p2.hp).toBe(25);
    expect(hit1.players.p1.kills).toBe(0);
    expect(hit1.tracers.length).toBeGreaterThanOrEqual(1);
    h.setState(hit1);

    const hit2 = h.act('p1', { type: 'FIRE', hitPlayerId: 'p2' });
    expect(hit2.players.p2.hp).toBe(0);
    expect(hit2.players.p2.alive).toBe(false);
    expect(hit2.players.p2.deaths).toBe(1);
    expect(hit2.players.p1.kills).toBe(1);
    expect(hit2.players.p1.streak).toBe(1);
    expect(hit2.killFeed.length).toBe(1);
    expect(hit2.killFeed[0]).toContain('Alpha');
    expect(hit2.killFeed[0]).toContain('Bravo');
    expect(hit2.phase).toBe('PLAYING');
    h.setState(hit2);

    expect(() => h.act('p2', { type: 'FIRE', targetX: 3.5, targetY: 6.5 })).toThrow();
    const reloaded = h.act('p1', { type: 'RELOAD' });
    expect(reloaded.players.p1.ammo).toBe(5);
    h.setState(reloaded);
    expect(() => h.act('p1', { type: 'RELOAD' })).toThrow();

    const respawned = h.act('p2', { type: 'RESPAWN' });
    expect(respawned.players.p2.alive).toBe(true);
    expect(respawned.players.p2.hp).toBe(100);
    expect(respawned.players.p2.ammo).toBe(24);
    expect(respawned.players.p2.respawnAt).toBe(0);
    expect(MAP[Math.floor(respawned.players.p2.y)][Math.floor(respawned.players.p2.x)]).toBe(3);
    h.setState(respawned);

    // Out-of-ammo guard: SMG with 32 rounds can fire until empty.
    h.setState(h.act('p1', { type: 'SELECT_LOADOUT', loadout: 'smg' }));
    let s = h.state;
    for (let i = 0; i < 32; i++) {
      s = crossfireProtocolEngine.reduce(
        s,
        { playerId: 'p1', payload: { type: 'FIRE', targetX: 14, targetY: 6.5 } },
        P,
        h.rng
      ).state;
    }
    expect(s.players.p1.ammo).toBe(0);
    expect(() =>
      crossfireProtocolEngine.reduce(
        s,
        { playerId: 'p1', payload: { type: 'FIRE', targetX: 14, targetY: 6.5 } },
        P,
        h.rng
      )
    ).toThrow();
    assertNoNaN(s);
  });

  it('ends the match at scoreLimit and supports BOT_TICK auto-respawn', () => {
    const h = setup({ scoreLimit: 1 });
    // Force Courtyard map for deterministic LOS coordinates.
    h.setState({
      ...h.state,
      mapId: CROSSFIRE_MAPS[0].id,
      mapName: CROSSFIRE_MAPS[0].name,
      map: MAP.map((r) => [...r])
    });
    h.setState(h.act('p1', { type: 'SELECT_LOADOUT', loadout: 'sniper' }));
    h.move('p1', 3.5, 6.5, 0);
    h.move('p2', 5.5, 6.5, Math.PI);
    h.setState(h.act('p1', { type: 'FIRE', targetX: 5.5, targetY: 6.5 }));
    const finisher = h.act('p1', { type: 'FIRE', targetX: 5.5, targetY: 6.5 });
    expect(finisher.phase).toBe('FINISHED');
    expect(finisher.winners).toEqual(['p1']);
    expect(crossfireProtocolEngine.getWinners?.(finisher)).toEqual(['p1']);
    const pub = crossfireProtocolEngine.getPublicView(finisher, P);
    expect(pub.winners).toEqual(['p1']);
    expect(pub.phase).toBe('FINISHED');
    expect(() => h.act('p2', { type: 'RESPAWN' })).toThrow();

    // BOT_TICK advances dead players back into play after their delay and never NaNs.
    const h2 = setup({ scoreLimit: 10 });
    h2.setState({
      ...h2.state,
      mapId: CROSSFIRE_MAPS[0].id,
      mapName: CROSSFIRE_MAPS[0].name,
      map: MAP.map((r) => [...r])
    });
    h2.setState(h2.act('p1', { type: 'SELECT_LOADOUT', loadout: 'sniper' }));
    h2.move('p1', 3.5, 6.5, 0);
    h2.move('p2', 5.5, 6.5, Math.PI);
    h2.setState(h2.act('p1', { type: 'FIRE', targetX: 5.5, targetY: 6.5 }));
    h2.setState(h2.act('p1', { type: 'FIRE', targetX: 5.5, targetY: 6.5 }));
    expect(h2.state.players.p2.alive).toBe(false);
    let tickState = h2.state;
    for (let i = 0; i < 20; i++) {
      tickState = crossfireProtocolEngine.reduce(
        tickState,
        { playerId: 'p1', payload: { type: 'BOT_TICK' } },
        P,
        h2.rng
      ).state;
    }
    expect(tickState.players.p2.alive).toBe(true);
    expect(tickState.players.p2.hp).toBe(100);
    assertNoNaN(tickState);
    assertNoNaN(crossfireProtocolEngine.getPublicView(tickState, P));
  });

  it('validates all 5 maps and rotates to a different map on kill milestone', () => {
    expect(CROSSFIRE_MAPS.length).toBeGreaterThanOrEqual(5);
    for (const m of CROSSFIRE_MAPS) {
      expect(m.grid).toHaveLength(MAP_SIZE);
      for (const row of m.grid) expect(row).toHaveLength(MAP_SIZE);
      expect(m.spawns.length).toBeGreaterThanOrEqual(6);
      for (const sp of m.spawns) {
        expect(isSolidTile(m.grid[Math.floor(sp.y)][Math.floor(sp.x)])).toBe(false);
      }
    }

    const h = setup({ scoreLimit: 15, mapRotateKills: 1 }, 7);
    const startMapId = h.state.mapId;
    h.setState({
      ...h.state,
      mapId: CROSSFIRE_MAPS[0].id,
      mapName: CROSSFIRE_MAPS[0].name,
      map: MAP.map((r) => [...r])
    });
    expect(startMapId).toBeTruthy();
    h.setState(h.act('p1', { type: 'SELECT_LOADOUT', loadout: 'sniper' }));
    h.move('p1', 3.5, 6.5, 0);
    h.move('p2', 5.5, 6.5, Math.PI);
    h.setState(h.act('p1', { type: 'FIRE', targetX: 5.5, targetY: 6.5 }));
    const rotated = h.act('p1', { type: 'FIRE', targetX: 5.5, targetY: 6.5 });
    expect(rotated.phase).toBe('PLAYING');
    expect(rotated.mapId).not.toBe(CROSSFIRE_MAPS[0].id);
    expect(rotated.nextMapRotateAt).toBe(2);
    expect(rotated.players.p1.alive).toBe(true);
    expect(rotated.players.p2.alive).toBe(true);
    expect(rotated.players.p1.hp).toBe(100);
    expect(rotated.players.p2.hp).toBe(100);
    for (const id of ['p1', 'p2']) {
      const p = rotated.players[id];
      expect(isSolidTile(rotated.map[Math.floor(p.y)][Math.floor(p.x)])).toBe(false);
    }
    expect(rotated.lastEventText).toContain('MAP ROTATED');
  });
});
