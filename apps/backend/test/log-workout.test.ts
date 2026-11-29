import { describe, expect, it } from 'vitest';
import { classifyIntent } from '../src/ai/coach/coach.js';
import { ensureCatalog } from '../src/wellness/muscle-parts.js';
import { applyWeightEdit, parseCardioMinutes, parseDuration, parseListedExercises, parseLogRequest } from '../src/wellness/log-workout.js';
import { httpApp } from './helpers.js';

describe('saving a finished workout from the coach', () => {
  it('reads durations people actually type', () => {
    expect(parseDuration('i did all this for 1 hours 14 min record and save it')).toBe(74);
    expect(parseDuration('took 74 mins')).toBe(74);
    expect(parseDuration('1h14m')).toBe(74);
    expect(parseDuration('1:14 hrs')).toBe(74);
    expect(parseDuration('1.5 hours')).toBe(90);
    expect(parseDuration('no time given')).toBeNull();
  });

  it('recognises save requests but not questions or plan edits', () => {
    expect(parseLogRequest('i did all this for 1 hours 14 min record and save it')).toEqual({ when: 'today', minutes: 74 });
    expect(parseLogRequest('finished yesterday’s workout, log it')).toMatchObject({ when: 'yesterday' });
    expect(parseLogRequest('save my workout')).toMatchObject({ when: 'today', minutes: null });
    expect(parseLogRequest('how do i log a set?')).toBeNull();
    expect(parseLogRequest('make tuesday legs only')).toBeNull();
    expect(classifyIntent('i did all this for 1 hours 14 min record and save it')).toBe('log_workout');
    expect(classifyIntent('I did my workout but my shoulder hurts, save it')).toBe('pain');
  });

  it('reads the exercises the member typed instead of the plan, with cardio kept apart', async () => {
    const { app, ctx, admin, auth } = await httpApp();
    await ensureCatalog(ctx);
    const headers = await auth(admin);
    const catalog = await ctx.store.exercises.find();
    const msg = 'so i did Pec Deck Fly 3 sets 12 reps, Bench Press 3 sets 9 reps, Machine Chest Press 3 sets 12 reps then for Triceps Rope Pushdown 3 sets 12 reps, Overhead Triceps Extension 3 sets 12 reps then cardio for 20 mins record all this for today sunday';
    expect(classifyIntent(msg)).toBe('log_workout');
    expect(parseLogRequest(msg)).toEqual({ when: 'today', minutes: null }); // 20 min is cardio, not the whole session
    expect(parseCardioMinutes(msg)).toBe(20);
    const listed = parseListedExercises(msg, catalog);
    expect(listed.map((e) => [e.name, e.sets, e.reps])).toEqual([
      ['Pec Deck Fly', 3, 12], ['Bench Press', 3, 9], ['Machine Chest Press', 3, 12], ['Rope Pushdown', 3, 12], ['Overhead Triceps Extension', 3, 12],
    ]);
    expect(parseListedExercises('incline barbell press 4x8 at 40 kg', catalog)[0]).toMatchObject({ name: 'Incline Barbell Press', sets: 4, reps: 8, weightKg: 40 });

    // No routine at all, and it still works from what was typed.
    const reply = (await app.inject({ method: 'POST', url: '/api/coach/chat', headers, payload: { threadId: null, message: msg } })).json().data;
    expect(reply.action).toMatchObject({ type: 'log_workout', title: 'Chest & Triceps', cardioMinutes: 20, minutes: null });
    expect(reply.action.exercises).toHaveLength(5);
    const { date, minutes, cardioMinutes, title, exercises } = reply.action;
    const saved = await app.inject({ method: 'POST', url: '/api/workouts/log-completed', headers, payload: { date, minutes, cardioMinutes, title, exercises } });
    expect(saved.statusCode).toBe(200);
    const [session] = await ctx.store.sessions.find({});
    expect(session!.sets).toHaveLength(15);
    expect(session!.notes).toMatch(/cardio 20 min/);

    // "brench press is 5 and other all are 20kgs" revises the proposal and keeps the Save button.
    const threadId = reply.threadId;
    const fix = (await app.inject({ method: 'POST', url: '/api/coach/chat', headers, payload: { threadId, message: 'brench press is 5 and other all are 20kgs' } })).json().data;
    expect(fix.action?.type).toBe('log_workout');
    const kg = Object.fromEntries(fix.action.exercises.map((e: { name: string; weightKg: number }) => [e.name, e.weightKg]));
    expect(kg).toEqual({ 'Pec Deck Fly': 20, 'Bench Press': 5, 'Machine Chest Press': 20, 'Rope Pushdown': 20, 'Overhead Triceps Extension': 20 });
    const resave = await app.inject({ method: 'POST', url: '/api/workouts/log-completed', headers, payload: { ...fix.action, type: undefined } });
    expect(resave.statusCode).toBe(200);
    const sessions = await ctx.store.sessions.find({});
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.sets.find((x) => x.weightKg === 5)).toBeTruthy();

    // The Workouts page sees it as done today.
    const today = (await app.inject({ method: 'GET', url: '/api/workouts/today', headers })).json().data;
    expect(today.done).toHaveLength(1);
    expect(today.done[0]).toMatchObject({ title: 'Chest & Triceps', sets: 15 });
    expect(today.done[0].exercises.map((e: { name: string }) => e.name)).toContain('Rope Pushdown');
  });

  it('proposes from the plan, saves only on confirm, refuses a second save, and feeds the stats', async () => {
    const { app, ctx, admin, auth } = await httpApp();
    await ensureCatalog(ctx);
    const headers = await auth(admin);
    const chat = async (message: string) =>
      (await app.inject({ method: 'POST', url: '/api/coach/chat', headers, payload: { threadId: null, message } })).json().data;
    const plan = await chat('make a routine: sunday chest, monday back, tuesday legs, thursday shoulders, friday arms, 3 sets 10 reps');
    await app.inject({ method: 'POST', url: '/api/me/plan', headers, payload: { name: plan.action.name, schedule: plan.action.schedule } });

    const reply = await chat('i did all this for 1 hours 14 min record and save it');
    expect(reply.intent).toBe('log_workout');
    expect(reply.action).toMatchObject({ type: 'log_workout', minutes: 74 });
    expect(reply.action.exercises.length).toBeGreaterThan(0);
    expect(await ctx.store.sessions.find({})).toHaveLength(0); // nothing saved until confirmed

    const { date, minutes, title, exercises } = reply.action;
    const save = () => app.inject({ method: 'POST', url: '/api/workouts/log-completed', headers, payload: { date, minutes, title, exercises } });
    const saved = await save();
    expect(saved.statusCode).toBe(200);
    expect(saved.json().data.kcal).toBeGreaterThan(0);
    const sessions = await ctx.store.sessions.find({});
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.completedAt).not.toBeNull();
    expect(sessions[0]!.sets.length).toBe(exercises.reduce((a: number, e: { sets: number }) => a + e.sets, 0));
    const visits = await ctx.store.gymVisits.find({});
    expect(Math.round((visits[0]!.checkOutAt!.getTime() - visits[0]!.checkInAt.getTime()) / 60_000)).toBe(74);

    // Saving again (e.g. corrected) replaces the coach-saved workout instead of adding a second one.
    expect((await save()).statusCode).toBe(200);
    expect(await ctx.store.sessions.find({})).toHaveLength(1);
    expect((await chat('i finished my workout, save it')).content).toMatch(/already saved/);

    const stats = (await app.inject({ method: 'GET', url: '/api/stats?weeks=4', headers })).json().data;
    expect(stats.totals.sessions).toBe(1);
    expect(stats.totals.minutes).toBe(74);
  });
});

