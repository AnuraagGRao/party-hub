import { describe, expect, it } from 'vitest';
import { handleMemberAuthRequest, type MemberAuthEnv } from './auth.ts';

const PROD_ENV: MemberAuthEnv = {
  ENVIRONMENT: 'production',
  AUTH_SECRET: 'super-secret-hmac-key-for-tests-1234',
  MEMBER_PASSCODE: 'secret-vip-18'
};

describe('member auth endpoints', () => {
  it('signs in, validates HMAC session cookie, rejects tampered cookies, and logs out', async () => {
    const loginReq = new Request('https://party.anuraaggrao.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Radi', passcode: 'secret-vip-18' })
    });
    const loginRes = await handleMemberAuthRequest(loginReq, new URL(loginReq.url), PROD_ENV, {});
    expect(loginRes).not.toBeNull();
    expect(loginRes!.status).toBe(200);
    const loginJson = (await loginRes!.json()) as { authenticated: boolean; username?: string; canUnlockUnclad: boolean };
    expect(loginJson).toEqual({ authenticated: true, username: 'Radi', canUnlockUnclad: true });

    const setCookie = loginRes!.headers.get('Set-Cookie') ?? '';
    expect(setCookie).toContain('ph_member=');
    expect(setCookie).toContain('HttpOnly');
    const cookiePair = setCookie.split(';')[0];

    const sessionReq = new Request('https://party.anuraaggrao.com/api/auth/session', {
      headers: { Cookie: cookiePair }
    });
    const sessionRes = await handleMemberAuthRequest(sessionReq, new URL(sessionReq.url), PROD_ENV, {});
    expect(await sessionRes!.json()).toEqual({
      authenticated: true,
      username: 'Radi',
      canUnlockUnclad: true
    });

    const tamperedReq = new Request('https://party.anuraaggrao.com/api/auth/session', {
      headers: { Cookie: `${cookiePair}tampered` }
    });
    const tamperedRes = await handleMemberAuthRequest(tamperedReq, new URL(tamperedReq.url), PROD_ENV, {});
    expect(await tamperedRes!.json()).toEqual({
      authenticated: false,
      canUnlockUnclad: false
    });

    const badPassReq = new Request('https://party.anuraaggrao.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Radi', passcode: 'wrong' })
    });
    const badPassRes = await handleMemberAuthRequest(badPassReq, new URL(badPassReq.url), PROD_ENV, {});
    expect(badPassRes!.status).toBe(401);

    const logoutReq = new Request('https://party.anuraaggrao.com/api/auth/logout', { method: 'POST' });
    const logoutRes = await handleMemberAuthRequest(logoutReq, new URL(logoutReq.url), PROD_ENV, {});
    expect(logoutRes!.headers.get('Set-Cookie')).toContain('Max-Age=0');
  });

  it('returns 503 in production when secrets are not configured', async () => {
    const unconfigured: MemberAuthEnv = { ENVIRONMENT: 'production' };
    const req = new Request('https://party.anuraaggrao.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Radi', passcode: 'afterhours' })
    });
    const res = await handleMemberAuthRequest(req, new URL(req.url), unconfigured, {});
    expect(res!.status).toBe(503);
  });

  it('mints and redeems short-lived TV art grant tokens for signed-in members only', async () => {
    const anonGrantReq = new Request('https://party.anuraaggrao.com/api/auth/tv-grant', {
      method: 'POST'
    });
    const anonGrantRes = await handleMemberAuthRequest(
      anonGrantReq,
      new URL(anonGrantReq.url),
      PROD_ENV,
      {}
    );
    expect(anonGrantRes!.status).toBe(401);

    const loginReq = new Request('https://party.anuraaggrao.com/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Radi', passcode: 'secret-vip-18' })
    });
    const loginRes = await handleMemberAuthRequest(loginReq, new URL(loginReq.url), PROD_ENV, {});
    const cookiePair = (loginRes!.headers.get('Set-Cookie') ?? '').split(';')[0];

    const grantReq = new Request('https://party.anuraaggrao.com/api/auth/tv-grant', {
      method: 'POST',
      headers: { Cookie: cookiePair }
    });
    const grantRes = await handleMemberAuthRequest(grantReq, new URL(grantReq.url), PROD_ENV, {});
    expect(grantRes!.status).toBe(200);
    const { grantToken } = (await grantRes!.json()) as { grantToken: string };
    expect(grantToken).toContain('.');

    const tamperedRedeemReq = new Request('https://party.anuraaggrao.com/api/auth/redeem-grant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grantToken: `${grantToken}x` })
    });
    const tamperedRedeemRes = await handleMemberAuthRequest(
      tamperedRedeemReq,
      new URL(tamperedRedeemReq.url),
      PROD_ENV,
      {}
    );
    expect(tamperedRedeemRes!.status).toBe(401);

    const redeemReq = new Request('https://party.anuraaggrao.com/api/auth/redeem-grant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grantToken })
    });
    const redeemRes = await handleMemberAuthRequest(
      redeemReq,
      new URL(redeemReq.url),
      PROD_ENV,
      {}
    );
    expect(redeemRes!.status).toBe(200);
    const redeemJson = (await redeemRes!.json()) as {
      authenticated: boolean;
      username?: string;
      canUnlockUnclad: boolean;
    };
    expect(redeemJson).toEqual({
      authenticated: true,
      username: 'Radi',
      canUnlockUnclad: true
    });
    const tvCookie = redeemRes!.headers.get('Set-Cookie') ?? '';
    expect(tvCookie).toContain('ph_member=');
    expect(tvCookie).toContain('HttpOnly');
  });
});
