import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { actorFrom, issueToken } from '../auth/auth.js';
import { assertSameGym, loadAccessibleMember, requireRole } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { activePlan, todaysWorkout } from '../core/schedule.js';
import { createUser, publicUser } from '../core/users.js';
import { completeWorkout, logSet, startWorkout } from '../core/workouts.js';
import { summarizeWorkout } from '../ai/coach/summary.js';
import { newId, verifyPassword } from '../lib/crypto.js';
import { notFound, unauthorized } from '../lib/errors.js';
import { parse } from '../lib/validate.js';
import { workoutMusicOffer } from '../music/music-service.js';

const ok = <T>(data: T) => ({ success: true, data });

const planExercise = z.object({ exerciseId: z.string(), sets: z.number().int().min(1).max(20), reps: z.number().int().min(1).max(100), targetWeightKg: z.number().min(0).max(1000).nullable().default(null), notes: z.string().max(300).default('') });
const planSchema = z.object({
  memberId: z.string(),
  name: z.string().min(1).max(120),
  trainerNotes: z.string().max(2000).default(''),
  schedule: z.array(z.object({ dayOfWeek: z.number().int().min(0).max(6), title: z.string().min(1).max(80), focus: z.string().min(1).max(40), exercises: z.array(planExercise).max(30) })).max(7),
});

export function registerCoreRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.post('/api/auth/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const body = parse(z.object({ email: z.string().email(), password: z.string().min(1) }), req.body);
    const user = await ctx.store.users.findOne({ email: body.email.toLowerCase() });
    if (!user || !(await verifyPassword(body.password, user.passwordHash))) throw unauthorized('Email or password is incorrect.');
    return ok({ token: await issueToken(ctx, user), user: publicUser(user) });
  });

  app.get('/api/me', async (req) => {
    const actor = await actorFrom(ctx, req);
    const user = await ctx.store.users.get(actor.id);
    if (!user) throw notFound('User');
    return ok(publicUser(user));
  });

  app.post('/api/users', async (req) => {
    const actor = await actorFrom(ctx, req);
    requireRole(actor, ['GYM_ADMIN', 'SUPER_ADMIN']);
    const body = parse(z.object({ email: z.string().email(), password: z.string().min(10), name: z.string().min(1).max(120), role: z.enum(['GYM_ADMIN', 'TRAINER', 'MEMBER']), trainerId: z.string().nullable().default(null) }), req.body);
    return ok(publicUser(await createUser(ctx, { ...body, gymId: actor.gymId })));
  });

  app.get('/api/members', async (req) => {
    const actor = await actorFrom(ctx, req);
    requireRole(actor, ['TRAINER', 'GYM_ADMIN', 'SUPER_ADMIN']);
    const members = (await ctx.store.users.find({ gymId: actor.gymId, role: 'MEMBER' })).filter((m) => actor.role !== 'TRAINER' || m.trainerId === actor.id);
    return ok(members.map(publicUser));
  });

  app.get('/api/trainers', async (req) => {
    const actor = await actorFrom(ctx, req);
    requireRole(actor, ['GYM_ADMIN', 'SUPER_ADMIN']);
    return ok((await ctx.store.users.find({ gymId: actor.gymId, role: 'TRAINER' })).map(publicUser));
  });

  app.get('/api/exercises', async (req) => {
    const actor = await actorFrom(ctx, req);
    const all = (await ctx.store.exercises.find()).filter((e) => e.gymId === null || e.gymId === actor.gymId);
    return ok(all.sort((a, b) => a.name.localeCompare(b.name)));
  });

  app.post('/api/exercises', async (req) => {
    const actor = await actorFrom(ctx, req);
    requireRole(actor, ['TRAINER', 'GYM_ADMIN', 'SUPER_ADMIN']);
    const body = parse(z.object({ name: z.string().min(1).max(120), muscleGroup: z.string().min(1).max(40), equipment: z.string().max(60).default('bodyweight'), instructions: z.string().max(4000).default('') }), req.body);
    return ok(await ctx.store.exercises.insert({ id: newId(), gymId: actor.gymId, defaultVideoId: null, ...body }));
  });

  app.post('/api/plans', async (req) => {
    const actor = await actorFrom(ctx, req);
    requireRole(actor, ['TRAINER', 'GYM_ADMIN', 'SUPER_ADMIN']);
    const body = parse(planSchema, req.body);
    const member = await loadAccessibleMember(ctx, actor, body.memberId);
    const current = await activePlan(ctx, member.id);
    if (current) await ctx.store.plans.update(current.id, { status: 'archived' });
    return ok(await ctx.store.plans.insert({ id: newId(), gymId: member.gymId, trainerId: actor.id, version: (current?.version ?? 0) + 1, status: 'active', createdAt: ctx.now(), ...body }));
  });

  app.get('/api/members/:id/plan', async (req) => {
    const actor = await actorFrom(ctx, req);
    const member = await loadAccessibleMember(ctx, actor, (req.params as { id: string }).id);
    return ok(await activePlan(ctx, member.id));
  });

  app.get('/api/workouts/today', async (req) => {
    const actor = await actorFrom(ctx, req);
    return ok(await todaysWorkout(ctx, actor.id, actor.gymId));
  });

  app.get('/api/workouts/history', async (req) => {
    const actor = await actorFrom(ctx, req);
    const sessions = (await ctx.store.sessions.find({ memberId: actor.id })).sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
    return ok(sessions.slice(0, 100));
  });

  app.post('/api/workouts/start', async (req) => {
    const actor = await actorFrom(ctx, req);
    const body = parse(z.object({ focus: z.string().max(40).optional() }).default({}), req.body ?? {});
    const session = await startWorkout(ctx, actor, body.focus);
    return ok({ session, music: await workoutMusicOffer(ctx, actor, session.focus) });
  });

  app.post('/api/workouts/:id/sets', async (req) => {
    const actor = await actorFrom(ctx, req);
    const body = parse(z.object({ exerciseId: z.string(), weightKg: z.number().min(0).max(1000), reps: z.number().int().min(0).max(200) }), req.body);
    return ok(await logSet(ctx, actor, (req.params as { id: string }).id, body));
  });

  app.post('/api/workouts/:id/complete', async (req) => {
    const actor = await actorFrom(ctx, req);
    const body = parse(z.object({ painReported: z.boolean().default(false), notes: z.string().max(1000).default('') }), req.body ?? {});
    const session = await completeWorkout(ctx, actor, (req.params as { id: string }).id, body);
    const member = await ctx.store.users.get(actor.id);
    return ok({ session, summary: member ? await summarizeWorkout(ctx, member, session.id) : null });
  });

  app.get('/api/gyms/:id', async (req) => {
    const actor = await actorFrom(ctx, req);
    const id = (req.params as { id: string }).id;
    assertSameGym(actor, id);
    const gym = await ctx.store.gyms.get(id);
    if (!gym) throw notFound('Gym');
    return ok(gym);
  });
}
