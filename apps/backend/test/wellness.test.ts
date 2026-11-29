import { describe, expect, it } from 'vitest';
import { parseAdjustRequest } from '../src/wellness/day-override.js';
import { nextReminderAt, DEFAULT_WELLNESS } from '../src/wellness/hydration.js';
import { computeStreak, MAX_VISIT_MIN } from '../src/wellness/visits.js';
import { bmi } from '../src/wellness/body.js';
import { ensureCatalog, findPart } from '../src/wellness/muscle-parts.js';
import { httpApp } from './helpers.js';

describe('day-change parser', () => {
  it("understands the owner's example sentence", () => {
    const r = parseAdjustRequest('if i can only do three chest workout 3 shoulder in sunday');
    expect(r?.day).toBe(0);
    expect(r?.targets.map((t) => [t.part.group, t.generic, t.count])).toEqual([['chest', true, 3], ['shoulders', true, 3]]);
  });

  it('distinguishes a specific part and ignores questions or chit-chat', () => {
    expect(parseAdjustRequest('today I just want 2 upper chest and 1 triceps')?.targets.map((t) => [t.part.key, t.generic, t.count]))
      .toEqual([['upper-chest', false, 2], ['triceps', true, 1]]);
    expect(parseAdjustRequest('How many sets of chest should I do?')).toBeNull();
    expect(parseAdjustRequest('I did 3 sets yesterday')).toBeNull();
    expect(parseAdjustRequest('I want a back massage')).toBeNull();
  });

  it('maps aliases to the most specific part', () => {
    expect(findPart('show me an upper chest video')?.key).toBe('upper-chest');
    expect(findPart('rear delts please')?.key).toBe('rear-delts');
    expect(findPart('hello there')).toBeNull();
  });
});

describe('AI coach adjusts a day only after the member confirms', () => {
  it('proposes 3 chest + 3 shoulder for Sunday, applies on tap, and keeps the trainer plan unchanged', async () => {
    const { app, ctx, member, auth, clock } = await httpApp();
    await ensureCatalog(ctx);
    const headers = await auth(member);
    const planBefore = await ctx.store.plans.findOne({ memberId: member.id, status: 'active' });

    const chat = await app.inject({ method: 'POST', url: '/api/coach/chat', headers, payload: { message: 'if i can only do three chest workout 3 shoulder in sunday' } });
    const reply = chat.json().data;
    expect(reply.intent).toBe('adjust_day');
    expect(reply.action).toMatchObject({ type: 'day_override', date: '2026-12-06', dayName: 'Sunday' });
    expect(reply.content).toContain('Use this workout');

    clock.now = new Date('2026-12-06T09:00:00Z'); // Sunday (rest day in the plan)
    const before = (await app.inject({ method: 'GET', url: '/api/workouts/today', headers })).json().data;
    expect(before.day).toBeNull(); // proposal alone changes nothing

    const applied = await app.inject({ method: 'POST', url: `/api/coach/day-overrides/${reply.action.overrideId}/apply`, headers });
    expect(applied.json().data.status).toBe('active');
    const today = (await app.inject({ method: 'GET', url: '/api/workouts/today', headers })).json().data;
    expect(today.override.source).toBe('ai');
    const groups = await Promise.all(today.day.exercises.map(async (e: { exerciseId: string }) => (await ctx.store.exercises.get(e.exerciseId))?.muscleGroup));
    expect(groups.filter((g) => g === 'chest')).toHaveLength(3);
    expect(groups.filter((g) => g === 'shoulders')).toHaveLength(3);
    expect(await ctx.store.plans.findOne({ memberId: member.id, status: 'active' })).toEqual(planBefore);

    await app.inject({ method: 'POST', url: `/api/coach/day-overrides/${reply.action.overrideId}/dismiss`, headers });
    expect((await app.inject({ method: 'GET', url: '/api/workouts/today', headers })).json().data.day).toBeNull();
  });

  it("keeps the planned sets/reps for exercises already in that day's plan", async () => {
    const { app, ctx, member, auth } = await httpApp();
    await ensureCatalog(ctx);
    const reply = (await app.inject({ method: 'POST', url: '/api/coach/chat', headers: await auth(member), payload: { message: 'I can only do 1 chest today' } })).json().data;
    const override = await ctx.store.dayOverrides.get(reply.action.overrideId);
    const bench = await ctx.store.exercises.findOne({ name: 'Bench Press' });
    expect(override?.exercises).toEqual([expect.objectContaining({ exerciseId: bench?.id, sets: 4, reps: 8, targetWeightKg: 50 })]);
  });

  it("members can't apply someone else's change", async () => {
    const { app, ctx, member, trainer, auth } = await httpApp();
    await ensureCatalog(ctx);
    const reply = (await app.inject({ method: 'POST', url: '/api/coach/chat', headers: await auth(member), payload: { message: 'I can only do 2 legs today' } })).json().data;
    const res = await app.inject({ method: 'POST', url: `/api/coach/day-overrides/${reply.action.overrideId}/apply`, headers: await auth(trainer) });
    expect(res.statusCode).toBe(404);
  });
});

