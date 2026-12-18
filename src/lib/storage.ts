import { PLAYER_AVATARS, PLAYER_COLORS } from '../../shared/protocol.ts';

export interface SavedProfile {
  name: string;
  avatar: string;
  color: string;
}

function getStore(): Storage {
  // Allow ?devSeat=1..N in URL to test multiple phones in tabs on one laptop
  if (typeof window !== 'undefined' && window.location.search.includes('devSeat=')) {
    return window.sessionStorage;
  }
  return window.localStorage;
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function getOrCreatePlayerIdentity(): { playerId: string; playerToken: string } {
  const store = getStore();
  let playerId = store.getItem('ph_player_id');
  let playerToken = store.getItem('ph_player_token');
  if (!playerId) {
    playerId = `p_${uuid().slice(0, 12)}`;
    store.setItem('ph_player_id', playerId);
  }
  if (!playerToken) {
    playerToken = uuid();
    store.setItem('ph_player_token', playerToken);
  }
  return { playerId, playerToken };
}

export function getSavedProfile(): SavedProfile {
  const store = getStore();
  try {
    const raw = store.getItem('ph_profile');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedProfile>;
      return {
        name: parsed.name ?? '',
        avatar: parsed.avatar ?? PLAYER_AVATARS[0],
        color: parsed.color ?? PLAYER_COLORS[0].hex
      };
    }
  } catch {
    // ignore corrupted storage
  }
  return {
    name: '',
    avatar: PLAYER_AVATARS[Math.floor(Math.random() * PLAYER_AVATARS.length)],
    color: PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)].hex
  };
}

export function saveProfile(profile: SavedProfile) {
  getStore().setItem('ph_profile', JSON.stringify(profile));
}

export function getActiveRoomCode(): string | null {
  return getStore().getItem('ph_active_room');
}

export function setActiveRoomCode(code: string | null) {
  const store = getStore();
  if (code) store.setItem('ph_active_room', code);
  else store.removeItem('ph_active_room');
}

export function getSavedHostSession(): { code: string; hostToken: string } | null {
  try {
    const raw = window.localStorage.getItem('ph_host_session');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { code?: string; hostToken?: string };
    if (parsed.code && parsed.hostToken) {
      return { code: parsed.code, hostToken: parsed.hostToken };
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveHostSession(session: { code: string; hostToken: string } | null) {
  if (session) {
    window.localStorage.setItem('ph_host_session', JSON.stringify(session));
  } else {
    window.localStorage.removeItem('ph_host_session');
  }
}
