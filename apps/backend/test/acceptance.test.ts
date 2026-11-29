// Section 33 acceptance scenarios that the backend can prove automatically.
// 7, 8 (Android lock screen / notification) are device tests: docs/MANUAL_TESTS.md.
// 9 is also covered by web tests; 10 by scripts/secret-scan.mjs.
import { describe, expect, it } from 'vitest';
import { exerciseId, httpApp, TEST_KEY } from './helpers.js';

describe('Acceptance 1 — "What should I train today?"', () => {
  it('answers with the workout from the assigned weekly schedule (Monday = Chest & Triceps)', async () => {
    const { app, member, auth } = await httpApp();
    const res = await app.inject({ method: 'POST', url: '/api/coach/chat', headers: await auth(member), payload: { message: 'What should I train today?' } });
    expect(res.statusCode).toBe(200);
    const reply = res.json().data;
    expect(reply.intent).toBe('today_workout');
    expect(reply.source).toBe('recorded');
    expect(reply.content).toContain('Monday');
    expect(reply.content).toContain('Chest & Triceps');
    expect(reply.content).toContain('Bench Press');
    expect(reply.content).toContain('4 × 8 @ 50 kg');
    expect(reply.exerciseRefs.map((r: { name: string }) => r.name)).toContain('Bench Press');
  });

  it('follows the schedule on other days and reports rest days', async () => {
    const { app, member, auth, clock } = await httpApp();
    clock.now = new Date('2026-12-03T09:00:00Z'); // Thursday
    const thu = await app.inject({ method: 'POST', url: '/api/coach/chat', headers: await auth(member), payload: { message: "what's today's workout" } });
    expect(thu.json().data.content).toContain('Legs');
    clock.now = new Date('2026-12-02T09:00:00Z'); // Wednesday: rest
    const wed = await app.inject({ method: 'POST', url: '/api/coach/chat', headers: await auth(member), payload: { message: 'What should I train today?' } });
    expect(wed.json().data.content).toContain('rest day');
  });
});

describe('Acceptance 2 — workout completed → encouraging summary from real records', () => {
  it('summarises the logged sets and highlights real progress', async () => {
    const { app, ctx, member, auth, clock, fake } = await httpApp();
    const bench = await exerciseId(ctx, 'Bench Press');
    const headers = await auth(member);
    // Previous Monday: 50 kg × 8
    const s1 = (await app.inject({ method: 'POST', url: '/api/workouts/start', headers, payload: {} })).json().data.session;
    await app.inject({ method: 'POST', url: `/api/workouts/${s1.id}/sets`, headers, payload: { exerciseId: bench, weightKg: 50, reps: 8 } });
    await app.inject({ method: 'POST', url: `/api/workouts/${s1.id}/complete`, headers, payload: {} });
    // Today: 55 kg × 8 and 55 × 7
    clock.now = new Date('2026-12-07T09:00:00Z');
    const s2 = (await app.inject({ method: 'POST', url: '/api/workouts/start', headers, payload: {} })).json().data.session;
    clock.now = new Date('2026-12-07T09:45:00Z');
    await app.inject({ method: 'POST', url: `/api/workouts/${s2.id}/sets`, headers, payload: { exerciseId: bench, weightKg: 55, reps: 8 } });
    await app.inject({ method: 'POST', url: `/api/workouts/${s2.id}/sets`, headers, payload: { exerciseId: bench, weightKg: 55, reps: 7 } });
    fake.behaviour.Hermes = (req) => (JSON.stringify(req.messages).includes('55 kg × 8') ? 'Brilliant session — 55 kg for 8 on bench is a new best!' : 'Nice work.');
    const done = await app.inject({ method: 'POST', url: `/api/workouts/${s2.id}/complete`, headers, payload: {} });
    const summary = done.json().data.summary;
    expect(summary.recorded.totalSets).toBe(2);
    expect(summary.recorded.totalVolumeKg).toBe(55 * 8 + 55 * 7);
    expect(summary.recorded.durationMin).toBe(45);
    expect(summary.recorded.improvements[0]).toContain('55 kg × 8 (last time 50 kg × 8)');
    expect(summary.message.source).toBe('ai');
    expect(summary.message.text).toContain('55 kg');
  });

  it('falls back to the reviewed template (still built from records) when AI is down', async () => {
    const { app, ctx, member, auth, fake } = await httpApp();
    fake.behaviour = {};
    const headers = await auth(member);
    const bench = await exerciseId(ctx, 'Bench Press');
    const s = (await app.inject({ method: 'POST', url: '/api/workouts/start', headers, payload: {} })).json().data.session;
    await app.inject({ method: 'POST', url: `/api/workouts/${s.id}/sets`, headers, payload: { exerciseId: bench, weightKg: 40, reps: 10 } });
    const summary = (await app.inject({ method: 'POST', url: `/api/workouts/${s.id}/complete`, headers, payload: {} })).json().data.summary;
    expect(summary.message.source).toBe('template');
    expect(summary.message.text).toContain('1 sets across 1 exercises');
    expect(summary.message.text).not.toMatch(/lazy|shame|guilt/i);
  });
});

