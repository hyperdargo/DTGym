import { describe, expect, it } from 'vitest';
import { DEFAULT_MUSIC_PLAYLISTS, ensureDefaultMusic } from '../src/music/default-playlists.js';
import { httpApp } from './helpers.js';

describe('default workout music', () => {
  it('seeds shared YouTube playlists once and offers motivation music when a workout starts', async () => {
    const { app, ctx, member, auth } = await httpApp();
    const gyms = await ctx.store.gyms.find();
    expect(await ensureDefaultMusic(ctx)).toBe(DEFAULT_MUSIC_PLAYLISTS.length * gyms.length);
    expect(await ensureDefaultMusic(ctx)).toBe(0);
    for (const p of DEFAULT_MUSIC_PLAYLISTS) expect(p.youtubePlaylistId).toMatch(/^PL[\w-]{16,40}$/);

    const headers = await auth(member);
    const lists = (await app.inject({ method: 'GET', url: '/api/music/playlists', headers })).json().data as { id: string; shared: boolean }[];
    expect(lists.filter((l) => l.shared).length).toBeGreaterThanOrEqual(DEFAULT_MUSIC_PLAYLISTS.length);

    const pb = (await app.inject({ method: 'GET', url: `/api/music/playlists/${lists[0]!.id}/playback`, headers })).json().data;
    expect(pb.queue[0].kind).toBe('youtube-embed');

    const start = (await app.inject({ method: 'POST', url: '/api/workouts/start', headers, payload: {} })).json().data;
    expect(start.music.offer).toBe(true);
    expect(start.music.playlist.category).toBe('Workout Motivation');
  });
});
