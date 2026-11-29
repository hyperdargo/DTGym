import { describe, expect, it } from 'vitest';
import type { WorkoutSession } from '../src/store/types.js';
import { buildStats, weekStartOf } from '../src/wellness/stats-overview.js';
import { httpApp } from './helpers.js';

const session = (id: string, sets: [string, number, number][]): WorkoutSession => ({
  id, gymId: 'g', memberId: 'm', planId: null, dayOfWeek: 0, focus: 'chest', painReported: false, notes: '',
  startedAt: new Date('2026-11-01T00:00:00Z'), completedAt: null,
  sets: sets.map(([exerciseId, weightKg, reps]) => ({ exerciseId, weightKg, reps, at: '' })),
});

const exercises = new Map([['b', { name: 'Bench Press', muscleGroup: 'chest' }], ['s', { name: 'Back Squat', muscleGroup: 'legs' }]]);

// 2026-11-29 is a Sunday, so the current week starts today.
const base = {
  today: '2026-11-29', weeks: 4, bodyKg: 70, exercises, isRestDay: () => false, weightLogs: null,
  visitMinutesByDate: new Map([['2026-11-27', 60], ['2026-11-28', 45], ['2026-10-20', 30]]),
};

describe('stats overview', () => {
  it('weeks start on Sunday', () => {
    expect(weekStartOf('2026-11-29')).toBe('2026-11-29');
    expect(weekStartOf('2026-11-27')).toBe('2026-11-22');
  });

  it('buckets sessions into weeks, totals, previous period and muscle split', () => {
    const s = buildStats({
      ...base,
      sessions: [
        { date: '2026-11-27', session: session('a', [['b', 60, 10], ['b', 60, 8]]) },
        { date: '2026-11-28', session: session('c', [['s', 100, 5]]) },
        { date: '2026-11-10', session: session('d', [['b', 50, 10]]) },
        { date: '2026-10-20', session: session('e', [['b', 40, 10]]) }, // previous 4 weeks
      ],
    });
    expect(s.range).toEqual({ weeks: 4, from: '2026-11-08', to: '2026-11-29' });
    expect(s.weekly.map((w) => w.weekStart)).toEqual(['2026-11-08', '2026-11-15', '2026-11-22', '2026-11-29']);
    expect(s.weekly.map((w) => w.sessions)).toEqual([1, 0, 2, 0]);
    expect(s.weekly[2]).toMatchObject({ sets: 3, volumeKg: 1580, minutes: 105 });
    expect(s.totals).toMatchObject({ sessions: 3, sets: 4, volumeKg: 2080, minutes: 105 });
    expect(s.totals.kcal).toBeGreaterThan(0);
    expect(s.previous).toMatchObject({ sessions: 1, volumeKg: 400, minutes: 30 });
    expect(s.muscles).toEqual([{ group: 'chest', sets: 3, volumeKg: 1580 }, { group: 'legs', sets: 1, volumeKg: 500 }]);
    expect(s.days).toHaveLength(22);
    expect(s.days.at(-3)).toMatchObject({ date: '2026-11-27', sets: 2, minutes: 60, active: true });
    expect(s.streak.current).toBe(2); // 27th and 28th; today (29th) does not break it yet
    expect(s.activeDays).toBe(3);
  });

  it('tracks personal records and their change inside the range', () => {
    const s = buildStats({
      ...base,
      sessions: [
        { date: '2026-11-10', session: session('a', [['b', 50, 10]]) },
        { date: '2026-11-27', session: session('b', [['b', 60, 10], ['b', 55, 10]]) },
      ],
    });
    const bench = s.records[0]!;
    expect(bench).toMatchObject({ name: 'Bench Press', sessions: 2, best: { weightKg: 60, reps: 10, date: '2026-11-27' } });
    expect(bench.changePct).toBeCloseTo(20, 0);
    expect(bench.trend.map((t) => t.date)).toEqual(['2026-11-10', '2026-11-27']);
  });

  it('reports weight only with consent', () => {
    expect(buildStats({ ...base, sessions: [] }).weight).toBeNull();
    const w = buildStats({ ...base, sessions: [], weightLogs: [{ date: '2026-10-01', weightKg: 82 }, { date: '2026-11-20', weightKg: 80.4 }, { date: '2026-11-28', weightKg: 79.9 }] }).weight!;
    expect(w).toMatchObject({ startKg: 82, latestKg: 79.9, changeKg: -2.1, rangeChangeKg: -0.5, minKg: 79.9, maxKg: 80.4 });
    expect(w.logs).toHaveLength(2);
  });

  it('serves stats over HTTP and validates the range', async () => {
    const { app, member, auth } = await httpApp();
    const headers = await auth(member);
    const res = (await app.inject({ method: 'GET', url: '/api/stats?weeks=8', headers })).json();
    expect(res.success).toBe(true);
    expect(res.data.weekly).toHaveLength(8);
    expect(res.data).toHaveProperty('bodyKg', 70);
    expect((await app.inject({ method: 'GET', url: '/api/stats?weeks=500', headers })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/stats' })).statusCode).toBe(401);
  });
});
