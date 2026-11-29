import { describe, expect, it } from 'vitest';
import { ageFrom, tunePlanDay, weeklyTrend, type BodyFacts } from '../src/wellness/body-stats.js';
import { ensureCatalog } from '../src/wellness/muscle-parts.js';
import { httpApp } from './helpers.js';

const day = { exercises: [
  { exerciseId: 'a', sets: 3, reps: 10, targetWeightKg: 60, restSec: 90, notes: '' },
  { exerciseId: 'b', sets: 3, reps: 10, targetWeightKg: 40, restSec: 90, notes: '' },
  { exerciseId: 'c', sets: 4, reps: 8, targetWeightKg: null, restSec: 60, notes: '' },
] } as never;
const facts = (f: Partial<BodyFacts>): BodyFacts => ({ goal: null, age: 30, weightKg: 80, trendKgPerWeek: 0, bmiValue: 23, ...f });

describe('body stats rules (pure)', () => {
  it('computes age and a weekly trend only with enough data', () => {
    expect(ageFrom(1990, new Date('2026-11-29'))).toBe(36);
    expect(ageFrom(null, new Date())).toBeNull();
    expect(weeklyTrend([{ date: '2026-11-28', weightKg: 80 }], '2026-11-29')).toBeNull();
    expect(weeklyTrend([{ date: '2026-11-25', weightKg: 80 }, { date: '2026-11-28', weightKg: 79 }], '2026-11-29')).toBeNull();
    expect(weeklyTrend([{ date: '2026-11-15', weightKg: 80 }, { date: '2026-11-22', weightKg: 79.5 }, { date: '2026-11-29', weightKg: 79 }], '2026-11-29')).toBe(-0.5);
  });

  it('tunes sets/reps by goal and age, never the exercises themselves', () => {
    const s = tunePlanDay(day, facts({ goal: 'strength' }));
    expect(s.exercises.slice(0, 2).map((e) => [e.sets, e.reps])).toEqual([[4, 6], [4, 6]]);
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['a', 'b', 'c']);
    const m = tunePlanDay(day, facts({ goal: 'muscle' }));
    expect(m.exercises.map((e) => e.reps)).toEqual([10, 10, 8]);
    expect(m.changed).toBe(false);
    const older = tunePlanDay(day, facts({ goal: 'fitness', age: 58 }));
    expect(older.exercises.every((e) => e.sets <= 3 && e.reps >= 12)).toBe(true);
    expect(older.exercises[0]?.notes).toContain('warm-up');
  });

  it('puts care first: rapid change holds the load, low BMI + weight loss blocks changes', () => {
    const rapid = tunePlanDay(day, facts({ goal: 'strength', trendKgPerWeek: -1.5 }));
    expect(rapid.exercises[0]?.sets).toBe(3);
    expect(rapid.careNotes.join(' ')).toMatch(/doctor/);
    const low = tunePlanDay(day, facts({ goal: 'fat_loss', bmiValue: 17.8 }));
    expect(low.blocked).toBe(true);
    expect(low.careNotes.join(' ')).toMatch(/dietitian/);
  });
});

describe('weekly body check-in (HTTP)', () => {
  it('stores nothing without consent, and revoking consent deletes everything', async () => {
    const { app, ctx, member, auth } = await httpApp();
    const headers = await auth(member);
    const denied = await app.inject({ method: 'POST', url: '/api/body', headers, payload: { weightKg: 80 } });
    expect(denied.statusCode).toBe(403);
    expect((await app.inject({ method: 'PATCH', url: '/api/body/profile', headers, payload: { heightCm: 180 } })).statusCode).toBe(403);
    let view = (await app.inject({ method: 'GET', url: '/api/body', headers })).json().data;
    expect(view.profile.consent).toBe(false);
    expect(view.checkIn.due).toBe(false);

    await app.inject({ method: 'PUT', url: '/api/body/consent', headers, payload: { on: true } });
    view = (await app.inject({ method: 'GET', url: '/api/body', headers })).json().data;
    expect(view.checkIn.due).toBe(true);
    await app.inject({ method: 'PATCH', url: '/api/body/profile', headers, payload: { heightCm: 180, birthYear: 1990, sex: 'male', goal: 'strength' } });
    await app.inject({ method: 'POST', url: '/api/body', headers, payload: { weightKg: 80, tune: false } });
    view = (await app.inject({ method: 'GET', url: '/api/body', headers })).json().data;
    expect(view.checkIn.due).toBe(false);
    expect(view.profile.age).toBeGreaterThan(30);

    const off = (await app.inject({ method: 'PUT', url: '/api/body/consent', headers, payload: { on: false } })).json().data;
    expect(off.logs).toEqual([]);
    expect(off.profile).toMatchObject({ consent: false, heightCm: null, birthYear: null, sex: null, goal: null });
    expect(await ctx.store.bodyLogs.find({ memberId: member.id })).toEqual([]);
  });

  it('is due again after 7 days, can be snoozed, and a weigh-in proposes a tuned day without touching the plan', async () => {
    const { app, ctx, member, auth, clock } = await httpApp();
    await ensureCatalog(ctx);
    const headers = await auth(member);
    const planBefore = JSON.stringify(await ctx.store.plans.findOne({ memberId: member.id, status: 'active' }));
    await app.inject({ method: 'PUT', url: '/api/body/consent', headers, payload: { on: true } });
    await app.inject({ method: 'PATCH', url: '/api/body/profile', headers, payload: { goal: 'strength', birthYear: 1995 } });

    const res = (await app.inject({ method: 'POST', url: '/api/body', headers, payload: { weightKg: 80 } })).json().data;
    expect(res.adjustment.override).toMatchObject({ status: 'proposed', source: 'ai' });
    expect(res.adjustment.override.title).toMatch(/tuned for you/);
    expect(res.adjustment.message).toMatch(/plan stays exactly/);
    expect(JSON.stringify(await ctx.store.plans.findOne({ memberId: member.id, status: 'active' }))).toBe(planBefore);
    const applied = await app.inject({ method: 'POST', url: `/api/coach/day-overrides/${res.adjustment.override.id}/apply`, headers });
    expect(applied.statusCode).toBe(200);

    clock.now = new Date(clock.now.getTime() + 8 * 86_400_000);
    let status = (await app.inject({ method: 'GET', url: '/api/body/check-in', headers })).json().data;
    expect(status.due).toBe(true);
    status = (await app.inject({ method: 'POST', url: '/api/body/check-in/snooze', headers })).json().data;
    expect(status.due).toBe(false);
  });
});
