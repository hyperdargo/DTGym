import { describe, expect, it } from 'vitest';
import { parseAdjustRequest } from '../src/wellness/day-override.js';
import { buildWeek, parseWeeklyRequest, weekdayOf } from '../src/wellness/weekly-plan.js';
import { classifyIntent } from '../src/ai/coach/coach.js';

const USER_MESSAGE =
  'so my gym open from sunday to friday so make a route for this days according to this sunday and thurday chest and triceps monday and friday back and abs tueday legs and sholder wedensday restday and satureday gym is closed also per work out 3 times like chest 3 workout 3 round 12 in one set';

describe('weekly plan requests', () => {
  it('reads typo-heavy weekdays', () => {
    expect(['thurday', 'tueday', 'wedensday', 'satureday', 'sunday', 'fri', 'Mondays'].map(weekdayOf)).toEqual([4, 2, 3, 6, 0, 5, 1]);
    expect(weekdayOf('today')).toBeNull();
    expect(weekdayOf('holiday')).toBeNull();
  });

  it("parses the member's real message into the right week", () => {
    const req = parseWeeklyRequest(USER_MESSAGE);
    expect(req).not.toBeNull();
    const byDay = Object.fromEntries(req!.days.map((d) => [d.dayOfWeek, d.groups]));
    expect(byDay).toEqual({
      0: ['chest', 'triceps'], 4: ['chest', 'triceps'],
      1: ['back', 'core'], 5: ['back', 'core'],
      2: ['legs', 'shoulders'],
      3: [], 6: [],
    });
    expect(req).toMatchObject({ perGroup: 3, sets: 3, reps: 12 });
    expect(classifyIntent(USER_MESSAGE)).toBe('weekly_plan');
  });

  it('builds every training day with each requested muscle', () => {
    const ex = (id: string, muscleGroup: string) => ({ id, gymId: null, name: id, muscleGroup, equipment: '', instructions: '', defaultVideoId: null });
    const catalog = [ex('c1', 'chest'), ex('c2', 'chest'), ex('c3', 'chest'), ex('c4', 'chest'), ex('t1', 'triceps'), ex('b1', 'back'), ex('a1', 'core'), ex('l1', 'legs'), ex('s1', 'shoulders')];
    const built = buildWeek(parseWeeklyRequest(USER_MESSAGE)!, catalog);
    expect(built.schedule.map((d) => d.dayOfWeek)).toEqual([0, 1, 2, 4, 5]);
    const sunday = built.schedule[0]!;
    expect(sunday.title).toBe('Chest & Triceps');
    expect(sunday.exercises.map((e) => e.exerciseId)).toEqual(['c1', 'c2', 'c3', 't1']);
    expect(sunday.exercises.every((e) => e.sets === 3 && e.reps === 12)).toBe(true);
    expect(built.schedule.find((d) => d.dayOfWeek === 4)!.exercises.map((e) => e.exerciseId)).toContain('c4'); // rotated
    expect(built.shortfalls.join(' ')).toMatch(/Triceps: only 1/);
  });

  it('leaves one-day swaps and questions alone', () => {
    expect(parseWeeklyRequest('I can only do 3 chest and 3 shoulder today')).toBeNull();
    expect(classifyIntent('I can only do 3 chest and 3 shoulder today')).toBe('adjust_day');
    expect(parseAdjustRequest('dude where triceps workout in sunday?')).toBeNull();
    expect(classifyIntent('show my weekly routine')).toBe('week_view');
    expect(classifyIntent('what do i do on each day')).toBe('week_view');
  });
});
