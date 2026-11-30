// Member stats for the charts on the Progress pages (web and Android): weekly training totals,
// a day-by-day activity grid, streaks, muscle split, personal records and the weight trend.
// Every number is computed from the member's own logs; calories are the same estimate as elsewhere.
import type { AppContext } from '../core/context.js';
import { activePlan, localDateIn, memberTimezone, planDayFor, shiftDate, weekdayOfDate } from '../core/schedule.js';
import { estimateOneRepMax } from '../ai/coach/stats.js';
import type { WorkoutSession } from '../store/types.js';
import { computeStreak, visitMinutes } from './visits.js';
import { bodyWeightFor, estimateSessionKcal } from './training-insights.js';
import { getWellnessPrefs } from './hydration.js';
import { buildAchievements } from './achievements.js';
import { bmi } from './body.js';

export interface StatsInput {
  readonly today: string;
  readonly weeks: number;
  /** Sessions with their local calendar date. */
  readonly sessions: readonly { readonly date: string; readonly session: WorkoutSession }[];
  readonly visitMinutesByDate: ReadonlyMap<string, number>;
  readonly isRestDay: (weekday: number) => boolean;
  readonly bodyKg: number;
  readonly exercises: ReadonlyMap<string, { readonly name: string; readonly muscleGroup: string }>;
  /** null when the member has not turned weight tracking on. */
  readonly weightLogs: readonly { readonly date: string; readonly weightKg: number }[] | null;
}

export interface Totals { sessions: number; sets: number; volumeKg: number; kcal: number; minutes: number }

const round1 = (n: number) => Math.round(n * 10) / 10;
const emptyTotals = (): Totals => ({ sessions: 0, sets: 0, volumeKg: 0, kcal: 0, minutes: 0 });

/** Sunday that starts the week containing [date] (same week rule as the weight table). */
export const weekStartOf = (date: string): string => shiftDate(date, -weekdayOfDate(date));

function addSession(t: Totals, s: WorkoutSession, bodyKg: number): void {
  t.sessions += 1;
  t.sets += s.sets.length;
  t.volumeKg += s.sets.reduce((a, x) => a + x.weightKg * x.reps, 0);
  t.kcal += estimateSessionKcal(s.sets, bodyKg);
}

const finish = (t: Totals): Totals => ({ ...t, volumeKg: Math.round(t.volumeKg), kcal: Math.round(t.kcal) });

