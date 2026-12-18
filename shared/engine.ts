import type { Player, SettingField, SfxCue } from './protocol.ts';

export interface EngineOutput<TState> {
  state: TState;
  sfx?: SfxCue[];
  /** Relative alarm delay in ms from now; null clears pending alarm; undefined leaves existing alarm untouched. */
  scheduleAlarmMs?: number | null;
}

export interface GameEngineModule<
  TState = any,
  TPublic = any,
  TPrivate = any,
  TAction = any,
  TSettings = any
> {
  id: string;
  name: string;
  tagline: string;
  description: string;
  category: 'board' | 'card' | 'social' | 'party';
  accentColor: string;
  minPlayers: number;
  maxPlayers: number;
  defaultSettings: TSettings;
  settingsSchema: SettingField[];
  createInitialState: (
    players: Player[],
    settings: TSettings,
    rng: () => number
  ) => EngineOutput<TState>;
  reduce: (
    state: TState,
    action: { playerId: string; payload: TAction },
    players: Player[],
    rng: () => number
  ) => EngineOutput<TState>;
  onTimer?: (
    state: TState,
    players: Player[],
    rng: () => number
  ) => EngineOutput<TState>;
  onPlayerRemoved?: (
    state: TState,
    removedPlayerId: string,
    players: Player[],
    rng: () => number
  ) => EngineOutput<TState>;
  onForceSkip?: (
    state: TState,
    players: Player[],
    rng: () => number
  ) => EngineOutput<TState>;
  getPublicView: (state: TState, players: Player[]) => TPublic;
  getPrivateView: (state: TState, playerId: string, players: Player[]) => TPrivate;
  getWinners?: (state: TState) => string[] | null;
}

export function createSeededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
