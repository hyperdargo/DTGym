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
import { applyBatch, dismissBatch } from '../wellness/schedule-change.js';
import { addFood, foodDay, MEALS, removeFood, setFoodConsent } from '../wellness/food.js';
import { logWater, removeWater, updateWellnessPrefs, waterToday, waterWeek } from '../wellness/hydration.js';
import { checkIn, checkOut, visitSummary } from '../wellness/visits.js';
import { bodyFacts, CARE_NOTE, checkInStatus, deleteBodyData, profileView, proposeBodyAdjustment, requireBodyConsent, setBodyConsent, snoozeCheckIn } from '../wellness/body-stats.js';

const ok = <T>(data: T) => ({ success: true, data });
const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');

const prefsSchema = z.object({
  waterGoalMl: z.number().int().min(500).max(8000),
  remindersOn: z.boolean(),
  reminderEveryMin: z.number().int().min(15).max(480),
  reminderStart: HHMM,
  reminderEnd: HHMM,
}).partial();

const bodyProfileSchema = z.object({
  heightCm: z.number().min(100).max(250).nullable(),
  birthYear: z.number().int().min(1920).max(2015).nullable(),
  sex: z.enum(['female', 'male', 'other']).nullable(),
  goal: z.enum(['strength', 'muscle', 'fat_loss', 'fitness', 'endurance']).nullable(),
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
  // Opt-in: nothing is stored or shown until the member turns body tracking on, and turning it off
  // deletes every weight entry and profile field.
  const bodyView = async (actor: Actor) => {
    const f = await bodyFacts(ctx, actor);
    const summary = f.prefs.bodyConsent ? await bodySummary(ctx, actor.id) : { logs: [], latest: null, changeKg: null, heightCm: null, bmi: null, note: '' };
    return { ...summary, profile: profileView(f.prefs, ctx.now()), trendKgPerWeek: f.prefs.bodyConsent ? f.trendKgPerWeek : null, careNote: CARE_NOTE, checkIn: await checkInStatus(ctx, actor) };
  };
  app.get('/api/body', async (req) => ok(await bodyView(await member(req))));
  app.post('/api/body', async (req) => {
    const actor = await member(req);
    await requireBodyConsent(ctx, actor.id);
    const body = parse(z.object({ weightKg: z.number().min(25).max(350), tune: z.boolean().optional() }), req.body);
    await logWeight(ctx, actor, body.weightKg);
    await updateWellnessPrefs(ctx, actor.id, { checkInSnoozedUntil: null });
    const adjustment = body.tune === false ? null : await proposeBodyAdjustment(ctx, actor);
    return ok({ ...(await bodyView(actor)), adjustment });
  });
  app.put('/api/body/consent', async (req) => {
    const actor = await member(req);
    const body = parse(z.object({ on: z.boolean() }), req.body);
    await setBodyConsent(ctx, actor.id, body.on);
    return ok(await bodyView(actor));
  });
  app.patch('/api/body/profile', async (req) => {
    const actor = await member(req);
    await requireBodyConsent(ctx, actor.id);
    const { goal, ...rest } = parse(bodyProfileSchema, req.body);
    await updateWellnessPrefs(ctx, actor.id, { ...rest, ...(goal !== undefined ? { bodyGoal: goal } : {}) });
    return ok(await bodyView(actor));
  });
  app.delete('/api/body', async (req) => {
    const actor = await member(req);
    await deleteBodyData(ctx, actor.id);
    return ok(await bodyView(actor));
  });
  app.get('/api/body/check-in', async (req) => ok(await checkInStatus(ctx, await member(req))));
  app.post('/api/body/check-in/snooze', async (req) => ok(await snoozeCheckIn(ctx, await member(req))));
  app.post('/api/body/adjust', async (req) => ok(await proposeBodyAdjustment(ctx, await member(req))));

  // ---- Food log (opt-in; turning it off deletes every entry)
  const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
  const foodSchema = z.object({
    name: z.string().trim().min(1).max(80),
    kcal: z.number().int().min(0).max(5000),
    meal: z.enum(MEALS),
    date: DAY.optional(),
  });
  app.get('/api/food', async (req) => {
    const q = parse(z.object({ date: DAY.optional() }), req.query);
    return ok(await foodDay(ctx, await member(req), q.date));
  });
  app.post('/api/food', async (req) => {
    const actor = await member(req);
    const body = parse(foodSchema, req.body);
    const log = await addFood(ctx, actor, body);
    return ok(await foodDay(ctx, actor, log.date));
  });
  app.delete('/api/food/:id', async (req) => {
    const actor = await member(req);
    const log = await removeFood(ctx, actor.id, id(req));
    return ok(await foodDay(ctx, actor, log.date).catch(() => foodDay(ctx, actor)));
  });
  app.put('/api/food/consent', async (req) => {
    const actor = await member(req);
    const body = parse(z.object({ on: z.boolean() }), req.body);
    await setFoodConsent(ctx, actor.id, body.on);
    return ok(await foodDay(ctx, actor));
  });

  // ---- Member-confirmed day changes (trainer plan untouched)
  app.get('/api/coach/day-overrides', async (req) => {
    const actor = await member(req);
    const today = localDateIn(ctx.now(), await memberTimezone(ctx, actor.gymId));
    return ok(await upcomingOverrides(ctx, actor.id, today));
  });
  app.post('/api/coach/day-overrides/:id/apply', async (req) => ok(await applyOverride(ctx, await member(req), id(req))));
  app.post('/api/coach/day-overrides/:id/dismiss', async (req) => ok(await dismissOverride(ctx, await member(req), id(req))));
  // A multi-day schedule change (rest + shift, move, swap) is applied or undone as one.
  app.post('/api/coach/day-overrides/batch', async (req) => {
    const actor = await member(req);
    const body = parse(z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(14), op: z.enum(['apply', 'dismiss']) }), req.body);
    return ok(body.op === 'apply' ? await applyBatch(ctx, actor, body.ids) : await dismissBatch(ctx, actor, body.ids));
  });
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
