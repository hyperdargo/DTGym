// Live verification against the real iAPI endpoint. Skipped unless IAPI_LIVE=1 and IAPI_API_KEY is set.
// Run: IAPI_LIVE=1 IAPI_API_KEY=... npx vitest run --config vitest.live.config.ts
import { describe, expect, it } from 'vitest';
import { complete, completeStream } from '../../src/ai/provider/gateway.js';
import { createOpenAiClient } from '../../src/ai/provider/openai-client.js';
import { activateModel, discoverModels, runHealthCheck } from '../../src/ai/models/model-manager.js';
import { getGlobalProvider } from '../../src/ai/provider/provider-config.js';
import { loadEnv } from '../../src/config/env.js';
import type { AppContext } from '../../src/core/context.js';
import { memoryStorage } from '../../src/lib/storage.js';
import { createMemoryStore } from '../../src/store/memory.js';

const live = process.env.IAPI_LIVE === '1' && Boolean(process.env.IAPI_API_KEY);

function liveCtx(): AppContext {
  return {
    env: loadEnv({ ...process.env, NODE_ENV: 'test', JWT_SECRET: 'live-test-secret-live-test-secret-123' }),
    store: createMemoryStore(),
    now: () => new Date(),
    createAiClient: createOpenAiClient,
    fetchImpl: fetch,
    storage: memoryStorage(),
  };
}

describe.skipIf(!live)('iAPI live', () => {
  it('discovers real models via GET /models', async () => {
    const ctx = liveCtx();
    const p = await getGlobalProvider(ctx);
    const res = await discoverModels(ctx, p.id);
    expect(res.supported).toBe(true);
    expect(res.total).toBeGreaterThan(0);
    expect((await ctx.store.aiModels.find()).some((m) => m.modelId === 'Hermes')).toBe(true);
  }, 60000);

  it('completes and streams with Hermes, recording the served model and token usage', async () => {
    const ctx = liveCtx();
    const gymId = 'live-gym';
    const res = await complete(ctx, { gymId, memberId: null, feature: 'live', maxTokens: 200, messages: [{ role: 'user', content: 'Reply with exactly: ready' }] });
    expect(res.text.length).toBeGreaterThan(0);
    const log = (await ctx.store.aiRequests.find())[0];
    expect(log).toMatchObject({ ok: true, requestedModel: 'Hermes' });
    expect(log?.totalTokens).toBeGreaterThan(0);
    const stream = completeStream(ctx, { gymId, memberId: null, feature: 'live', maxTokens: 200, messages: [{ role: 'user', content: 'Count: 1 2 3' }] });
    let step = await stream.next();
    let chunks = 0;
    while (!step.done) { chunks += 1; step = await stream.next(); }
    expect(chunks).toBeGreaterThan(0);
  }, 120000);

  it('falls back when the active model is unavailable (real 404 model_not_found)', async () => {
    const ctx = liveCtx();
    const p = await getGlobalProvider(ctx);
    await ctx.store.aiProviders.update(p.id, { activeModel: '__nonexistent_model__', fallbackModels: ['Hermes'] });
    const res = await complete(ctx, { gymId: 'live-gym', memberId: null, feature: 'live', maxTokens: 200, messages: [{ role: 'user', content: 'Say ok' }] });
    expect(res).toMatchObject({ requestedModel: 'Hermes', usedFallback: true });
    const failed = (await ctx.store.aiRequests.find({ ok: false }))[0];
    expect(failed?.status).toBe(404);
  }, 120000);

  it('refuses to activate a model that fails a real test request and keeps the working model', async () => {
    const ctx = liveCtx();
    const p = await getGlobalProvider(ctx);
    await discoverModels(ctx, p.id);
    await expect(activateModel(ctx, p.id, 'nvidia/parakeet-ctc-1.1b-asr', null)).rejects.toThrow(/test failed/i);
    expect((await ctx.store.aiProviders.get(p.id))?.activeModel).toBe('Hermes');
    expect((await runHealthCheck(ctx, p.id)).health.status).toBe('healthy');
  }, 180000);
});
