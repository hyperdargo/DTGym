import { canAccessMember, type Actor } from '../../core/access.js';
import type { AppContext } from '../../core/context.js';
import { activePlan, completedSessions } from '../../core/schedule.js';
import { newId } from '../../lib/crypto.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import type { Recommendation } from '../../store/ai-types.js';
import type { Plan, PlanDay, User } from '../../store/types.js';
import { HEALTHCARE_REFERRAL } from './safety.js';
import { lastTopSet, nextTarget } from './stats.js';

/**
 * Creates PENDING proposals from recorded data. Nothing here edits a plan: changes are applied
 * only by `decideRecommendation` after the member or an authorized trainer approves.
 */
export async function generateRecommendations(ctx: AppContext, member: User): Promise<Recommendation[]> {
  const plan = await activePlan(ctx, member.id);
  if (!plan) return [];
  const sessions = await completedSessions(ctx, member.id);
  const recentPain = sessions.slice(0, 3).some((s) => s.painReported);
  const pending = await ctx.store.recommendations.find({ memberId: member.id, status: 'pending' });
  const created: Recommendation[] = [];
  const base = { gymId: member.gymId, memberId: member.id, planId: plan.id, status: 'pending' as const, decidedBy: null, appliedPlanId: null };

  if (recentPain) {
    const day = plan.schedule[0];
    const first = day?.exercises[0];
    if (day && first && !pending.some((p) => p.kind === 'recovery')) {
      created.push(await ctx.store.recommendations.insert({ ...base, id: newId(), kind: 'recovery', title: 'Pause load increases after reported pain', rationale: `Pain was reported in a recent session, so no load increases are suggested. ${HEALTHCARE_REFERRAL}`, change: { dayOfWeek: day.dayOfWeek, exerciseId: first.exerciseId }, createdAt: ctx.now() }));
    }
    return created; // never progressive overload while pain is reported
  }

  const names = new Map((await ctx.store.exercises.find()).map((e) => [e.id, e.name] as const));
  for (const day of plan.schedule) {
    for (const ex of day.exercises) {
      const last = lastTopSet(sessions, ex.exerciseId);
      if (!last || last.reps < ex.reps) continue;
      if (ex.targetWeightKg !== null && last.weightKg < ex.targetWeightKg) continue;
      if (pending.some((p) => p.change.exerciseId === ex.exerciseId && p.change.dayOfWeek === day.dayOfWeek)) continue;
      const t = nextTarget(last, ex.reps);
      created.push(await ctx.store.recommendations.insert({
        ...base,
        id: newId(),
        kind: 'progressive_overload',
        title: `${names.get(ex.exerciseId) ?? 'Exercise'}: ${last.weightKg} → ${t.weightKg} kg`,
        rationale: `Recorded: ${last.weightKg} kg × ${last.reps} on your last session (planned ${ex.sets} × ${ex.reps}). Suggested: ${t.weightKg} kg × ${t.reps}.`,
        change: { dayOfWeek: day.dayOfWeek, exerciseId: ex.exerciseId, targetWeightKg: t.weightKg, reps: t.reps },
        createdAt: ctx.now(),
      }));
    }
  }
  return created;
}

/** Alternative exercise for the same muscle group, preferring equipment the member has. */
export async function proposeAlternative(ctx: AppContext, member: User, dayOfWeek: number, exerciseId: string, reason: string): Promise<Recommendation> {
  const plan = await activePlan(ctx, member.id);
  if (!plan) throw badRequest('No active plan');
  const day = plan.schedule.find((d) => d.dayOfWeek === dayOfWeek);
  if (!day?.exercises.some((e) => e.exerciseId === exerciseId)) throw badRequest('Exercise is not in that plan day');
  const current = await ctx.store.exercises.get(exerciseId);
  if (!current) throw notFound('Exercise');
  const candidates = (await ctx.store.exercises.find({ muscleGroup: current.muscleGroup }))
    .filter((e) => e.id !== exerciseId && (e.gymId === null || e.gymId === member.gymId))
    .sort((a, b) => Number(member.profile.equipment.includes(b.equipment)) - Number(member.profile.equipment.includes(a.equipment)));
  const pick = candidates[0];
  if (!pick) throw notFound('Alternative exercise');
  return ctx.store.recommendations.insert({
    id: newId(), gymId: member.gymId, memberId: member.id, planId: plan.id, status: 'pending', decidedBy: null, appliedPlanId: null,
    kind: 'exercise_swap',
    title: `Swap ${current.name} for ${pick.name}`,
    rationale: `Same muscle group (${current.muscleGroup}). Reason given: ${reason.slice(0, 200)}`,
    change: { dayOfWeek, exerciseId, replaceWithExerciseId: pick.id },
    createdAt: ctx.now(),
  });
}

function applyChange(plan: Plan, rec: Recommendation): readonly PlanDay[] {
  return plan.schedule.map((day) => day.dayOfWeek !== rec.change.dayOfWeek ? day : {
    ...day,
    exercises: day.exercises.map((ex) => ex.exerciseId !== rec.change.exerciseId ? ex : {
      ...ex,
      exerciseId: rec.change.replaceWithExerciseId ?? ex.exerciseId,
      sets: rec.change.sets ?? ex.sets,
      reps: rec.change.reps ?? ex.reps,
      targetWeightKg: rec.change.targetWeightKg !== undefined ? rec.change.targetWeightKg : ex.targetWeightKg,
    }),
  });
}

/** Approval by the member themself or staff with access to the member. Creates a new plan version. */
export async function decideRecommendation(ctx: AppContext, actor: Actor, recommendationId: string, approve: boolean): Promise<Recommendation> {
  const rec = await ctx.store.recommendations.get(recommendationId);
  if (!rec) throw notFound('Recommendation');
  const member = await ctx.store.users.get(rec.memberId);
  if (!member || !canAccessMember(actor, member)) throw forbidden();
  if (rec.status !== 'pending') throw conflict('This recommendation was already decided.');
  if (!approve) return ctx.store.recommendations.update(rec.id, { status: 'rejected', decidedBy: actor.id });
  if (rec.kind === 'recovery') return ctx.store.recommendations.update(rec.id, { status: 'approved', decidedBy: actor.id });

  const plan = await ctx.store.plans.get(rec.planId);
  if (!plan || plan.status !== 'active') throw conflict('The plan changed since this was suggested. Generate a new recommendation.');
  const next: Plan = { ...plan, id: newId(), version: plan.version + 1, schedule: applyChange(plan, rec), createdAt: ctx.now() };
  await ctx.store.plans.update(plan.id, { status: 'archived' });
  await ctx.store.plans.insert(next);
  return ctx.store.recommendations.update(rec.id, { status: 'approved', decidedBy: actor.id, appliedPlanId: next.id });
}