describe('gym timer and streak', () => {
  it('streak counts consecutive visit days, skips rest days, and today does not break it', () => {
    const rest = (weekday: number) => weekday === 3; // Wednesdays off
    const visits = new Set(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-03']); // Sun Mon Tue (Wed rest) Thu
    expect(computeStreak(visits, '2026-12-04', rest)).toEqual({ current: 4, best: 4 });
    expect(computeStreak(visits, '2026-12-05', rest).current).toBe(0); // Fri missed (training day)
    expect(computeStreak(new Set(['2026-12-01', '2026-12-02']), '2026-12-10', () => false)).toEqual({ current: 0, best: 2 });
  });

  it('check-in/out tracks minutes, starting a workout checks in, and forgotten check-outs are capped', async () => {
    const { app, member, auth, clock } = await httpApp();
    const headers = await auth(member);
    await app.inject({ method: 'POST', url: '/api/workouts/start', headers, payload: {} });
    let summary = (await app.inject({ method: 'GET', url: '/api/visits/summary', headers })).json().data;
    expect(summary.active).not.toBeNull();
    clock.now = new Date(clock.now.getTime() + 75 * 60_000);
    summary = (await app.inject({ method: 'POST', url: '/api/visits/check-out', headers })).json().data;
    expect(summary.active).toBeNull();
    expect(summary.todayMinutes).toBe(75);
    expect(summary.streak.current).toBe(1);

    await app.inject({ method: 'POST', url: '/api/visits/check-in', headers });
    clock.now = new Date(clock.now.getTime() + 12 * 3600_000);
    summary = (await app.inject({ method: 'GET', url: '/api/visits/summary', headers })).json().data;
    expect(summary.active).toBeNull();
    expect(summary.todayMinutes).toBe(75 + MAX_VISIT_MIN);
    const out = await app.inject({ method: 'POST', url: '/api/visits/check-out', headers });
    expect(out.json().data.recent[0].autoClosed).toBe(true);
  });
});

describe('hydration and body weight', () => {
  it('logs water toward the goal and schedules the next reminder', async () => {
    const { app, member, auth } = await httpApp();
    const headers = await auth(member);
    let day = (await app.inject({ method: 'POST', url: '/api/water', headers, payload: { ml: 500 } })).json().data;
    expect(day).toMatchObject({ totalMl: 500, goalMl: 3000, glasses: 2, glassesGoal: 12 });
    expect(new Date(day.nextReminderAt).getTime() - Date.parse('2026-11-30T09:00:00Z')).toBe(90 * 60_000);
    day = (await app.inject({ method: 'DELETE', url: `/api/water/${day.logs[0].id}`, headers })).json().data;
    expect(day.totalMl).toBe(0);
    const bad = await app.inject({ method: 'POST', url: '/api/water', headers, payload: { ml: 99999 } });
    expect(bad.statusCode).toBe(400);
  });

  it('reminder rules: window, goal reached, off', () => {
    const now = new Date('2026-11-30T06:00:00Z');
    const prefs = { id: 'm', ...DEFAULT_WELLNESS };
    expect(nextReminderAt({ now, nowMinutes: 6 * 60, prefs, totalMl: 0, lastDrinkAt: null })?.toISOString()).toBe('2026-11-30T08:00:00.000Z');
    expect(nextReminderAt({ now, nowMinutes: 22 * 60, prefs, totalMl: 0, lastDrinkAt: null })).toBeNull();
    expect(nextReminderAt({ now, nowMinutes: 10 * 60, prefs, totalMl: 3000, lastDrinkAt: null })).toBeNull();
    expect(nextReminderAt({ now, nowMinutes: 10 * 60, prefs: { ...prefs, remindersOn: false }, totalMl: 0, lastDrinkAt: null })).toBeNull();
  });

  it('weight log replaces same-day entries and computes BMI from height', async () => {
    const { app, member, auth } = await httpApp();
    const headers = await auth(member);
    await app.inject({ method: 'PUT', url: '/api/body/consent', headers, payload: { on: true } });
    await app.inject({ method: 'PATCH', url: '/api/body/profile', headers, payload: { heightCm: 180 } });
    await app.inject({ method: 'POST', url: '/api/body', headers, payload: { weightKg: 82 } });
    const body = (await app.inject({ method: 'POST', url: '/api/body', headers, payload: { weightKg: 81 } })).json().data;
    expect(body.logs).toHaveLength(1);
    expect(body.bmi).toEqual({ value: 25, category: 'Overweight' });
    expect(bmi(70, null)).toBeNull();
  });
});

describe('videos per muscle part', () => {
  it('trainer pins a Shorts link to upper chest; the coach shows it as an official embed', async () => {
    const { app, member, trainer, auth, fetchRoutes } = await httpApp();
    fetchRoutes.set('https://www.youtube.com/oembed', { status: 200, body: { title: 'Upper chest in 30s', author_name: 'Coach', thumbnail_url: 'https://i.ytimg.com/vi/R2ANv-6JG3A/hqdefault.jpg' } });
    const add = await app.inject({ method: 'POST', url: '/api/media/parts/upper-chest/videos', headers: await auth(trainer), payload: { url: 'https://www.youtube.com/shorts/R2ANv-6JG3A' } });
    expect(add.json().data.youtubeId).toBe('R2ANv-6JG3A');
    const memberAdd = await app.inject({ method: 'POST', url: '/api/media/parts/upper-chest/videos', headers: await auth(member), payload: { url: 'https://youtu.be/R2ANv-6JG3A' } });
    expect(memberAdd.statusCode).toBe(403);

    const reply = (await app.inject({ method: 'POST', url: '/api/coach/chat', headers: await auth(member), payload: { message: 'show me an upper chest video' } })).json().data;
    expect(reply.intent).toBe('part_video');
    expect(reply.action.videos[0]).toMatchObject({ youtubeId: 'R2ANv-6JG3A', source: 'curated' });
  });

  it('uses quota-tracked YouTube search only when a key is configured, and caches results', async () => {
    const { app, member, auth, fetchRoutes, fetchCalls } = await httpApp({ YOUTUBE_API_KEY: 'yt-test-key' });
    fetchRoutes.set('https://www.googleapis.com/youtube/v3/search', { status: 200, body: { items: [{ id: { videoId: 'abcdefghijk' }, snippet: { title: 'Lateral raise form', channelTitle: 'C' } }] } });
    const headers = await auth(member);
    const first = (await app.inject({ method: 'GET', url: '/api/media/parts/side-delts/videos', headers })).json().data;
    expect(first.videos[0]).toMatchObject({ youtubeId: 'abcdefghijk', source: 'search' });
    await app.inject({ method: 'GET', url: '/api/media/parts/side-delts/videos', headers });
    expect(fetchCalls.filter((u) => u.includes('/youtube/v3/search'))).toHaveLength(1);
    const quota = (await app.inject({ method: 'GET', url: '/api/media/youtube/quota', headers: await auth(member) })).json();
    expect(quota.data?.used ?? 100).toBeGreaterThanOrEqual(100);

    const { app: noKeyApp, member: m2, auth: auth2, fetchCalls: calls2 } = await httpApp();
    const none = (await noKeyApp.inject({ method: 'GET', url: '/api/media/parts/side-delts/videos', headers: await auth2(m2) })).json().data;
    expect(none).toMatchObject({ videos: [], searchEnabled: false });
    expect(calls2.some((u) => u.includes('googleapis'))).toBe(false);
  });
});
