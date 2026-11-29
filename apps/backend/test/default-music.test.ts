import { describe, expect, it } from 'vitest';
import { DEFAULT_MUSIC_PLAYLISTS, PLATFORM_OWNER, RETIRED_MUSIC_PLAYLISTS, ensureDefaultMusic } from '../src/music/default-playlists.js';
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

  it('removes retired platform playlists but keeps the same playlist when a member added it', async () => {
    const { ctx, member } = await httpApp();
    const gym = (await ctx.store.gyms.find())[0]!;
    const bad = RETIRED_MUSIC_PLAYLISTS[0]!;
    const base = { gymId: gym.id, purpose: 'music' as const, youtubePlaylistId: bad, title: 'x', thumbnailUrl: '', items: [], itemsKnown: false, status: 'available' as const, refreshedAt: null, createdAt: new Date() };
    const platformYt = await ctx.store.ytPlaylists.insert({ ...base, id: 'yt-platform', ownerId: PLATFORM_OWNER });
    await ctx.store.musicPlaylists.insert({ id: 'mp-platform', gymId: gym.id, ownerId: PLATFORM_OWNER, name: 'Old', category: 'Rock', workoutFocus: null, shared: true, items: [{ source: 'youtube', playlistRef: platformYt.id }], createdAt: new Date() });
    await ctx.store.ytPlaylists.insert({ ...base, id: 'yt-member', ownerId: member.id });

    await ensureDefaultMusic(ctx);
    expect(await ctx.store.ytPlaylists.get('yt-platform')).toBeNull();
    expect(await ctx.store.musicPlaylists.get('mp-platform')).toBeNull();
    expect(await ctx.store.ytPlaylists.get('yt-member')).not.toBeNull();
    expect(DEFAULT_MUSIC_PLAYLISTS.some((p) => RETIRED_MUSIC_PLAYLISTS.includes(p.youtubePlaylistId))).toBe(false);
  });
});
