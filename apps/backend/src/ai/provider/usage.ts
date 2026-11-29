import type { AppContext } from '../../core/context.js';
import type { AiProviderConfig, AiRequestLog } from '../../store/ai-types.js';

const startOfUtcDay = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

export interface LimitCheck {
  readonly allowed: boolean;
  readonly reason: string | null;
}

/** Global, per-gym and per-member daily request caps. Cached responses do not count. */
export async function checkLimits(
  ctx: AppContext,
  config: AiProviderConfig,
  gymId: string,
  memberId: string | null,
): Promise<LimitCheck> {
  const since = startOfUtcDay(ctx.now()).getTime();
  const today = (await ctx.store.aiRequests.find({ providerId: config.id }))
    .filter((r) => !r.cached && r.at.getTime() >= since);
  const scope = config.gymId === null ? today : today.filter((r) => r.gymId === gymId);
  if (scope.length >= config.limits.dailyRequests) {
    return { allowed: false, reason: 'Daily AI request limit reached for this gym. It resets at midnight UTC.' };
  }
  if (memberId) {
    const mine = today.filter((r) => r.memberId === memberId).length;
    if (mine >= config.limits.perMemberDailyRequests) {
      return { allowed: false, reason: "You've reached today's AI coach limit. It resets at midnight UTC." };
    }
  }
  return { allowed: true, reason: null };
}

export interface UsageStats {
  readonly requests: number;
  readonly failures: number;
  readonly cachedHits: number;
  readonly fallbackUses: number;
  readonly averageLatencyMs: number | null;
  readonly tokens: { readonly prompt: number; readonly completion: number; readonly total: number; readonly reported: number };
  readonly lastSuccessAt: Date | null;
  readonly byFeature: Readonly<Record<string, number>>;
  readonly servedModels: Readonly<Record<string, number>>;
}

export function summarizeUsage(logs: readonly AiRequestLog[]): UsageStats {
  const live = logs.filter((l) => !l.cached);
  const ok = live.filter((l) => l.ok);
  const withTokens = ok.filter((l) => l.totalTokens !== null);
  const sum = (pick: (l: AiRequestLog) => number | null) => withTokens.reduce((acc, l) => acc + (pick(l) ?? 0), 0);
  const count = (key: (l: AiRequestLog) => string) =>
    logs.reduce<Record<string, number>>((acc, l) => ({ ...acc, [key(l)]: (acc[key(l)] ?? 0) + 1 }), {});
  const lastSuccess = ok.reduce<Date | null>((latest, l) => (!latest || l.at > latest ? l.at : latest), null);
  return {
    requests: live.length,
    failures: live.length - ok.length,
    cachedHits: logs.length - live.length,
    fallbackUses: live.filter((l) => l.usedFallback).length,
    averageLatencyMs: ok.length ? Math.round(ok.reduce((acc, l) => acc + l.latencyMs, 0) / ok.length) : null,
    tokens: { prompt: sum((l) => l.promptTokens), completion: sum((l) => l.completionTokens), total: sum((l) => l.totalTokens), reported: withTokens.length },
    lastSuccessAt: lastSuccess,
    byFeature: count((l) => l.feature),
    servedModels: count((l) => l.servedModel ?? 'unknown'),
  };
}
