import { useCallback, useEffect, useState } from 'react';
import type { ArtTier } from '../../shared/games/exploding-babes/types.ts';

export interface MemberSession {
  authenticated: boolean;
  username?: string;
  canUnlockUnclad: boolean;
}

const ART_TIER_KEY = 'ph_eb_art_tier';
const AUTH_EVENT = 'ph-member-auth-changed';

export function getStoredArtTier(): ArtTier {
  try {
    return window.localStorage.getItem(ART_TIER_KEY) === 'unclad'
      ? 'unclad'
      : 'standard';
  } catch {
    return 'standard';
  }
}

export function setStoredArtTier(tier: ArtTier) {
  try {
    window.localStorage.setItem(ART_TIER_KEY, tier);
  } catch {
    // ignore storage failures
  }
}

export function notifyMemberAuthChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_EVENT));
  }
}

export async function createTvGrantToken(): Promise<string | null> {
  try {
    const res = await fetch('/api/auth/tv-grant', {
      method: 'POST',
      credentials: 'same-origin'
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { grantToken?: string };
    return data.grantToken ?? null;
  } catch {
    return null;
  }
}

export async function redeemTvGrantToken(grantToken: string): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/redeem-grant', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grantToken })
    });
    if (!res.ok) return false;
    const data = (await res.json()) as MemberSession;
    if (data.authenticated && data.canUnlockUnclad) {
      setStoredArtTier('unclad');
      notifyMemberAuthChanged();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function fetchMemberSession(): Promise<MemberSession> {
  try {
    const res = await fetch('/api/auth/session', { credentials: 'same-origin' });
    if (!res.ok) return { authenticated: false, canUnlockUnclad: false };
    return (await res.json()) as MemberSession;
  } catch {
    return { authenticated: false, canUnlockUnclad: false };
  }
}

export async function loginMember(
  username: string,
  passcode: string
): Promise<{ ok: boolean; session?: MemberSession; error?: string }> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, passcode })
    });
    const data = (await res.json()) as MemberSession & { error?: string };
    if (!res.ok || !data.authenticated) {
      return { ok: false, error: data.error || 'Invalid credentials' };
    }
    return { ok: true, session: data };
  } catch {
    return { ok: false, error: 'Unable to reach auth server.' };
  }
}

export async function logoutMember(): Promise<void> {
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
  } catch {
    // ignore
  }
  setStoredArtTier('standard');
}

export function useMemberArtTier() {
  const [session, setSession] = useState<MemberSession>({
    authenticated: false,
    canUnlockUnclad: false
  });
  const [artTier, setArtTierState] = useState<ArtTier>('standard');
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const s = await fetchMemberSession();
    setSession(s);
    if (s.authenticated && s.canUnlockUnclad) {
      setArtTierState(getStoredArtTier());
    } else {
      setArtTierState('standard');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    const onChanged = () => {
      refresh();
    };
    window.addEventListener(AUTH_EVENT, onChanged);
    return () => window.removeEventListener(AUTH_EVENT, onChanged);
  }, [refresh]);

  const setArtTier = useCallback(
    (next: ArtTier) => {
      if (next === 'unclad' && (!session.authenticated || !session.canUnlockUnclad)) {
        return;
      }
      setStoredArtTier(next);
      setArtTierState(next);
    },
    [session.authenticated, session.canUnlockUnclad]
  );

  const signIn = useCallback(async (username: string, passcode: string) => {
    const res = await loginMember(username, passcode);
    if (res.ok && res.session) {
      setSession(res.session);
      setStoredArtTier('unclad');
      setArtTierState('unclad');
    }
    return res;
  }, []);

  const signOut = useCallback(async () => {
    await logoutMember();
    setSession({ authenticated: false, canUnlockUnclad: false });
    setArtTierState('standard');
  }, []);

  return {
    session,
    artTier: session.authenticated && session.canUnlockUnclad ? artTier : 'standard',
    loading,
    signIn,
    signOut,
    setArtTier,
    refresh
  };
}
