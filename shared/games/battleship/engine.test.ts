import { describe, expect, it } from 'vitest';
import { createSeededRng, type EngineOutput } from '../../engine.ts';
import type { Player } from '../../protocol.ts';
import { battleshipEngine } from './engine.ts';
import { SHIPS, type BattleshipState } from './types.ts';

const PLAYERS: Player[] = [
  {
    id: 'p1',
    name: 'Radi',
    avatar: '🦊',
    color: '#22d3ee',
    connected: true,
    seatIndex: 0,
    joinedAt: 1
  },
  {
    id: 'p2',
    name: 'Kei',
    avatar: '🐉',
    color: '#fb7185',
    connected: true,
    seatIndex: 1,
    joinedAt: 2
  }
];

function setupReadyBattle(salvoMode = false, seed = 42) {
  const rng = createSeededRng(seed);
  let state = battleshipEngine.createInitialState(PLAYERS, { salvoMode }, rng).state;
  for (const p of PLAYERS) {
    state = battleshipEngine.reduce(
      state,
      { playerId: p.id, payload: { type: 'AUTO_PLACE' } },
      PLAYERS,
      rng
    ).state;
    state = battleshipEngine.reduce(
      state,
      { playerId: p.id, payload: { type: 'READY_FLEET' } },
      PLAYERS,
      rng
    ).state;
  }
  return { state, rng };
}

