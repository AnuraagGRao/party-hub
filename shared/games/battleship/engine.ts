import type { EngineOutput, GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  GRID_SIZE,
  SHIPS,
  type BattleshipAction,
  type BattleshipPrivateView,
  type BattleshipPublicView,
  type BattleshipSettings,
  type BattleshipState,
  type Orientation,
  type PlacedShip,
  type PrivateFleetCell,
  type PrivateShotCell,
  type PublicBoardView,
  type PublicCellMark,
  type PublicSunkShip,
  type ShipId,
  type ShipSpec
} from './types.ts';

function createEmptyGrid<T>(fill: T): T[][] {
  return Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => fill)
  );
}

function cloneGrid<T>(grid: T[][]): T[][] {
  return grid.map((row) => [...row]);
}

function isValidCoord(n: number): boolean {
  return Number.isInteger(n) && n >= 0 && n < GRID_SIZE;
}

function coordLabel(row: number, col: number): string {
  const colChar = String.fromCharCode(65 + col);
  return `${colChar}${row + 1}`;
}

function playerDisplayName(players: Player[], playerId: string): string {
  return players.find((p) => p.id === playerId)?.name ?? 'Commander';
}

export function computeShipCells(
  row: number,
  col: number,
  length: number,
  orientation: Orientation
): [number, number][] | null {
  if (!isValidCoord(row) || !isValidCoord(col)) return null;
  const cells: [number, number][] = [];
  for (let i = 0; i < length; i++) {
    const r = orientation === 'V' ? row + i : row;
    const c = orientation === 'H' ? col + i : col;
    if (!isValidCoord(r) || !isValidCoord(c)) return null;
    cells.push([r, c]);
  }
  return cells;
}

function cellsOverlap(
  cells: [number, number][],
  existingFleet: PlacedShip[],
  ignoreShipId?: ShipId
): boolean {
  const occupied = new Set<string>();
  for (const ship of existingFleet) {
    if (ignoreShipId && ship.id === ignoreShipId) continue;
    for (const [r, c] of ship.cells) {
      occupied.add(`${r},${c}`);
    }
  }
  return cells.some(([r, c]) => occupied.has(`${r},${c}`));
}

function getAllValidPlacements(
  spec: ShipSpec,
  existingFleet: PlacedShip[]
): PlacedShip[] {
  const placements: PlacedShip[] = [];
  const orientations: Orientation[] = ['H', 'V'];
  for (const orientation of orientations) {
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const cells = computeShipCells(r, c, spec.length, orientation);
        if (!cells) continue;
        if (!cellsOverlap(cells, existingFleet)) {
          placements.push({
            id: spec.id,
            name: spec.name,
            length: spec.length,
            row: r,
            col: c,
            orientation,
            cells
          });
        }
      }
    }
  }
  return placements;
}

function placeShipRandomly(
  spec: ShipSpec,
  existingFleet: PlacedShip[],
  rng: () => number
): PlacedShip | null {
  for (let attempt = 0; attempt < 150; attempt++) {
    const orientation: Orientation = rng() < 0.5 ? 'H' : 'V';
    const maxR = orientation === 'V' ? GRID_SIZE - spec.length + 1 : GRID_SIZE;
    const maxC = orientation === 'H' ? GRID_SIZE - spec.length + 1 : GRID_SIZE;
    const row = Math.floor(rng() * maxR);
    const col = Math.floor(rng() * maxC);
    const cells = computeShipCells(row, col, spec.length, orientation);
    if (cells && !cellsOverlap(cells, existingFleet)) {
      return {
        id: spec.id,
        name: spec.name,
        length: spec.length,
        row,
        col,
        orientation,
        cells
      };
    }
  }

  const valid = getAllValidPlacements(spec, existingFleet);
  if (valid.length === 0) return null;
  return valid[Math.floor(rng() * valid.length)];
}

