import type { AppContext } from '../../core/context.js';
import { completedSessions } from '../../core/schedule.js';
import { notFound } from '../../lib/errors.js';
import type { User } from '../../store/types.js';
import { generateMotivation } from './motivation.js';
import { bodyWeightFor, estimateSessionKcal } from '../../wellness/training-insights.js';
import { sessionStats, volumeOf, type ExerciseSessionStat } from './stats.js';

export interface WorkoutSummary {
  /** Facts computed from logged sets — exact, not AI-generated. */
  readonly recorded: {
    readonly sessionId: string;
    readonly focus: string;
    readonly durationMin: number;
    readonly totalSets: number;
    readonly totalVolumeKg: number;
    readonly exercises: readonly ExerciseSessionStat[];
    readonly improvements: readonly string[];
  };
  /** Encouraging message; `source` says whether AI wrote it or the reviewed template did. */
  readonly message: { readonly text: string; readonly source: 'ai' | 'template' } | null;
  /** Estimated energy use; uses the member's logged body weight when they track it. */
  readonly calories: { readonly kcal: number; readonly bodyKg: number; readonly bodyKgMeasured: boolean };
}

export function describeRecorded(stats: readonly ExerciseSessionStat[]): string[] {
  return stats
    .filter((s) => s.improved && s.top && s.previousTop)
    .map((s) => `${s.name}: ${s.top!.weightKg} kg × ${s.top!.reps} (last time ${s.previousTop!.weightKg} kg × ${s.previousTop!.reps})`);
}

export async function summarizeWorkout(ctx: AppContext, member: User, sessionId: string): Promise<WorkoutSummary> {
  const session = await ctx.store.sessions.get(sessionId);
  if (!session || session.memberId !== member.id || !session.completedAt) throw notFound('Completed workout');
  const previous = (await completedSessions(ctx, member.id)).filter((s) => s.id !== session.id && (s.completedAt as Date) < (session.completedAt as Date));
  const exercises = new Map((await ctx.store.exercises.find()).map((e) => [e.id, e] as const));
  const stats = sessionStats(session, previous, exercises);
  const improvements = describeRecorded(stats);
  const recorded = {
    sessionId: session.id,
    focus: session.focus,
    durationMin: Math.max(1, Math.round(((session.completedAt as Date).getTime() - session.startedAt.getTime()) / 60000)),
    totalSets: session.sets.length,
    totalVolumeKg: volumeOf(session.sets),
    exercises: stats,
    improvements,
  };
  const factLine = [
    `${recorded.totalSets} sets across ${stats.length} exercises in ${recorded.durationMin} min, ${recorded.totalVolumeKg} kg total volume.`,
    improvements.length ? `Progress: ${improvements.join('; ')}.` : '',
  ].join(' ').trim();
  const outcome = await generateMotivation(ctx, member, { trigger: 'postWorkout', summary: factLine });
  const body = await bodyWeightFor(ctx, member.id);
  return {
    recorded,
    calories: { kcal: estimateSessionKcal(session.sets, body.kg), bodyKg: body.kg, bodyKgMeasured: body.measured },
    message: outcome.delivered ? { text: outcome.message.text, source: outcome.message.source } : null,
  };
}
