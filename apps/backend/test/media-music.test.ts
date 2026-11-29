import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, signMediaToken, verifyMediaToken } from '../src/lib/crypto.js';
import { parseIsoDuration } from '../src/media/youtube-client.js';
import { parsePlaylistId, parseVideoId } from '../src/media/youtube-ids.js';
import { refreshStaleMedia } from '../src/media/media-service.js';
import { parseRange, sniffAudio } from '../src/music/audio-files.js';
import { httpApp, seeded } from './helpers.js';

const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(200, 1)]);

function multipart(fields: Record<string, string>, file: Buffer) {
  const boundary = '----test';
  const parts = Object.entries(fields).map(([k, v]) => `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`).join('');
  const body = Buffer.concat([
    Buffer.from(parts),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n`),
    file,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { body, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('YouTube id parsing', () => {
  it('accepts official URL forms only', () => {
    expect(parseVideoId('https://www.youtube.com/watch?v=rT7DgCr-3pg&t=3')).toBe('rT7DgCr-3pg');
    expect(parseVideoId('https://youtu.be/rT7DgCr-3pg')).toBe('rT7DgCr-3pg');
    expect(parseVideoId('https://www.youtube.com/shorts/rT7DgCr-3pg')).toBe('rT7DgCr-3pg');
    expect(parseVideoId('rT7DgCr-3pg')).toBe('rT7DgCr-3pg');
    expect(parseVideoId('https://evil.example/watch?v=rT7DgCr-3pg')).toBeNull();
    expect(parseVideoId('not a url')).toBeNull();
    expect(parsePlaylistId('https://music.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG')).toBe('PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG');
    expect(parsePlaylistId('https://www.youtube.com/watch?v=x')).toBeNull();
    expect(parseIsoDuration('PT1H2M3S')).toBe(3723);
    expect(parseIsoDuration('bogus')).toBeNull();
  });
});

describe('YouTube Data API (backend only, quota-aware)', () => {
  it('uses the Data API with the server key, detects deleted/private videos and stops near quota', async () => {
    const { app, trainer, auth, ctx, fetchRoutes, fetchCalls } = await httpApp({ YOUTUBE_API_KEY: 'yt-server-key', YOUTUBE_DAILY_QUOTA: '2' });
    fetchRoutes.set('https://www.googleapis.com/youtube/v3/videos', { status: 200, body: { items: [{ snippet: { title: 'Squat Tutorial', description: 'd', channelTitle: 'C', thumbnails: { high: { url: 'https://i.ytimg.com/t.jpg' } } }, contentDetails: { duration: 'PT4M5S' }, status: { privacyStatus: 'public', embeddable: true, uploadStatus: 'processed' } }] } });
    const headers = await auth(trainer);
    const v = (await app.inject({ method: 'POST', url: '/api/media/videos', headers, payload: { url: 'https://youtu.be/aaaaaaaaaaa', muscleGroup: 'legs' } })).json().data;
    expect(v).toMatchObject({ title: 'Squat Tutorial', durationSec: 245, embeddable: true, metadataSource: 'data-api' });
    expect(fetchCalls[0]).toContain('key=yt-server-key');
    expect(JSON.stringify(v)).not.toContain('yt-server-key');
    fetchRoutes.set('https://www.googleapis.com/youtube/v3/videos', { status: 200, body: { items: [] } });
    const refreshed = (await app.inject({ method: 'POST', url: `/api/media/videos/${v.id}/refresh`, headers })).json().data;
    expect(refreshed.status).toBe('deleted');
    // quota (2 * 0.9) is now exhausted → oEmbed fallback (keyless)
    fetchRoutes.set('https://www.youtube.com/oembed', { status: 401, body: {} });
    const priv = (await app.inject({ method: 'POST', url: '/api/media/videos', headers, payload: { url: 'https://youtu.be/bbbbbbbbbbb', muscleGroup: 'legs' } })).json().data;
    expect(priv).toMatchObject({ status: 'private', metadataSource: 'oembed' });
    expect(fetchCalls.at(-1)).not.toContain('key=');
    const admin = await ctx.store.users.findOne({ role: 'GYM_ADMIN' });
    const quota = (await app.inject({ method: 'GET', url: '/api/media/youtube/quota', headers: await auth(admin!) })).json().data;
    expect(quota).toMatchObject({ used: 2, limit: 2, exhausted: true, dataApiConfigured: true });
  });

  it('lists playlist items via the Data API, skipping private/deleted entries', async () => {
    const { app, member, auth, fetchRoutes } = await httpApp({ YOUTUBE_API_KEY: 'k' });
    fetchRoutes.set('https://www.googleapis.com/youtube/v3/playlists', { status: 200, body: { items: [{ snippet: { title: 'Run Mix', thumbnails: {} } }] } });
    fetchRoutes.set('https://www.googleapis.com/youtube/v3/playlistItems', { status: 200, body: { items: [
      { snippet: { title: 'Song A', resourceId: { videoId: 'aaaaaaaaaaa' }, thumbnails: {} }, status: { privacyStatus: 'public' } },
      { snippet: { title: 'Private video', resourceId: { videoId: 'bbbbbbbbbbb' } }, status: { privacyStatus: 'private' } },
    ] } });
    const pl = (await app.inject({ method: 'POST', url: '/api/media/youtube-playlists', headers: await auth(member), payload: { url: 'PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG' } })).json().data;
    expect(pl).toMatchObject({ title: 'Run Mix', itemsKnown: true });
    expect(pl.items.map((i: { title: string }) => i.title)).toEqual(['Song A']);
  });

  it('refreshes stale metadata in the background job without losing good titles on network errors', async () => {
    const { ctx, trainer, clock } = await seeded();
    const video = await ctx.store.videos.insert({ id: 'v1', gymId: trainer.gymId, youtubeId: 'aaaaaaaaaaa', title: 'Keep me', description: '', thumbnailUrl: '', channelTitle: '', durationSec: null, embeddable: true, status: 'available', metadataSource: 'oembed', metadataFetchedAt: new Date('2026-11-01'), muscleGroup: 'legs', exerciseIds: [], addedBy: trainer.id, createdAt: clock.now });
    (ctx as { fetchImpl: typeof fetch }).fetchImpl = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await refreshStaleMedia(ctx)).toEqual({ videos: 1, playlists: 0 });
    expect((await ctx.store.videos.get(video.id))?.title).toBe('Keep me');
  });
});

describe('gym music library', () => {
  it('admins upload sniffed audio; members stream it with byte ranges via signed URLs', async () => {
    const { app, admin, member, auth } = await httpApp();
    const form = multipart({ title: 'Power Up', artist: 'Gym Band', category: 'Heavy Lifting', license: 'owned' }, MP3);
    const memberTry = await app.inject({ method: 'POST', url: '/api/music/tracks', headers: { ...(await auth(member)), ...form.headers }, payload: form.body });
    expect(memberTry.statusCode).toBe(403);
    const up = await app.inject({ method: 'POST', url: '/api/music/tracks', headers: { ...(await auth(admin)), ...form.headers }, payload: form.body });
    const track = up.json().data;
    expect(track).toMatchObject({ mimeType: 'audio/mpeg', sizeBytes: MP3.length, category: 'Heavy Lifting' });
    const mh = await auth(member);
    const { url } = (await app.inject({ method: 'GET', url: `/api/music/tracks/${track.id}/stream-url`, headers: mh })).json().data;
    const partial = await app.inject({ method: 'GET', url, headers: { range: 'bytes=0-9' } });
    expect(partial.statusCode).toBe(206);
    expect(partial.headers['content-range']).toBe(`bytes 0-9/${MP3.length}`);
    expect(partial.rawPayload.subarray(0, 3).toString()).toBe('ID3');
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: url.replace(/token=.*/, 'token=forged-token-value') })).statusCode).toBe(401);
    const found = (await app.inject({ method: 'GET', url: '/api/music/tracks?q=power&category=Heavy%20Lifting', headers: mh })).json().data;
    expect(found).toHaveLength(1);
    const fav = (await app.inject({ method: 'POST', url: `/api/music/favorites/${track.id}`, headers: mh })).json().data;
    expect(fav.favorites).toEqual([track.id]);
    const played = (await app.inject({ method: 'POST', url: `/api/music/plays/${track.id}`, headers: mh })).json().data;
    expect(played.recent[0].trackId).toBe(track.id);
    const dl = await app.inject({ method: 'GET', url: `/api/music/tracks/${track.id}/stream-url?purpose=download`, headers: mh });
    expect(dl.statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: `/api/music/downloads/${track.id}`, headers: mh })).statusCode).toBe(200);
    const pl = (await app.inject({ method: 'POST', url: '/api/music/playlists', headers: mh, payload: { name: 'Mine', items: [{ source: 'library', trackId: track.id }] } })).json().data;
    const playback = (await app.inject({ method: 'GET', url: `/api/music/playlists/${pl.id}/playback`, headers: mh })).json().data;
    expect(playback.queue[0]).toMatchObject({ kind: 'native-stream', backgroundPlayback: true, offline: true });
    expect((await app.inject({ method: 'DELETE', url: `/api/music/tracks/${track.id}`, headers: await auth(admin) })).statusCode).toBe(200);
  });

  it('rejects non-audio uploads', async () => {
    const { app, admin, auth } = await httpApp();
    const form = multipart({ title: 'x', category: 'Cardio', license: 'owned' }, Buffer.from('<html>not audio at all</html>'));
    const res = await app.inject({ method: 'POST', url: '/api/music/tracks', headers: { ...(await auth(admin)), ...form.headers }, payload: form.body });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/Unsupported audio/);
  });

  it('members cannot publish gym-wide playlists or reference unknown items', async () => {
    const { app, member, auth } = await httpApp();
    const headers = await auth(member);
    expect((await app.inject({ method: 'POST', url: '/api/music/playlists', headers, payload: { name: 'x', shared: true } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/music/playlists', headers, payload: { name: 'x', items: [{ source: 'library', trackId: 'nope' }] } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/music/sources' })).json().data.sources.map((s: { id: string }) => s.id)).toEqual(['library', 'youtube']);
  });

  it('sniffs supported containers and parses ranges', () => {
    expect(sniffAudio(Buffer.concat([Buffer.from('fLaC'), Buffer.alloc(12)]))).toBe('flac');
    expect(sniffAudio(Buffer.concat([Buffer.from('OggS'), Buffer.alloc(12)]))).toBe('ogg');
    expect(sniffAudio(Buffer.concat([Buffer.alloc(4), Buffer.from('ftyp'), Buffer.alloc(8)]))).toBe('m4a');
    expect(sniffAudio(Buffer.from([0xff, 0xf1, ...Array(14).fill(0)]))).toBe('aac');
    expect(sniffAudio(Buffer.from([0xff, 0xfb, ...Array(14).fill(0)]))).toBe('mp3');
    expect(sniffAudio(Buffer.alloc(4))).toBeNull();
    expect(parseRange('bytes=-5', 100)).toEqual({ start: 95, end: 99 });
    expect(parseRange('bytes=10-', 100)).toEqual({ start: 10, end: 99 });
    expect(parseRange('bytes=200-300', 100)).toBeNull();
    expect(parseRange('items=1-2', 100)).toBeNull();
  });
});

describe('crypto helpers', () => {
  it('round-trips encrypted secrets and rejects tampered media tokens', () => {
    const key = Buffer.alloc(32, 3).toString('base64');
    expect(decryptSecret(encryptSecret('secret', key), key)).toBe('secret');
    expect(() => encryptSecret('x', 'c2hvcnQ=')).toThrow(/32 bytes/);
    const token = signMediaToken('track:1', 'u1', 2000, 's');
    expect(verifyMediaToken(token, 'track:1', 1000, 's')).toBe('u1');
    expect(verifyMediaToken(token, 'track:1', 3000, 's')).toBeNull();
    expect(verifyMediaToken(token, 'track:2', 1000, 's')).toBeNull();
    expect(verifyMediaToken(token, 'track:1', 1000, 'other')).toBeNull();
  });
});
