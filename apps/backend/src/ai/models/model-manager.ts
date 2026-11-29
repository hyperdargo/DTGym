import type { AppContext } from '../../core/context.js';
import { newId } from '../../lib/crypto.js';
import { badRequest, notFound } from '../../lib/errors.js';
import type { AiModelRecord, AiProviderConfig } from '../../store/ai-types.js';
import { ProviderError } from '../provider/openai-client.js';
import { clientFor } from '../provider/provider-config.js';
import { recordEvent } from './events.js';

const TEST_MAX_TOKENS = 256;
const message = (error: unknown) => (error instanceof Error ? error.message : 'Unknown error').slice(0, 300);

export interface DiscoveryResult {
  readonly supported: boolean;
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly total: number;
  readonly error: string | null;
}

async function loadProvider(ctx: AppContext, providerId: string): Promise<AiProviderConfig> {
  const provider = await ctx.store.aiProviders.get(providerId);
  if (!provider) throw notFound('Provider');
  return provider;
}

/** Syncs the configurable manual list into model records (used when discovery is unsupported). */
async function syncManualModels(ctx: AppContext, provider: AiProviderConfig): Promise<void> {
  const known = await ctx.store.aiModels.find({ providerId: provider.id });
  for (const modelId of provider.manualModels) {
    if (known.some((m) => m.modelId === modelId)) continue;
    await ctx.store.aiModels.insert({ id: newId(), providerId: provider.id, modelId, source: 'manual', available: true, metadata: {}, firstSeenAt: ctx.now(), lastSeenAt: ctx.now(), lastTestOk: null, lastTestAt: null });
  }
}

/** Calls GET /models. Only provider-returned ids are stored — models are never invented. */
export async function discoverModels(ctx: AppContext, providerId: string): Promise<DiscoveryResult> {
  const provider = await loadProvider(ctx, providerId);
  const client = clientFor(ctx, provider);
  const stamp = ctx.now().toISOString();
  if (!client) {
    await ctx.store.aiProviders.update(provider.id, { discovery: { ...provider.discovery, lastRunAt: stamp, lastError: 'Provider credential not configured' } });
    return { supported: false, added: [], removed: [], total: 0, error: 'Provider credential not configured' };
  }
  try {
    const result = await client.listModels();
    if (!result.supported) {
      await ctx.store.aiProviders.update(provider.id, { discovery: { ...provider.discovery, supported: false, lastRunAt: stamp, lastError: null } });
      await syncManualModels(ctx, provider);
      await recordEvent(ctx, provider, 'discovery_unsupported', `GET /models returned ${result.status}; using the manual model list.`);
      return { supported: false, added: [], removed: [], total: provider.manualModels.length, error: null };
    }
    const known = await ctx.store.aiModels.find({ providerId: provider.id, source: 'discovered' });
    const ids = new Set(result.models.map((m) => m.id));
    const added: string[] = [];
    for (const model of result.models) {
      const existing = known.find((k) => k.modelId === model.id);
      if (existing) {
        await ctx.store.aiModels.update(existing.id, { available: true, metadata: model.metadata, lastSeenAt: ctx.now() });
      } else {
        added.push(model.id);
        await ctx.store.aiModels.insert({ id: newId(), providerId: provider.id, modelId: model.id, source: 'discovered', available: true, metadata: model.metadata, firstSeenAt: ctx.now(), lastSeenAt: ctx.now(), lastTestOk: null, lastTestAt: null });
      }
    }
    const removed = known.filter((k) => k.available && !ids.has(k.modelId)).map((k) => k.modelId);
    for (const modelId of removed) {
      const record = known.find((k) => k.modelId === modelId) as AiModelRecord;
      await ctx.store.aiModels.update(record.id, { available: false });
    }
    await ctx.store.aiProviders.update(provider.id, { discovery: { ...provider.discovery, supported: true, lastRunAt: stamp, lastError: null } });
    const firstRun = known.length === 0;
    if (added.length && !firstRun) await recordEvent(ctx, provider, 'discovered', `New models available: ${added.slice(0, 10).join(', ')}`, { notify: true });
    if (removed.length) await recordEvent(ctx, provider, 'removed', `Models no longer listed: ${removed.slice(0, 10).join(', ')}`, { notify: true });
    if (firstRun) await recordEvent(ctx, provider, 'discovered', `Initial discovery found ${result.models.length} models.`);
    return { supported: true, added, removed, total: result.models.length, error: null };
  } catch (error) {
    await ctx.store.aiProviders.update(provider.id, { discovery: { ...provider.discovery, lastRunAt: stamp, lastError: message(error) } });
    return { supported: provider.discovery.supported ?? false, added: [], removed: [], total: 0, error: message(error) };
  }
}

export interface ModelTestResult {
  readonly ok: boolean;
  readonly latencyMs: number;
  readonly servedModel: string | null;
  readonly error: string | null;
}

