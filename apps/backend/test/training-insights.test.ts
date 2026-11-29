import { describe, expect, it } from 'vitest';
import type { WorkoutSession } from '../src/store/types.js';
import { exerciseInfo, EXERCISE_LIBRARY, LIBRARY_ADDITIONS } from '../src/wellness/exercise-library.js';
import { estimateSessionKcal, estimateSetKcal, suggestFor } from '../src/wellness/training-insights.js';
import { ensureCatalog } from '../src/wellness/muscle-parts.js';
import { httpApp } from './helpers.js';

const bench = { id: 'b', name: 'Bench Press', equipment: 'barbell', muscleGroup: 'chest' };
const session = (daysAgo: number, sets: [number, number][]): WorkoutSession => ({
  id: `s${daysAgo}`, gymId: 'g', memberId: 'm', planId: null, dayOfWeek: 0, focus: 'chest', painReported: false, notes: '',
  startedAt: new Date(Date.UTC(2026, 10, 29) - daysAgo * 86_400_000), completedAt: null,
  sets: sets.map(([weightKg, reps]) => ({ exerciseId: 'b', weightKg, reps, at: new Date().toISOString() })),
});

describe('calorie estimates', () => {
  it('20 kg × 12 for a 70 kg person is a few kcal per set', () => {
    const kcal = estimateSetKcal(20, 12, 70);
    expect(kcal).toBeGreaterThan(4);
    expect(kcal).toBeLessThan(8);
    expect(estimateSetKcal(40, 12, 70)).toBeGreaterThan(kcal);
  });
  it('adds rest between sets to a session', () => {
    const sets = [{ weightKg: 20, reps: 12 }, { weightKg: 20, reps: 12 }, { weightKg: 20, reps: 12 }];
    expect(estimateSessionKcal(sets, 70)).toBeGreaterThan(Math.round(3 * estimateSetKcal(20, 12, 70)));
  });
});

describe('load suggestions', () => {
  it('starts fresh when there is no history', () => {
    expect(suggestFor(bench, [], { sets: 3, reps: 10 })).toMatchObject({ action: 'start', weightKg: null });
  });
  it('adds weight after hitting every target set', () => {
    const s = suggestFor(bench, [session(2, [[60, 10], [60, 10], [60, 10]]), session(9, [[57.5, 10], [57.5, 9]])], { sets: 3, reps: 10 });
    expect(s).toMatchObject({ action: 'increase', weightKg: 62.5, sessionsThisMonth: 2 });
    expect(s.monthChangePct).toBeGreaterThan(0);
  });
  it('holds when reps fall short, deloads after two stalls', () => {
    expect(suggestFor(bench, [session(2, [[60, 9], [60, 8], [60, 8]])], { sets: 3, reps: 10 }).action).toBe('hold');
    expect(suggestFor(bench, [session(2, [[60, 6]]), session(5, [[60, 7]])], { sets: 3, reps: 10 })).toMatchObject({ action: 'deload', weightKg: 54 });
  });
  it('asks for more reps on bodyweight moves', () => {
    expect(suggestFor({ ...bench, equipment: 'bodyweight' }, [session(1, [[0, 12]])], { sets: 3, reps: 10 })).toMatchObject({ action: 'more_reps', reps: 13 });
  });
});

describe('exercise library', () => {
  it('rates every exercise 1–5 for each goal, with unique names', () => {
    expect(new Set(EXERCISE_LIBRARY.map((e) => e.name)).size).toBe(EXERCISE_LIBRARY.length);
    for (const e of EXERCISE_LIBRARY) {
      expect(e.scores, e.name).toMatch(/^[1-5]{5}$/);
    }
    expect(LIBRARY_ADDITIONS.length).toBeGreaterThan(60);
    expect(exerciseInfo({ name: 'Deadlift', muscleGroup: 'back', equipment: 'barbell' }).ratings.strength).toBe(5);
    expect(exerciseInfo({ name: 'Custom Thing', muscleGroup: 'cardio', equipment: 'machine' }).kind).toBe('cardio');
  });

  it('serves ratings with exercises and suggestions over HTTP', async () => {
    const { app, ctx, member, auth } = await httpApp();
    await ensureCatalog(ctx);
    const headers = await auth(member);
    const list = (await app.inject({ method: 'GET', url: '/api/exercises', headers })).json().data;
    expect(list.length).toBeGreaterThan(100);
    expect(list[0].ratings).toHaveProperty('fat_loss');
    const sug = (await app.inject({ method: 'GET', url: '/api/workouts/suggestions', headers })).json().data;
    expect(sug).toHaveProperty('bodyKg', 70);
    expect(Array.isArray(sug.suggestions)).toBe(true);
  });
});
