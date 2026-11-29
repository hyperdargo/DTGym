export interface Provider {
  id: string; gymId: string | null; name: string; baseUrl: string; enabled: boolean; activeModel: string; previousWorkingModel: string | null;
  fallbackModels: string[]; pinned: boolean; manualModels: string[]; timeoutMs: number; maxRetries: number;
  discovery: { enabled: boolean; supported: boolean | null; lastRunAt: string | null; lastError: string | null };
  policy: { autoActivate: boolean; preferredModels: string[]; rollbackAfterFailures: number };
  health: { status: string; lastCheckAt: string | null; lastSuccessAt: string | null; lastError: string | null; consecutiveFailures: number };
  limits: { dailyRequests: number; perMemberDailyRequests: number; maxTokensPerRequest: number };
  credential: { source: string; configured: boolean; editable: boolean };
}
export interface ModelRecord { id: string; modelId: string; source: string; available: boolean; metadata: Record<string, unknown>; lastTestOk: boolean | null; lastSeenAt: string }
export interface Usage { requests: number; failures: number; cachedHits: number; fallbackUses: number; averageLatencyMs: number | null; tokens: { prompt: number; completion: number; total: number; reported: number }; lastSuccessAt: string | null; byFeature: Record<string, number>; servedModels: Record<string, number> }
export interface EventRow { id: string; type: string; modelId: string | null; detail: string; at: string }
export interface ErrorRow { id: string; feature: string; requestedModel: string; status: number | null; error: string | null; at: string }
export interface Dashboard { provider: Provider; scope: 'platform' | 'gym'; gymAiEnabled: boolean; models: ModelRecord[]; usage: Usage; recentErrors: ErrorRow[]; events: EventRow[]; notifications: { id: string; message: string; read: boolean; at: string }[] }
export interface Person { id: string; name: string; email: string; role: string; trainerId: string | null; aiBlocked: boolean }
export interface Exercise { id: string; name: string; muscleGroup: string; equipment: string; defaultVideoId: string | null; gymId: string | null }
export interface Video { id: string; youtubeId: string; title: string; channelTitle: string; status: string; thumbnailUrl: string; muscleGroup: string; exerciseIds: string[]; metadataSource: string }
export interface Track { id: string; title: string; artist: string; category: string; sizeBytes: number; license: string }
