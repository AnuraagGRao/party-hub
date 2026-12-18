import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from '../../shared/roomCode.ts';
import { handleMemberAuthRequest } from './auth.ts';
import { RoomDO } from './roomDo.ts';

export { RoomDO };

export interface Env {
  ROOM_DO: DurableObjectNamespace;
  ENVIRONMENT: string;
  ASSETS?: Fetcher;
  AUTH_SECRET?: string;
  MEMBER_PASSCODE?: string;
}

const STRICT_CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return Response.json(
        {
          status: 'healthy',
          service: 'party-hub',
          env: env.ENVIRONMENT,
          timestamp: new Date().toISOString()
        },
        { headers: CORS_HEADERS }
      );
    }

    const authResponse = await handleMemberAuthRequest(request, url, env, CORS_HEADERS);
    if (authResponse) {
      return authResponse;
    }

    // Create a fresh room with collision-checked 4-char room code
    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      const hostToken = crypto.randomUUID();
      for (let attempt = 0; attempt < 12; attempt++) {
        const code = generateRoomCode();
        const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(code));
        const statusRes = await stub.fetch('https://do.internal/internal/status');
        const { active } = (await statusRes.json()) as { active: boolean };
        if (active) continue;

        await stub.fetch('https://do.internal/internal/init', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, hostToken })
        });
        return Response.json({ code, hostToken }, { headers: CORS_HEADERS });
      }
      return Response.json(
        { error: 'Unable to allocate room code, retry.' },
        { status: 503, headers: CORS_HEADERS }
      );
    }

    // Check if a room exists before connecting — strict code validation prevents phantom DOs
    if (url.pathname.startsWith('/api/rooms/') && request.method === 'GET') {
      const rawCode = url.pathname.slice('/api/rooms/'.length);
      const code = rawCode.toUpperCase();
      if (!STRICT_CODE_RE.test(code)) {
        return Response.json({ active: false }, { headers: CORS_HEADERS });
      }
      const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(code));
      const statusRes = await stub.fetch('https://do.internal/internal/status');
      const data = await statusRes.json();
      return Response.json(data, { headers: CORS_HEADERS });
    }

    // WebSocket upgrade -> RoomDO
    if (url.pathname.startsWith('/ws/')) {
      const rawCode = url.pathname.slice('/ws/'.length);
      const code = normalizeRoomCode(rawCode);
      if (!STRICT_CODE_RE.test(rawCode.toUpperCase()) && !isValidRoomCode(code)) {
        return new Response('Invalid room code', { status: 400 });
      }
      const canonical = STRICT_CODE_RE.test(rawCode.toUpperCase())
        ? rawCode.toUpperCase()
        : code;

      // Origin guard in production when Origin header is present
      if (env.ENVIRONMENT === 'production' && url.hostname === 'party.anuraaggrao.com') {
        const origin = request.headers.get('Origin');
        if (origin && origin !== 'https://party.anuraaggrao.com') {
          return new Response('Forbidden origin', { status: 403 });
        }
      }

      const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(canonical));
      return stub.fetch(request);
    }

    // Static assets fallback
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404, headers: CORS_HEADERS });
  }
};
