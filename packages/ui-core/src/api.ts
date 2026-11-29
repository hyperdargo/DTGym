// Browser API client. Talks only to our backend (same origin / proxied /api). No provider
// URLs or credentials ever live in frontend code.

const DEFAULT_TOKEN_KEY = 'gym.session';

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

export interface Api {
  readonly baseUrl: string;
  token(): string | null;
  setToken(token: string | null): void;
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
  let token = readToken(tokenKey);

  const headers = (json: boolean): Record<string, string> => ({
    ...(json ? { 'content-type': 'application/json' } : {}),
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  });

  async function handle<T>(res: Response): Promise<T> {
    const payload = (await res.json().catch(() => null)) as { success?: boolean; data?: T; error?: string; code?: string } | null;
    if (!res.ok || !payload?.success) {
      if (res.status === 401) {
        token = null;
        writeToken(tokenKey, null);
      }
      throw new ApiError(payload?.error ?? `Request failed (${res.status})`, res.status, payload?.code ?? 'error');
    }
    return payload.data as T;
  }

  const send = async <T>(method: string, path: string, body?: unknown): Promise<T> =>
    handle<T>(await fetch(`${baseUrl}${path}`, { method, headers: headers(body !== undefined), body: body === undefined ? undefined : JSON.stringify(body) }));

  return {
    baseUrl,
    token: () => token,
    setToken(next) {
      token = next;
      writeToken(tokenKey, next);
    },
    get: (path) => send('GET', path),
    post: (path, body) => send('POST', path, body ?? {}),
    patch: (path, body) => send('PATCH', path, body),
    put: (path, body) => send('PUT', path, body),
    del: (path) => send('DELETE', path),
    async upload(path, form) {
      return handle(await fetch(`${baseUrl}${path}`, { method: 'POST', headers: headers(false), body: form }));
    },
    async stream(path, body, onEvent, signal) {
      const res = await fetch(`${baseUrl}${path}`, { method: 'POST', headers: headers(true), body: JSON.stringify(body), signal });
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
