// Load suggestions from the last month of logged sets, and calorie estimates per set.
// Both are estimates shown with their reasoning, never presented as measured data.
import type { AppContext } from '../core/context.js';
import { todaysWorkout } from '../core/schedule.js';
import type { Exercise, LoggedSet, User, WorkoutSession } from '../store/types.js';
import { estimateOneRepMax, topSet } from '../ai/coach/stats.js';
import { getWellnessPrefs } from './hydration.js';

// ---- Calories ---------------------------------------------------------------------------------
// Per set: time under work at MET 6 (vigorous resistance training, ~3 s per rep) plus the
// mechanical work of moving the load 0.6 m per rep at ~20% muscular efficiency.
// Per session: sets plus rest between sets at MET 2.5. The web and Android apps use the same
// constants so all three show the same number.
export const KCAL = { workMet: 6, restMet: 2.5, secPerRep: 3, romM: 0.6, efficiency: 0.2, restSecPerSet: 90, defaultBodyKg: 70 } as const;

export function estimateSetKcal(weightKg: number, reps: number, bodyKg: number): number {
  const workHours = (reps * KCAL.secPerRep) / 3600;
  const body = KCAL.workMet * bodyKg * workHours;
  const load = (Math.max(0, weightKg) * 9.81 * KCAL.romM * reps) / KCAL.efficiency / 4184;
  return Math.round((body + load) * 10) / 10;
}

export function estimateSessionKcal(sets: readonly Pick<LoggedSet, 'weightKg' | 'reps'>[], bodyKg: number): number {
  const work = sets.reduce((a, s) => a + estimateSetKcal(s.weightKg, s.reps, bodyKg), 0);
  const rest = KCAL.restMet * bodyKg * ((Math.max(0, sets.length - 1) * KCAL.restSecPerSet) / 3600);
  return Math.round(work + rest);
}

/** Latest logged body weight when the member tracks it, otherwise a 70 kg default. */
export async function bodyWeightFor(ctx: AppContext, memberId: string): Promise<{ kg: number; measured: boolean }> {
  const prefs = await getWellnessPrefs(ctx, memberId);
  if (!prefs.bodyConsent) return { kg: KCAL.defaultBodyKg, measured: false };
  const latest = (await ctx.store.bodyLogs.find({ memberId })).sort((a, b) => b.date.localeCompare(a.date))[0];
  return latest ? { kg: latest.weightKg, measured: true } : { kg: KCAL.defaultBodyKg, measured: false };
}

// ---- Load suggestions -------------------------------------------------------------------------

export type SuggestionAction = 'start' | 'increase' | 'hold' | 'deload' | 'more_reps';

export interface LoadSuggestion {
  readonly exerciseId: string;
  readonly name: string;
  readonly sets: number;
  readonly reps: number;
  readonly weightKg: number | null;
  readonly action: SuggestionAction;
  readonly reason: string;
  readonly last: { readonly weightKg: number; readonly reps: number; readonly date: string } | null;
  readonly sessionsThisMonth: number;
  /** Change in estimated one-rep max over the month, in percent. */
  readonly monthChangePct: number | null;
}

const DAY_MS = 86_400_000;

/** Smallest sensible jump for the equipment: plates for barbells, the next dumbbell, a pin for machines. */
export function stepFor(e: Pick<Exercise, 'equipment' | 'muscleGroup'>, weightKg: number): number {
  if (e.equipment === 'barbell') return e.muscleGroup === 'legs' || e.muscleGroup === 'back' ? 5 : 2.5;
  if (e.equipment === 'dumbbell' || e.equipment === 'kettlebell') return weightKg < 10 ? 1 : 2;
  return 2.5;
}

const roundTo = (n: number, step: number) => Math.round(n / step) * step;

interface Target { readonly sets: number; readonly reps: number }

