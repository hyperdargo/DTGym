import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { actorFrom } from '../auth/auth.js';
import { loadAccessibleMember, requireRole, type Actor } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { localDateIn, memberTimezone } from '../core/schedule.js';
import { addPartVideo, curatedForGym, partList, removePartVideo, videosForPart } from '../media/part-videos.js';
import { parse } from '../lib/validate.js';
import { bodySummary, logWeight } from '../wellness/body.js';
import { applyOverride, dismissOverride, upcomingOverrides } from '../wellness/day-override.js';
import { logWater, removeWater, updateWellnessPrefs, waterToday, waterWeek } from '../wellness/hydration.js';
import { checkIn, checkOut, visitSummary } from '../wellness/visits.js';

const ok = <T>(data: T) => ({ success: true, data });
const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');

const prefsSchema = z.object({
  waterGoalMl: z.number().int().min(500).max(8000),
  remindersOn: z.boolean(),
  reminderEveryMin: z.number().int().min(15).max(480),
  reminderStart: HHMM,
  reminderEnd: HHMM,
  heightCm: z.number().min(100).max(250).nullable(),
}).partial();

export function registerWellnessRoutes(app: FastifyInstance, ctx: AppContext): void {
  const member = async (req: FastifyRequest): Promise<Actor> => actorFrom(ctx, req);
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;

  // ---- Hydration
  app.get('/api/water/today', async (req) => ok(await waterToday(ctx, await member(req))));
  app.get('/api/water/week', async (req) => ok(await waterWeek(ctx, await member(req))));
  app.post('/api/water', async (req) => {
    const actor = await member(req);
    const body = parse(z.object({ ml: z.number().int().min(50).max(2000) }), req.body);
    await logWater(ctx, actor, body.ml);
    return ok(await waterToday(ctx, actor));
  });
  app.delete('/api/water/:id', async (req) => {
    const actor = await member(req);
    await removeWater(ctx, actor.id, id(req));
    return ok(await waterToday(ctx, actor));
  });
  app.patch('/api/wellness/prefs', async (req) => {
    const actor = await member(req);
    return ok(await updateWellnessPrefs(ctx, actor.id, parse(prefsSchema, req.body)));
  });

  // ---- Gym timer + streak
  app.get('/api/visits/summary', async (req) => ok(await visitSummary(ctx, await member(req))));
  app.post('/api/visits/check-in', async (req) => {
    const actor = await member(req);
    await checkIn(ctx, actor);
    return ok(await visitSummary(ctx, actor));
  });
  app.post('/api/visits/check-out', async (req) => {
    const actor = await member(req);
    await checkOut(ctx, actor.id);
    return ok(await visitSummary(ctx, actor));
  });

  // ---- Body weight
  app.get('/api/body', async (req) => ok(await bodySummary(ctx, (await member(req)).id)));
  app.post('/api/body', async (req) => {
    const actor = await member(req);
    const body = parse(z.object({ weightKg: z.number().min(25).max(350) }), req.body);
    await logWeight(ctx, actor, body.weightKg);
    return ok(await bodySummary(ctx, actor.id));
  });

  // ---- Member-confirmed day changes (trainer plan untouched)
  app.get('/api/coach/day-overrides', async (req) => {
    const actor = await member(req);
    const today = localDateIn(ctx.now(), await memberTimezone(ctx, actor.gymId));
    return ok(await upcomingOverrides(ctx, actor.id, today));
  });
  app.post('/api/coach/day-overrides/:id/apply', async (req) => ok(await applyOverride(ctx, await member(req), id(req))));
  app.post('/api/coach/day-overrides/:id/dismiss', async (req) => ok(await dismissOverride(ctx, await member(req), id(req))));
  // Trainers see what their members changed.
  app.get('/api/members/:id/day-overrides', async (req) => {
    const actor = await member(req);
    requireRole(actor, ['TRAINER', 'GYM_ADMIN', 'SUPER_ADMIN']);
    const target = await loadAccessibleMember(ctx, actor, id(req));
    const today = localDateIn(ctx.now(), await memberTimezone(ctx, target.gymId));
    return ok(await upcomingOverrides(ctx, target.id, today));
  });

  // ---- Videos per muscle part
  app.get('/api/media/parts', async () => ok(partList()));
  app.get('/api/media/parts/:id/videos', async (req) => ok(await videosForPart(ctx, (await member(req)).gymId, id(req))));
  app.get('/api/media/part-videos', async (req) => {
    const actor = await member(req);
    requireRole(actor, ['TRAINER', 'GYM_ADMIN', 'SUPER_ADMIN']);
    return ok(await curatedForGym(ctx, actor.gymId));
  });
  app.post('/api/media/parts/:id/videos', async (req) => {
    const actor = await member(req);
    requireRole(actor, ['TRAINER', 'GYM_ADMIN', 'SUPER_ADMIN']);
    const body = parse(z.object({ url: z.string().min(5).max(300) }), req.body);
    return ok(await addPartVideo(ctx, actor, id(req), body.url));
  });
  app.delete('/api/media/part-videos/:id', async (req) => {
    const actor = await member(req);
    requireRole(actor, ['TRAINER', 'GYM_ADMIN', 'SUPER_ADMIN']);
    await removePartVideo(ctx, actor, id(req));
    return ok({ removed: true });
  });
}
