import { describe, expect, it } from 'vitest';
import { ensureCatalog } from '../src/wellness/muscle-parts.js';
import { routineFromAnswers } from '../src/wellness/routine-service.js';
import { httpApp } from './helpers.js';

const WEEK_MESSAGE =
  'make a route: sunday and thurday chest and triceps, monday and friday back and abs, tueday legs and sholder, wedensday restday and satureday gym is closed, chest 3 workout 3 round 12 in one set';

describe('weekly routine over HTTP', () => {
  it('coach proposes the week, member applies it, sees all 7 days, then edits it by message', async () => {
    const { app, ctx, admin, auth } = await httpApp();
    await ensureCatalog(ctx);
    const headers = await auth(admin); // admins train too
    const chat = async (message: string) =>
      (await app.inject({ method: 'POST', url: '/api/coach/chat', headers, payload: { threadId: null, message } })).json().data;

    const reply = await chat(WEEK_MESSAGE);
    expect(reply.intent).toBe('weekly_plan');
    expect(reply.action.type).toBe('weekly_plan');
    expect(reply.content).toMatch(/Sunday — Chest & Triceps/);
    expect(reply.content).toMatch(/Wednesday\*\* — rest/);

    const saved = await app.inject({ method: 'POST', url: '/api/me/plan', headers, payload: { name: reply.action.name, schedule: reply.action.schedule } });
    expect(saved.statusCode).toBe(200);
    const week = (await app.inject({ method: 'GET', url: '/api/workouts/week', headers })).json().data;
    expect(week.days).toHaveLength(7);
    expect(week.days.map((d: { title: string | null }) => d.title)).toEqual(['Chest & Triceps', 'Back & Abs', 'Legs & Shoulders', null, 'Chest & Triceps', 'Back & Abs', null]);
    expect(week.days[0].exercises.every((e: { sets: number; reps: number }) => e.sets === 3 && e.reps === 12)).toBe(true);

    expect((await chat('show my weekly routine')).intent).toBe('week_view');
    expect((await chat('dude where triceps workout in sunday?')).intent).not.toBe('adjust_day');

    const edited = await chat('make tuesday legs only and 10 reps');
    expect(edited.intent).toBe('edit_week');
    const tuesday = edited.action.schedule.find((d: { dayOfWeek: number }) => d.dayOfWeek === 2);
    expect(tuesday.title).toBe('Legs');
    expect(edited.action.schedule.every((d: { exercises: { reps: number }[] }) => d.exercises.every((e) => e.reps === 10))).toBe(true);
    expect(edited.action.schedule.find((d: { dayOfWeek: number }) => d.dayOfWeek === 0).title).toBe('Chest & Triceps');
  });

  it('rejects plans with exercises the gym does not have', async () => {
    const { app, admin, auth } = await httpApp();
    const res = await app.inject({ method: 'POST', url: '/api/me/plan', headers: await auth(admin), payload: { name: 'x', schedule: [{ dayOfWeek: 1, title: 'X', focus: 'chest', exercises: [{ exerciseId: 'nope', sets: 3, reps: 10 }] }] } });
    expect(res.statusCode).toBe(400);
  });

  it('builds a routine from setup answers and stores body stats only with permission', async () => {
    const { app, ctx, member, auth } = await httpApp();
    await ensureCatalog(ctx);
    const headers = await auth(member);
    const answers = { gymDays: [0, 1, 2, 3, 4, 5], trainingMonths: 14, goal: 'muscle', heightCm: 175, weightKg: 78, birthYear: 1998, sex: 'male' };
    const noSave = (await app.inject({ method: 'POST', url: '/api/me/routine/setup', headers, payload: answers })).json().data;
    expect(noSave.schedule).toHaveLength(6);
    expect((await app.inject({ method: 'GET', url: '/api/body', headers })).json().data.latest).toBeNull();

    const saved = (await app.inject({ method: 'POST', url: '/api/me/routine/setup', headers, payload: { ...answers, saveBodyStats: true } })).json().data;
    expect(saved.text).toMatch(/Tap \*\*Use this plan\*\*/);
    const body = (await app.inject({ method: 'GET', url: '/api/body', headers })).json().data;
    expect(body.latest.weightKg).toBe(78);
    expect(body.profile.heightCm).toBe(175);
    expect((await ctx.store.users.get(member.id))!.profile.experience).toBe('intermediate');
  });

  it('keeps beginners to at most 4 spaced training days', () => {
    const req = routineFromAnswers({ gymDays: [0, 1, 2, 3, 4, 5], trainingMonths: 2, goal: 'fat_loss', age: 30 });
    const training = req.days.filter((d) => d.groups.length > 0).map((d) => d.dayOfWeek);
    expect(training.length).toBeLessThanOrEqual(4);
    expect(req).toMatchObject({ sets: 3, reps: 15, perGroup: 2 });
  });
});
