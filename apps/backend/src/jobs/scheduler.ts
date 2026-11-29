import type { AppContext } from '../core/context.js';
import { generateMotivation, inactiveMembers } from '../ai/coach/motivation.js';
import { discoverModels, runAutoUpdate, runHealthCheck } from '../ai/models/model-manager.js';
import { getGlobalProvider } from '../ai/provider/provider-config.js';
import { refreshStaleMedia } from '../media/media-service.js';
import { closeStaleVisits } from '../wellness/visits.js';

export interface JobReport {
  readonly job: string;
  readonly ok: boolean;
  readonly detail: string;
}

/** One maintenance pass. Each job is isolated so one failure never blocks the rest. */
export async function runMaintenance(ctx: AppContext): Promise<JobReport[]> {
  await getGlobalProvider(ctx); // make sure the platform provider exists
  const providers = (await ctx.store.aiProviders.find()).filter((p) => p.enabled);
  const reports: JobReport[] = [];
  const run = async (job: string, fn: () => Promise<string>) => {
    try {
      reports.push({ job, ok: true, detail: await fn() });
    } catch (error) {
      reports.push({ job, ok: false, detail: error instanceof Error ? error.message : 'failed' });
    }
  };
  for (const provider of providers) {
    if (provider.discovery.enabled) {
      await run(`discover:${provider.name}`, async () => {
        const r = await discoverModels(ctx, provider.id);
        return r.error ?? `${r.total} models (+${r.added.length} / -${r.removed.length})`;
      });
      await run(`auto-update:${provider.name}`, async () => (await runAutoUpdate(ctx, provider.id)) ?? 'no change');
    }
    await run(`health:${provider.name}`, async () => (await runHealthCheck(ctx, provider.id)).health.status);
  }
  await run('media-refresh', async () => JSON.stringify(await refreshStaleMedia(ctx)));
  await run('close-stale-visits', async () => `${await closeStaleVisits(ctx)} closed`);
  await run('inactivity-motivation', async () => {
    const members = await inactiveMembers(ctx, 4);
    let sent = 0;
    for (const member of members) if ((await generateMotivation(ctx, member, { trigger: 'inactivity' })).delivered) sent += 1;
    return `${sent} sent`;
  });
  return reports;
}

export function startScheduler(ctx: AppContext, intervalMin: number, onReport: (r: JobReport[]) => void): () => void {
  let running = false;
  const tick = async () => {
    if (running) return; // never overlap passes
    running = true;
    try {
      onReport(await runMaintenance(ctx));
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, intervalMin * 60 * 1000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