export function generateRandomFleet(rng: () => number): PlacedShip[] {
  for (let retry = 0; retry < 10; retry++) {
    const fleet: PlacedShip[] = [];
    let ok = true;
    for (const spec of SHIPS) {
      const placed = placeShipRandomly(spec, fleet, rng);
      if (!placed) {
        ok = false;
        break;
      }
      fleet.push(placed);
    }
    if (ok) return fleet;
  }

  // Deterministic fallback layout (guaranteed valid on 10x10)
  return SHIPS.map((spec, idx) => {
    const row = idx * 2;
    const cells = computeShipCells(row, 0, spec.length, 'H')!;
    return {
      id: spec.id,
      name: spec.name,
      length: spec.length,
      row,
      col: 0,
      orientation: 'H',
      cells
    };
  });
}

function autoCompleteFleet(
  existingFleet: PlacedShip[],
  rng: () => number
): PlacedShip[] {
  const placedIds = new Set(existingFleet.map((s) => s.id));
  const missing = SHIPS.filter((s) => !placedIds.has(s.id));
  if (missing.length === 0) return existingFleet;

  const nextFleet = [...existingFleet];
  for (const spec of missing) {
    const placed = placeShipRandomly(spec, nextFleet, rng);
    if (!placed) {
      return generateRandomFleet(rng);
    }
    nextFleet.push(placed);
  }
  return nextFleet;
}

function isShipSunk(ship: PlacedShip, shotsGrid: PublicCellMark[][]): boolean {
  return ship.cells.every(([r, c]) => shotsGrid[r][c] === 'HIT');
}

function getSunkShips(
  fleet: PlacedShip[],
  shotsGrid: PublicCellMark[][]
): PublicSunkShip[] {
  return fleet
    .filter((ship) => isShipSunk(ship, shotsGrid))
    .map((ship) => ({
      id: ship.id,
      name: ship.name,
      length: ship.length,
      cells: ship.cells.map(([r, c]) => [r, c] as [number, number])
    }));
}

function areAllShipsSunk(
  fleet: PlacedShip[],
  shotsGrid: PublicCellMark[][]
): boolean {
  return fleet.length === SHIPS.length && fleet.every((ship) => isShipSunk(ship, shotsGrid));
}

function buildPublicBoard(
  fleet: PlacedShip[],
  shotsGrid: PublicCellMark[][]
): PublicBoardView {
  const sunkShips = getSunkShips(fleet, shotsGrid);
  let hitsTaken = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (shotsGrid[r][c] === 'HIT') hitsTaken++;
    }
  }
  return {
    grid: cloneGrid(shotsGrid),
    sunkShips,
    shipsRemaining: SHIPS.length - sunkShips.length,
    hitsTaken,
    placedCount: fleet.length
  };
}

export const battleshipEngine: GameEngineModule<
  BattleshipState,
  BattleshipPublicView,
  BattleshipPrivateView,
  BattleshipAction,
  BattleshipSettings
