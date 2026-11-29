import { describe, expect, it } from 'vitest';
import { classifyIntent } from '../src/ai/coach/coach.js';
import { ensureCatalog } from '../src/wellness/muscle-parts.js';
import { parseCardioMinutes, parseDuration, parseListedExercises, parseLogRequest } from '../src/wellness/log-workout.js';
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

    expect((await save()).statusCode).toBe(400);
    expect((await chat('i finished my workout, save it')).content).toMatch(/already saved/);

    const stats = (await app.inject({ method: 'GET', url: '/api/stats?weeks=4', headers })).json().data;
    expect(stats.totals.sessions).toBe(1);
    expect(stats.totals.minutes).toBe(74);
  });
});
