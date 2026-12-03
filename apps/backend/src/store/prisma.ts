// Production repository over PostgreSQL via Prisma 7 + the pg driver adapter.
// Requires `npm run prisma:generate`. Excluded from unit coverage; exercised by integration runs
// against a real database (see docs/REPORT.md).
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { notFound } from '../lib/errors.js';
import type { Collection, Identified, Store } from './store.js';

const DELEGATES: Readonly<Record<keyof Store, string>> = {
  gyms: 'gym', users: 'user', exercises: 'exercise', plans: 'plan', sessions: 'workoutSession',
  aiProviders: 'aiProviderConfig', aiModels: 'aiModelRecord', aiEvents: 'aiModelEvent', aiRequests: 'aiRequestLog',
  aiCache: 'aiCacheEntry', notifications: 'adminNotification', chatThreads: 'chatThread', chatMessages: 'chatMessage',
  recommendations: 'recommendation', motivation: 'motivationMessage', videos: 'youtubeVideo', ytPlaylists: 'youtubePlaylist',
  quota: 'quotaDay', tracks: 'track', musicPlaylists: 'musicPlaylist', musicPrefs: 'musicPrefs', downloads: 'downloadGrant',
  dayOverrides: 'dayOverride', waterLogs: 'waterLog', wellnessPrefs: 'wellnessPrefs', gymVisits: 'gymVisit', bodyLogs: 'bodyLog', partVideos: 'partVideo',
  foodLogs: 'foodLog', posterOverrides: 'posterOverride', agentActions: 'agentAction', refreshTokens: 'refreshToken',
};

interface Delegate {
  create(args: { data: unknown }): Promise<unknown>;
  update(args: { where: { id: string }; data: unknown }): Promise<unknown>;
  upsert(args: { where: { id: string }; create: unknown; update: unknown }): Promise<unknown>;
  findUnique(args: { where: { id: string } }): Promise<unknown>;
  findMany(args: { where?: unknown }): Promise<unknown[]>;
  findFirst(args: { where?: unknown }): Promise<unknown>;
  delete(args: { where: { id: string } }): Promise<unknown>;
  deleteMany(args: { where?: unknown }): Promise<{ count: number }>;
}

function prismaCollection<R extends Identified>(delegate: Delegate): Collection<R> {
  const out = (row: unknown) => row as R;
  return {
    async insert(record) {
      return out(await delegate.create({ data: record }));
    },
    async update(id, patch) {
      try {
        return out(await delegate.update({ where: { id }, data: patch }));
      } catch {
        throw notFound('Record');
      }
    },
    async upsert(record) {
      const { id, ...rest } = record;
      return out(await delegate.upsert({ where: { id }, create: record, update: rest }));
    },
    async get(id) {
      return (await delegate.findUnique({ where: { id } })) as R | null;
    },
    async find(where = {}) {
      return (await delegate.findMany({ where })) as R[];
    },
    async findOne(where) {
      return (await delegate.findFirst({ where })) as R | null;
    },
    async remove(id) {
      await delegate.deleteMany({ where: { id } });
    },
    async removeWhere(where) {
      return (await delegate.deleteMany({ where })).count;
    },
  };
}

export function createPrismaStore(databaseUrl: string): Store {
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  const entries = Object.entries(DELEGATES).map(([key, name]) => [key, prismaCollection((client as unknown as Record<string, Delegate>)[name] as Delegate)]);
  return Object.fromEntries(entries) as unknown as Store;
}