> = {
  id: 'battleship',
  name: 'Neon Battleship',
  tagline: 'Hide your fleet. Lock radar. Sink the armada.',
  description:
    'Classic 10x10 naval warfare for 2 commanders. Deploy 5 stealth ships on your phone and trade precision strikes on the big screen.',
  category: 'board',
  accentColor: '#38bdf8',
  minPlayers: 2,
  maxPlayers: 2,
  defaultSettings: {
    salvoMode: false
  },
  settingsSchema: [
    {
      key: 'salvoMode',
      label: 'Salvo Mode (Keep Turn on Hit)',
      type: 'boolean'
    }
  ],

  createInitialState(players, settings) {
    const ordered = [...players].sort((a, b) => a.seatIndex - b.seatIndex).slice(0, 2);
    const playerOrder = ordered.map((p) => p.id);
    const fleets: Record<string, PlacedShip[]> = {};
    const ready: Record<string, boolean> = {};
    const shotsReceived: Record<string, PublicCellMark[][]> = {};

    for (const id of playerOrder) {
      fleets[id] = [];
      ready[id] = false;
      shotsReceived[id] = createEmptyGrid<PublicCellMark>('EMPTY');
    }

    return {
      state: {
        phase: 'SETUP',
        settings: {
          salvoMode: Boolean(settings?.salvoMode)
        },
        playerOrder,
        currentPlayerId: playerOrder[0] ?? '',
        fleets,
        ready,
        shotsReceived,
        lastShot: null,
        lastEventText: 'Deploy your fleet! Place all 5 ships and tap Ready.',
        turnCount: 0,
        winnerId: null
      },
      sfx: ['start'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players, rng): EngineOutput<BattleshipState> {
    if (state.phase === 'FINISHED') {
      throw new Error('The battle is already over.');
    }

    const { playerId, payload } = action;
    if (!state.playerOrder.includes(playerId)) {
      throw new Error('You are not a player in this match.');
    }

    const actorName = playerDisplayName(players, playerId);

    if (state.phase === 'SETUP') {
      if (state.ready[playerId]) {
        throw new Error('Your fleet is already locked in!');
      }

      const currentFleet = state.fleets[playerId] ?? [];

      if (payload.type === 'PLACE_SHIP') {
        const spec = SHIPS.find((s) => s.id === payload.shipId);
        if (!spec) {
          throw new Error('Unknown ship type.');
        }
        const cells = computeShipCells(
          payload.row,
          payload.col,
          spec.length,
          payload.orientation
        );
        if (!cells) {
          throw new Error('Ship placement goes outside the 10x10 radar grid.');
        }
        if (cellsOverlap(cells, currentFleet, spec.id)) {
          throw new Error('Ships cannot overlap each other.');
        }

        const nextShip: PlacedShip = {
          id: spec.id,
          name: spec.name,
          length: spec.length,
          row: payload.row,
          col: payload.col,
          orientation: payload.orientation,
          cells
        };

        const filtered = currentFleet.filter((s) => s.id !== spec.id);
        const nextFleet = [...filtered, nextShip];

        return {
          state: {
            ...state,
            fleets: {
              ...state.fleets,
              [playerId]: nextFleet
            }
          },
          sfx: ['card_play']
        };
      }

      if (payload.type === 'REMOVE_SHIP') {
        const nextFleet = currentFleet.filter((s) => s.id !== payload.shipId);
        return {
          state: {
            ...state,
            fleets: {
              ...state.fleets,
              [playerId]: nextFleet
            }
          }
        };
      }

      if (payload.type === 'CLEAR_FLEET') {
        return {
          state: {
            ...state,
            fleets: {
              ...state.fleets,
              [playerId]: []
            }
          }
        };
      }

      if (payload.type === 'AUTO_PLACE') {
        const nextFleet = generateRandomFleet(rng);
        return {
          state: {
            ...state,
            fleets: {
              ...state.fleets,
              [playerId]: nextFleet
            }
          },
          sfx: ['card_play']
        };
      }

      if (payload.type === 'READY_FLEET') {
        if (currentFleet.length !== SHIPS.length) {
          throw new Error('Place all 5 ships before locking in your fleet.');
        }
        const nextReady = {
          ...state.ready,
          [playerId]: true
        };
        const allReady = state.playerOrder.every((id) => nextReady[id]);

        if (allReady) {
          const firstPlayer = state.playerOrder[0] ?? playerId;
          const firstName = playerDisplayName(players, firstPlayer);
          return {
            state: {
              ...state,
              ready: nextReady,
              phase: 'BATTLE',
              currentPlayerId: firstPlayer,
              lastEventText: `All fleets deployed! ${firstName} fires first!`
            },
            sfx: ['start', 'turn']
          };
        }

        return {
          state: {
            ...state,
            ready: nextReady,
            lastEventText: `${actorName} locked in their fleet! Waiting for opponent.`
          },
          sfx: ['defuse']
        };
      }

      throw new Error('Invalid action during fleet setup.');
    }

    // BATTLE phase
    if (payload.type !== 'FIRE_SHOT') {
      throw new Error('Invalid action during battle.');
    }

    if (state.currentPlayerId !== playerId) {
      throw new Error('Wait for your turn to fire!');
    }

    const { row, col } = payload;
    if (!isValidCoord(row) || !isValidCoord(col)) {
      throw new Error('Target coordinates out of bounds.');
    }

    const targetId = state.playerOrder.find((id) => id !== playerId);
    if (!targetId) {
      throw new Error('No opponent found.');
    }

    const targetShots = state.shotsReceived[targetId];
    if (targetShots[row][col] !== 'EMPTY') {
      throw new Error('You already fired at that coordinate!');
    }

    const targetFleet = state.fleets[targetId] ?? [];
    const targetName = playerDisplayName(players, targetId);
    const nextTargetShots = cloneGrid(targetShots);

    const hitShip = targetFleet.find((ship) =>
      ship.cells.some(([r, c]) => r === row && c === col)
    );

    if (!hitShip) {
      nextTargetShots[row][col] = 'MISS';
      return {
        state: {
          ...state,
          currentPlayerId: targetId,
          shotsReceived: {
            ...state.shotsReceived,
            [targetId]: nextTargetShots
          },
          lastShot: {
            shooterId: playerId,
            targetId,
            row,
            col,
            hit: false
          },
          lastEventText: `${actorName} fired at ${coordLabel(row, col)} — Splash! Miss.`,
          turnCount: state.turnCount + 1
        },
        sfx: ['hop', 'turn']
      };
    }

    nextTargetShots[row][col] = 'HIT';
    const sunkNow = isShipSunk(hitShip, nextTargetShots);
    const allSunk = areAllShipsSunk(targetFleet, nextTargetShots);

    if (allSunk) {
      return {
        state: {
          ...state,
          phase: 'FINISHED',
          winnerId: playerId,
          shotsReceived: {
            ...state.shotsReceived,
            [targetId]: nextTargetShots
          },
          lastShot: {
            shooterId: playerId,
            targetId,
            row,
            col,
            hit: true,
            sunkShipId: hitShip.id,
            sunkShipName: hitShip.name
          },
          lastEventText: `${actorName} sank ${targetName}'s ${hitShip.name} at ${coordLabel(row, col)} and won the battle!`,
          turnCount: state.turnCount + 1
        },
        sfx: ['explosion', 'win'],
        scheduleAlarmMs: null
      };
    }

    const keepTurn = state.settings.salvoMode;
    const nextPlayerId = keepTurn ? playerId : targetId;
    const sfx: SfxCue[] = sunkNow
      ? keepTurn
        ? ['explosion']
        : ['explosion', 'turn']
      : keepTurn
        ? ['capture']
        : ['capture', 'turn'];

    const eventText = sunkNow
      ? `${actorName} sank ${targetName}'s ${hitShip.name} at ${coordLabel(row, col)}!${keepTurn ? ' Salvo bonus shot!' : ''}`
      : `${actorName} scored a direct hit at ${coordLabel(row, col)}!${keepTurn ? ' Salvo bonus shot!' : ''}`;

    return {
      state: {
        ...state,
        currentPlayerId: nextPlayerId,
        shotsReceived: {
          ...state.shotsReceived,
          [targetId]: nextTargetShots
        },
        lastShot: {
          shooterId: playerId,
          targetId,
          row,
          col,
          hit: true,
          sunkShipId: sunkNow ? hitShip.id : undefined,
          sunkShipName: sunkNow ? hitShip.name : undefined
        },
        lastEventText: eventText,
        turnCount: state.turnCount + 1
      },
      sfx
    };
  },

  onForceSkip(state, players, rng): EngineOutput<BattleshipState> {
    if (state.phase === 'FINISHED') return { state };

    if (state.phase === 'SETUP') {
      const nextFleets = { ...state.fleets };
      const nextReady = { ...state.ready };
      for (const pid of state.playerOrder) {
        if (!nextReady[pid]) {
          nextFleets[pid] = autoCompleteFleet(nextFleets[pid] ?? [], rng);
          nextReady[pid] = true;
        }
      }
      const firstPlayer = state.playerOrder[0] ?? state.currentPlayerId;
      const firstName = playerDisplayName(players, firstPlayer);
      return {
        state: {
          ...state,
          fleets: nextFleets,
          ready: nextReady,
          phase: 'BATTLE',
          currentPlayerId: firstPlayer,
          lastEventText: `Unready fleets auto-deployed! ${firstName} fires first!`
        },
        sfx: ['start', 'turn']
      };
    }

    // BATTLE: pass turn to opponent
    const targetId =
      state.playerOrder.find((id) => id !== state.currentPlayerId) ??
      state.currentPlayerId;
    const skippedName = playerDisplayName(players, state.currentPlayerId);
    const nextName = playerDisplayName(players, targetId);

    return {
      state: {
        ...state,
        currentPlayerId: targetId,
        lastEventText: `${skippedName}'s turn skipped. Up next: ${nextName}!`,
        turnCount: state.turnCount + 1
      },
      sfx: ['turn']
    };
  },

  onPlayerRemoved(state, removedPlayerId, players): EngineOutput<BattleshipState> {
    if (state.phase === 'FINISHED') return { state };
    if (!state.playerOrder.includes(removedPlayerId)) return { state };

    const remaining = state.playerOrder.filter((id) => id !== removedPlayerId);
    const sole = remaining[0] ?? null;
    return {
      state: {
        ...state,
        phase: 'FINISHED',
        winnerId: sole,
        lastEventText: sole
          ? `${playerDisplayName(players, sole)} wins by forfeit!`
          : 'Match ended.'
      },
      sfx: sole ? ['win'] : [],
      scheduleAlarmMs: null
    };
  },

  getPublicView(state): BattleshipPublicView {
    const boards: Record<string, PublicBoardView> = {};
    for (const pid of state.playerOrder) {
      boards[pid] = buildPublicBoard(
        state.fleets[pid] ?? [],
        state.shotsReceived[pid] ?? createEmptyGrid<PublicCellMark>('EMPTY')
      );
    }

    return {
      phase: state.phase,
      salvoMode: state.settings.salvoMode,
      playerOrder: [...state.playerOrder],
      currentPlayerId: state.currentPlayerId,
      ready: { ...state.ready },
      boards,
      lastShot: state.lastShot ? { ...state.lastShot } : null,
      lastEventText: state.lastEventText,
      turnCount: state.turnCount,
      winnerId: state.winnerId
    };
  },

  getPrivateView(state, playerId): BattleshipPrivateView {
    const myShips = (state.fleets[playerId] ?? []).map((s) => ({
      ...s,
      cells: s.cells.map(([r, c]) => [r, c] as [number, number])
    }));
    const myReceived =
      state.shotsReceived[playerId] ?? createEmptyGrid<PublicCellMark>('EMPTY');
    const myFleetGrid: PrivateFleetCell[][] = createEmptyGrid<PrivateFleetCell>('WATER');

    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (myReceived[r][c] === 'MISS') {
          myFleetGrid[r][c] = 'MISS';
        }
      }
    }

    for (const ship of myShips) {
      const sunk = isShipSunk(ship, myReceived);
      for (const [r, c] of ship.cells) {
        if (myReceived[r][c] === 'HIT') {
          myFleetGrid[r][c] = sunk ? 'SUNK' : 'HIT';
        } else {
          myFleetGrid[r][c] = 'SHIP';
        }
      }
    }

    const opponentId = state.playerOrder.find((id) => id !== playerId) ?? null;
    const oppReceived = opponentId
      ? state.shotsReceived[opponentId] ?? createEmptyGrid<PublicCellMark>('EMPTY')
      : createEmptyGrid<PublicCellMark>('EMPTY');
    const oppFleet = opponentId ? state.fleets[opponentId] ?? [] : [];
    const opponentSunkShips = getSunkShips(oppFleet, oppReceived);

    const myShotsGrid: PrivateShotCell[][] = oppReceived.map((row) =>
      row.map((cell) => cell as PrivateShotCell)
    );
    for (const sunk of opponentSunkShips) {
      for (const [r, c] of sunk.cells) {
        myShotsGrid[r][c] = 'SUNK';
      }
    }

    const isMyTurn =
      state.phase === 'SETUP'
        ? !state.ready[playerId]
        : state.phase === 'BATTLE'
          ? state.currentPlayerId === playerId
          : false;

    return {
      phase: state.phase,
      isMyTurn,
      myReady: Boolean(state.ready[playerId]),
      opponentId,
      myShips,
      myFleetGrid,
      myShotsGrid,
      opponentSunkShips,
      canFire: state.phase === 'BATTLE' && state.currentPlayerId === playerId
    };
  },

  getWinners(state) {
    return state.winnerId ? [state.winnerId] : null;
  }
};
