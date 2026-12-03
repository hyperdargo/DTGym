import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createApi, SESSION_EXPIRED_MESSAGE } from '../src/api';

type Handler = (url: string, init: RequestInit) => Response;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const expired = () => json(401, { success: false, error: 'Your session has expired. Please sign in again.', code: 'session_expired' });
const bearer = (init: RequestInit) => (init.headers as Record<string, string> | undefined)?.authorization;

let calls: { url: string; auth?: string; body?: string }[];
function serve(handler: Handler) {
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, auth: bearer(init), body: typeof init.body === 'string' ? init.body : undefined });
    return handler(url, init);
  }));
}

describe('web session: silent refresh and expiry', () => {
  beforeEach(() => window.sessionStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('an expired access token is refreshed silently and the call retried', async () => {
    serve((url, init) => {
      if (url === '/api/auth/refresh') return json(200, { success: true, data: { token: 'access-2', refreshToken: 'refresh-2' } });
      return bearer(init) === 'Bearer access-2' ? json(200, { success: true, data: { ok: 1 } }) : expired();
    });
    const api = createApi();
    api.setSession({ token: 'access-1', refreshToken: 'refresh-1' });
    const onExpired = vi.fn();
    api.onExpired(onExpired);

    await expect(api.get('/api/me')).resolves.toEqual({ ok: 1 });
    expect(calls.map((c) => c.url)).toEqual(['/api/me', '/api/auth/refresh', '/api/me']);
    expect(JSON.parse(calls[1]!.body!)).toEqual({ refreshToken: 'refresh-1' });
    expect(api.token()).toBe('access-2');
    expect(window.sessionStorage.getItem('gym.session.refresh')).toBe('refresh-2');
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('several calls failing at once share a single refresh', async () => {
    serve((url, init) => {
      if (url === '/api/auth/refresh') return json(200, { success: true, data: { token: 'access-2', refreshToken: 'refresh-2' } });
      return bearer(init) === 'Bearer access-2' ? json(200, { success: true, data: url }) : expired();
    });
    const api = createApi();
    api.setSession({ token: 'access-1', refreshToken: 'refresh-1' });
    await expect(Promise.all([api.get('/a'), api.get('/b'), api.post('/c')])).resolves.toEqual(['/a', '/b', '/c']);
    expect(calls.filter((c) => c.url === '/api/auth/refresh')).toHaveLength(1);
  });

  it('a refused refresh clears the session and tells the app to show sign-in', async () => {
    serve((url) => (url === '/api/auth/refresh' ? expired() : expired()));
    const api = createApi();
    api.setSession({ token: 'access-1', refreshToken: 'refresh-1' });
    const onExpired = vi.fn();
    api.onExpired(onExpired);

    const err = await api.stream('/api/coach/chat/stream', { message: 'hi' }, () => undefined).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(401);
    expect((err as ApiError).message).toBe(SESSION_EXPIRED_MESSAGE);
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(api.token()).toBeNull();
    expect(window.sessionStorage.getItem('gym.session')).toBeNull();
    expect(window.sessionStorage.getItem('gym.session.refresh')).toBeNull();
  });

  it('a token without a refresh token (older sign-in) goes straight to sign-in on 401', async () => {
    serve(() => expired());
    const api = createApi();
    api.setToken('legacy');
    const onExpired = vi.fn();
    api.onExpired(onExpired);
    await expect(api.get('/api/me')).rejects.toMatchObject({ status: 401 });
    expect(calls.map((c) => c.url)).toEqual(['/api/me']);
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it('a network error during refresh keeps the session (no sign-out on a bad connection)', async () => {
    serve((url) => {
      if (url === '/api/auth/refresh') throw new TypeError('Failed to fetch');
      return expired();
    });
    const api = createApi();
    api.setSession({ token: 'access-1', refreshToken: 'refresh-1' });
    const onExpired = vi.fn();
    api.onExpired(onExpired);
    await expect(api.get('/api/me')).rejects.toThrow('Failed to fetch');
    expect(onExpired).not.toHaveBeenCalled();
    expect(api.token()).toBe('access-1');
  });

  it('wrong password at sign-in is not treated as an expired session', async () => {
    serve(() => json(401, { success: false, error: 'Email or password is incorrect.', code: 'unauthorized' }));
    const api = createApi();
    const onExpired = vi.fn();
    api.onExpired(onExpired);
    await expect(api.post('/api/auth/login', { email: 'a@b.c', password: 'x' })).rejects.toThrow('Email or password is incorrect.');
    expect(calls).toHaveLength(1);
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('sign-out revokes the refresh token on the server', async () => {
    serve(() => json(200, { success: true, data: { signedOut: true } }));
    const api = createApi();
    api.setSession({ token: 'access-1', refreshToken: 'refresh-1' });
    await api.logout();
    expect(calls).toEqual([{ url: '/api/auth/logout', auth: undefined, body: JSON.stringify({ refreshToken: 'refresh-1' }) }]);
    expect(api.token()).toBeNull();
  });
});