/** Pure: one exercise's sessions in the last month (newest first) → the next suggestion. */
export function suggestFor(exercise: Pick<Exercise, 'id' | 'name' | 'equipment' | 'muscleGroup'>, sessions: readonly WorkoutSession[], target: Target): LoadSuggestion {
  const withSets = sessions
    .map((s) => ({ session: s, sets: s.sets.filter((x) => x.exerciseId === exercise.id) }))
    .filter((x) => x.sets.length > 0);
  const base = { exerciseId: exercise.id, name: exercise.name, sets: target.sets, reps: target.reps, sessionsThisMonth: withSets.length };
  const latest = withSets[0];
  if (!latest) {
    return { ...base, weightKg: null, action: 'start', last: null, monthChangePct: null,
      reason: `New for you this month. Pick a weight you could lift about ${target.reps + 3} times, and do ${target.sets} × ${target.reps}.` };
  }
  const top = topSet(latest.sets)!;
  const last = { weightKg: top.weightKg, reps: top.reps, date: latest.session.startedAt.toISOString().slice(0, 10) };
  const oldest = topSet(withSets.at(-1)!.sets)!;
  const e1 = (s: LoggedSet) => estimateOneRepMax(s.weightKg, s.reps);
  const monthChangePct = withSets.length > 1 && e1(oldest) > 0 ? Math.round(((e1(top) - e1(oldest)) / e1(oldest)) * 1000) / 10 : null;
  const common = { ...base, last, monthChangePct };

  if (top.weightKg === 0) {
    const reps = Math.min(50, Math.max(target.reps, top.reps + 1));
    return { ...common, weightKg: null, reps, action: 'more_reps', reason: `Last time you did ${top.reps} reps. Aim for ${reps} on each set.` };
  }
  const atTop = latest.sets.filter((s) => s.weightKg === top.weightKg);
  const hitAll = atTop.length >= target.sets && atTop.every((s) => s.reps >= target.reps);
  if (hitAll) {
    const next = roundTo(top.weightKg + stepFor(exercise, top.weightKg), 0.5);
    return { ...common, weightKg: next, action: 'increase', reason: `You hit ${target.sets} × ${target.reps} at ${top.weightKg} kg. Go up to ${next} kg.` };
  }
  const previous = withSets[1] ? topSet(withSets[1].sets) : null;
  const struggling = top.reps < target.reps - 2 && previous !== null && previous.weightKg === top.weightKg && previous.reps < target.reps - 2;
  if (struggling) {
    const next = roundTo(top.weightKg * 0.9, 0.5);
    return { ...common, weightKg: next, action: 'deload', reason: `${top.weightKg} kg stalled twice below ${target.reps} reps. Drop to ${next} kg and build back up.` };
  }
  return { ...common, weightKg: top.weightKg, action: 'hold', reason: `Stay at ${top.weightKg} kg until you get ${target.sets} × ${target.reps} (best last time: ${top.reps} reps).` };
}

/** Suggestions for today's planned exercises, then anything else trained this month. */
export async function loadSuggestions(ctx: AppContext, member: Pick<User, 'id' | 'gymId'>) {
  const since = ctx.now().getTime() - 30 * DAY_MS;
  const sessions = (await ctx.store.sessions.find({ memberId: member.id }))
    .filter((s) => s.startedAt.getTime() >= since)
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  const exercises = new Map((await ctx.store.exercises.find()).map((e) => [e.id, e] as const));
  const today = await todaysWorkout(ctx, member.id, member.gymId);
  const planned = today.day?.exercises ?? [];
  const plannedIds = new Set(planned.map((p) => p.exerciseId));
  const others = [...new Set(sessions.flatMap((s) => s.sets.map((x) => x.exerciseId)))].filter((id) => !plannedIds.has(id));
  const targets: { id: string; target: Target; today: boolean }[] = [
    ...planned.map((p) => ({ id: p.exerciseId, target: { sets: p.sets, reps: p.reps }, today: true })),
    ...others.map((id) => ({ id, target: { sets: 3, reps: 10 }, today: false })),
  ];
  const body = await bodyWeightFor(ctx, member.id);
  const suggestions = targets.flatMap(({ id, target, today: isToday }) => {
    const e = exercises.get(id);
    return e ? [{ ...suggestFor(e, sessions, target), today: isToday }] : [];
  });
  return { basedOnSessions: sessions.length, bodyKg: body.kg, bodyKgMeasured: body.measured, suggestions };
}
