// Routines the member builds themselves: from a coach message ("Sunday chest and triceps...") or
// from the setup questions (age, weight, goal, months training, gym days). Both produce a weekly
// plan the member confirms; nothing is saved until they tap "Use this plan".
import type { Actor } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { activePlan, dayName, isRestOverride, localDateIn, memberTimezone, shiftDate, weekdayOfDate } from '../core/schedule.js';
import { newId } from '../lib/crypto.js';
import { badRequest } from '../lib/errors.js';
import type { Experience, Plan, PlanDay, User } from '../store/types.js';
import { buildWeek, describeWeek, mergeWeek, requestFromSchedule, type WeekEdit, type WeeklyRequest } from './weekly-plan.js';

export interface WeekProposal {
  readonly name: string;
  readonly schedule: PlanDay[];
  readonly text: string;
  readonly replacesTrainerPlan: boolean;
}

async function catalogFor(ctx: AppContext, gymId: string) {
  return (await ctx.store.exercises.find()).filter((e) => e.gymId === null || e.gymId === gymId);
}

/** Someone else (a trainer or admin) set the current plan. */
async function trainerPlanActive(ctx: AppContext, memberId: string): Promise<boolean> {
  const plan = await activePlan(ctx, memberId);
  return Boolean(plan && plan.trainerId && plan.trainerId !== memberId);
}

export async function proposeWeek(ctx: AppContext, member: Pick<User, 'id' | 'gymId'>, request: WeeklyRequest, name = 'My weekly routine'): Promise<WeekProposal> {
  const catalog = await catalogFor(ctx, member.gymId);
  const built = buildWeek(request, catalog);
  const names = new Map(catalog.map((e) => [e.id, e.name] as const));
  const replacesTrainerPlan = await trainerPlanActive(ctx, member.id);
  const note = replacesTrainerPlan ? '\n\n_This replaces the plan your trainer set. Their plan is kept in your history and they can see the change._' : '';
  return { name, schedule: built.schedule, text: describeWeek(request, built, names) + note, replacesTrainerPlan };
}

/** "make Tuesday legs only" → the whole current week with that change, ready to confirm. */
export async function proposeEdit(ctx: AppContext, member: Pick<User, 'id' | 'gymId'>, edit: WeekEdit): Promise<WeekProposal | null> {
  const plan = await activePlan(ctx, member.id);
  const catalog = await catalogFor(ctx, member.gymId);
  const base: WeeklyRequest = plan ? requestFromSchedule(plan.schedule, catalog) : { days: [], perGroup: 3, sets: 3, reps: 10 };
  const merged = mergeWeek(base, edit);
  if (!merged.days.some((d) => d.groups.length > 0)) return null;
  return proposeWeek(ctx, member, merged, plan?.name ?? 'My weekly routine');
}

/** Saves a confirmed routine as the member's active plan (the previous plan is archived, not deleted). */
export async function applyOwnPlan(ctx: AppContext, actor: Actor, input: { name: string; schedule: readonly PlanDay[] }): Promise<Plan> {
  const catalog = new Set((await catalogFor(ctx, actor.gymId)).map((e) => e.id));
  const days = new Set<number>();
  for (const day of input.schedule) {
    if (days.has(day.dayOfWeek)) throw badRequest(`${dayName(day.dayOfWeek)} appears twice.`);
    days.add(day.dayOfWeek);
    const unknown = day.exercises.find((e) => !catalog.has(e.exerciseId));
    if (unknown) throw badRequest('That plan uses an exercise this gym does not have.');
  }
  if (days.size === 0) throw badRequest('Add at least one training day.');
  const current = await activePlan(ctx, actor.id);
  if (current) await ctx.store.plans.update(current.id, { status: 'archived' });
  return ctx.store.plans.insert({
    id: newId(), gymId: actor.gymId, memberId: actor.id, trainerId: actor.id, name: input.name.slice(0, 80),
    version: (current?.version ?? 0) + 1, status: 'active', schedule: [...input.schedule].sort((a, b) => a.dayOfWeek - b.dayOfWeek),
    trainerNotes: current?.trainerNotes ?? '', createdAt: ctx.now(),
  });
}

export interface WeekViewDay {
  readonly dayOfWeek: number;
  readonly dayName: string;
  readonly isToday: boolean;
  readonly title: string | null; // null = rest
  readonly focus: string | null;
  readonly exercises: readonly { readonly exerciseId: string; readonly name: string; readonly sets: number; readonly reps: number; readonly targetWeightKg: number | null }[];
}