/** A real chat request. A model only counts as working when the provider answers with content. */
export async function testModel(ctx: AppContext, providerId: string, modelId: string): Promise<ModelTestResult> {
  const provider = await loadProvider(ctx, providerId);
  const client = clientFor(ctx, provider);
  if (!client) return { ok: false, latencyMs: 0, servedModel: null, error: 'Provider credential not configured' };
  const started = Date.now();
  let outcome: ModelTestResult;
  try {
    // Reasoning models (e.g. iAPI "Hermes", verified live) spend tokens before answering;
    // a 16-token cap returned empty content, so leave headroom.
    const res = await client.chat({ model: modelId, maxTokens: TEST_MAX_TOKENS, messages: [{ role: 'user', content: 'Reply with the single word: ok' }] });
    outcome = res.text.trim().length > 0
      ? { ok: true, latencyMs: Date.now() - started, servedModel: res.servedModel, error: null }
      : { ok: false, latencyMs: Date.now() - started, servedModel: res.servedModel, error: 'Empty response' };
  } catch (error) {
    outcome = { ok: false, latencyMs: Date.now() - started, servedModel: null, error: message(error) };
  }
  const record = await ctx.store.aiModels.findOne({ providerId, modelId });
  if (record) await ctx.store.aiModels.update(record.id, { lastTestOk: outcome.ok, lastTestAt: ctx.now() });
  await recordEvent(ctx, provider, outcome.ok ? 'test_passed' : 'test_failed', outcome.ok ? `Test request succeeded in ${outcome.latencyMs} ms (served by ${outcome.servedModel ?? 'unknown'})` : `Test failed: ${outcome.error}`, { modelId });
  return outcome;
}

/** detect → validate → compatibility → test request → activate, keeping the previous model. */
export async function activateModel(ctx: AppContext, providerId: string, modelId: string, actorId: string | null): Promise<AiProviderConfig> {
  const provider = await loadProvider(ctx, providerId);
  const record = await ctx.store.aiModels.findOne({ providerId, modelId });
  const listedManually = provider.manualModels.includes(modelId);
  if ((!record || !record.available) && !listedManually) throw badRequest(`Model "${modelId}" is not listed by the provider or the manual list.`);
  // Compatibility is proven by a real chat completion, not by metadata (e.g. ASR/embedding
  // models are listed by iAPI too and fail here).
  const test = await testModel(ctx, providerId, modelId);
  if (!test.ok) {
    await recordEvent(ctx, provider, 'activation_rejected', `Not activated: test request failed (${test.error}). ${provider.activeModel} stays active.`, { modelId, actorId, notify: true });
    throw badRequest(`Model test failed: ${test.error}`);
  }
  const updated = await ctx.store.aiProviders.update(providerId, {
    activeModel: modelId,
    previousWorkingModel: provider.activeModel === modelId ? provider.previousWorkingModel : provider.activeModel,
    health: { ...provider.health, status: 'healthy', lastSuccessAt: ctx.now().toISOString(), consecutiveFailures: 0, lastError: null },
    updatedAt: ctx.now(),
  });
  await recordEvent(ctx, provider, 'activated', `Activated ${modelId} (previous: ${provider.activeModel}) after a verified test request.`, { modelId, actorId, notify: true });
  return updated;
}

/** Health check against the active model. Rolls back to the previous working model on repeated failure. */
export async function runHealthCheck(ctx: AppContext, providerId: string): Promise<AiProviderConfig> {
  const provider = await loadProvider(ctx, providerId);
  const test = await testModel(ctx, providerId, provider.activeModel);
  const at = ctx.now().toISOString();
  const failures = test.ok ? 0 : provider.health.consecutiveFailures + 1;
  const status = test.ok ? 'healthy' : failures >= provider.policy.rollbackAfterFailures ? 'down' : 'degraded';
  let updated = await ctx.store.aiProviders.update(providerId, {
    health: { status, lastCheckAt: at, lastSuccessAt: test.ok ? at : provider.health.lastSuccessAt, lastError: test.error, consecutiveFailures: failures },
  });
  if (status !== provider.health.status) await recordEvent(ctx, provider, 'health_changed', `Health ${provider.health.status} → ${status}${test.error ? `: ${test.error}` : ''}`, { modelId: provider.activeModel, notify: status !== 'healthy' || provider.health.status !== 'unknown' });
  const canRollBack = status === 'down' && provider.previousWorkingModel && !provider.pinned;
  if (canRollBack) {
    const previous = provider.previousWorkingModel as string;
    const check = await testModel(ctx, providerId, previous);
    if (check.ok) {
      updated = await ctx.store.aiProviders.update(providerId, {
        activeModel: previous,
        previousWorkingModel: provider.activeModel,
        health: { status: 'healthy', lastCheckAt: at, lastSuccessAt: at, lastError: null, consecutiveFailures: 0 },
        updatedAt: ctx.now(),
      });
      await recordEvent(ctx, provider, 'rolled_back', `Rolled back from ${provider.activeModel} to ${previous} after ${failures} failed health checks.`, { modelId: previous, notify: true });
    }
  }
  return updated;
}

/** Auto-update: only when policy allows, only to a provider-listed preferred model that passes a test. */
export async function runAutoUpdate(ctx: AppContext, providerId: string): Promise<string | null> {
  const provider = await loadProvider(ctx, providerId);
  if (provider.pinned || provider.policy.preferredModels.length === 0) return null;
  const available = new Set((await ctx.store.aiModels.find({ providerId, available: true })).map((m) => m.modelId));
  const currentRank = provider.policy.preferredModels.indexOf(provider.activeModel);
  const candidate = provider.policy.preferredModels.find((m, rank) => available.has(m) && (currentRank === -1 || rank < currentRank));
  if (!candidate || candidate === provider.activeModel) return null;
  if (!provider.policy.autoActivate) {
    await recordEvent(ctx, provider, 'discovered', `Preferred model ${candidate} is available. Auto-activation is off — activate it manually after review.`, { modelId: candidate, notify: true });
    return null;
  }
  try {
    await activateModel(ctx, providerId, candidate, null);
    return candidate;
  } catch {
    return null; // activation_rejected already recorded; previous model kept
  }
}
