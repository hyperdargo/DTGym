// DTGym achievements: badges earned from the member's own logs, grouped in four tiers
// (Spark, Forge, Steel, Titan). Each badge is worth points by tier; points set the member's rank.
// Everything here is pure so the same numbers can be tested and shown on web and Android.
import { estimateOneRepMax } from '../ai/coach/stats.js';
import { shiftDate, weekdayOfDate } from '../core/schedule.js';

export type Tier = 'spark' | 'forge' | 'steel' | 'titan';

export interface AchievementInput {
  readonly today: string;
  readonly workouts: readonly { readonly date: string; readonly sets: readonly { readonly exerciseId: string; readonly weightKg: number; readonly reps: number }[] }[];
  readonly muscleOf: ReadonlyMap<string, string>;
  readonly visits: readonly { readonly date: string; readonly minutes: number }[];
  readonly bestStreak: number;
  readonly waterByDate: ReadonlyMap<string, number>;
  readonly waterGoalMl: number;
  /** null when weight tracking is off. */
  readonly weightLogs: readonly { readonly date: string; readonly weightKg: number }[] | null;
  readonly bodyGoal: string | null;
  /** Weekdays (0 = Sunday) with a planned workout; null without a plan. */
  readonly plannedWeekdays: ReadonlySet<number> | null;
}

export interface Achievement {
  readonly id: string;
  readonly tier: Tier;
  /** Icon key: visit, log, scale, water, record, plan, count, streak, map, volume, time, goal. */
  readonly icon: string;
  readonly name: string;
  readonly desc: string;
  readonly value: number;
  readonly target: number;
  readonly unlocked: boolean;
}

export const TIER_POINTS: Record<Tier, number> = { spark: 1, forge: 2, steel: 4, titan: 8 };
export const RANKS = [
  { name: 'Rookie', min: 0 },
  { name: 'Regular', min: 5 },
  { name: 'Grinder', min: 15 },
  { name: 'Iron', min: 30 },
  { name: 'Titan', min: 55 },
] as const;

/** Pure: how many times a lift beat its own earlier best estimated 1RM (first time doesn't count). */
export function countRecords(workouts: AchievementInput['workouts']): number {
  const best = new Map<string, number>();
  let beaten = 0;
  for (const w of [...workouts].sort((a, b) => a.date.localeCompare(b.date))) {
    const day = new Map<string, number>();
    for (const s of w.sets) if (s.weightKg > 0) day.set(s.exerciseId, Math.max(day.get(s.exerciseId) ?? 0, estimateOneRepMax(s.weightKg, s.reps)));
    for (const [id, e1rm] of day) {
      const prev = best.get(id);
      if (prev !== undefined && e1rm > prev + 0.01) beaten++;
      if (prev === undefined || e1rm > prev) best.set(id, e1rm);
    }
  }
  return beaten;
}

/** Pure: weeks (Sunday start) in which every planned day had a workout, and the longest run of them. */
export function planWeeks(dates: ReadonlySet<string>, planned: ReadonlySet<number> | null, today: string): { full: number; bestRun: number } {
  if (!planned || planned.size === 0 || dates.size === 0) return { full: 0, bestRun: 0 };
  const first = [...dates].sort()[0]!;
  let week = shiftDate(first, -weekdayOfDate(first));
  let full = 0; let run = 0; let bestRun = 0;
  while (week <= today) {
    const days = Array.from({ length: 7 }, (_, i) => shiftDate(week, i));
    const due = days.filter((d) => planned.has(weekdayOfDate(d)));
    const complete = due.every((d) => dates.has(d));
    const finished = days[6]! < today;
    if (complete && (finished || due.every((d) => d <= today))) { full++; bestRun = Math.max(bestRun, ++run); } else if (finished) run = 0;
    week = shiftDate(week, 7);
  }
  return { full, bestRun };
}

/** Pure: kg moved in the direction of the member's goal (loss for fat_loss, gain for muscle). */
export function towardGoalKg(logs: AchievementInput['weightLogs'], goal: string | null): number {
  if (!logs || logs.length < 2 || (goal !== 'fat_loss' && goal !== 'muscle')) return 0;
  const sorted = [...logs].sort((a, b) => a.date.localeCompare(b.date));
  const diff = sorted[sorted.length - 1]!.weightKg - sorted[0]!.weightKg;
  return Math.max(0, Math.round((goal === 'fat_loss' ? -diff : diff) * 10) / 10);
}

const weekOf = (d: string) => shiftDate(d, -weekdayOfDate(d));