/** All seven days of the active plan, Sunday first, rest days included. */
export async function weekView(ctx: AppContext, member: Pick<User, 'id' | 'gymId'>) {
  const plan = await activePlan(ctx, member.id);
  const names = new Map((await ctx.store.exercises.find()).map((e) => [e.id, e.name] as const));
  const todayDow = weekdayOfDate(localDateIn(ctx.now(), await memberTimezone(ctx, member.gymId)));
  const days: WeekViewDay[] = Array.from({ length: 7 }, (_, d) => {
    const day = plan?.schedule.find((s) => s.dayOfWeek === d);
    return {
      dayOfWeek: d, dayName: dayName(d), isToday: d === todayDow, title: day?.title ?? null, focus: day?.focus ?? null,
      exercises: (day?.exercises ?? []).map((e) => ({ exerciseId: e.exerciseId, name: names.get(e.exerciseId) ?? 'Exercise', sets: e.sets, reps: e.reps, targetWeightKg: e.targetWeightKg })),
    };
  });
  return { planId: plan?.id ?? null, planName: plan?.name ?? null, selfMade: plan ? plan.trainerId === member.id : false, days };
}

export async function describeActiveWeek(ctx: AppContext, member: Pick<User, 'id' | 'gymId'>): Promise<string> {
  const week = await weekView(ctx, member);
  if (!week.planId) return "You don't have a weekly plan yet. Tell me your days, e.g. \"Sunday chest and triceps, Monday back and abs, Wednesday rest\", or answer the setup questions on the Workouts page and I'll build one.";
  const lines = [`Your week in **${week.planName}**:`, ''];
  for (const d of week.days) {
    if (!d.title) { lines.push(`**${d.dayName}**${d.isToday ? ' (today)' : ''} — rest`); continue; }
    lines.push(`**${d.dayName}${d.isToday ? ' (today)' : ''} — ${d.title}**`);
    for (const e of d.exercises) lines.push(`- ${e.name} — ${e.sets} × ${e.reps}${e.targetWeightKg ? ` @ ${e.targetWeightKg} kg` : ''}`);
  }
  const today = localDateIn(ctx.now(), await memberTimezone(ctx, member.gymId));
  const changes = (await ctx.store.dayOverrides.find({ memberId: member.id }))
    .filter((o) => o.status === 'active' && o.date >= today && o.date <= shiftDate(today, 6))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (changes.length > 0) {
    lines.push('', '**Your changes this week** (your trainer\'s plan is unchanged):');
    for (const o of changes) lines.push(`- ${dayName(o.dayOfWeek)} ${o.date}: ${isRestOverride(o) ? 'rest day' : o.title}`);
  }
  lines.push('', 'Want something different? Tell me, e.g. "make Tuesday legs only" or "4 exercises per muscle, 10 reps".');
  return lines.join('\n');
}

// ---- Generated from the setup questions -----------------------------------------------------

export type Goal = 'strength' | 'muscle' | 'fat_loss' | 'fitness' | 'endurance';

export interface RoutineAnswers {
  readonly gymDays: readonly number[]; // weekdays the member can train
  readonly trainingMonths: number;
  readonly goal: Goal;
  readonly age: number | null;
}

/** Classic splits by how many days a week someone trains. */
const SPLITS: Readonly<Record<number, readonly (readonly string[])[]>> = {
  1: [['chest', 'back', 'legs']],
  2: [['chest', 'back', 'shoulders'], ['legs', 'core']],
  3: [['chest', 'shoulders', 'triceps'], ['back', 'biceps'], ['legs', 'core']],
  4: [['chest', 'triceps'], ['back', 'biceps'], ['legs', 'core'], ['shoulders', 'core']],
  5: [['chest', 'triceps'], ['back', 'biceps'], ['legs'], ['shoulders', 'core'], ['chest', 'back']],
  6: [['chest', 'triceps'], ['back', 'biceps'], ['legs', 'core'], ['shoulders', 'triceps'], ['back', 'chest'], ['legs', 'core']],
};

export function experienceFor(months: number): Experience {
  return months < 6 ? 'beginner' : months < 24 ? 'intermediate' : 'advanced';
}

/** Pure: answers → the same request shape a coach message produces. */
export function routineFromAnswers(a: RoutineAnswers): WeeklyRequest {
  const days = [...new Set(a.gymDays)].filter((d) => d >= 0 && d <= 6).sort((x, y) => x - y);
  if (days.length === 0) throw badRequest('Pick at least one day you can train.');
  const level = experienceFor(a.trainingMonths);
  // Beginners recover better with a rest day between sessions, so cap them at 4 training days.
  const training = level === 'beginner' ? days.filter((_, i) => i % Math.ceil(days.length / 4) === 0).slice(0, 4) : days.slice(0, 6);
  const split = SPLITS[training.length]!;
  const repsByGoal: Readonly<Record<Goal, number>> = { strength: 6, muscle: 10, fat_loss: 15, fitness: 12, endurance: 15 };
  const older = (a.age ?? 0) >= 50;
  return {
    days: Array.from({ length: 7 }, (_, d) => {
      const i = training.indexOf(d);
      return { dayOfWeek: d, groups: i >= 0 ? [...split[i % split.length]!] : [] };
    }),
    perGroup: level === 'advanced' ? 3 : 2,
    sets: level === 'beginner' || older ? 3 : 4,
    reps: older ? Math.max(10, repsByGoal[a.goal]) : repsByGoal[a.goal],
  };
}
