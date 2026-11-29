import type { AppContext } from '../../core/context.js';
import { newId } from '../../lib/crypto.js';
import type { AiEventType, AiProviderConfig } from '../../store/ai-types.js';

export async function recordEvent(
  ctx: AppContext,
  provider: AiProviderConfig,
  type: AiEventType,
  detail: string,
  options: { modelId?: string | null; actorId?: string | null; notify?: boolean } = {},
): Promise<void> {
  await ctx.store.aiEvents.insert({
    id: newId(),
    providerId: provider.id,
    type,
    modelId: options.modelId ?? null,
    detail,
    actorId: options.actorId ?? null,
    at: ctx.now(),
  });
  if (options.notify) {
    await ctx.store.notifications.insert({
      id: newId(),
      gymId: provider.gymId,
      kind: `ai.${type}`,
      message: detail,
      read: false,
      at: ctx.now(),
    });
  }
}
