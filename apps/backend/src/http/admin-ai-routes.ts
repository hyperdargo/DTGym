import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { actorFrom } from '../auth/auth.js';
import { requireRole, type Actor } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { activateModel, discoverModels, runHealthCheck, testModel } from '../ai/models/model-manager.js';
import { recordEvent } from '../ai/models/events.js';
import { defaultIapiConfig, getProviderForGym, publicProviderView, setProviderCredential } from '../ai/provider/provider-config.js';
import { summarizeUsage } from '../ai/provider/usage.js';
import { forbidden, notFound } from '../lib/errors.js';
import { adminAiSettingsSchema, mergeAiSettings } from './coach-routes.js';
import { parse } from '../lib/validate.js';
import type { AiProviderConfig } from '../store/ai-types.js';

const ok = <T>(data: T) => ({ success: true, data });

const providerPatch = z.object({
  baseUrl: z.string().url().refine((u) => u.startsWith('https://'), 'Provider endpoint must use HTTPS'),
  enabled: z.boolean(),
  fallbackModels: z.array(z.string().min(1)).max(5),
  pinned: z.boolean(),
  manualModels: z.array(z.string().min(1)).max(50),
  timeoutMs: z.number().int().min(2000).max(120000),
  maxRetries: z.number().int().min(0).max(3),
  discovery: z.object({ enabled: z.boolean() }),
  policy: z.object({ autoActivate: z.boolean(), preferredModels: z.array(z.string()).max(10), rollbackAfterFailures: z.number().int().min(1).max(10) }).partial(),
  limits: z.object({ dailyRequests: z.number().int().min(0), perMemberDailyRequests: z.number().int().min(0), maxTokensPerRequest: z.number().int().min(64).max(8000) }).partial(),
}).partial();

