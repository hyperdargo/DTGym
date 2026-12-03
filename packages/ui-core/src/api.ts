// Browser API client. Talks only to our backend (same origin / proxied /api). No provider
// URLs or credentials ever live in frontend code.
//
// Sessions: a short access token plus a refresh token (both in sessionStorage, this tab only).
// A 401 on any call triggers one silent refresh (shared by every call that hit it) and a retry.
// If the refresh token is missing or refused, the session is cleared and onExpired listeners run,
// so the app can show sign-in with a friendly note instead of the raw error.

const DEFAULT_TOKEN_KEY = 'gym.session';

export const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please sign in again.';

export class ApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly code: string) {
    super(message);
    this.name = 'ApiError';
  }
}

function readToken(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeToken(key: string, token: string | null): void {
  try {
    if (token) window.sessionStorage.setItem(key, token);
    else window.sessionStorage.removeItem(key);
  } catch {
    /* storage unavailable: session lives in memory only */
  }
}

export interface SessionTokens { token: string; refreshToken?: string }

export interface Api {
  readonly baseUrl: string;
  token(): string | null;
  /** Access token only (e.g. handed over from the other app); clears any refresh token. */
  setToken(token: string | null): void;
  /** Stores what /api/auth/login, /register or /refresh returned. */
  setSession(session: SessionTokens | null): void;
  /** Signs this tab out on the server (best effort) and forgets the session. */
  logout(): Promise<void>;
  /** Runs when the session ends on its own (expired or revoked). Returns an unsubscribe. */
  onExpired(listener: () => void): () => void;
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  patch<T>(path: string, body: unknown): Promise<T>;
  put<T>(path: string, body: unknown): Promise<T>;
  del<T>(path: string): Promise<T>;
  upload<T>(path: string, form: FormData): Promise<T>;
  stream(path: string, body: unknown, onEvent: (event: Record<string, unknown>) => void, signal?: AbortSignal): Promise<void>;
  mediaUrl(path: string): string;
}

/** tokenKey keeps sessions apart when two apps share one origin (e.g. member site and /admin). */
export function createApi(baseUrl = '', tokenKey = DEFAULT_TOKEN_KEY): Api {
  const refreshKey = `${tokenKey}.refresh`;
  let token = readToken(tokenKey);
  let refreshToken = readToken(refreshKey);
  let renewing: Promise<boolean> | null = null;
  const listeners = new Set<() => void>();

  const store = (next: SessionTokens | null) => {
    token = next?.token ?? null;
    refreshToken = next?.refreshToken ?? null;
    writeToken(tokenKey, token);
    writeToken(refreshKey, refreshToken);
  };

  const expire = () => {
    const hadSession = token !== null || refreshToken !== null;
    store(null);
    if (hadSession) listeners.forEach((l) => l());
  };

  const headers = (json: boolean): Record<string, string> => ({
    ...(json ? { 'content-type': 'application/json' } : {}),
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  });

  /** One refresh at a time; true = new tokens stored. Network/server errors throw (stay signed in). */
  function renew(): Promise<boolean> {
    if (!refreshToken) return Promise.resolve(false);
    renewing ??= (async () => {
      try {
        const res = await fetch(`${baseUrl}/api/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken }) });
        if (res.status >= 500 || res.status === 429) throw new ApiError(`Request failed (${res.status})`, res.status, 'error');
        const payload = (await res.json().catch(() => null)) as { success?: boolean; data?: SessionTokens } | null;
        if (!res.ok || !payload?.success || !payload.data?.token) return false;
        store(payload.data);
        return true;
      } finally {
        renewing = null;
      }
    })();
    return renewing;
  }

  /** Sends with the current token; on a 401 refreshes once and retries, else ends the session. */
  async function authed(path: string, init: () => RequestInit): Promise<Response> {
    const sentWith = token;
    const res = await fetch(`${baseUrl}${path}`, init());
    if (res.status !== 401 || path.startsWith('/api/auth/') || sentWith === null) return res;
    // Another call may already have refreshed while this one was in flight.
    if (token !== null && (token !== sentWith || (await renew()))) return fetch(`${baseUrl}${path}`, init());
    expire();
    return res;
  }

  async function handle<T>(res: Response): Promise<T> {
    const payload = (await res.json().catch(() => null)) as { success?: boolean; data?: T; error?: string; code?: string } | null;
    if (!res.ok || !payload?.success) {
      if (res.status === 401 && !payload?.error) throw new ApiError(SESSION_EXPIRED_MESSAGE, 401, 'session_expired');
      throw new ApiError(payload?.error ?? `Request failed (${res.status})`, res.status, payload?.code ?? 'error');
    }
    return payload.data as T;
  }

  const send = async <T>(method: string, path: string, body?: unknown): Promise<T> =>
    handle<T>(await authed(path, () => ({ method, headers: headers(body !== undefined), body: body === undefined ? undefined : JSON.stringify(body) })));

  return {
    baseUrl,
    token: () => token,
    setToken(next) {
      store(next ? { token: next } : null);
    },
    setSession: store,
    async logout() {
      const rt = refreshToken;
      store(null);
      if (rt) await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }) }).catch(() => undefined);
    },
    onExpired(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get: (path) => send('GET', path),
    post: (path, body) => send('POST', path, body ?? {}),
    patch: (path, body) => send('PATCH', path, body),
    put: (path, body) => send('PUT', path, body),
    del: (path) => send('DELETE', path),
    async upload(path, form) {
      return handle(await authed(path, () => ({ method: 'POST', headers: headers(false), body: form })));
    },
    async stream(path, body, onEvent, signal) {
      const res = await authed(path, () => ({ method: 'POST', headers: headers(true), body: JSON.stringify(body), signal }));
      if (!res.ok || !res.body || !res.headers.get('content-type')?.includes('text/event-stream')) {
        await handle(res);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';
        for (const raw of events) {
          if (!raw.startsWith('data:')) continue;
          try {
            onEvent(JSON.parse(raw.slice(5).trim()) as Record<string, unknown>);
          } catch {
            /* ignore malformed event */
          }
        }
      }
    },
    mediaUrl: (path) => `${baseUrl}${path}`,
  };
}
