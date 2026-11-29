import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApi } from '../src/api';
import { YouTubeEmbed } from '../src/youtube';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete window.YT;
});

describe('YouTubeEmbed (official IFrame Player API only)', () => {
  it('loads the official iframe_api script and creates a player with standard controls', async () => {
    const created: Record<string, unknown>[] = [];
    render(<YouTubeEmbed videoId="rT7DgCr-3pg" title="Bench demo" />);
    const script = document.head.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    expect(script).not.toBeNull();
    expect(screen.getByText('Loading video…')).toBeTruthy();
    await act(async () => {
      window.YT = {
        PlayerState: {},
        Player: class {
          constructor(_el: HTMLElement, options: Record<string, unknown>) {
            created.push(options);
            (options.events as { onError: (e: { data: number }) => void }).onError({ data: 150 });
          }
          destroy() {}
          pauseVideo() {}
          playVideo() {}
          nextVideo() {}
          previousVideo() {}
        } as unknown as NonNullable<Window['YT']>['Player'],
      };
      window.onYouTubeIframeAPIReady?.();
    });
    expect(created[0]).toMatchObject({ videoId: 'rT7DgCr-3pg', playerVars: { controls: 1 } });
    expect(screen.getByRole('alert').textContent).toMatch(/does not allow/);
    expect(screen.getByText(/YouTube controls ads/)).toBeTruthy();
  });

  it('skips unplayable playlist items, then shows the error if too many fail in a row', async () => {
    let events: { onError: (e: { data: number }) => void; onStateChange: (e: { data: number }) => void } | null = null;
    const next = vi.fn();
    render(<YouTubeEmbed playlistId="PLWEYu6iG-sMPzNA6ycWLrKrECLyRIZCiu" title="Mix" />);
    await act(async () => {
      window.YT = {
        PlayerState: {},
        Player: class {
          constructor(_el: HTMLElement, options: Record<string, unknown>) { events = options.events as typeof events; }
          destroy() {}
          pauseVideo() {}
          playVideo() {}
          nextVideo() { next(); }
          previousVideo() {}
        } as unknown as NonNullable<Window['YT']>['Player'],
      };
      window.onYouTubeIframeAPIReady?.();
    });
    await act(async () => { events!.onError({ data: 150 }); events!.onStateChange({ data: 1 }); });
    expect(next).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => { for (let i = 0; i < 6; i++) events!.onError({ data: 150 }); });
    expect(next).toHaveBeenCalledTimes(6);
    expect(screen.getByRole('alert').textContent).toMatch(/does not allow/);
  });
});

describe('api client', () => {
  it('sends the session token, unwraps data and surfaces errors', async () => {
    const calls: [string, RequestInit][] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      if (url.endsWith('/fail')) return new Response(JSON.stringify({ success: false, error: 'Nope', code: 'forbidden' }), { status: 403 });
      return new Response(JSON.stringify({ success: true, data: { ok: 1 } }), { status: 200 });
    });
    const api = createApi('');
    api.setToken('tkn');
    expect(await api.get('/api/x')).toEqual({ ok: 1 });
    expect((calls[0]![1].headers as Record<string, string>).authorization).toBe('Bearer tkn');
    await expect(api.post('/api/fail')).rejects.toMatchObject({ status: 403, code: 'forbidden', message: 'Nope' });
  });

  it('parses server-sent events from the coach stream', async () => {
    const body = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode('data: {"type":"meta"}\n\ndata: {"type":"delta","text":"Hi"}\n\n'));
        c.enqueue(new TextEncoder().encode('data: {"type":"done"}\n\n'));
        c.close();
      },
    });
    vi.stubGlobal('fetch', async () => new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    const events: unknown[] = [];
    await createApi('').stream('/api/coach/chat/stream', { message: 'hi' }, (e) => events.push(e));
    expect(events).toEqual([{ type: 'meta' }, { type: 'delta', text: 'Hi' }, { type: 'done' }]);
  });
});
