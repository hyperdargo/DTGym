import { describe, expect, it } from 'vitest';
import { EXERCISE_DEMO_VIDEOS, ensureExerciseDemoVideos } from '../src/media/demo-videos.js';
import { DEFAULT_PART_VIDEOS } from '../src/media/part-videos.js';
import { MUSCLE_PARTS, ensureCatalog } from '../src/wellness/muscle-parts.js';
import { httpApp } from './helpers.js';

describe('platform demo videos', () => {
  it('gives every catalog exercise a playable demo, idempotently, without replacing trainer picks', async () => {
    const { app, ctx, member, auth } = await httpApp();
    await ensureCatalog(ctx);
    const catalog = await ctx.store.exercises.find({ gymId: null });
    expect(catalog.filter((e) => !EXERCISE_DEMO_VIDEOS[e.name]).map((e) => e.name)).toEqual([]);

    const first = await ensureExerciseDemoVideos(ctx);
    expect(first).toBeGreaterThanOrEqual(catalog.length);
    expect(await ensureExerciseDemoVideos(ctx)).toBe(0);

    const headers = await auth(member);
    for (const e of catalog) {
      const res = (await app.inject({ method: 'GET', url: `/api/exercises/${e.id}/videos`, headers })).json().data;
      expect(res.videos[0]?.youtubeId, e.name).toBe(EXERCISE_DEMO_VIDEOS[e.name]!.youtubeId);
    }
    for (const id of Object.values(EXERCISE_DEMO_VIDEOS).map((d) => d.youtubeId)) expect(id).toMatch(/^[\w-]{11}$/);
  });

  it('has a default video for every muscle part', () => {
    const covered = new Set(DEFAULT_PART_VIDEOS.map((d) => d.part));
    expect(MUSCLE_PARTS.filter((p) => !covered.has(p.key)).map((p) => p.key)).toEqual([]);
  });
});
