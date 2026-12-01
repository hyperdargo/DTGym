import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { actorFrom } from '../auth/auth.js';
import { isStaff, loadAccessibleMember } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { SUGGESTED_QUESTIONS } from '../ai/coach/coach.js';
import { deleteAllChats, deleteThread, listThreads, sendMessage, streamMessage, threadMessages } from '../ai/coach/chat.js';
import { invokerFor } from '../ai/agent/agent.js';
import { generateMotivation } from '../ai/coach/motivation.js';
import { buildProgress } from '../ai/coach/progress.js';
import { decideRecommendation, generateRecommendations, proposeAlternative } from '../ai/coach/recommendations.js';
import { AppError, forbidden, notFound } from '../lib/errors.js';
import { parse } from '../lib/validate.js';
import type { User } from '../store/types.js';

const ok = <T>(data: T) => ({ success: true, data });

export const AI_PRIVACY_NOTICE = {
  version: '2026-12-01',
  text: [
    'The AI coach runs on our servers and sends requests to an external AI provider.',
    'We only send the minimum needed for each request, and never your name, email or account ids.',
    'Workout history, profile details (goals, experience, equipment), body stats (age, height, weight trend, goal) and trainer notes are only shared if you turn them on below.',
    'You can switch the AI coach off, disable chat history, or delete your conversations at any time.',
    'The coach can make changes in the app for you (like a rest day or logging water), but only after you tap Apply or say yes, unless you turn on auto-apply for small changes. Every change is listed in your coach log and can be undone where possible. It never changes your trainer\'s plan for you.',
  ],
};

const motivationSchema = z.object({
  frequency: z.enum(['off', 'low', 'normal', 'high']),
  personality: z.enum(['calm', 'upbeat', 'coach', 'friendly']),
  quietHours: z.object({ start: z.string().regex(/^\d{2}:\d{2}$/), end: z.string().regex(/^\d{2}:\d{2}$/) }).nullable(),
  notifications: z.object({ morning: z.boolean(), preWorkout: z.boolean(), duringWorkout: z.boolean(), postWorkout: z.boolean(), inactivity: z.boolean() }).partial(),
}).partial();

/** AI coach behaviour is managed by gym admins; members only control their own privacy. */
export const adminAiSettingsSchema = z.object({ aiEnabled: z.boolean().optional(), motivation: motivationSchema.optional() });

type ConsentPatch = Partial<Record<'useWorkoutData' | 'useProfile' | 'useTrainerNotes' | 'useBodyStats', boolean>>;
interface SettingsPatch { aiEnabled?: boolean; chatHistoryEnabled?: boolean; agentAutoApply?: boolean; consent?: ConsentPatch; acceptNotice?: boolean; motivation?: z.infer<typeof motivationSchema> }

export function mergeAiSettings(s: User['aiSettings'], body: SettingsPatch, now: Date): User['aiSettings'] {
  return {
    aiEnabled: body.aiEnabled ?? s.aiEnabled,
    chatHistoryEnabled: body.chatHistoryEnabled ?? s.chatHistoryEnabled,
    agentAutoApply: body.agentAutoApply ?? s.agentAutoApply ?? false,
    consent: { ...s.consent, ...body.consent, acceptedNoticeAt: body.acceptNotice ? now.toISOString() : s.consent.acceptedNoticeAt },
    motivation: { ...s.motivation, ...body.motivation, notifications: { ...s.motivation.notifications, ...body.motivation?.notifications } },
  };
}

const privacyView = (s: User['aiSettings']) => ({ consent: s.consent, chatHistoryEnabled: s.chatHistoryEnabled, agentAutoApply: s.agentAutoApply ?? false, managedByGym: true });

const settingsSchema = z.object({
  aiEnabled: z.boolean().optional(),
  chatHistoryEnabled: z.boolean().optional(),
  agentAutoApply: z.boolean().optional(),
  consent: z.object({ useWorkoutData: z.boolean(), useProfile: z.boolean(), useTrainerNotes: z.boolean(), useBodyStats: z.boolean() }).partial().optional(),
  acceptNotice: z.boolean().optional(),
  motivation: motivationSchema.optional(),
});

const chatSchema = z.object({ threadId: z.string().nullable().default(null), message: z.string().trim().min(1).max(2000) });

