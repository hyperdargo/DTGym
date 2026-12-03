import type * as A from './ai-types.js';
import type * as M from './media-types.js';
import type * as T from './types.js';
import type * as W from './wellness-types.js';

export interface Identified { readonly id: string }

/**
 * Minimal repository contract. `where` is an equality filter on top-level fields; richer
 * filtering happens in services. Implementations: in-memory (tests/dev) and Prisma (prod).
 */
export interface Collection<R extends Identified> {
  insert(record: R): Promise<R>;
  update(id: string, patch: Partial<Omit<R, 'id'>>): Promise<R>;
  upsert(record: R): Promise<R>;
  get(id: string): Promise<R | null>;
  find(where?: Partial<R>): Promise<R[]>;
  findOne(where: Partial<R>): Promise<R | null>;
  remove(id: string): Promise<void>;
  removeWhere(where: Partial<R>): Promise<number>;
}

export interface Store {
  readonly gyms: Collection<T.Gym>;
  readonly users: Collection<T.User>;
  readonly exercises: Collection<T.Exercise>;
  readonly plans: Collection<T.Plan>;
  readonly sessions: Collection<T.WorkoutSession>;
  readonly aiProviders: Collection<A.AiProviderConfig>;
  readonly aiModels: Collection<A.AiModelRecord>;
  readonly aiEvents: Collection<A.AiModelEvent>;
  readonly aiRequests: Collection<A.AiRequestLog>;
  readonly aiCache: Collection<A.AiCacheEntry>;
  readonly notifications: Collection<A.AdminNotification>;
  readonly chatThreads: Collection<A.ChatThread>;
  readonly chatMessages: Collection<A.ChatMessage>;
  readonly recommendations: Collection<A.Recommendation>;
  readonly motivation: Collection<A.MotivationMessage>;
  readonly videos: Collection<M.YoutubeVideo>;
  readonly ytPlaylists: Collection<M.YoutubePlaylist>;
  readonly quota: Collection<M.QuotaDay>;
  readonly tracks: Collection<M.Track>;
  readonly musicPlaylists: Collection<M.MusicPlaylist>;
  readonly musicPrefs: Collection<M.MusicPrefs>;
  readonly downloads: Collection<M.DownloadGrant>;
  readonly dayOverrides: Collection<W.DayOverride>;
  readonly waterLogs: Collection<W.WaterLog>;
  readonly wellnessPrefs: Collection<W.WellnessPrefs>;
  readonly gymVisits: Collection<W.GymVisit>;
  readonly bodyLogs: Collection<W.BodyLog>;
  readonly partVideos: Collection<W.PartVideo>;
  readonly foodLogs: Collection<W.FoodLog>;
  readonly posterOverrides: Collection<W.PosterOverride>;
  readonly agentActions: Collection<A.AgentAction>;
  readonly refreshTokens: Collection<T.RefreshToken>;
}

export const STORE_KEYS: readonly (keyof Store)[] = [
  'gyms', 'users', 'exercises', 'plans', 'sessions', 'aiProviders', 'aiModels', 'aiEvents',
  'aiRequests', 'aiCache', 'notifications', 'chatThreads', 'chatMessages', 'recommendations',
  'motivation', 'videos', 'ytPlaylists', 'quota', 'tracks', 'musicPlaylists', 'musicPrefs', 'downloads',
  'dayOverrides', 'waterLogs', 'wellnessPrefs', 'gymVisits', 'bodyLogs', 'partVideos', 'foodLogs', 'posterOverrides',
  'agentActions', 'refreshTokens',
];
