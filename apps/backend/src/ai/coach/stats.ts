import type { Exercise, LoggedSet, WorkoutSession } from '../../store/types.js';

export interface BestSet {
  readonly exerciseId: string;
  readonly weightKg: number;
  readonly reps: number;
  readonly sessionId: string;
  readonly at: string;
}

/** Epley estimate. Always surfaced as an estimate, never as recorded data. */
export const estimateOneRepMax = (weightKg: number, reps: number): number =>
  reps <= 1 ? weightKg : Math.round(weightKg * (1 + reps / 30) * 10) / 10;

export const volumeOf = (sets: readonly LoggedSet[]): number =>
  Math.round(sets.reduce((acc, s) => acc + s.weightKg * s.reps, 0) * 10) / 10;

export function topSet(sets: readonly LoggedSet[]): LoggedSet | null {
  return sets.reduce<LoggedSet | null>((best, s) => {
    if (!best) return s;
    if (s.weightKg !== best.weightKg) return s.weightKg > best.weightKg ? s : best;
    return s.reps > best.reps ? s : best;
  }, null);
}

/** Most recent top set per exercise from sessions sorted newest first. */
export function lastTopSet(sessions: readonly WorkoutSession[], exerciseId: string): BestSet | null {
  for (const session of sessions) {
    const best = topSet(session.sets.filter((s) => s.exerciseId === exerciseId));
    if (best) return { exerciseId, weightKg: best.weightKg, reps: best.reps, sessionId: session.id, at: best.at };
  }
  return null;
}

export interface ExerciseSessionStat {
  readonly exerciseId: string;
  readonly name: string;
  readonly muscleGroup: string;
  readonly sets: number;
  readonly volumeKg: number;
  readonly top: { readonly weightKg: number; readonly reps: number } | null;
  readonly previousTop: { readonly weightKg: number; readonly reps: number } | null;
  readonly improved: boolean;
}

export function sessionStats(
  session: WorkoutSession,
  previous: readonly WorkoutSession[],
  exercises: ReadonlyMap<string, Exercise>,
): readonly ExerciseSessionStat[] {
  const ids = [...new Set(session.sets.map((s) => s.exerciseId))];
  return ids.map((exerciseId) => {
    const sets = session.sets.filter((s) => s.exerciseId === exerciseId);
    const top = topSet(sets);
    const prev = lastTopSet(previous, exerciseId);
    const improved = Boolean(top && prev && (top.weightKg > prev.weightKg || (top.weightKg === prev.weightKg && top.reps > prev.reps)));
    const exercise = exercises.get(exerciseId);
    return {
      exerciseId,
      name: exercise?.name ?? 'Exercise',
      muscleGroup: exercise?.muscleGroup ?? 'other',
      sets: sets.length,
      volumeKg: volumeOf(sets),
      top: top ? { weightKg: top.weightKg, reps: top.reps } : null,
      previousTop: prev ? { weightKg: prev.weightKg, reps: prev.reps } : null,
      improved,
    };
  });
}

/**
 * Progressive-overload target for the next session. Rule: if the member hit the planned reps,
 * add load (5 kg for loads ≥ 40 kg, else 2.5 kg); otherwise keep the load and aim for +1 rep.
 */
export function nextTarget(last: { weightKg: number; reps: number }, plannedReps: number): { weightKg: number; reps: number; reason: string } {
  if (last.reps >= plannedReps) {
    const step = last.weightKg >= 40 ? 5 : 2.5;
    return { weightKg: last.weightKg + step, reps: plannedReps, reason: `you hit ${last.reps} reps at ${last.weightKg} kg` };
  }
  return { weightKg: last.weightKg, reps: last.reps + 1, reason: `you're building toward ${plannedReps} reps at ${last.weightKg} kg` };
}