export function buildAchievements(input: AchievementInput) {
  const workouts = input.workouts.filter((w) => w.sets.length > 0);
  const dates = new Set(workouts.map((w) => w.date));
  const volume = Math.round(workouts.reduce((a, w) => a + w.sets.reduce((b, s) => b + s.weightKg * s.reps, 0), 0));
  const groups = new Set(workouts.flatMap((w) => w.sets.map((s) => input.muscleOf.get(s.exerciseId)).filter((g): g is string => !!g && g !== 'other')));
  const records = countRecords(workouts);
  const plan = planWeeks(dates, input.plannedWeekdays, input.today);
  const gymHours = Math.floor(input.visits.reduce((a, v) => a + v.minutes, 0) / 60);
  const waterDays = [...input.waterByDate.values()].filter((ml) => ml >= input.waterGoalMl).length;
  const weighWeeks = new Set((input.weightLogs ?? []).map((l) => weekOf(l.date))).size;
  const toward = towardGoalKg(input.weightLogs, input.bodyGoal);
  const goalHint = input.bodyGoal === 'fat_loss' || input.bodyGoal === 'muscle' ? '' : ' (set a fat-loss or muscle goal first)';

  const defs: Omit<Achievement, 'unlocked'>[] = [
    { id: 'doors_open', tier: 'spark', icon: 'visit', name: 'Doors Open', desc: 'Check in at the gym for the first time', value: input.visits.length, target: 1 },
    { id: 'logbook', tier: 'spark', icon: 'log', name: 'Logbook', desc: 'Finish your first workout', value: workouts.length, target: 1 },
    { id: 'baseline', tier: 'spark', icon: 'scale', name: 'Baseline', desc: 'Log your body weight once', value: input.weightLogs?.length ?? 0, target: 1 },
    { id: 'topped_up', tier: 'spark', icon: 'water', name: 'Topped Up', desc: 'Reach your water goal for a day', value: waterDays, target: 1 },
    { id: 'new_number', tier: 'spark', icon: 'record', name: 'New Number', desc: 'Beat one of your own lifts', value: records, target: 1 },

    { id: 'plan_keeper', tier: 'forge', icon: 'plan', name: 'Plan Keeper', desc: 'Train every planned day of a week', value: plan.full, target: 1 },
    { id: 'ten_down', tier: 'forge', icon: 'count', name: 'Ten Down', desc: 'Finish 10 workouts', value: workouts.length, target: 10 },
    { id: 'five_day_fire', tier: 'forge', icon: 'streak', name: 'Five-Day Fire', desc: 'Reach a 5-day streak (rest days don\'t break it)', value: input.bestStreak, target: 5 },
    { id: 'full_map', tier: 'forge', icon: 'map', name: 'Full Map', desc: 'Train 5 different muscle groups', value: groups.size, target: 5 },
    { id: 'ten_tonnes', tier: 'forge', icon: 'volume', name: 'Ten Tonnes', desc: 'Lift 10,000 kg in total', value: volume, target: 10_000 },
    { id: 'steady_scale', tier: 'forge', icon: 'scale', name: 'Steady Scale', desc: 'Weigh in during 4 different weeks', value: weighWeeks, target: 4 },

    { id: 'half_century', tier: 'steel', icon: 'count', name: 'Half Century', desc: 'Finish 50 workouts', value: workouts.length, target: 50 },
    { id: 'three_week_run', tier: 'steel', icon: 'streak', name: 'Three-Week Run', desc: 'Reach a 21-day streak', value: input.bestStreak, target: 21 },
    { id: 'record_hunter', tier: 'steel', icon: 'record', name: 'Record Hunter', desc: 'Beat your own lifts 10 times', value: records, target: 10 },
    { id: 'gym_regular', tier: 'steel', icon: 'time', name: 'Clocked In', desc: 'Spend 25 hours at the gym', value: gymHours, target: 25 },
    { id: 'heavy_hauler', tier: 'steel', icon: 'volume', name: 'Heavy Hauler', desc: 'Lift 100,000 kg in total', value: volume, target: 100_000 },
    { id: 'goal_mover', tier: 'steel', icon: 'goal', name: 'Goal Mover', desc: `Move 2 kg toward your body goal${goalHint}`, value: toward, target: 2 },
    { id: 'hydration_habit', tier: 'steel', icon: 'water', name: 'Hydration Habit', desc: 'Reach your water goal on 20 days', value: waterDays, target: 20 },

    { id: 'triple_digits', tier: 'titan', icon: 'count', name: 'Triple Digits', desc: 'Finish 100 workouts', value: workouts.length, target: 100 },
    { id: 'iron_season', tier: 'titan', icon: 'streak', name: 'Iron Season', desc: 'Reach a 60-day streak', value: input.bestStreak, target: 60 },
    { id: 'perfect_month', tier: 'titan', icon: 'plan', name: 'Perfect Month', desc: 'Train every planned day 4 weeks in a row', value: plan.bestRun, target: 4 },
    { id: 'quarter_million', tier: 'titan', icon: 'volume', name: 'Quarter Million', desc: 'Lift 250,000 kg in total', value: volume, target: 250_000 },
    { id: 'transformed', tier: 'titan', icon: 'goal', name: 'Transformed', desc: `Move 5 kg toward your body goal${goalHint}`, value: toward, target: 5 },
  ];

  const items: Achievement[] = defs.map((d) => ({ ...d, value: Math.min(d.value, d.target), unlocked: d.value >= d.target }));
  const points = items.filter((a) => a.unlocked).reduce((a, x) => a + TIER_POINTS[x.tier], 0);
  const rankIndex = RANKS.reduce((best, r, i) => (points >= r.min ? i : best), 0);
  const next = RANKS[rankIndex + 1] ?? null;
  // The badge closest to done (by share of its target) — the "next up" nudge.
  const nextUp = items.filter((a) => !a.unlocked).sort((a, b) => b.value / b.target - a.value / a.target || TIER_POINTS[a.tier] - TIER_POINTS[b.tier])[0] ?? null;
  return {
    unlocked: items.filter((a) => a.unlocked).length,
    total: items.length,
    points,
    maxPoints: items.reduce((a, x) => a + TIER_POINTS[x.tier], 0),
    rank: RANKS[rankIndex]!.name,
    nextRank: next ? { name: next.name, points: next.min } : null,
    nextUp: nextUp?.id ?? null,
    items,
  };
}
