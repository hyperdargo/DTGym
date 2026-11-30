import { describe, expect, it } from 'vitest';
import { calorieTarget, checkDate, FOOD, restingKcal } from '../src/wellness/food.js';
import { httpApp } from './helpers.js';

const profile = { weightKg: 80, heightCm: 180, age: 30, sex: 'male' as const, goal: null };

describe('calorie target (pure)', () => {
  it('uses Mifflin-St Jeor with a sedentary multiplier, midpoint for other or unset sex', () => {
    expect(restingKcal(profile)).toBe(1780); // 800 + 1125 - 150 + 5
    expect(restingKcal({ ...profile, sex: 'female' })).toBe(1614);
    expect(restingKcal({ ...profile, sex: null })).toBe(restingKcal({ ...profile, sex: 'other' }));
    const t = calorieTarget(profile).target;
    expect(t).toMatchObject({ kcal: 2140, maintenanceKcal: 2140, adjustment: 0 });
  });

  it('keeps fat loss gentle: at most 15% / 500 kcal and never under resting burn or the floor', () => {
    const loss = calorieTarget({ ...profile, goal: 'fat_loss' }).target;
    expect(loss?.adjustment).toBe(-320);
    const big = calorieTarget({ ...profile, weightKg: 200, goal: 'fat_loss' }).target;
    expect(big?.adjustment).toBe(-500);
    const small = calorieTarget({ weightKg: 45, heightCm: 150, age: 70, sex: 'female', goal: 'fat_loss' }).target;
    expect(small?.kcal).toBeGreaterThanOrEqual(FOOD.floor.female);
    expect(small?.kcal).toBeGreaterThanOrEqual(small?.restingKcal ?? Infinity);
  });

  it('adds a small surplus for muscle, holds maintenance on a low BMI', () => {
    expect(calorieTarget({ ...profile, goal: 'muscle' }).target?.adjustment).toBe(210);
    const low = calorieTarget({ ...profile, weightKg: 55, goal: 'fat_loss' });
    expect(low.target?.adjustment).toBe(0);
    expect(low.target?.basis.join(' ')).toMatch(/doctor/);
  });

  it('gives no target with a missing profile or under 18', () => {
    expect(calorieTarget({ ...profile, heightCm: null, weightKg: null }).missing).toEqual(['height', 'a weight entry']);
    const teen = calorieTarget({ ...profile, age: 16 });
    expect(teen.target).toBeNull();
    expect(teen.note).toMatch(/under 18/);
  });

  it('only allows today and the last 30 days', () => {
    expect(checkDate('2026-11-30', '2026-11-30')).toBe('2026-11-30');
    expect(() => checkDate('2026-12-01', '2026-11-30')).toThrow();
    expect(() => checkDate('2026-10-30', '2026-11-30')).toThrow();
  });
});

describe('food log routes', () => {
  it('is off until the member turns it on, and turning it off deletes entries', async () => {
    const { app, member, auth } = await httpApp();
    const headers = await auth(member);
    const off = (await app.inject({ method: 'GET', url: '/api/food', headers })).json().data;
    expect(off).toMatchObject({ consent: false, eatenKcal: 0, target: null });
    const blocked = await app.inject({ method: 'POST', url: '/api/food', headers, payload: { name: 'Oats', kcal: 300, meal: 'breakfast' } });
    expect(blocked.statusCode).toBe(403);

    await app.inject({ method: 'PUT', url: '/api/food/consent', headers, payload: { on: true } });
    let day = (await app.inject({ method: 'POST', url: '/api/food', headers, payload: { name: ' Oats ', kcal: 300, meal: 'breakfast' } })).json().data;
    day = (await app.inject({ method: 'POST', url: '/api/food', headers, payload: { name: 'Rice and dal', kcal: 650, meal: 'lunch' } })).json().data;
    expect(day.eatenKcal).toBe(950);
    expect(day.meals[0]).toMatchObject({ meal: 'breakfast', kcal: 300 });
    expect(day.meals[0].items[0].name).toBe('Oats');
    expect(day.target).toBeNull();
    expect(day.missing).toEqual(['body tracking']);
    expect(day.week.at(-1)).toEqual({ date: '2026-11-30', kcal: 950 });

    day = (await app.inject({ method: 'DELETE', url: `/api/food/${day.meals[0].items[0].id}`, headers })).json().data;
    expect(day.eatenKcal).toBe(650);

    day = (await app.inject({ method: 'PUT', url: '/api/food/consent', headers, payload: { on: false } })).json().data;
    expect(day.consent).toBe(false);
    await app.inject({ method: 'PUT', url: '/api/food/consent', headers, payload: { on: true } });
    expect((await app.inject({ method: 'GET', url: '/api/food', headers })).json().data.eatenKcal).toBe(0);
  });

  it('validates input and keeps entries member-owned', async () => {
    const { app, member, trainer, auth } = await httpApp();
    const headers = await auth(member);
    await app.inject({ method: 'PUT', url: '/api/food/consent', headers, payload: { on: true } });
    for (const payload of [{ name: '', kcal: 100, meal: 'lunch' }, { name: 'x', kcal: -1, meal: 'lunch' }, { name: 'x', kcal: 9000, meal: 'lunch' }, { name: 'x', kcal: 100, meal: 'brunch' }, { name: 'x', kcal: 100, meal: 'lunch', date: '2026-12-25' }]) {
      expect((await app.inject({ method: 'POST', url: '/api/food', headers, payload })).statusCode).toBe(400);
    }
    const day = (await app.inject({ method: 'POST', url: '/api/food', headers, payload: { name: 'Toast', kcal: 200, meal: 'snack', date: '2026-11-29' } })).json().data;
    expect(day.date).toBe('2026-11-29');
    const other = await auth(trainer);
    const del = await app.inject({ method: 'DELETE', url: `/api/food/${day.meals[3].items[0].id}`, headers: other });
    expect(del.statusCode).toBe(404);
  });

  it('builds the target from the body profile and adds workout calories to what is left', async () => {
    const { app, ctx, member, auth } = await httpApp();
    const headers = await auth(member);
    await app.inject({ method: 'PUT', url: '/api/body/consent', headers, payload: { on: true } });
    await app.inject({ method: 'PATCH', url: '/api/body/profile', headers, payload: { heightCm: 180, birthYear: 1996, sex: 'male', goal: 'fat_loss' } });
    await app.inject({ method: 'POST', url: '/api/body', headers, payload: { weightKg: 80, tune: false } });
    await app.inject({ method: 'PUT', url: '/api/food/consent', headers, payload: { on: true } });
    await ctx.store.sessions.insert({ id: 'food-s1', gymId: member.gymId, memberId: member.id, planId: null, dayOfWeek: 1, focus: 'Push',
      startedAt: new Date('2026-11-30T07:00:00Z'), completedAt: new Date('2026-11-30T08:00:00Z'), painReported: false, notes: '',
      sets: [{ exerciseId: 'e', reps: 10, weightKg: 60, at: '2026-11-30T07:10:00Z' }] });
    const day = (await app.inject({ method: 'POST', url: '/api/food', headers, payload: { name: 'Eggs', kcal: 400, meal: 'breakfast' } })).json().data;
    expect(day.target.kcal).toBe(1820);
    expect(day.burned.workouts).toBe(1);
    expect(day.burned.kcal).toBeGreaterThan(0);
    expect(day.remainingKcal).toBe(1820 + day.burned.kcal - 400);
    expect(day.careNote).toMatch(/dietitian/);
  });
});