export function registerCoachRoutes(app: FastifyInstance, ctx: AppContext): void {
  async function me(req: FastifyRequest): Promise<User> {
    const actor = await actorFrom(ctx, req);
    const user = await ctx.store.users.get(actor.id);
    if (!user) throw notFound('User');
    return user;
  }

  app.get('/api/coach/privacy-notice', async () => ok(AI_PRIVACY_NOTICE));
  app.get('/api/coach/suggestions', async () => ok(SUGGESTED_QUESTIONS));

  // Members see and change only their privacy choices (data sharing, chat history). AI on/off and
  // motivation behaviour are set by gym admins via /api/admin/members/:id/ai-settings.
  app.get('/api/me/ai-settings', async (req) => {
    const user = await me(req);
    return ok(isStaff(user) ? user.aiSettings : privacyView(user.aiSettings));
  });

  app.patch('/api/me/ai-settings', async (req) => {
    const user = await me(req);
    const body = parse(settingsSchema, req.body);
    if (!isStaff(user) && (body.aiEnabled !== undefined || body.motivation !== undefined)) {
      throw forbidden('AI coach settings are managed by your gym. You can still change your privacy choices.');
    }
    const updated = await ctx.store.users.update(user.id, { aiSettings: mergeAiSettings(user.aiSettings, body, ctx.now()) });
    if (body.chatHistoryEnabled === false) await deleteAllChats(ctx, updated);
    return ok(isStaff(user) ? updated.aiSettings : privacyView(updated.aiSettings));
  });

  app.post('/api/coach/chat', async (req) => {
    const user = await me(req);
    const body = parse(chatSchema, req.body);
    return ok(await sendMessage(ctx, user, body.threadId, body.message, invokerFor(app, req)));
  });

  app.post('/api/coach/chat/stream', async (req, reply) => {
    const user = await me(req);
    const body = parse(chatSchema, req.body);
    const stream = streamMessage(ctx, user, body.threadId, body.message, invokerFor(app, req));
    // Pull the first event before committing to SSE so validation/permission errors stay JSON.
    const first = await stream.next();
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    const send = (event: unknown) => raw.write(`data: ${JSON.stringify(event)}\n\n`);
    try {
      if (!first.done) send(first.value);
      for await (const event of stream) send(event);
    } catch (error) {
      send({ type: 'error', error: error instanceof AppError ? error.message : 'The AI coach is temporarily unavailable.' });
    }
    raw.end();
  });

  app.get('/api/coach/threads', async (req) => ok(await listThreads(ctx, await me(req))));
  app.get('/api/coach/threads/:id', async (req) => ok(await threadMessages(ctx, await me(req), (req.params as { id: string }).id)));
  app.delete('/api/coach/threads/:id', async (req) => {
    await deleteThread(ctx, await me(req), (req.params as { id: string }).id);
    return ok({ deleted: true });
  });
  app.delete('/api/coach/threads', async (req) => ok({ deleted: await deleteAllChats(ctx, await me(req)) }));

  app.post('/api/coach/motivation', async (req) => {
    const user = await me(req);
    const body = parse(z.object({
      trigger: z.enum(['morning', 'preWorkout', 'duringWorkout', 'postWorkout', 'inactivity']),
      progress: z.object({ setsDone: z.number().int().min(0), setsPlanned: z.number().int().min(0) }).optional(),
    }), req.body);
    // Push-style triggers keep quiet hours and daily caps; in-workout triggers are exempt.
    return ok(await generateMotivation(ctx, user, body));
  });

  app.get('/api/coach/motivation/latest', async (req) => {
    const user = await me(req);
    const since = ctx.now().getTime() - 18 * 3600 * 1000;
    const latest = (await ctx.store.motivation.find({ memberId: user.id }))
      .filter((m) => m.at.getTime() >= since && m.trigger !== 'duringWorkout')
      .sort((a, b) => b.at.getTime() - a.at.getTime())[0];
    return ok(latest ?? null);
  });

  app.get('/api/coach/progress', async (req) => {
    const user = await me(req);
    const q = parse(z.object({ period: z.enum(['week', 'month']).default('week'), ai: z.enum(['0', '1']).default('1') }), req.query);
    return ok(await buildProgress(ctx, user, q.period, q.ai === '1'));
  });

  app.post('/api/coach/recommendations/generate', async (req) => ok(await generateRecommendations(ctx, await me(req))));

  app.get('/api/coach/recommendations', async (req) => {
    const actor = await actorFrom(ctx, req);
    const q = parse(z.object({ memberId: z.string().optional() }), req.query);
    const memberId = q.memberId && isStaff(actor) ? (await loadAccessibleMember(ctx, actor, q.memberId)).id : actor.id;
    return ok((await ctx.store.recommendations.find({ memberId })).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()));
  });

  app.post('/api/coach/recommendations/alternative', async (req) => {
    const user = await me(req);
    const body = parse(z.object({ dayOfWeek: z.number().int().min(0).max(6), exerciseId: z.string(), reason: z.string().max(200).default('') }), req.body);
    return ok(await proposeAlternative(ctx, user, body.dayOfWeek, body.exerciseId, body.reason));
  });

  app.post('/api/coach/recommendations/:id/decision', async (req) => {
    const actor = await actorFrom(ctx, req);
    const body = parse(z.object({ approve: z.boolean() }), req.body);
    return ok(await decideRecommendation(ctx, actor, (req.params as { id: string }).id, body.approve));
  });
}