describe('Acceptance 3 — backend discovers iAPI models without exposing credentials', () => {
  it('lists provider models via GET /models and never returns the key', async () => {
    const { app, superAdmin, fake, ctx } = await httpApp();
    const headers = await superAdmin();
    const dash = (await app.inject({ method: 'GET', url: '/api/admin/ai/dashboard', headers })).json().data;
    const disc = await app.inject({ method: 'POST', url: `/api/admin/ai/providers/${dash.provider.id}/discover`, headers });
    expect(disc.json().data).toMatchObject({ supported: true, total: 2 });
    expect(fake.lastOptions?.apiKey).toBe(TEST_KEY); // key used server-side only
    expect(fake.lastOptions?.baseUrl).toBe(ctx.env.IAPI_BASE_URL);
    const after = await app.inject({ method: 'GET', url: '/api/admin/ai/dashboard', headers });
    expect(after.body).not.toContain(TEST_KEY);
    expect(after.body).not.toContain('encryptedKey');
    const data = after.json().data;
    expect(data.models.map((m: { modelId: string }) => m.modelId)).toEqual(['backup-model', 'Hermes']);
    expect(data.provider.credential).toEqual({ source: 'server-env', configured: true, editable: false });
  });

  it('refuses to accept the iAPI key through the dashboard', async () => {
    const { app, superAdmin } = await httpApp();
    const headers = await superAdmin();
    const dash = (await app.inject({ method: 'GET', url: '/api/admin/ai/dashboard', headers })).json().data;
    const res = await app.inject({ method: 'PUT', url: `/api/admin/ai/providers/${dash.provider.id}/credential`, headers, payload: { apiKey: 'sk-something-new' } });
    expect(res.statusCode).toBe(400);
    expect(res.body).toContain('IAPI_API_KEY');
  });
});

describe('Acceptance 4 — active model unavailable', () => {
  it('uses the fallback model', async () => {
    const { app, superAdmin, member, auth, fake } = await httpApp();
    const adminHeaders = await superAdmin();
    const dash = (await app.inject({ method: 'GET', url: '/api/admin/ai/dashboard', headers: adminHeaders })).json().data;
    await app.inject({ method: 'PATCH', url: `/api/admin/ai/providers/${dash.provider.id}`, headers: adminHeaders, payload: { fallbackModels: ['backup-model'] } });
    delete fake.behaviour.Hermes; // provider now answers 404 model_not_found for Hermes
    const res = await app.inject({ method: 'POST', url: '/api/coach/chat', headers: await auth(member), payload: { message: 'Any tips for sleep and recovery?' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.model).toEqual({ requested: 'backup-model', served: 'backup-model-served', fallback: true });
  });

  it('reports the failure gracefully when no model works', async () => {
    const { app, member, auth, fake } = await httpApp();
    fake.behaviour = {};
    const res = await app.inject({ method: 'POST', url: '/api/coach/chat', headers: await auth(member), payload: { message: 'Any tips for recovery?' } });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ success: false, code: 'ai_unavailable' });
    expect(res.json().error).toMatch(/temporarily unavailable/);
  });
});