describe('battleshipEngine', () => {
  it('supports manual placement, clear, auto-place, and ready transition to BATTLE', () => {
    const rng = createSeededRng(10);
    let state = battleshipEngine.createInitialState(
      PLAYERS,
      battleshipEngine.defaultSettings,
      rng
    ).state;

    expect(state.phase).toBe('SETUP');

    // Manual placement for p1
    state = battleshipEngine.reduce(
      state,
      {
        playerId: 'p1',
        payload: { type: 'PLACE_SHIP', shipId: 'carrier', row: 0, col: 0, orientation: 'H' }
      },
      PLAYERS,
      rng
    ).state;
    expect(state.fleets.p1).toHaveLength(1);

    // Reject overlapping placement
    expect(() =>
      battleshipEngine.reduce(
        state,
        {
          playerId: 'p1',
          payload: { type: 'PLACE_SHIP', shipId: 'battleship', row: 0, col: 2, orientation: 'V' }
        },
        PLAYERS,
        rng
      )
    ).toThrow();

    // Reject out-of-bounds placement
    expect(() =>
      battleshipEngine.reduce(
        state,
        {
          playerId: 'p1',
          payload: { type: 'PLACE_SHIP', shipId: 'battleship', row: 0, col: 8, orientation: 'H' }
        },
        PLAYERS,
        rng
      )
    ).toThrow();

    // Reject READY_FLEET before all 5 ships placed
    expect(() =>
      battleshipEngine.reduce(
        state,
        { playerId: 'p1', payload: { type: 'READY_FLEET' } },
        PLAYERS,
        rng
      )
    ).toThrow();

    // Clear fleet
    state = battleshipEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'CLEAR_FLEET' } },
      PLAYERS,
      rng
    ).state;
    expect(state.fleets.p1).toHaveLength(0);

    // Auto-place both and ready
    for (const p of PLAYERS) {
      state = battleshipEngine.reduce(
        state,
        { playerId: p.id, payload: { type: 'AUTO_PLACE' } },
        PLAYERS,
        rng
      ).state;
      expect(state.fleets[p.id]).toHaveLength(SHIPS.length);

      state = battleshipEngine.reduce(
        state,
        { playerId: p.id, payload: { type: 'READY_FLEET' } },
        PLAYERS,
        rng
      ).state;
    }

    expect(state.phase).toBe('BATTLE');
    expect(state.currentPlayerId).toBe('p1');
  });

  it('STRICTLY isolates hidden state in getPublicView and getPrivateView', () => {
    const { state: initialBattle } = setupReadyBattle(false, 99);
    let state = initialBattle;

    // 1. Before any shots: getPublicView must have ALL EMPTY cells and zero sunkShips
    const pubBefore = battleshipEngine.getPublicView(state, PLAYERS);
    for (const p of PLAYERS) {
      const board = pubBefore.boards[p.id];
      expect(board.sunkShips).toEqual([]);
      expect(board.shipsRemaining).toBe(5);
      expect(board.hitsTaken).toBe(0);
      const flat = board.grid.flat();
      expect(flat.every((cell) => cell === 'EMPTY')).toBe(true);
    }

    // 2. Private view shows own ships, NEVER opponent's unhit ships
    const p1Priv = battleshipEngine.getPrivateView(state, 'p1', PLAYERS);
    const p1ShipCells = p1Priv.myFleetGrid.flat().filter((c) => c === 'SHIP');
    expect(p1ShipCells).toHaveLength(17);
    expect(p1Priv.myShotsGrid.flat().every((c) => c === 'EMPTY')).toBe(true);

    // 3. Partially hit p2's Carrier (only 1 of 5 cells): Carrier must NOT appear in sunkShips!
    const p2Carrier = state.fleets.p2.find((s) => s.id === 'carrier')!;
    const [firstR, firstC] = p2Carrier.cells[0];
    state = battleshipEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'FIRE_SHOT', row: firstR, col: firstC } },
      PLAYERS,
      createSeededRng(1)
    ).state;

    const pubPartial = battleshipEngine.getPublicView(state, PLAYERS);
    expect(pubPartial.boards.p2.grid[firstR][firstC]).toBe('HIT');
    expect(pubPartial.boards.p2.sunkShips).toEqual([]);
    expect(pubPartial.boards.p2.shipsRemaining).toBe(5);

    // Remaining 4 cells of p2's Carrier must still be EMPTY in public view & p1's myShotsGrid
    const p1PrivAfterPartial = battleshipEngine.getPrivateView(state, 'p1', PLAYERS);
    for (let i = 1; i < p2Carrier.cells.length; i++) {
      const [r, c] = p2Carrier.cells[i];
      expect(pubPartial.boards.p2.grid[r][c]).toBe('EMPTY');
      expect(p1PrivAfterPartial.myShotsGrid[r][c]).toBe('EMPTY');
    }
  });

  it('emits correct SFX cues on miss, hit, sink, and honors salvoMode', () => {
    // Test salvoMode = true (keep turn on hit)
    const { state: salvoStart, rng } = setupReadyBattle(true, 123);
    let state = salvoStart;

    const p2Destroyer = state.fleets.p2.find((s) => s.id === 'destroyer')!;
    // Find an empty water cell on p2's board
    const p2Occupied = new Set(
      state.fleets.p2.flatMap((s) => s.cells.map(([r, c]) => `${r},${c}`))
    );
    let waterCell: [number, number] = [0, 0];
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 10; c++) {
        if (!p2Occupied.has(`${r},${c}`)) {
          waterCell = [r, c];
          break;
        }
      }
    }

    // Hit 1st cell of destroyer -> 'capture', keeps turn in salvoMode
    const hit1 = battleshipEngine.reduce(
      state,
      {
        playerId: 'p1',
        payload: { type: 'FIRE_SHOT', row: p2Destroyer.cells[0][0], col: p2Destroyer.cells[0][1] }
      },
      PLAYERS,
      rng
    );
    state = hit1.state;
    expect(hit1.sfx).toEqual(['capture']);
    expect(state.currentPlayerId).toBe('p1');

    // Hit 2nd cell of destroyer -> 'explosion', ship sunk, keeps turn in salvoMode
    const hit2 = battleshipEngine.reduce(
      state,
      {
        playerId: 'p1',
        payload: { type: 'FIRE_SHOT', row: p2Destroyer.cells[1][0], col: p2Destroyer.cells[1][1] }
      },
      PLAYERS,
      rng
    );
    state = hit2.state;
    expect(hit2.sfx).toEqual(['explosion']);
    expect(state.currentPlayerId).toBe('p1');

    const pub = battleshipEngine.getPublicView(state, PLAYERS);
    expect(pub.boards.p2.sunkShips).toHaveLength(1);
    expect(pub.boards.p2.sunkShips[0].id).toBe('destroyer');
    expect(pub.boards.p2.shipsRemaining).toBe(4);

    // Miss -> 'hop' + 'turn', passes turn to p2
    const miss = battleshipEngine.reduce(
      state,
      { playerId: 'p1', payload: { type: 'FIRE_SHOT', row: waterCell[0], col: waterCell[1] } },
      PLAYERS,
      rng
    );
    expect(miss.sfx).toEqual(['hop', 'turn']);
    expect(miss.state.currentPlayerId).toBe('p2');
  });

  it('transitions to FINISHED and declares winner when all 5 enemy ships are sunk', () => {
    const { state: startState, rng } = setupReadyBattle(true, 77);
    let state = startState;

    const allP2Cells = state.fleets.p2.flatMap((s) => s.cells);
    expect(allP2Cells).toHaveLength(17);

    let lastOut: EngineOutput<BattleshipState> = { state };
    for (const [r, c] of allP2Cells) {
      lastOut = battleshipEngine.reduce(
        state,
        { playerId: 'p1', payload: { type: 'FIRE_SHOT', row: r, col: c } },
        PLAYERS,
        rng
      );
      state = lastOut.state;
    }

    expect(state.phase).toBe('FINISHED');
    expect(lastOut.sfx).toEqual(['explosion', 'win']);
    expect(battleshipEngine.getWinners?.(state)).toEqual(['p1']);
  });

  it('handles onForceSkip in SETUP/BATTLE and onPlayerRemoved cleanly without soft-locks', () => {
    const rng = createSeededRng(55);
    let state = battleshipEngine.createInitialState(
      PLAYERS,
      battleshipEngine.defaultSettings,
      rng
    ).state;

    // p1 places 1 ship, neither is ready -> force skip should auto-complete and start BATTLE
    state = battleshipEngine.reduce(
      state,
      {
        playerId: 'p1',
        payload: { type: 'PLACE_SHIP', shipId: 'destroyer', row: 0, col: 0, orientation: 'H' }
      },
      PLAYERS,
      rng
    ).state;

    state = battleshipEngine.onForceSkip!(state, PLAYERS, rng).state;
    expect(state.phase).toBe('BATTLE');
    expect(state.fleets.p1).toHaveLength(5);
    expect(state.fleets.p2).toHaveLength(5);
    expect(state.currentPlayerId).toBe('p1');

    // Force skip in BATTLE passes turn to p2
    state = battleshipEngine.onForceSkip!(state, PLAYERS, rng).state;
    expect(state.currentPlayerId).toBe('p2');

    // Removing p2 forfeits match to p1
    state = battleshipEngine.onPlayerRemoved!(state, 'p2', PLAYERS, rng).state;
    expect(state.phase).toBe('FINISHED');
    expect(battleshipEngine.getWinners?.(state)).toEqual(['p1']);
  });
});
