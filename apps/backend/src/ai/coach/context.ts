import { aiBodyContext } from '../../wellness/body-stats.js';
import type { AppContext } from '../../core/context.js';
import { activePlan, completedSessions, todaysWorkout } from '../../core/schedule.js';
import type { Exercise, User } from '../../store/types.js';
import { estimateOneRepMax, lastTopSet } from './stats.js';

export type ContextPurpose = 'chat' | 'motivation' | 'summary' | 'recommendation' | 'progress';

/**
 * Builds the smallest context a request needs. Nothing identifying (email, name, ids) is sent.
 * Workout history, profile and trainer notes are included only with the member's consent.
 */
export async function buildCoachContext(ctx: AppContext, member: User, purpose: ContextPurpose): Promise<Record<string, unknown>> {
  const consent = member.aiSettings.consent;
  const context: Record<string, unknown> = { purpose };
  const exercises = new Map((await ctx.store.exercises.find()).map((e) => [e.id, e] as const));
  const nameOf = (id: string) => exercises.get(id)?.name ?? 'exercise';

  if (consent.useProfile) {
    context.profile = {
      goals: member.profile.goals,
      experience: member.profile.experience,
      equipment: member.profile.equipment,
      preferredExercises: member.profile.preferredExercises,
    };
  }

  const today = await todaysWorkout(ctx, member.id, member.gymId);
  const upcoming = (await ctx.store.dayOverrides.find({ memberId: member.id }))
    .filter((o) => o.status === 'active' && o.date >= today.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  context.today = {
    date: today.date,
    day: today.dayName,
    workout: today.day
      ? { title: today.day.title, focus: today.day.focus, exercises: today.day.exercises.map((e) => ({ name: nameOf(e.exerciseId), sets: e.sets, reps: e.reps, targetKg: e.targetWeightKg })) }
      : 'rest day or no assigned plan',
  };
  // Dated changes the member confirmed (rest days, shifts, swaps). These win over weeklySchedule on those dates.
  if (upcoming.length > 0) {
    context.memberScheduleChanges = upcoming.map((o) => ({ date: o.date, day: o.dayOfWeek, workout: o.exercises.length === 0 && o.focus === 'rest' ? 'rest day' : o.title }));
  }

  const plan = await activePlan(ctx, member.id);
  if (plan && consent.useTrainerNotes && plan.trainerNotes) context.trainerInstructions = plan.trainerNotes;
  if (plan && purpose !== 'motivation') {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    context.weeklySchedule = {
      planName: plan.name,
      restDays: days.filter((_, i) => !plan.schedule.some((d) => d.dayOfWeek === i)),
      days: [...plan.schedule].sort((a, b) => a.dayOfWeek - b.dayOfWeek).map((d) => ({
        day: days[d.dayOfWeek], title: d.title, focus: d.focus,
        exercises: d.exercises.map((e) => ({ name: nameOf(e.exerciseId), sets: e.sets, reps: e.reps, targetKg: e.targetWeightKg })),
      })),
    };
  }

  if (consent.useWorkoutData) {
    const sessions = await completedSessions(ctx, member.id);
    const recent = sessions.slice(0, purpose === 'progress' ? 20 : 5);
    context.recentSessions = recent.map((s) => ({
      date: s.completedAt?.toISOString().slice(0, 10),
      focus: s.focus,
      sets: s.sets.length,
    }));
    if (purpose !== 'motivation') context.strength = strengthSnapshot(sessions, exercises);
  } else {
    context.note = 'Member has not consented to sharing workout history with the AI coach.';
  }
  // Body stats: separate opt-in, minimal fields, never for motivation messages.
  if (purpose !== 'motivation') {
    const body = await aiBodyContext(ctx, member);
    if (body) context.body = body;
  }
  return context;
}

function strengthSnapshot(sessions: Parameters<typeof lastTopSet>[0], exercises: ReadonlyMap<string, Exercise>) {
  const ids = [...new Set(sessions.flatMap((s) => s.sets.map((set) => set.exerciseId)))].slice(0, 12);
  return ids.flatMap((id) => {
    const last = lastTopSet(sessions, id);
    return last
      ? [{ exercise: exercises.get(id)?.name ?? 'exercise', lastTopSet: `${last.weightKg} kg × ${last.reps}`, estimatedOneRepMaxKg: estimateOneRepMax(last.weightKg, last.reps) }]
      : [];
  });
}