describe('Acceptance 5 — trainer assigns a YouTube demo; member views it in-app', () => {
  it('stores the official video id with metadata and serves it on the exercise page', async () => {
    const { app, ctx, trainer, member, auth, fetchRoutes } = await httpApp();
    fetchRoutes.set('https://www.youtube.com/oembed', { status: 200, body: { title: 'Perfect Bench Press Form', author_name: 'Coach Channel', thumbnail_url: 'https://i.ytimg.com/vi/rT7DgCr-3pg/hqdefault.jpg' } });
    const bench = await exerciseId(ctx, 'Bench Press');
    const tHeaders = await auth(trainer);
    const video = (await app.inject({ method: 'POST', url: '/api/media/videos', headers: tHeaders, payload: { url: 'https://www.youtube.com/watch?v=rT7DgCr-3pg', muscleGroup: 'chest' } })).json().data;
    expect(video).toMatchObject({ youtubeId: 'rT7DgCr-3pg', title: 'Perfect Bench Press Form', status: 'available', metadataSource: 'oembed' });
    await app.inject({ method: 'POST', url: `/api/media/videos/${video.id}/link`, headers: tHeaders, payload: { exerciseId: bench, makeDefault: true } });
    const view = await app.inject({ method: 'GET', url: `/api/exercises/${bench}/videos`, headers: await auth(member) });
    expect(view.statusCode).toBe(200);
    expect(view.json().data.defaultVideoId).toBe(video.id);
    expect(view.json().data.videos[0].youtubeId).toBe('rT7DgCr-3pg');
  });

  it('members cannot add exercise videos', async () => {
    const { app, member, auth } = await httpApp();
    const res = await app.inject({ method: 'POST', url: '/api/media/videos', headers: await auth(member), payload: { url: 'https://youtu.be/rT7DgCr-3pg', muscleGroup: 'chest' } });
    expect(res.statusCode).toBe(403);
  });
});

describe('Acceptance 6 — member adds a YouTube playlist', () => {
  it('shows playlist info and returns an official-embed playback entry', async () => {
    const { app, member, auth, fetchRoutes } = await httpApp();
    fetchRoutes.set('https://www.youtube.com/oembed', { status: 200, body: { title: 'Gym Hype Mix', author_name: 'Someone', thumbnail_url: 'https://i.ytimg.com/vi/x/hqdefault.jpg' } });
    const headers = await auth(member);
    const yt = (await app.inject({ method: 'POST', url: '/api/media/youtube-playlists', headers, payload: { url: 'https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG', purpose: 'music' } })).json().data;
    expect(yt).toMatchObject({ title: 'Gym Hype Mix', status: 'available', itemsKnown: false });
    const pl = (await app.inject({ method: 'POST', url: '/api/music/playlists', headers, payload: { name: 'Hype', items: [{ source: 'youtube', playlistRef: yt.id }] } })).json().data;
    const playback = (await app.inject({ method: 'GET', url: `/api/music/playlists/${pl.id}/playback`, headers })).json().data;
    expect(playback.queue[0]).toMatchObject({ kind: 'youtube-embed', youtubePlaylistId: 'PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG', backgroundPlayback: false, offline: false });
    expect(playback.queue[0].notice).toMatch(/YouTube controls ads/);
  });
});

describe('Acceptance 9 (backend) — starting a workout offers the selected playlist; tracking continues', () => {
  it('returns the remembered playlist for the day focus and still logs sets', async () => {
    const { app, ctx, member, auth } = await httpApp();
    const headers = await auth(member);
    const pl = (await app.inject({ method: 'POST', url: '/api/music/playlists', headers, payload: { name: 'Chest Day', workoutFocus: 'chest', items: [] } })).json().data;
    await app.inject({ method: 'POST', url: '/api/music/workout-playlist', headers, payload: { focus: 'chest', playlistId: pl.id } });
    const start = (await app.inject({ method: 'POST', url: '/api/workouts/start', headers, payload: {} })).json().data;
    expect(start.music).toMatchObject({ offer: true, remembered: true, playlist: { id: pl.id } });
    const bench = await exerciseId(ctx, 'Bench Press');
    const logged = await app.inject({ method: 'POST', url: `/api/workouts/${start.session.id}/sets`, headers, payload: { exerciseId: bench, weightKg: 50, reps: 8 } });
    expect(logged.json().data.sets).toHaveLength(1);
  });
});