describe('weight corrections', () => {
  const ex = [{ name: 'Bench Press', weightKg: 0 }, { name: 'Pec Deck Fly', weightKg: 0 }, { name: 'Rope Pushdown', weightKg: 0 }];
  it('applies named weights, a default for the rest, and ignores unrelated text', () => {
    expect(applyWeightEdit('bench press is 5 and other all are 20kgs', ex)?.map((e) => e.weightKg)).toEqual([5, 20, 20]);
    expect(applyWeightEdit('pec deck at 30 kg', ex)).toBeNull(); // "pec deck" is not the full name "pec deck fly"
    expect(applyWeightEdit('pec deck fly at 30 kg', ex)?.map((e) => e.weightKg)).toEqual([0, 30, 0]);
    expect(applyWeightEdit('all 15kg', ex)?.map((e) => e.weightKg)).toEqual([15, 15, 15]);
    expect(applyWeightEdit('thanks coach', ex)).toBeNull();
  });
});

describe('the member already logged sets live today', () => {
  const typed = 'so i did Pec Deck Fly 3 sets 12 reps, Bench Press 3 sets 9 reps, Machine Chest Press 3 sets 12 reps then for Triceps Rope Pushdown 3 sets 12 reps, Overhead Triceps Extension 3 sets 12 reps then cardio for 20 mins record all this for today sunday.';

  async function setup() {
    const h = await httpApp();
    await ensureCatalog(h.ctx);
    const headers = await h.auth(h.admin);
    const bench = (await h.ctx.store.exercises.find()).find((e) => e.name === 'Dumbbell Bench Press')!.id;
    const s = (await h.app.inject({ method: 'POST', url: '/api/workouts/start', headers, payload: {} })).json().data.session;
    for (let i = 0; i < 3; i++) await h.app.inject({ method: 'POST', url: `/api/workouts/${s.id}/sets`, headers, payload: { exerciseId: bench, weightKg: 5, reps: 10 } });
    const chat = async (message: string) => (await h.app.inject({ method: 'POST', url: '/api/coach/chat', headers, payload: { threadId: null, message } })).json().data;
    const save = (a: Record<string, unknown>) => h.app.inject({ method: 'POST', url: '/api/workouts/log-completed', headers, payload: { ...a, type: undefined } });
    return { ...h, headers, s, chat, save };
  }

  it('saves the typed exercises, not the unfinished session, with weights from the same message', async () => {
    const { ctx, chat, save, app, headers } = await setup();
    const reply = await chat(`${typed} brench press is 5 and other all are 20kgs.`);
    const kg = Object.fromEntries(reply.action.exercises.map((e: { name: string; weightKg: number }) => [e.name, e.weightKg]));
    expect(kg).toEqual({ 'Pec Deck Fly': 20, 'Bench Press': 5, 'Machine Chest Press': 20, 'Rope Pushdown': 20, 'Overhead Triceps Extension': 20 });
    const res = await save(reply.action);
    expect(res.statusCode).toBe(200);
    expect(res.json().data.tomorrow).toMatch(/^Hurray, today's workout is done!/);
    const sessions = await ctx.store.sessions.find({});
    expect(sessions).toHaveLength(1); // the unfinished 3-set session is replaced, not merged
    expect(sessions[0]!.sets).toHaveLength(15);
    const today = (await app.inject({ method: 'GET', url: '/api/workouts/today', headers })).json().data;
    expect(today.done[0].sets).toBe(15);
    expect(today.tomorrow).toMatch(/Hurray/);
  });

  it('asks before replacing a finished live workout, and replaces it on "reset today"', async () => {
    const { ctx, chat, save, app, headers, s } = await setup();
    await app.inject({ method: 'POST', url: `/api/workouts/${s.id}/complete`, headers, payload: {} });
    const first = await chat(typed);
    expect(first.action).toBeUndefined();
    expect(first.content).toMatch(/reset today and save this/);

    const reset = await chat(`${typed} brench press is 5 and other all are 20kgs. so like first reset all works for today and add this one please`);
    expect(reset.action).toMatchObject({ type: 'log_workout', replace: true });
    expect((await save(reset.action)).statusCode).toBe(200);
    const sessions = await ctx.store.sessions.find({});
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.sets).toHaveLength(15);
    expect(sessions[0]!.notes).toMatch(/Saved from the AI coach/);
  });
});

describe('one workout a day', () => {
  it('refuses to start a new log once today is saved', async () => {
    const { app, ctx, admin, auth } = await httpApp();
    await ensureCatalog(ctx);
    const headers = await auth(admin);
    const bench = (await ctx.store.exercises.find()).find((e) => e.name === 'Bench Press')!.id;
    const date = (await app.inject({ method: 'GET', url: '/api/workouts/today', headers })).json().data.date;
    const saved = await app.inject({ method: 'POST', url: '/api/workouts/log-completed', headers, payload: { date, minutes: null, title: 'Chest', exercises: [{ exerciseId: bench, sets: 3, reps: 9, weightKg: 5 }] } });
    expect(saved.statusCode).toBe(200);
    const start = await app.inject({ method: 'POST', url: '/api/workouts/start', headers, payload: {} });
    expect(start.statusCode).toBe(409);
    expect(start.json().error).toMatch(/ask the AI coach to reset today/);
  });
});
