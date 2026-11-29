import { ensureExerciseDemoVideos } from './media/demo-videos.js';
import { ensureDefaultMusic } from './music/default-playlists.js';
import { createOpenAiClient } from './ai/provider/openai-client.js';
import { loadEnv } from './config/env.js';
import type { AppContext } from './core/context.js';
import { buildApp } from './http/app.js';
import { startScheduler } from './jobs/scheduler.js';
import { fileStorage } from './lib/storage.js';
import { seedDemo } from './seed.js';
import { seedDefaultPartVideos } from './media/part-videos.js';
import { ensureCatalog } from './wellness/muscle-parts.js';
import { createMemoryStore } from './store/memory.js';
import type { Store } from './store/store.js';

async function createStore(databaseUrl: string): Promise<Store> {
  if (!databaseUrl) return createMemoryStore();
  const { createPrismaStore } = await import('./store/prisma.js');
  return createPrismaStore(databaseUrl);
}

async function main(): Promise<void> {
  const env = loadEnv();
  const store = await createStore(env.DATABASE_URL);
  const ctx: AppContext = {
    env,
    store,
    now: () => new Date(),
    createAiClient: createOpenAiClient,
    fetchImpl: fetch,
    storage: fileStorage(env.STORAGE_DIR),
  };
  const app = await buildApp(ctx, { logger: true });
  // Seed only an empty store, so a database keeps its accounts (and their passwords) across restarts.
  if (process.env.SEED_PASSWORD && (await store.gyms.find()).length === 0) {
    await seedDemo(ctx, process.env.SEED_PASSWORD);
    app.log.info('Seeded demo data (admin@demo.gym, trainer@demo.gym, member@demo.gym)');
  }
  const added = await ensureCatalog(ctx);
  if (added > 0) app.log.info(`Added ${added} exercises to the platform catalog`);
  seedDefaultPartVideos(ctx).catch((error: unknown) => app.log.warn({ error }, 'Default part videos not seeded'));
  const demos = await ensureExerciseDemoVideos(ctx);
  if (demos > 0) app.log.info(`Linked ${demos} exercise demo videos`);
  const music = await ensureDefaultMusic(ctx);
  if (music > 0) app.log.info(`Added ${music} workout music playlists`);
  if (!env.IAPI_API_KEY) app.log.warn('IAPI_API_KEY is not set: AI features will report as unavailable.');
  startScheduler(ctx, env.HEALTH_CHECK_INTERVAL_MIN, (reports) => app.log.info({ reports }, 'maintenance pass'));
  // HOST=127.0.0.1 when a reverse proxy (scripts/serve-web.mjs) sits in front; 0.0.0.0 for dev/containers.
  await app.listen({ port: env.PORT, host: process.env.HOST ?? '0.0.0.0' });
}

main().catch((error: unknown) => {
  process.stderr.write(`Fatal: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
