import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_TTL_SECONDS } from '../src/auth/auth.js';
import { REFRESH_TTL_MS, REUSE_GRACE_MS } from '../src/auth/sessions.js';
import { hashPassword } from '../src/lib/crypto.js';
import { httpApp } from './helpers.js';

const PW = 'member-password-1';

async function setup() {
  const t = await httpApp();
  await t.ctx.store.users.update(t.member.id, { passwordHash: await hashPassword(PW) });
  const login = async (refresh = true) =>
    (await t.app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: t.member.email, password: PW, refresh } })).json().data;
  const refresh = (refreshToken: string) => t.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken } });
  const me = (token: string) => t.app.inject({ method: 'GET', url: '/api/me', headers: { authorization: `Bearer ${token}` } });
  return { ...t, login, refresh, me };
}

describe('long-lived sessions (access + rotating refresh token)', { timeout: 30_000 }, () => {
  afterEach(() => vi.useRealTimers());

  it('old apps still get a single 12h token and no refresh token', async () => {
    const t = await setup();
    const data = await t.login(false);
    expect(data.token).toBeTruthy();
    expect(data.refreshToken).toBeUndefined();
  });

  it('an expired access token is a 401 session_expired, and the refresh token gets a new one', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t = await setup();
    const first = await t.login();
    expect(first.expiresIn).toBe(ACCESS_TTL_SECONDS);
    expect((await t.me(first.token)).statusCode).toBe(200);

    vi.setSystemTime(Date.now() + (ACCESS_TTL_SECONDS + 5) * 1000);
    const expired = await t.me(first.token);
    expect(expired.statusCode).toBe(401);
    expect(expired.json()).toMatchObject({ code: 'session_expired', error: 'Your session has expired. Please sign in again.' });

    const res = await t.refresh(first.refreshToken);
    expect(res.statusCode).toBe(200);
    const next = res.json().data;
    expect(next.refreshToken).not.toBe(first.refreshToken);
    expect(next.user.id).toBe(t.member.id);
    expect(JSON.stringify(next.user)).not.toContain('passwordHash');
    expect((await t.me(next.token)).statusCode).toBe(200);
  });

  it('stays signed in for weeks while used (sliding 30 days), but not after 30 idle days', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t = await setup();
    let rt = (await t.login()).refreshToken;
    for (let week = 0; week < 8; week++) {
      vi.setSystemTime(Date.now() + 7 * 24 * 3600 * 1000);
      const res = await t.refresh(rt);
      expect(res.statusCode).toBe(200);
      rt = res.json().data.refreshToken;
    }
    vi.setSystemTime(Date.now() + REFRESH_TTL_MS + 1000);
    expect((await t.refresh(rt)).json()).toMatchObject({ code: 'session_expired' });
  });

  it('a replaced token may be retried briefly, but reuse later signs that device out', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t = await setup();
    const first = await t.login();
    const second = (await t.refresh(first.refreshToken)).json().data;
    // Lost response on a bad connection: the phone retries with the old token.
    expect((await t.refresh(first.refreshToken)).statusCode).toBe(200);

    vi.setSystemTime(Date.now() + REUSE_GRACE_MS + 1000);
    expect((await t.refresh(first.refreshToken)).statusCode).toBe(401);
    // The whole family is gone, including the newest token.
    expect((await t.refresh(second.refreshToken)).statusCode).toBe(401);
  });

  it('sign-out revokes the refresh token; other devices stay signed in', async () => {
    const t = await setup();
    const phone = await t.login();
    const laptop = await t.login();
    const out = await t.app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: phone.refreshToken } });
    expect(out.statusCode).toBe(200);
    expect((await t.refresh(phone.refreshToken)).statusCode).toBe(401);
    expect((await t.refresh(laptop.refreshToken)).statusCode).toBe(200);
    // Unknown token: still a clean sign-out.
    expect((await t.app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: 'x'.repeat(43) } })).statusCode).toBe(200);
  });

  it('an admin password reset signs the member out everywhere', async () => {
    const t = await setup();
    const phone = await t.login();
    const reset = await t.app.inject({ method: 'POST', url: `/api/users/${t.member.id}/password`, headers: await t.auth(t.admin), payload: { password: 'brand-new-password' } });
    expect(reset.statusCode).toBe(200);
    expect((await t.refresh(phone.refreshToken)).json()).toMatchObject({ code: 'session_expired' });
  });

  it('changing your own password signs out other devices and keeps this one', async () => {
    const t = await setup();
    const phone = await t.login();
    const laptop = await t.login();
    const res = await t.app.inject({
      method: 'POST', url: '/api/me/password', headers: { authorization: `Bearer ${laptop.token}` },
      payload: { currentPassword: PW, newPassword: 'brand-new-password', refresh: true },
    });
    expect(res.statusCode).toBe(200);
    const fresh = res.json().data;
    expect(fresh.refreshToken).toBeTruthy();
    expect((await t.refresh(phone.refreshToken)).statusCode).toBe(401);
    expect((await t.refresh(laptop.refreshToken)).statusCode).toBe(401);
    expect((await t.refresh(fresh.refreshToken)).statusCode).toBe(200);
  });

  it('stores only a hash of the refresh token and rejects junk', async () => {
    const t = await setup();
    const { refreshToken } = await t.login();
    const rows = await t.ctx.store.refreshTokens.find({ userId: t.member.id });
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(refreshToken);
    expect((await t.refresh('not-a-real-token-but-long-enough')).statusCode).toBe(401);
    expect((await t.refresh('short')).statusCode).toBe(400);
  });
});