/** Pure: everything the stats charts need, for the last [weeks] whole weeks up to today. */
export function buildStats(input: StatsInput) {
  const { today, weeks, bodyKg } = input;
  const currentWeek = weekStartOf(today);
  const from = shiftDate(currentWeek, -7 * (weeks - 1));
  const prevFrom = shiftDate(from, -7 * weeks);
  const inRange = (d: string) => d >= from && d <= today;
  const inPrev = (d: string) => d >= prevFrom && d < from;

  const weekly = Array.from({ length: weeks }, (_, i) => ({ weekStart: shiftDate(from, 7 * i), ...emptyTotals() }));
  const totals = emptyTotals();
  const previous = emptyTotals();
  const setsByDate = new Map<string, number>();
  const muscles = new Map<string, { sets: number; volumeKg: number }>();

  for (const { date, session } of input.sessions) {
    if (inPrev(date)) addSession(previous, session, bodyKg);
    if (!inRange(date)) continue;
    addSession(totals, session, bodyKg);
    const w = weekly[Math.floor((Date.parse(weekStartOf(date)) - Date.parse(from)) / (7 * 86_400_000))];
    if (w) addSession(w, session, bodyKg);
    setsByDate.set(date, (setsByDate.get(date) ?? 0) + session.sets.length);
    for (const set of session.sets) {
      const group = input.exercises.get(set.exerciseId)?.muscleGroup ?? 'other';
      const m = muscles.get(group) ?? { sets: 0, volumeKg: 0 };
      muscles.set(group, { sets: m.sets + 1, volumeKg: m.volumeKg + set.weightKg * set.reps });
    }
  }
  for (const [date, minutes] of input.visitMinutesByDate) {
    if (inRange(date)) {
      totals.minutes += minutes;
      const w = weekly.find((x) => x.weekStart === weekStartOf(date));
      if (w) w.minutes += minutes;
    }
    if (inPrev(date)) previous.minutes += minutes;
  }

  const activeDates = new Set([...input.visitMinutesByDate.keys(), ...input.sessions.map((s) => s.date)]);
  const days: { date: string; sets: number; minutes: number; active: boolean; restDay: boolean }[] = [];
  for (let d = from; d <= today; d = shiftDate(d, 1)) {
    days.push({ date: d, sets: setsByDate.get(d) ?? 0, minutes: input.visitMinutesByDate.get(d) ?? 0, active: activeDates.has(d), restDay: input.isRestDay(weekdayOfDate(d)) });
  }

  return {
    range: { weeks, from, to: today },
    streak: computeStreak(activeDates, today, input.isRestDay),
    activeDays: days.filter((d) => d.active).length,
    totals: finish(totals),
    previous: finish(previous),
    weekly: weekly.map(finish).map((w, i) => ({ ...w, weekStart: weekly[i]!.weekStart })),
    days,
    muscles: [...muscles.entries()].map(([group, m]) => ({ group, sets: m.sets, volumeKg: Math.round(m.volumeKg) })).sort((a, b) => b.sets - a.sets),
    records: personalRecords(input),
    weight: weightTrend(input.weightLogs, from),
  };
}

/** Best estimated one-rep max per exercise (all time), with how it moved inside the range. */
function personalRecords(input: StatsInput) {
  const from = shiftDate(weekStartOf(input.today), -7 * (input.weeks - 1));
  const byExercise = new Map<string, { date: string; weightKg: number; reps: number; e1rm: number }[]>();
  for (const { date, session } of input.sessions) {
    for (const s of session.sets) {
      if (s.weightKg <= 0) continue;
      const list = byExercise.get(s.exerciseId) ?? [];
      list.push({ date, weightKg: s.weightKg, reps: s.reps, e1rm: estimateOneRepMax(s.weightKg, s.reps) });
      byExercise.set(s.exerciseId, list);
    }
  }
  return [...byExercise.entries()].map(([exerciseId, sets]) => {
    const best = sets.reduce((a, b) => (b.e1rm > a.e1rm || (b.e1rm === a.e1rm && b.date > a.date) ? b : a));
    const ranged = sets.filter((s) => s.date >= from).sort((a, b) => a.date.localeCompare(b.date));
    const bestOn = (d: string) => Math.max(...ranged.filter((s) => s.date === d).map((s) => s.e1rm));
    const first = ranged[0] ? bestOn(ranged[0].date) : null;
    const last = ranged.length ? bestOn(ranged[ranged.length - 1]!.date) : null;
    const meta = input.exercises.get(exerciseId);
    return {
      exerciseId, name: meta?.name ?? 'Exercise', muscleGroup: meta?.muscleGroup ?? 'other',
      best: { weightKg: best.weightKg, reps: best.reps, e1rmKg: round1(best.e1rm), date: best.date },
      changePct: first && last && ranged.length > 1 ? round1(((last - first) / first) * 100) : null,
      sessions: new Set(sets.map((s) => s.date)).size,
      /** Best estimated 1RM per training day inside the range, oldest first (for a sparkline). */
      trend: [...new Set(ranged.map((s) => s.date))].map((d) => ({ date: d, e1rmKg: round1(bestOn(d)) })),
    };
  }).sort((a, b) => b.sessions - a.sessions || b.best.e1rmKg - a.best.e1rmKg).slice(0, 8);
}

