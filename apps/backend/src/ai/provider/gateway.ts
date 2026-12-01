import { createHash } from 'node:crypto';
import type { AppContext } from '../../core/context.js';
import { newId } from '../../lib/crypto.js';
import { AiUnavailableError, forbidden, tooMany } from '../../lib/errors.js';
import type { AiProviderConfig, AiRequestLog } from '../../store/ai-types.js';
import { ProviderError, type ChatMessageIn, type ChatResult, type ToolCall, type ToolSpec } from './openai-client.js';
import { clientFor, getProviderForGym } from './provider-config.js';
import { checkLimits } from './usage.js';

export interface CompletionRequest {
  readonly gymId: string;
  readonly memberId: string | null;
  readonly feature: string;
  readonly messages: readonly ChatMessageIn[];
  readonly maxTokens?: number;
  readonly cacheTtlSec?: number; // only for non-personal prompts
  /** Coach agent tools. Requests with tools are never cached. */
  readonly tools?: readonly ToolSpec[];
}

export interface CompletionResult {
  readonly text: string;
  readonly requestedModel: string;
  readonly servedModel: string | null;
  readonly usedFallback: boolean;
  readonly cached: boolean;
  readonly toolCalls?: readonly ToolCall[];
}

/** Whether AI may be used for this gym/member at all (admin toggles + member opt-out). */
export async function assertAiAllowed(ctx: AppContext, gymId: string, memberId: string | null): Promise<AiProviderConfig> {
  const gym = await ctx.store.gyms.get(gymId);
  if (gym && !gym.aiEnabled) throw forbidden('AI features are turned off for this gym.');
  if (memberId) {
    const member = await ctx.store.users.get(memberId);
    if (member?.aiBlocked) throw forbidden('AI features have been disabled for your account by the gym.');
    if (member && !member.aiSettings.aiEnabled) throw forbidden('AI coach is turned off in your settings.');
  }
  const config = await getProviderForGym(ctx, gymId);
  if (!config.enabled) throw new AiUnavailableError('AI is currently disabled by the administrator.');
  return config;
}

export const modelChain = (config: AiProviderConfig): string[] =>
  [config.activeModel, ...config.fallbackModels].filter((m, i, all) => m && all.indexOf(m) === i);

const cacheKey = (model: string, messages: readonly ChatMessageIn[]) =>
  createHash('sha256').update(JSON.stringify([model, messages])).digest('hex');

async function log(ctx: AppContext, entry: Omit<AiRequestLog, 'id' | 'at'>): Promise<void> {
  await ctx.store.aiRequests.insert({ ...entry, id: newId(), at: ctx.now() });
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Unknown error').slice(0, 300);

/** Tries the active model, retries transient errors, then walks the fallback chain. */
export async function complete(ctx: AppContext, request: CompletionRequest): Promise<CompletionResult> {
  const config = await assertAiAllowed(ctx, request.gymId, request.memberId);
  const client = clientFor(ctx, config);
  if (!client) throw new AiUnavailableError('The AI provider is not configured on the server.');

  const chain = modelChain(config);
  const base = { providerId: config.id, gymId: request.gymId, memberId: request.memberId, feature: request.feature };

  const cacheable = Boolean(request.cacheTtlSec) && !request.tools?.length;
  if (cacheable) {
    const hit = await ctx.store.aiCache.get(cacheKey(config.activeModel, request.messages));
    if (hit && hit.expiresAt > ctx.now()) {
      await log(ctx, { ...base, requestedModel: config.activeModel, servedModel: hit.servedModel, ok: true, status: 200, latencyMs: 0, promptTokens: null, completionTokens: null, totalTokens: null, usedFallback: false, cached: true, error: null });
      return { text: hit.text, requestedModel: config.activeModel, servedModel: hit.servedModel, usedFallback: false, cached: true };
    }
  }

  const limit = await checkLimits(ctx, config, request.gymId, request.memberId);
  if (!limit.allowed) throw tooMany(limit.reason ?? 'AI limit reached');

  const maxTokens = Math.min(request.maxTokens ?? config.limits.maxTokensPerRequest, config.limits.maxTokensPerRequest);
  for (const [index, model] of chain.entries()) {
    for (let attempt = 0; attempt <= config.maxRetries; attempt += 1) {
      const started = Date.now();
      try {
        const result: ChatResult = await client.chat({ model, messages: request.messages, maxTokens, ...(request.tools?.length ? { tools: request.tools } : {}) });
        await log(ctx, { ...base, requestedModel: model, servedModel: result.servedModel, ok: true, status: result.status, latencyMs: Date.now() - started, ...result.usage, usedFallback: index > 0, cached: false, error: null });
        if (cacheable && request.cacheTtlSec) {
          await ctx.store.aiCache.upsert({ id: cacheKey(config.activeModel, request.messages), text: result.text, servedModel: result.servedModel, expiresAt: new Date(ctx.now().getTime() + request.cacheTtlSec * 1000) });
        }
        return { text: result.text, requestedModel: model, servedModel: result.servedModel, usedFallback: index > 0, cached: false, ...(result.toolCalls ? { toolCalls: result.toolCalls } : {}) };
      } catch (error) {
        const status = error instanceof ProviderError ? error.status : null;
        await log(ctx, { ...base, requestedModel: model, servedModel: null, ok: false, status, latencyMs: Date.now() - started, promptTokens: null, completionTokens: null, totalTokens: null, usedFallback: index > 0, cached: false, error: errorText(error) });
        const retry = error instanceof ProviderError && error.retryable && !error.modelUnavailable;
        if (!retry) break; // move on to the next model in the chain
      }
    }
  }
  throw new AiUnavailableError();
}

/** Streaming variant. Falls back only before the first token; mid-stream errors end the stream. */
export async function* completeStream(ctx: AppContext, request: CompletionRequest): AsyncGenerator<string, CompletionResult> {
  const config = await assertAiAllowed(ctx, request.gymId, request.memberId);
  const client = clientFor(ctx, config);
  if (!client) throw new AiUnavailableError('The AI provider is not configured on the server.');
  const limit = await checkLimits(ctx, config, request.gymId, request.memberId);
  if (!limit.allowed) throw tooMany(limit.reason ?? 'AI limit reached');

  const base = { providerId: config.id, gymId: request.gymId, memberId: request.memberId, feature: request.feature };
  const maxTokens = Math.min(request.maxTokens ?? config.limits.maxTokensPerRequest, config.limits.maxTokensPerRequest);
  for (const [index, model] of modelChain(config).entries()) {
    const started = Date.now();
    let emitted = false;
    try {
      const stream = client.chatStream({ model, messages: request.messages, maxTokens });
      let step = await stream.next();
      while (!step.done) {
        emitted = true;
        yield step.value;
        step = await stream.next();
      }
      const result = step.value;
      await log(ctx, { ...base, requestedModel: model, servedModel: result.servedModel, ok: true, status: result.status, latencyMs: Date.now() - started, ...result.usage, usedFallback: index > 0, cached: false, error: null });
      return { text: result.text, requestedModel: model, servedModel: result.servedModel, usedFallback: index > 0, cached: false };
    } catch (error) {
      await log(ctx, { ...base, requestedModel: model, servedModel: null, ok: false, status: error instanceof ProviderError ? error.status : null, latencyMs: Date.now() - started, promptTokens: null, completionTokens: null, totalTokens: null, usedFallback: index > 0, cached: false, error: errorText(error) });
      if (emitted) throw new AiUnavailableError('The response was interrupted. Please try again.');
    }
  }
  throw new AiUnavailableError();
}
