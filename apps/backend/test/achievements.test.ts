import { describe, expect, it } from 'vitest';
import { buildAchievements, countRecords, planWeeks, towardGoalKg, type AchievementInput } from '../src/wellness/achievements.js';

const set = (exerciseId: string, weightKg: number, reps: number) => ({ exerciseId, weightKg, reps });

const empty: AchievementInput = {
  today: '2026-11-29', workouts: [], muscleOf: new Map(), visits: [], bestStreak: 0,
  waterByDate: new Map(), waterGoalMl: 3000, weightLogs: null, bodyGoal: null, plannedWeekdays: null,
};

describe('achievements', () => {
  it('a new member is a Rookie with nothing unlocked', () => {
    const a = buildAchievements(empty);
    expect(a.unlocked).toBe(0);
    expect(a.rank).toBe('Rookie');
    expect(a.nextRank).toEqual({ name: 'Regular', points: 5 });
    expect(new Set(a.items.map((i) => i.tier))).toEqual(new Set(['spark', 'forge', 'steel', 'titan']));
    expect(a.maxPoints).toBe(5 * 1 + 6 * 2 + 7 * 4 + 5 * 8);
  });

  it('first steps unlock the spark badges and progress is capped at the target', () => {
    const a = buildAchievements({
      ...empty,
      workouts: [{ date: '2026-11-20', sets: [set('b', 40, 10)] }, { date: '2026-11-27', sets: [set('b', 45, 10)] }],
      muscleOf: new Map([['b', 'chest']]),
      visits: [{ date: '2026-11-27', minutes: 70 }],
      waterByDate: new Map([['2026-11-27', 3200]]),
      weightLogs: [{ date: '2026-11-27', weightKg: 80 }],
      bestStreak: 2,
    });
    const by = (id: string) => a.items.find((i) => i.id === id)!;
    for (const id of ['doors_open', 'logbook', 'baseline', 'topped_up', 'new_number']) expect(by(id).unlocked).toBe(true);
    expect(by('ten_down')).toMatchObject({ value: 2, target: 10, unlocked: false });
    expect(by('logbook').value).toBe(1);
    expect(a.points).toBe(5);
    expect(a.rank).toBe('Regular');
  });

  it('counts only lifts that beat an earlier best', () => {
    expect(countRecords([
      { date: '2026-11-01', sets: [set('b', 40, 10), set('s', 60, 5)] },
      { date: '2026-11-08', sets: [set('b', 42.5, 10), set('s', 60, 5)] },
      { date: '2026-11-15', sets: [set('b', 40, 10), set('s', 65, 5)] },
    ])).toBe(2);
  });

  it('a plan week counts when every planned day was trained', () => {
    const planned = new Set([1, 3, 5]); // Mon, Wed, Fri
    const full = new Set(['2026-11-16', '2026-11-18', '2026-11-20', '2026-11-23', '2026-11-25', '2026-11-27']);
    expect(planWeeks(full, planned, '2026-11-29')).toEqual({ full: 2, bestRun: 2 });
    const missed = new Set(['2026-11-16', '2026-11-18', '2026-11-23', '2026-11-25', '2026-11-27']);
    expect(planWeeks(missed, planned, '2026-11-29')).toEqual({ full: 1, bestRun: 1 });
    expect(planWeeks(full, null, '2026-11-29')).toEqual({ full: 0, bestRun: 0 });
  });

  it('weight badges follow the member goal direction only', () => {
    const logs = [{ date: '2026-10-01', weightKg: 84 }, { date: '2026-11-28', weightKg: 81.5 }];
    expect(towardGoalKg(logs, 'fat_loss')).toBe(2.5);
    expect(towardGoalKg(logs, 'muscle')).toBe(0);
    expect(towardGoalKg(logs, null)).toBe(0);
  });
});
