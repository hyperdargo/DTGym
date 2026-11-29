import type { AppContext } from '../../core/context.js';
import { activePlan, completedSessions } from '../../core/schedule.js';
import type { User, WorkoutSession } from '../../store/types.js';
import { complete } from '../provider/gateway.js';
import { buildCoachContext } from './context.js';
import { SAFETY_SYSTEM_RULES } from './safety.js';
import { estimateOneRepMax, topSet, volumeOf } from './stats.js';

const PUSH = new Set(['chest', 'shoulders', 'triceps']);
const PULL = new Set(['back', 'biceps', 'lats']);

export interface ProgressReport {
  readonly period: 'week' | 'month';
  readonly from: string;
  readonly to: string;
  /** Exact numbers from logged workouts. */
  readonly recorded: {
    readonly sessions: number;
    readonly plannedSessions: number;
    readonly consistencyPct: number | null;
    readonly totalSets: number;
    readonly totalVolumeKg: number;
    readonly volumeByMuscle: Readonly<Record<string, number>>;
    readonly bestSets: readonly { readonly exercise: string; readonly weightKg: number; readonly reps: number }[];
  };
  /** Derived values. Labelled as estimates in every UI. */
  readonly estimates: {
    readonly oneRepMaxKg: readonly { readonly exercise: string; readonly first: number; readonly latest: number; readonly changePct: number }[];
    readonly pushPullRatio: number | null;
    readonly imbalanceNote: string | null;
  };
  readonly ai: { readonly text: string; readonly label: 'AI estimate' } | null;
}

function inRange(s: WorkoutSession, from: Date, to: Date) {
  const at = s.completedAt as Date;
  return at >= from && at <= to;
}

export async function buildProgress(ctx: AppContext, member: User, period: 'week' | 'month', withAi: boolean): Promise<ProgressReport> {
  const to = ctx.now();
  const days = period === 'week' ? 7 : 30;
  const from = new Date(to.getTime() - days * 24 * 3600 * 1000);
  const sessions = (await completedSessions(ctx, member.id)).filter((s) => inRange(s, from, to)).reverse();
  const exercises = new Map((await ctx.store.exercises.find()).map((e) => [e.id, e] as const));
  const plan = await activePlan(ctx, member.id);
  const plannedSessions = plan ? Math.round((plan.schedule.length * days) / 7) : 0;

  const allSets = sessions.flatMap((s) => s.sets);
  const volumeByMuscle = allSets.reduce<Record<string, number>>((acc, set) => {
    const group = exercises.get(set.exerciseId)?.muscleGroup ?? 'other';
    return { ...acc, [group]: Math.round(((acc[group] ?? 0) + set.weightKg * set.reps) * 10) / 10 };
  }, {});
  const ids = [...new Set(allSets.map((s) => s.exerciseId))];
  const bestSets = ids.flatMap((id) => {
    const best = topSet(allSets.filter((s) => s.exerciseId === id));
    return best ? [{ exercise: exercises.get(id)?.name ?? 'exercise', weightKg: best.weightKg, reps: best.reps }] : [];
  });
  const oneRepMaxKg = ids.flatMap((id) => {
    const tops = sessions.map((s) => topSet(s.sets.filter((x) => x.exerciseId === id))).filter((t): t is NonNullable<typeof t> => t !== null);
    if (tops.length < 2) return [];
    const first = estimateOneRepMax(tops[0]!.weightKg, tops[0]!.reps);
    const latest = estimateOneRepMax(tops.at(-1)!.weightKg, tops.at(-1)!.reps);
    return [{ exercise: exercises.get(id)?.name ?? 'exercise', first, latest, changePct: Math.round(((latest - first) / first) * 1000) / 10 }];
  });
  const sumFor = (set: Set<string>) => Object.entries(volumeByMuscle).filter(([g]) => set.has(g)).reduce((a, [, v]) => a + v, 0);
  const push = sumFor(PUSH);
  const pull = sumFor(PULL);
  const ratio = push > 0 && pull > 0 ? Math.round((push / pull) * 100) / 100 : null;
  const imbalanceNote = ratio === null ? null : ratio > 1.5 ? 'Pushing volume is well above pulling volume.' : ratio < 0.67 ? 'Pulling volume is well above pushing volume.' : null;

  const report: ProgressReport = {
    period,
    from: from.toISOString(),
    to: to.toISOString(),
    recorded: {
      sessions: sessions.length,
      plannedSessions,
      consistencyPct: plannedSessions ? Math.min(100, Math.round((sessions.length / plannedSessions) * 100)) : null,
      totalSets: allSets.length,
      totalVolumeKg: volumeOf(allSets),
      volumeByMuscle,
      bestSets,
    },
    estimates: { oneRepMaxKg, pushPullRatio: ratio, imbalanceNote },
    ai: null,
  };
  if (!withAi || !member.aiSettings.consent.useWorkoutData) return report;
  try {
    const context = await buildCoachContext(ctx, member, 'progress');
    const res = await complete(ctx, {
      gymId: member.gymId,
      memberId: member.id,
      feature: `progress.${period}`,
      messages: [
        { role: 'system', content: `${SAFETY_SYSTEM_RULES} Write a short ${period}ly progress note (max 120 words, markdown): what went well, consistency, any imbalance, and 1-2 realistic next goals. Do not restate numbers that are not in the data.` },
        { role: 'user', content: JSON.stringify({ recorded: report.recorded, estimates: report.estimates, context }) },
      ],
    });
    return { ...report, ai: { text: res.text, label: 'AI estimate' } };
  } catch {
    return report;
  }
}
