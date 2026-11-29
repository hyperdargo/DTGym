import { describe, expect, it } from 'vitest';
import type { Exercise } from '../src/api';
import { toSchedule } from '../src/components/PlanEditor';
import { weeklyRows } from '../src/components/WeightProgress';
import { estimateSessionKcal, estimateSetKcal } from '../src/lib/calories';

const ex = (id: string, muscleGroup: string): Exercise => ({ id, name: id, muscleGroup, equipment: 'barbell', instructions: '', defaultVideoId: null });
const lib = new Map([['bp', ex('bp', 'chest')], ['pd', ex('pd', 'triceps')]]);
const row = (exerciseId: string, sets = '3', reps = '12', kg = '') => ({ key: Math.random(), exerciseId, sets, reps, kg });

describe('plan editor', () => {
  it('turns the draft into a schedule, naming days from their muscles', () => {
    const days = [
      { dayOfWeek: 0, rest: false, title: '', exercises: [row('bp', '3', '12', '40'), row('pd')] },
      { dayOfWeek: 3, rest: true, title: '', exercises: [] },
    ];
    const out = toSchedule(days, lib);
    expect(out).toEqual({ schedule: [{ dayOfWeek: 0, title: 'Chest & Triceps', focus: 'chest', exercises: [
      { exerciseId: 'bp', sets: 3, reps: 12, targetWeightKg: 40, notes: '' },
      { exerciseId: 'pd', sets: 3, reps: 12, targetWeightKg: null, notes: '' },
    ] }] });
  });
  it('explains what is wrong', () => {
    expect(toSchedule([{ dayOfWeek: 1, rest: false, title: 'x', exercises: [] }], lib)).toEqual({ error: 'Monday: add at least one exercise or mark it as rest.' });
    expect(toSchedule([{ dayOfWeek: 1, rest: false, title: 'x', exercises: [row('bp', '0')] }], lib)).toMatchObject({ error: expect.stringMatching(/sets must be/) });
  });
});

describe('weight progress', () => {
  it('averages each week and shows the change from the week before', () => {
    const rows = weeklyRows([
      { id: '1', date: '2026-11-15', weightKg: 80 }, { id: '2', date: '2026-11-18', weightKg: 79 },
      { id: '3', date: '2026-11-23', weightKg: 78.5 },
    ]);
    expect(rows).toEqual([
      { weekOf: '2026-11-22', avgKg: 78.5, entries: 1, deltaKg: -1 },
      { weekOf: '2026-11-15', avgKg: 79.5, entries: 2, deltaKg: null },
    ]);
  });
});

describe('calories', () => {
  it('matches the backend estimate for 20 kg × 12', () => {
    expect(estimateSetKcal(20, 12, 70)).toBe(5.9);
    expect(estimateSessionKcal([{ weightKg: 20, reps: 12 }, { weightKg: 20, reps: 12 }], 70)).toBe(16);
  });
});
