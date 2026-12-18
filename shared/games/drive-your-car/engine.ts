import type { GameEngineModule } from '../../engine.ts';
import type { Player, SfxCue } from '../../protocol.ts';
import {
  LANE_COUNT,
  TRACK_LENGTH,
  type CarPlayerState,
  type DriveAction,
  type DrivePrivateView,
  type DrivePublicView,
  type DriveSettings,
  type DriveState,
  type RoadTileKind
} from './types.ts';

function playerName(players: Player[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Driver';
}

function generateTrack(rng: () => number, hazardsEnabled: boolean): RoadTileKind[][] {
  const lanes: RoadTileKind[][] = Array.from({ length: LANE_COUNT }, () =>
    Array.from({ length: TRACK_LENGTH + 1 }, () => 'clear')
  );
  for (let pos = 3; pos < TRACK_LENGTH; pos++) {
    // Guarantee at least one pit stop midway across all lanes
    if (pos === 12) {
      for (let l = 0; l < LANE_COUNT; l++) lanes[l][pos] = 'pit';
      continue;
    }
    const specialLane = Math.floor(rng() * LANE_COUNT);
    const roll = rng();
    if (roll < 0.28) {
      lanes[specialLane][pos] = 'boost';
    } else if (roll < 0.56) {
      lanes[specialLane][pos] = 'fuel';
    } else if (hazardsEnabled && roll < 0.88) {
      lanes[specialLane][pos] = 'hazard';
    }
  }
  return lanes;
}

export const driveYourCarEngine: GameEngineModule<
  DriveState,
  DrivePublicView,
  DrivePrivateView,
  DriveAction,
  DriveSettings
> = {
  id: 'drive-your-car',
  name: 'Drive Your Car',
  tagline: '3-lane highway dice racer with turbo & hazards',
  description:
    'Pick your lane, manage fuel cans for +2 Turbo boosts, dodge oil slicks and cones, bump rivals back, and cross the checkered flag first.',
  category: 'board',
  accentColor: '#f97316',
  minPlayers: 2,
  maxPlayers: 4,
  defaultSettings: {
    hazardsEnabled: true
  },
  settingsSchema: [
    {
      key: 'hazardsEnabled',
      label: 'Road Hazards (Cones & Oil)',
      type: 'boolean'
    }
  ],

  createInitialState(players, settings, rng) {
    const order = players.map((p) => p.id);
    const cars: Record<string, CarPlayerState> = {};
    order.forEach((id, i) => {
      cars[id] = {
        playerId: id,
        lane: i % LANE_COUNT,
        pos: 0,
        fuel: 5,
        lastRoll: null,
        usedTurbo: false
      };
    });
    const hazardsEnabled = settings?.hazardsEnabled ?? true;
    return {
      state: {
        settings: { hazardsEnabled },
        phase: 'RACING',
        playerOrder: order,
        currentPlayerIndex: 0,
        lanes: generateTrack(rng, hazardsEnabled),
        cars,
        lastEventText: `Green flag! ${playerName(players, order[0])} leads off the line.`,
        winners: null
      },
      sfx: ['start', 'turn'],
      scheduleAlarmMs: null
    };
  },

  reduce(state, action, players, rng) {
    if (state.phase === 'FINISHED') throw new Error('Race already finished.');
    const curId = state.playerOrder[state.currentPlayerIndex];
    if (action.playerId !== curId) throw new Error('Not your turn.');
    if (action.payload.type !== 'DRIVE_TURN') throw new Error('Invalid move.');

    const lane = Math.max(0, Math.min(LANE_COUNT - 1, Math.round(action.payload.lane)));
    const next: DriveState = {
      ...state,
      cars: Object.fromEntries(
        Object.entries(state.cars).map(([k, v]) => [k, { ...v }])
      )
    };
    const car = next.cars[curId];
    const name = playerName(players, curId);

    car.lane = lane;
    const useTurbo = Boolean(action.payload.turbo && car.fuel > 0);
    if (useTurbo) car.fuel -= 1;
    car.usedTurbo = useTurbo;

    const die = Math.floor(rng() * 5) + 1; // 1..5 base keeps 24-tile track exciting
    car.lastRoll = die;
    const moveDist = die + (useTurbo ? 2 : 0);
    car.pos = Math.min(TRACK_LENGTH, car.pos + moveDist);

    const sfx: SfxCue[] = ['dice', 'hop'];
    const notes: string[] = [
      `${name} ${useTurbo ? 'TURBO ' : ''}rolled ${die}${useTurbo ? '+2' : ''} (Lane ${lane + 1})`
    ];

    if (car.pos >= TRACK_LENGTH) {
      next.phase = 'FINISHED';
      next.winners = [curId];
      next.lastEventText = `${notes.join(' • ')} — CHECKERED FLAG!`;
      return { state: next, sfx: ['win'] };
    }

    const tile = next.lanes[car.lane][car.pos];
    if (tile === 'fuel') {
      car.fuel = Math.min(6, car.fuel + 2);
      sfx.push('cash');
      notes.push('grabbed Fuel (+2)');
    } else if (tile === 'pit') {
      car.fuel = Math.min(6, car.fuel + 3);
      sfx.push('cash');
      notes.push('Pit Stop refuel (+3)');
    } else if (tile === 'boost') {
      car.pos = Math.min(TRACK_LENGTH, car.pos + 3);
      sfx.push('ladder');
      notes.push('hit a Boost Pad (+3!)');
    } else if (tile === 'hazard') {
      car.pos = Math.max(0, car.pos - 2);
      sfx.push('chute');
      notes.push('slid on a hazard (-2)');
    }

    if (car.pos >= TRACK_LENGTH) {
      next.phase = 'FINISHED';
      next.winners = [curId];
      next.lastEventText = `${notes.join(' • ')} — CHECKERED FLAG!`;
      return { state: next, sfx: ['win'] };
    }

    // Bump rival occupying the exact same spot
    for (const [otherId, other] of Object.entries(next.cars)) {
      if (otherId !== curId && other.lane === car.lane && other.pos === car.pos && other.pos > 0) {
        other.pos = Math.max(0, other.pos - 1);
        sfx.push('capture');
        notes.push(`bumped ${playerName(players, otherId)} back 1!`);
      }
    }

    next.currentPlayerIndex = (next.currentPlayerIndex + 1) % next.playerOrder.length;
    const nextId = next.playerOrder[next.currentPlayerIndex];
    next.lastEventText = `${notes.join(' • ')}. ${playerName(players, nextId)}'s turn.`;
    sfx.push('turn');
    return { state: next, sfx };
  },

  onForceSkip(state, players) {
    if (state.phase === 'FINISHED') return { state };
    const nextIdx = (state.currentPlayerIndex + 1) % state.playerOrder.length;
    return {
      state: {
        ...state,
        currentPlayerIndex: nextIdx,
        lastEventText: `Skipped turn. ${playerName(players, state.playerOrder[nextIdx])}'s turn.`
      },
      sfx: ['turn']
    };
  },

  onPlayerRemoved(state, removedId, players) {
    if (state.phase === 'FINISHED') return { state };
    const order = state.playerOrder.filter((id) => id !== removedId);
    if (order.length === 0) return { state };
    const cars = { ...state.cars };
    delete cars[removedId];
    if (order.length === 1) {
      return {
        state: {
          ...state,
          playerOrder: order,
          currentPlayerIndex: 0,
          cars,
          phase: 'FINISHED',
          winners: [order[0]],
          lastEventText: `${playerName(players, order[0])} wins by forfeit!`
        },
        sfx: ['win']
      };
    }
    const idx = state.currentPlayerIndex % order.length;
    return {
      state: {
        ...state,
        playerOrder: order,
        currentPlayerIndex: idx,
        cars,
        lastEventText: `Driver retired. ${playerName(players, order[idx])}'s turn.`
      },
      sfx: ['leave']
    };
  },

  getPublicView(state): DrivePublicView {
    return {
      phase: state.phase,
      playerOrder: [...state.playerOrder],
      currentPlayerId: state.playerOrder[state.currentPlayerIndex] ?? '',
      lanes: state.lanes,
      cars: state.cars,
      lastEventText: state.lastEventText,
      winners: state.winners
    };
  },

  getPrivateView(state, playerId): DrivePrivateView {
    const me = state.cars[playerId] ?? null;
    const isMyTurn =
      state.phase === 'RACING' && state.playerOrder[state.currentPlayerIndex] === playerId;
    const start = me ? me.pos + 1 : 1;
    const aheadTiles = state.lanes.map((lane) => lane.slice(start, start + 6));
    return {
      isMyTurn,
      me,
      canTurbo: Boolean(isMyTurn && me && me.fuel > 0),
      aheadTiles
    };
  },

  getWinners(state) {
    return state.winners;
  }
};
