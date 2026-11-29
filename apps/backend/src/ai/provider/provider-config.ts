import type { AppContext } from '../../core/context.js';
import { decryptSecret, encryptSecret, newId } from '../../lib/crypto.js';
import { badRequest, notFound } from '../../lib/errors.js';
import type { AiProviderConfig } from '../../store/ai-types.js';
import type { AiClient } from './openai-client.js';

export const DEFAULT_LIMITS = { dailyRequests: 5000, perMemberDailyRequests: 60, maxTokensPerRequest: 1200 } as const;

export function defaultIapiConfig(ctx: AppContext, gymId: string | null = null): AiProviderConfig {
  return {
    id: newId(),
    gymId,
    name: 'API',
    kind: 'openai-compatible',
    baseUrl: ctx.env.IAPI_BASE_URL,
    credentialSource: 'server-env',
    encryptedKey: null,
    enabled: true,
    activeModel: ctx.env.IAPI_DEFAULT_MODEL,
    previousWorkingModel: null,
    fallbackModels: [],
    pinned: false,
    manualModels: [ctx.env.IAPI_DEFAULT_MODEL],
    timeoutMs: 45000,
    maxRetries: 1,
    discovery: { enabled: true, supported: null, lastRunAt: null, lastError: null },
    policy: { autoActivate: false, preferredModels: [], rollbackAfterFailures: 3 },
    health: { status: 'unknown', lastCheckAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0 },
    limits: DEFAULT_LIMITS,
    updatedAt: ctx.now(),
  };
}

/** Platform default provider, created on first use. */
export async function getGlobalProvider(ctx: AppContext): Promise<AiProviderConfig> {
  const existing = (await ctx.store.aiProviders.find()).find((p) => p.gymId === null);
  if (existing) return existing;
  return ctx.store.aiProviders.insert(defaultIapiConfig(ctx));
}

/** Gym override if one exists, otherwise the platform provider (multi-tenant config). */
export async function getProviderForGym(ctx: AppContext, gymId: string): Promise<AiProviderConfig> {
  const gymConfig = await ctx.store.aiProviders.findOne({ gymId });
  return gymConfig ?? getGlobalProvider(ctx);
}

export function resolveApiKey(ctx: AppContext, config: AiProviderConfig): string | null {
  if (config.credentialSource === 'server-env') return ctx.env.IAPI_API_KEY || null;
  if (!config.encryptedKey || !ctx.env.SECRETS_ENCRYPTION_KEY) return null;
  return decryptSecret(config.encryptedKey, ctx.env.SECRETS_ENCRYPTION_KEY);
}

export function clientFor(ctx: AppContext, config: AiProviderConfig): AiClient | null {
  const apiKey = resolveApiKey(ctx, config);
  if (!apiKey) return null;
  return ctx.createAiClient({ baseUrl: config.baseUrl, apiKey, timeoutMs: config.timeoutMs, fetchImpl: ctx.fetchImpl });
}

/** Write-only credential update. The platform API provider's key is env-managed and cannot be set here. */
export async function setProviderCredential(ctx: AppContext, providerId: string, apiKey: string): Promise<AiProviderConfig> {
  const config = await ctx.store.aiProviders.get(providerId);
  if (!config) throw notFound('Provider');
  if (config.credentialSource === 'server-env') {
    throw badRequest('The iAPI key is managed by the server environment (IAPI_API_KEY) and cannot be set from the dashboard.');
  }
  if (!ctx.env.SECRETS_ENCRYPTION_KEY) throw badRequest('SECRETS_ENCRYPTION_KEY is not configured on the server.');
  return ctx.store.aiProviders.update(providerId, {
    credentialSource: 'encrypted',
    encryptedKey: encryptSecret(apiKey, ctx.env.SECRETS_ENCRYPTION_KEY),
    updatedAt: ctx.now(),
  });
}

/** Shape returned to the admin UI. Never includes key material. */
export function publicProviderView(ctx: AppContext, config: AiProviderConfig) {
  const { encryptedKey: _omit, ...rest } = config;
  return {
    ...rest,
    credential: {
      source: config.credentialSource,
      configured: resolveApiKey(ctx, config) !== null,
      editable: config.credentialSource !== 'server-env',
    },
  };
}
