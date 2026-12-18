const SESSION_COOKIE_NAME = 'ph_member';
const SESSION_TTL_SEC = 7 * 24 * 60 * 60;
const TV_GRANT_TTL_SEC = 5 * 60;

export interface MemberAuthEnv {
  ENVIRONMENT: string;
  AUTH_SECRET?: string;
  MEMBER_PASSCODE?: string;
}

export interface MemberSessionState {
  authenticated: boolean;
  username?: string;
  canUnlockUnclad: boolean;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function getAuthSecret(env: MemberAuthEnv): string | null {
  if (env.AUTH_SECRET && env.AUTH_SECRET.length >= 16) return env.AUTH_SECRET;
  if (env.ENVIRONMENT !== 'production') return 'party-hub-dev-hmac-secret-key';
  return null;
}

export function getExpectedPasscode(env: MemberAuthEnv): string | null {
  if (env.MEMBER_PASSCODE && env.MEMBER_PASSCODE.length > 0) return env.MEMBER_PASSCODE;
  if (env.ENVIRONMENT !== 'production') return 'afterhours';
  return null;
}

async function signPayload(payloadB64: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  return toBase64Url(new Uint8Array(sig));
}

function parseCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export async function readMemberSession(
  request: Request,
  env: MemberAuthEnv
): Promise<MemberSessionState> {
  const secret = getAuthSecret(env);
  if (!secret) return { authenticated: false, canUnlockUnclad: false };
  const token = parseCookie(request.headers.get('Cookie'), SESSION_COOKIE_NAME);
  if (!token) return { authenticated: false, canUnlockUnclad: false };
  const dot = token.indexOf('.');
  if (dot <= 0) return { authenticated: false, canUnlockUnclad: false };

  const payloadB64 = token.slice(0, dot);
  const sigB64 = token.slice(dot + 1);
  const expectedSig = await signPayload(payloadB64, secret);
  if (!timingSafeEqual(sigB64, expectedSig)) {
    return { authenticated: false, canUnlockUnclad: false };
  }

  const raw = fromBase64Url(payloadB64);
  if (!raw) return { authenticated: false, canUnlockUnclad: false };
  try {
    const parsed = JSON.parse(new TextDecoder().decode(raw)) as {
      u?: string;
      exp?: number;
    };
    if (!parsed.u || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return { authenticated: false, canUnlockUnclad: false };
    }
    return { authenticated: true, username: parsed.u, canUnlockUnclad: true };
  } catch {
    return { authenticated: false, canUnlockUnclad: false };
  }
}

export async function handleMemberAuthRequest(
  request: Request,
  url: URL,
  env: MemberAuthEnv,
  corsHeaders: Record<string, string>
): Promise<Response | null> {
  if (url.pathname === '/api/auth/session' && request.method === 'GET') {
    const session = await readMemberSession(request, env);
    return Response.json(session, { headers: corsHeaders });
  }

  if (url.pathname === '/api/auth/login' && request.method === 'POST') {
    const expected = getExpectedPasscode(env);
    const secret = getAuthSecret(env);
    if (!expected || !secret) {
      return Response.json(
        {
          authenticated: false,
          canUnlockUnclad: false,
          error: 'Member auth is not configured on this server.'
        },
        { status: 503, headers: corsHeaders }
      );
    }

    let body: { username?: string; passcode?: string } = {};
    try {
      body = (await request.json()) as { username?: string; passcode?: string };
    } catch {
      return Response.json(
        { authenticated: false, canUnlockUnclad: false, error: 'Invalid JSON body.' },
        { status: 400, headers: corsHeaders }
      );
    }

    const username = (body.username ?? '').trim().slice(0, 24);
    const passcode = (body.passcode ?? '').trim();
    if (username.length < 2 || !timingSafeEqual(passcode, expected)) {
      return Response.json(
        { authenticated: false, canUnlockUnclad: false, error: 'Invalid username or passcode.' },
        { status: 401, headers: corsHeaders }
      );
    }

    const payload = {
      u: username,
      exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC
    };
    const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
    const sigB64 = await signPayload(payloadB64, secret);
    const token = `${payloadB64}.${sigB64}`;
    const secureFlag = url.protocol === 'https:' ? '; Secure' : '';
    const cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}${secureFlag}`;

    return Response.json(
      { authenticated: true, username, canUnlockUnclad: true },
      {
        headers: {
          ...corsHeaders,
          'Set-Cookie': cookie
        }
      }
    );
  }

  if (url.pathname === '/api/auth/tv-grant' && request.method === 'POST') {
    const session = await readMemberSession(request, env);
    if (!session.authenticated || !session.username) {
      return Response.json(
        { error: 'Member sign-in required to sync TV art.' },
        { status: 401, headers: corsHeaders }
      );
    }
    const secret = getAuthSecret(env);
    if (!secret) {
      return Response.json(
        { error: 'Member auth is not configured on this server.' },
        { status: 503, headers: corsHeaders }
      );
    }
    const payload = {
      u: session.username,
      tv: true,
      exp: Math.floor(Date.now() / 1000) + TV_GRANT_TTL_SEC
    };
    const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
    const sigB64 = await signPayload(payloadB64, secret);
    return Response.json(
      { grantToken: `${payloadB64}.${sigB64}` },
      { headers: corsHeaders }
    );
  }

  if (url.pathname === '/api/auth/redeem-grant' && request.method === 'POST') {
    const secret = getAuthSecret(env);
    if (!secret) {
      return Response.json(
        { authenticated: false, canUnlockUnclad: false, error: 'Member auth not configured.' },
        { status: 503, headers: corsHeaders }
      );
    }
    let body: { grantToken?: string } = {};
    try {
      body = (await request.json()) as { grantToken?: string };
    } catch {
      return Response.json(
        { authenticated: false, canUnlockUnclad: false, error: 'Invalid JSON body.' },
        { status: 400, headers: corsHeaders }
      );
    }
    const token = (body.grantToken ?? '').trim();
    const dot = token.indexOf('.');
    if (dot <= 0) {
      return Response.json(
        { authenticated: false, canUnlockUnclad: false, error: 'Invalid grant token.' },
        { status: 401, headers: corsHeaders }
      );
    }
    const payloadB64 = token.slice(0, dot);
    const sigB64 = token.slice(dot + 1);
    const expectedSig = await signPayload(payloadB64, secret);
    if (!timingSafeEqual(sigB64, expectedSig)) {
      return Response.json(
        { authenticated: false, canUnlockUnclad: false, error: 'Invalid grant signature.' },
        { status: 401, headers: corsHeaders }
      );
    }
    const raw = fromBase64Url(payloadB64);
    if (!raw) {
      return Response.json(
        { authenticated: false, canUnlockUnclad: false, error: 'Invalid grant payload.' },
        { status: 401, headers: corsHeaders }
      );
    }
    let parsed: { u?: string; tv?: boolean; exp?: number } = {};
    try {
      parsed = JSON.parse(new TextDecoder().decode(raw)) as { u?: string; tv?: boolean; exp?: number };
    } catch {
      return Response.json(
        { authenticated: false, canUnlockUnclad: false, error: 'Corrupt grant payload.' },
        { status: 401, headers: corsHeaders }
      );
    }
    if (!parsed.u || !parsed.tv || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return Response.json(
        { authenticated: false, canUnlockUnclad: false, error: 'Expired TV grant token.' },
        { status: 401, headers: corsHeaders }
      );
    }

    const sessionPayload = {
      u: parsed.u,
      exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC
    };
    const sB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(sessionPayload)));
    const sSig = await signPayload(sB64, secret);
    const sessionToken = `${sB64}.${sSig}`;
    const secureFlag = url.protocol === 'https:' ? '; Secure' : '';
    const cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}${secureFlag}`;

    return Response.json(
      { authenticated: true, username: parsed.u, canUnlockUnclad: true },
      {
        headers: {
          ...corsHeaders,
          'Set-Cookie': cookie
        }
      }
    );
  }

  if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
    const secureFlag = url.protocol === 'https:' ? '; Secure' : '';
    return Response.json(
      { authenticated: false, canUnlockUnclad: false },
      {
        headers: {
          ...corsHeaders,
          'Set-Cookie': `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`
        }
      }
    );
  }

  return null;
}
