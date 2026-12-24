export type RoomStatus = 'LOBBY' | 'IN_GAME' | 'GAME_OVER';

export type SfxCue =
  | 'join'
  | 'leave'
  | 'start'
  | 'dice'
  | 'hop'
  | 'capture'
  | 'ladder'
  | 'chute'
  | 'card_play'
  | 'card_draw'
  | 'nope'
  | 'bomb_tick'
  | 'explosion'
  | 'defuse'
  | 'cash'
  | 'turn'
  | 'reveal'
  | 'vote'
  | 'tick'
  | 'win'
  | 'error';

export interface PlayerColorOption {
  id: string;
  label: string;
  hex: string;
  glow: string;
}

export const PLAYER_COLORS: PlayerColorOption[] = [
  { id: 'cyan', label: 'Cyan', hex: '#22d3ee', glow: 'rgba(34, 211, 238, 0.4)' },
  { id: 'rose', label: 'Rose', hex: '#fb7185', glow: 'rgba(251, 113, 133, 0.4)' },
  { id: 'amber', label: 'Amber', hex: '#fbbf24', glow: 'rgba(251, 191, 36, 0.4)' },
  { id: 'emerald', label: 'Emerald', hex: '#34d399', glow: 'rgba(52, 211, 153, 0.4)' },
  { id: 'violet', label: 'Violet', hex: '#a78bfa', glow: 'rgba(167, 139, 250, 0.4)' },
  { id: 'orange', label: 'Orange', hex: '#fb923c', glow: 'rgba(251, 146, 60, 0.4)' },
  { id: 'pink', label: 'Pink', hex: '#f472b6', glow: 'rgba(244, 114, 182, 0.4)' },
  { id: 'lime', label: 'Lime', hex: '#a3e635', glow: 'rgba(163, 230, 53, 0.4)' },
  { id: 'sky', label: 'Cobalt', hex: '#60a5fa', glow: 'rgba(96, 165, 250, 0.4)' },
  { id: 'red', label: 'Crimson', hex: '#f87171', glow: 'rgba(248, 113, 113, 0.4)' },
  { id: 'teal', label: 'Teal', hex: '#2dd4bf', glow: 'rgba(45, 212, 191, 0.4)' },
  { id: 'indigo', label: 'Indigo', hex: '#818cf8', glow: 'rgba(129, 140, 248, 0.4)' }
];

/**
 * Returns a unique player color hex not already used by another player.
 * Keeps requestedColor when available; otherwise selects the first unused palette entry.
 */
export function pickUniqueColor(
  requestedColor: string | undefined,
  takenColors: Iterable<string>
): string {
  const taken = new Set(Array.from(takenColors, (c) => c.toLowerCase()));
  if (requestedColor && !taken.has(requestedColor.toLowerCase())) {
    return requestedColor;
  }
  const free = PLAYER_COLORS.find((c) => !taken.has(c.hex.toLowerCase()));
  return free?.hex ?? requestedColor ?? PLAYER_COLORS[0].hex;
}

export const PLAYER_AVATARS = [
  '🦊',
  '🐉',
  '👾',
  '⚡',
  '🎭',
  '🦈',
  '🦉',
  '🔥',
  '👑',
  '🐙',
  '🐺',
  '🦄',
  '🐼',
  '🐸',
  '🚀',
  '💎'
];

export type BotDifficulty = 'easy' | 'normal' | 'smart';
export type BotPersonality = 'aggressive' | 'cautious' | 'chaotic' | 'strategist';

export interface Player {
  id: string;
  name: string;
  avatar: string;
  color: string;
  connected: boolean;
  seatIndex: number;
  joinedAt: number;
  isBot?: boolean;
  botPersonality?: BotPersonality;
}

export interface SettingField {
  key: string;
  label: string;
  type: 'boolean' | 'select' | 'number';
  options?: { label: string; value: string | number | boolean }[];
  min?: number;
  max?: number;
}

export interface RoomMeta {
  code: string;
  status: RoomStatus;
  selectedGameId: string;
  vipPlayerId: string | null;
  settingsByGame: Record<string, Record<string, any>>;
  botDifficulty?: BotDifficulty;
  winsByPlayer?: Record<string, number>;
  createdAt: number;
  alarmAt: number | null;
}

export interface GameCatalogMeta {
  id: string;
  name: string;
  tagline: string;
  description: string;
  category: 'board' | 'card' | 'social' | 'party';
  accentColor: string;
  minPlayers: number;
  maxPlayers: number;
  defaultSettings: Record<string, any>;
  settingsSchema: SettingField[];
}

export type ClientMessage =
  | { type: 'JOIN_HOST'; hostToken: string }
  | {
      type: 'JOIN_PLAYER';
      playerId: string;
      playerToken: string;
      name: string;
      avatar: string;
      color: string;
    }
  | { type: 'UPDATE_PROFILE'; name?: string; avatar?: string; color?: string }
  | { type: 'SELECT_GAME'; gameId: string }
  | { type: 'UPDATE_SETTINGS'; gameId: string; patch: Record<string, any> }
  | { type: 'START_GAME' }
  | { type: 'GAME_ACTION'; payload: unknown }
  | { type: 'STROKE_PREVIEW'; points: { x: number; y: number }[] }
  | { type: 'SKIP_TURN'; targetPlayerId?: string }
  | { type: 'KICK_PLAYER'; targetPlayerId: string }
  | { type: 'ADD_BOT' }
  | { type: 'REMOVE_BOT'; botId: string }
  | { type: 'SET_BOT_DIFFICULTY'; difficulty: BotDifficulty }
  | { type: 'SYNC_TV_ART'; grantToken: string }
  | { type: 'SEND_REACTION'; emoji: string }
  | { type: 'PLAY_AGAIN' }
  | { type: 'RETURN_TO_LOBBY' }
  | { type: 'PING'; t: number };

export type ServerMessage =
  | {
      type: 'ROOM_SYNC';
      meta: RoomMeta;
      players: Player[];
      publicState: unknown | null;
      privateState: unknown | null;
      winners: string[] | null;
      you: {
        role: 'HOST' | 'PLAYER';
        playerId?: string;
      };
    }
  | {
      type: 'STROKE_PREVIEW';
      playerId: string;
      color: string;
      points: { x: number; y: number }[];
    }
  | { type: 'SFX_EVENTS'; cues: SfxCue[] }
  | { type: 'TV_ART_GRANT'; grantToken: string; fromName: string }
  | { type: 'REACTION'; id: string; emoji: string; fromName: string; color: string }
  | { type: 'ERROR'; code: string; message: string }
  | { type: 'KICKED'; reason: string }
  | { type: 'PONG'; t: number };
