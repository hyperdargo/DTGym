import { describe, expect, it } from 'vitest';
import { activateModel, discoverModels, runAutoUpdate, runHealthCheck, testModel } from '../src/ai/models/model-manager.js';
import { getGlobalProvider } from '../src/ai/provider/provider-config.js';
import { runMaintenance } from '../src/jobs/scheduler.js';
import { makeCtx } from './helpers.js';

async function setup(overrides: Record<string, string> = {}) {
  const t = makeCtx(overrides);
  const provider = await getGlobalProvider(t.ctx);
  return { ...t, provider };
}

describe('model discovery', () => {
  it('records discovered models, then notifies the admin about additions and removals', async () => {
    const { ctx, fake, provider } = await setup();
    expect((await discoverModels(ctx, provider.id)).added).toEqual(['Hermes', 'backup-model']);
    expect(await ctx.store.notifications.find()).toHaveLength(0); // first run is not a "change"
    fake.models = { supported: true, models: [{ id: 'Hermes', metadata: {} }, { id: 'new-model', metadata: {} }] };
    const second = await discoverModels(ctx, provider.id);
    expect(second).toMatchObject({ added: ['new-model'], removed: ['backup-model'] });
    expect((await ctx.store.aiModels.findOne({ modelId: 'backup-model' }))?.available).toBe(false);
    const kinds = (await ctx.store.notifications.find()).map((n) => n.kind).sort();
    expect(kinds).toEqual(['ai.discovered', 'ai.removed']);
  });

  it('falls back to the configurable manual list when /models is unsupported', async () => {
    const { ctx, fake, provider } = await setup();
    fake.models = { supported: false, status: 404 };
    const res = await discoverModels(ctx, provider.id);
    expect(res).toMatchObject({ supported: false, error: null });
    expect((await ctx.store.aiModels.find()).map((m) => [m.modelId, m.source])).toEqual([['Hermes', 'manual']]);
    expect((await ctx.store.aiProviders.get(provider.id))?.discovery.supported).toBe(false);
  });

  it('reports missing credentials without calling the provider', async () => {
    const { ctx, provider, fake } = await setup({ IAPI_API_KEY: '' });
    expect((await discoverModels(ctx, provider.id)).error).toBe('Provider credential not configured');
    expect(fake.lastOptions).toBeNull();
    expect((await testModel(ctx, provider.id, 'Hermes')).ok).toBe(false);
  });
});

describe('activation', () => {
  it('activates only after a verified test request and keeps the previous model', async () => {
    const { ctx, provider } = await setup();
    await discoverModels(ctx, provider.id);
    const updated = await activateModel(ctx, provider.id, 'backup-model', 'admin-1');
    expect(updated).toMatchObject({ activeModel: 'backup-model', previousWorkingModel: 'Hermes' });
    const types = (await ctx.store.aiEvents.find()).map((e) => e.type);
    expect(types).toContain('test_passed');
    expect(types).toContain('activated');
  });

  it('rejects unlisted models and models whose test fails, leaving the active model unchanged', async () => {
    const { ctx, fake, provider } = await setup();
    await discoverModels(ctx, provider.id);
    await expect(activateModel(ctx, provider.id, 'invented-model', null)).rejects.toThrow(/not listed/);
    fake.behaviour['backup-model'] = 'down';
    await expect(activateModel(ctx, provider.id, 'backup-model', null)).rejects.toThrow(/test failed/);
    expect((await ctx.store.aiProviders.get(provider.id))?.activeModel).toBe('Hermes');
    expect((await ctx.store.notifications.find()).some((n) => n.kind === 'ai.activation_rejected')).toBe(true);
  });
});

describe('health checks and rollback', () => {
  it('degrades, then rolls back to the previous working model after repeated failures', async () => {
    const { ctx, fake, provider } = await setup();
    await discoverModels(ctx, provider.id);
    await activateModel(ctx, provider.id, 'backup-model', null);
    fake.behaviour['backup-model'] = 'timeout';
    expect((await runHealthCheck(ctx, provider.id)).health.status).toBe('degraded');
    expect((await runHealthCheck(ctx, provider.id)).health.status).toBe('degraded');
    const third = await runHealthCheck(ctx, provider.id);
    expect(third).toMatchObject({ activeModel: 'Hermes', previousWorkingModel: 'backup-model', health: { status: 'healthy' } });
    expect((await ctx.store.aiEvents.find()).some((e) => e.type === 'rolled_back')).toBe(true);
  });

  it('does not roll back a pinned model', async () => {
    const { ctx, fake, provider } = await setup();
    await discoverModels(ctx, provider.id);
    await activateModel(ctx, provider.id, 'backup-model', null);
    await ctx.store.aiProviders.update(provider.id, { pinned: true, policy: { ...provider.policy, rollbackAfterFailures: 1 } });
    fake.behaviour['backup-model'] = 'down';
    const res = await runHealthCheck(ctx, provider.id);
    expect(res).toMatchObject({ activeModel: 'backup-model', health: { status: 'down' } });
  });
});

describe('auto-update policy', () => {
  it('only notifies when auto-activation is off, and activates when allowed', async () => {
    const { ctx, provider } = await setup();
    await discoverModels(ctx, provider.id);
    await ctx.store.aiProviders.update(provider.id, { policy: { autoActivate: false, preferredModels: ['backup-model', 'Hermes'], rollbackAfterFailures: 3 } });
    expect(await runAutoUpdate(ctx, provider.id)).toBeNull();
    expect((await ctx.store.notifications.find()).some((n) => n.message.includes('Auto-activation is off'))).toBe(true);
    await ctx.store.aiProviders.update(provider.id, { policy: { autoActivate: true, preferredModels: ['backup-model', 'Hermes'], rollbackAfterFailures: 3 } });
    expect(await runAutoUpdate(ctx, provider.id)).toBe('backup-model');
    expect(await runAutoUpdate(ctx, provider.id)).toBeNull(); // already on the top preference
  });

  it('keeps the current model when the candidate fails its test', async () => {
    const { ctx, fake, provider } = await setup();
    await discoverModels(ctx, provider.id);
    await ctx.store.aiProviders.update(provider.id, { policy: { autoActivate: true, preferredModels: ['backup-model'], rollbackAfterFailures: 3 } });
    fake.behaviour['backup-model'] = 'down';
    expect(await runAutoUpdate(ctx, provider.id)).toBeNull();
    expect((await ctx.store.aiProviders.get(provider.id))?.activeModel).toBe('Hermes');
  });
});

describe('maintenance pass', () => {
  it('runs discovery, auto-update, health and media jobs independently', async () => {
    const { ctx } = await setup();
    const reports = await runMaintenance(ctx);
    expect(reports.map((r) => r.job)).toEqual(['discover:iAPI', 'auto-update:iAPI', 'health:iAPI', 'media-refresh', 'close-stale-visits', 'inactivity-motivation']);
    expect(reports.every((r) => r.ok)).toBe(true);
  });
});
