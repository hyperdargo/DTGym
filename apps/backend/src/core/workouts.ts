import type { Actor } from './access.js';
import type { AppContext } from './context.js';
import { localDateIn, memberTimezone, todaysWorkout } from './schedule.js';
import { newId } from '../lib/crypto.js';
import { conflict, notFound } from '../lib/errors.js';
import type { WorkoutSession } from '../store/types.js';
import { checkIn } from '../wellness/visits.js';

export async function startWorkout(ctx: AppContext, actor: Actor, focusOverride?: string): Promise<WorkoutSession> {
  const open = (await ctx.store.sessions.find({ memberId: actor.id })).find((s) => s.completedAt === null);
  if (open) return open; // resume instead of creating a duplicate
  const today = await todaysWorkout(ctx, actor.id, actor.gymId);
  // One workout a day: once today's is finished, changes go through the coach ("reset today").
  const tz = await memberTimezone(ctx, actor.gymId);
  const sessions = await ctx.store.sessions.find({ memberId: actor.id });
  if (sessions.some((s) => s.completedAt && s.sets.length > 0 && localDateIn(s.startedAt, tz) === today.date)) {
    throw conflict('Today\'s workout is already saved. To change it, ask the AI coach to reset today.');
  }
  await checkIn(ctx, actor); // starting a workout starts the gym timer (no-op if already checked in)
  return ctx.store.sessions.insert({
    id: newId(),
    gymId: actor.gymId,
    memberId: actor.id,
    planId: today.planId,
    dayOfWeek: today.dayOfWeek,
    focus: focusOverride ?? today.day?.focus ?? 'general',
    startedAt: ctx.now(),
    completedAt: null,
    sets: [],
    painReported: false,
    notes: '',
  });
}

async function ownOpenSession(ctx: AppContext, actor: Actor, sessionId: string): Promise<WorkoutSession> {
  const session = await ctx.store.sessions.get(sessionId);
  if (!session || session.memberId !== actor.id) throw notFound('Workout');
  if (session.completedAt) throw conflict('This workout is already completed.');
  return session;
}

export async function logSet(ctx: AppContext, actor: Actor, sessionId: string, set: { exerciseId: string; weightKg: number; reps: number }) {
  const session = await ownOpenSession(ctx, actor, sessionId);
  if (!(await ctx.store.exercises.get(set.exerciseId))) throw notFound('Exercise');
  return ctx.store.sessions.update(session.id, { sets: [...session.sets, { ...set, at: ctx.now().toISOString() }] });
}

export async function completeWorkout(ctx: AppContext, actor: Actor, sessionId: string, input: { painReported: boolean; notes: string }) {
  const session = await ownOpenSession(ctx, actor, sessionId);
  return ctx.store.sessions.update(session.id, { completedAt: ctx.now(), painReported: input.painReported, notes: input.notes });
}