function weightTrend(logs: StatsInput['weightLogs'], from: string) {
  if (!logs) return null;
  const sorted = [...logs].sort((a, b) => a.date.localeCompare(b.date));
  const ranged = sorted.filter((l) => l.date >= from);
  const first = sorted[0];
  const latest = sorted[sorted.length - 1];
  const kgs = ranged.map((l) => l.weightKg);
  return {
    logs: ranged,
    startKg: first?.weightKg ?? null,
    latestKg: latest?.weightKg ?? null,
    changeKg: first && latest ? round1(latest.weightKg - first.weightKg) : null,
    rangeChangeKg: ranged.length > 1 ? round1(ranged[ranged.length - 1]!.weightKg - ranged[0]!.weightKg) : null,
    minKg: kgs.length ? Math.min(...kgs) : null,
    maxKg: kgs.length ? Math.max(...kgs) : null,
  };
}

export async function statsOverview(ctx: AppContext, member: { id: string; gymId: string }, weeks: number) {
  const tz = await memberTimezone(ctx, member.gymId);
  const now = ctx.now();
  const plan = await activePlan(ctx, member.id);
  const [sessions, visits, exercises, prefs, body, water] = await Promise.all([
    ctx.store.sessions.find({ memberId: member.id }),
    ctx.store.gymVisits.find({ memberId: member.id }),
    ctx.store.exercises.find({}),
    getWellnessPrefs(ctx, member.id),
    bodyWeightFor(ctx, member.id),
    ctx.store.waterLogs.find({ memberId: member.id }),
  ]);
  const minutes = new Map<string, number>();
  for (const v of visits) {
    const d = localDateIn(v.checkInAt, tz);
    minutes.set(d, (minutes.get(d) ?? 0) + visitMinutes(v, now));
  }
  const weightLogs = prefs.bodyConsent ? (await ctx.store.bodyLogs.find({ memberId: member.id })).map((l) => ({ date: l.date, weightKg: l.weightKg })) : null;
  const today = localDateIn(now, tz);
  const isRestDay = (weekday: number) => (plan ? planDayFor(plan, weekday) === null : false);
  const dated = sessions.filter((s) => s.sets.length > 0).map((s) => ({ date: localDateIn(s.startedAt, tz), session: s }));
  const stats = buildStats({
    today, weeks, sessions: dated, visitMinutesByDate: minutes, isRestDay, bodyKg: body.kg,
    exercises: new Map(exercises.map((e) => [e.id, { name: e.name, muscleGroup: e.muscleGroup }])),
    weightLogs,
  });
  const waterByDate = new Map<string, number>();
  for (const w of water) waterByDate.set(w.date, (waterByDate.get(w.date) ?? 0) + w.ml);
  const latestKg = stats.weight?.latestKg ?? null;
  return {
    ...stats,
    weight: stats.weight && {
      ...stats.weight,
      heightCm: prefs.heightCm,
      bmi: latestKg !== null ? bmi(latestKg, prefs.heightCm) : null,
      /** Last 10 entries, newest first, all time (the chart only covers the chosen range). */
      recent: [...(weightLogs ?? [])].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10),
    },
    achievements: buildAchievements({
      today,
      workouts: dated.map(({ date, session }) => ({ date, sets: session.sets })),
      muscleOf: new Map(exercises.map((e) => [e.id, e.muscleGroup])),
      visits: visits.map((v) => ({ date: localDateIn(v.checkInAt, tz), minutes: visitMinutes(v, now) })),
      bestStreak: stats.streak.best,
      waterByDate,
      waterGoalMl: prefs.waterGoalMl,
      weightLogs,
      bodyGoal: prefs.bodyGoal,
      plannedWeekdays: plan ? new Set([0, 1, 2, 3, 4, 5, 6].filter((d) => !isRestDay(d))) : null,
    }),
    bodyKg: body.kg,
    bodyKgMeasured: body.measured,
  };
}
