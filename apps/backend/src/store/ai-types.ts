export type HealthStatus = 'unknown' | 'healthy' | 'degraded' | 'down';

export interface AiLimits {
  readonly dailyRequests: number; // whole provider (global) or per gym
  readonly perMemberDailyRequests: number;
  readonly maxTokensPerRequest: number;
}

export interface AiProviderConfig {
  readonly id: string;
  readonly gymId: string | null; // null = platform default
  readonly name: string;
  readonly kind: 'openai-compatible';
  readonly baseUrl: string;
  /** Where the key lives. 'server-env' means process env only; nothing is stored. */
  readonly credentialSource: 'server-env' | 'encrypted';
  readonly encryptedKey: string | null;
  readonly enabled: boolean;
  readonly activeModel: string;
  readonly previousWorkingModel: string | null;
  readonly fallbackModels: readonly string[];
  readonly pinned: boolean;
  readonly manualModels: readonly string[];
  readonly timeoutMs: number;
  readonly maxRetries: number;
  readonly discovery: {
    readonly enabled: boolean;
    readonly supported: boolean | null; // null until probed
    readonly lastRunAt: string | null;
    readonly lastError: string | null;
  };
  readonly policy: {
    readonly autoActivate: boolean;
    readonly preferredModels: readonly string[]; // ordered candidates for auto-update
    readonly rollbackAfterFailures: number;
  };
  readonly health: {
    readonly status: HealthStatus;
    readonly lastCheckAt: string | null;
    readonly lastSuccessAt: string | null;
    readonly lastError: string | null;
    readonly consecutiveFailures: number;
  };
  readonly limits: AiLimits;
  readonly updatedAt: Date;
}

export interface AiModelRecord {
  readonly id: string;
  readonly providerId: string;
  readonly modelId: string;
  readonly source: 'discovered' | 'manual';
  readonly available: boolean;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly firstSeenAt: Date;
  readonly lastSeenAt: Date;
  readonly lastTestOk: boolean | null;
  readonly lastTestAt: Date | null;
}

export type AiEventType =
  | 'discovered' | 'removed' | 'activated' | 'activation_rejected' | 'rolled_back'
  | 'test_passed' | 'test_failed' | 'config_changed' | 'health_changed' | 'discovery_unsupported';

export interface AiModelEvent {
  readonly id: string;
  readonly providerId: string;
  readonly type: AiEventType;
  readonly modelId: string | null;
  readonly detail: string;
  readonly actorId: string | null;
  readonly at: Date;
}

export interface AiRequestLog {
  readonly id: string;
  readonly providerId: string;
  readonly gymId: string;
  readonly memberId: string | null;
  readonly feature: string;
  readonly requestedModel: string;
  readonly servedModel: string | null;
  readonly ok: boolean;
  readonly status: number | null;
  readonly latencyMs: number;
  readonly promptTokens: number | null;
  readonly completionTokens: number | null;
  readonly totalTokens: number | null;
  readonly usedFallback: boolean;
  readonly cached: boolean;
  readonly error: string | null;
  readonly at: Date;
}

export interface AdminNotification {
  readonly id: string;
  readonly gymId: string | null;
  readonly kind: string;
  readonly message: string;
  readonly read: boolean;
  readonly at: Date;
}

export interface AiCacheEntry {
  readonly id: string; // hash of model+messages
  readonly text: string;
  readonly servedModel: string | null;
  readonly expiresAt: Date;
}

export interface ChatThread {
  readonly id: string;
  readonly memberId: string;
  readonly title: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ChatMessage {
  readonly id: string;
  readonly threadId: string;
  readonly memberId: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly meta: Readonly<Record<string, unknown>>;
  readonly at: Date;
}

export interface Recommendation {
  readonly id: string;
  readonly gymId: string;
  readonly memberId: string;
  readonly planId: string;
  readonly kind: 'exercise_swap' | 'progressive_overload' | 'volume_adjustment' | 'recovery';
  readonly title: string;
  readonly rationale: string;
  readonly change: {
    readonly dayOfWeek: number;
    readonly exerciseId: string;
    readonly replaceWithExerciseId?: string;
    readonly sets?: number;
    readonly reps?: number;
    readonly targetWeightKg?: number | null;
  };
  readonly status: 'pending' | 'approved' | 'rejected';
  readonly decidedBy: string | null;
  readonly appliedPlanId: string | null;
  readonly createdAt: Date;
}

export interface MotivationMessage {
  readonly id: string;
  readonly memberId: string;
  readonly trigger: string;
  readonly text: string;
  readonly source: 'ai' | 'template';
  readonly at: Date;
}

/** A route call the coach makes for a user: same route, same auth, same checks as the app. */
export interface HttpCall {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly url: string;
  readonly payload?: unknown;
}

/**
 * Audit record for every change the AI coach proposes or makes. Reads are not logged.
 * `actorId` is the signed-in user the coach acted for; `subjectId` is the member whose data changed.
 */
export interface AgentAction {
  readonly id: string;
  readonly gymId: string;
  readonly actorId: string;
  readonly subjectId: string;
  readonly threadId: string | null;
  readonly tool: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly summary: string;
  readonly effect: 'write' | 'destructive';
  readonly status: 'proposed' | 'applied' | 'undone' | 'rejected' | 'failed' | 'expired';
  readonly autoApplied: boolean;
  readonly undo: HttpCall | null;
  readonly error: string | null;
  readonly createdAt: Date;
  readonly decidedAt: Date | null;
}