export function registerAdminAiRoutes(app: FastifyInstance, ctx: AppContext): void {
  async function admin(req: FastifyRequest): Promise<Actor> {
    const actor = await actorFrom(ctx, req);
    requireRole(actor, ['GYM_ADMIN', 'SUPER_ADMIN']);
    return actor;
  }

  /** Gym admins manage their gym's override; only super admins touch the platform default. */
  // Read-only checks (test, health, discover) on the platform provider are open to gym admins too:
  // they never reveal or change the key. Changing it (activate, edit) stays super-admin only.
  async function provider(actor: Actor, id: string, opts: { readOnlyCheck?: boolean } = {}): Promise<AiProviderConfig> {
    const config = await ctx.store.aiProviders.get(id);
    if (!config) throw notFound('Provider');
    if (actor.role === 'SUPER_ADMIN') return config;
    if (config.gymId === null ? !opts.readOnlyCheck : config.gymId !== actor.gymId) throw forbidden();
    return config;
  }

  app.get('/api/admin/ai/dashboard', async (req) => {
    const actor = await admin(req);
    const config = await getProviderForGym(ctx, actor.gymId);
    const models = (await ctx.store.aiModels.find({ providerId: config.id })).sort((a, b) => a.modelId.localeCompare(b.modelId));
    const logs = (await ctx.store.aiRequests.find({ providerId: config.id })).filter((l) => config.gymId !== null || actor.role === 'SUPER_ADMIN' || l.gymId === actor.gymId);
    const events = (await ctx.store.aiEvents.find({ providerId: config.id })).sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 100);
    const notifications = (await ctx.store.notifications.find()).filter((n) => n.gymId === config.gymId || n.gymId === actor.gymId).sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 50);
    const gym = await ctx.store.gyms.get(actor.gymId);
    return ok({
      provider: publicProviderView(ctx, config),
      scope: config.gymId === null ? 'platform' : 'gym',
      gymAiEnabled: gym?.aiEnabled ?? true,
      models,
      usage: summarizeUsage(logs),
      recentErrors: logs.filter((l) => !l.ok).sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 50),
      events,
      notifications,
    });
  });

  /** Creates a per-gym provider override (multi-tenant). Starts as a copy of iAPI defaults. */
  app.post('/api/admin/ai/providers', async (req) => {
    const actor = await admin(req);
    const body = parse(z.object({ name: z.string().min(1).max(60), baseUrl: z.string().url().refine((u) => u.startsWith('https://')), activeModel: z.string().min(1) }), req.body);
    const existing = await ctx.store.aiProviders.findOne({ gymId: actor.gymId });
    if (existing) await ctx.store.aiProviders.remove(existing.id);
    const isIapi = body.baseUrl.replace(/\/$/, '') === ctx.env.IAPI_BASE_URL.replace(/\/$/, '');
    const created = await ctx.store.aiProviders.insert({
      ...defaultIapiConfig(ctx, actor.gymId),
      name: body.name,
      baseUrl: body.baseUrl,
      activeModel: body.activeModel,
      manualModels: [body.activeModel],
      credentialSource: isIapi ? 'server-env' : 'encrypted',
    });
    await recordEvent(ctx, created, 'config_changed', `Provider "${body.name}" configured for this gym.`, { actorId: actor.id, notify: true });
    return ok(publicProviderView(ctx, created));
  });

  app.patch('/api/admin/ai/providers/:id', async (req) => {
    const actor = await admin(req);
    const config = await provider(actor, (req.params as { id: string }).id);
    const body = parse(providerPatch, req.body);
    const updated = await ctx.store.aiProviders.update(config.id, {
      ...body,
      discovery: body.discovery ? { ...config.discovery, ...body.discovery } : config.discovery,
      policy: { ...config.policy, ...body.policy },
      limits: { ...config.limits, ...body.limits },
      updatedAt: ctx.now(),
    });
    await recordEvent(ctx, config, 'config_changed', `Settings changed: ${Object.keys(body).join(', ') || 'none'}`, { actorId: actor.id });
    return ok(publicProviderView(ctx, updated));
  });

  // Write-only: the key is accepted, encrypted and never returned or logged.
  app.put('/api/admin/ai/providers/:id/credential', async (req) => {
    const actor = await admin(req);
    const config = await provider(actor, (req.params as { id: string }).id);
    const body = parse(z.object({ apiKey: z.string().min(8).max(500) }), req.body);
    const updated = await setProviderCredential(ctx, config.id, body.apiKey);
    await recordEvent(ctx, config, 'config_changed', 'Credential updated (value not stored in logs).', { actorId: actor.id, notify: true });
    return ok(publicProviderView(ctx, updated));
  });

  app.post('/api/admin/ai/providers/:id/discover', async (req) => {
    const config = await provider(await admin(req), (req.params as { id: string }).id, { readOnlyCheck: true });
    return ok(await discoverModels(ctx, config.id));
  });

  app.post('/api/admin/ai/providers/:id/test', async (req) => {
    const config = await provider(await admin(req), (req.params as { id: string }).id, { readOnlyCheck: true });
    const body = parse(z.object({ model: z.string().min(1).optional() }), req.body ?? {});
    return ok(await testModel(ctx, config.id, body.model ?? config.activeModel));
  });

  app.post('/api/admin/ai/providers/:id/activate', async (req) => {
    const actor = await admin(req);
    const config = await provider(actor, (req.params as { id: string }).id);
    const body = parse(z.object({ model: z.string().min(1) }), req.body);
    return ok(publicProviderView(ctx, await activateModel(ctx, config.id, body.model, actor.id)));
  });

  app.post('/api/admin/ai/providers/:id/health', async (req) => {
    const config = await provider(await admin(req), (req.params as { id: string }).id, { readOnlyCheck: true });
    return ok(publicProviderView(ctx, await runHealthCheck(ctx, config.id)));
  });

  app.patch('/api/admin/gyms/:id/ai', async (req) => {
    const actor = await admin(req);
    const gymId = (req.params as { id: string }).id;
    if (actor.role !== 'SUPER_ADMIN' && gymId !== actor.gymId) throw forbidden();
    const body = parse(z.object({ aiEnabled: z.boolean() }), req.body);
    return ok(await ctx.store.gyms.update(gymId, body));
  });

  app.patch('/api/admin/members/:id/ai', async (req) => {
    const actor = await admin(req);
    const member = await ctx.store.users.get((req.params as { id: string }).id);
    if (!member || (actor.role !== 'SUPER_ADMIN' && member.gymId !== actor.gymId)) throw notFound('Member');
    const body = parse(z.object({ aiBlocked: z.boolean() }), req.body);
    const updated = await ctx.store.users.update(member.id, body);
    return ok({ id: updated.id, aiBlocked: updated.aiBlocked });
  });

  // Per-member AI coach settings (members can't change these themselves).
  const memberFor = async (req: FastifyRequest) => {
    const actor = await admin(req);
    const member = await ctx.store.users.get((req.params as { id: string }).id);
    if (!member || member.role !== 'MEMBER' || (actor.role !== 'SUPER_ADMIN' && member.gymId !== actor.gymId)) throw notFound('Member');
    return member;
  };
  app.get('/api/admin/members/:id/ai-settings', async (req) => {
    const member = await memberFor(req);
    return ok({ ...member.aiSettings, aiBlocked: member.aiBlocked });
  });
  app.patch('/api/admin/members/:id/ai-settings', async (req) => {
    const member = await memberFor(req);
    const body = parse(adminAiSettingsSchema, req.body);
    const updated = await ctx.store.users.update(member.id, { aiSettings: mergeAiSettings(member.aiSettings, body, ctx.now()) });
    return ok({ ...updated.aiSettings, aiBlocked: updated.aiBlocked });
  });

  app.post('/api/admin/notifications/:id/read', async (req) => {
    await admin(req);
    return ok(await ctx.store.notifications.update((req.params as { id: string }).id, { read: true }));
  });
}
