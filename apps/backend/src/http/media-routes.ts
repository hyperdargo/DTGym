import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { actorFrom } from '../auth/auth.js';
import { assertSameGym, requireRole } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { verifyMediaToken } from '../lib/crypto.js';
import { notFound, unauthorized } from '../lib/errors.js';
import { parse } from '../lib/validate.js';
import { addVideo, addYoutubePlaylist, linkVideoToExercise, refreshPlaylist, refreshVideo, videosByMuscleGroup, videosForExercise } from '../media/media-service.js';
import { quotaStatus } from '../media/youtube-client.js';
import { parseRange } from '../music/audio-files.js';

const ok = <T>(data: T) => ({ success: true, data });
const STAFF = ['TRAINER', 'GYM_ADMIN', 'SUPER_ADMIN'] as const;

export function registerMediaRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.post('/api/media/videos', async (req) => {
    const actor = await actorFrom(ctx, req);
    requireRole(actor, STAFF);
    const body = parse(z.object({ url: z.string().min(5).max(300), muscleGroup: z.string().min(1).max(40), description: z.string().max(2000).optional(), exerciseIds: z.array(z.string()).max(20).optional() }), req.body);
    return ok(await addVideo(ctx, actor, body));
  });

  app.get('/api/media/videos', async (req) => {
    const actor = await actorFrom(ctx, req);
    return ok(await videosByMuscleGroup(ctx, actor.gymId));
  });

  app.post('/api/media/videos/:id/link', async (req) => {
    const actor = await actorFrom(ctx, req);
    requireRole(actor, STAFF);
    const body = parse(z.object({ exerciseId: z.string(), makeDefault: z.boolean().default(false) }), req.body);
    return ok(await linkVideoToExercise(ctx, actor, (req.params as { id: string }).id, body.exerciseId, body.makeDefault));
  });

  app.post('/api/media/videos/:id/refresh', async (req) => {
    const actor = await actorFrom(ctx, req);
    requireRole(actor, STAFF);
    const video = await ctx.store.videos.get((req.params as { id: string }).id);
    if (!video) throw notFound('Video');
    assertSameGym(actor, video.gymId);
    return ok(await refreshVideo(ctx, video));
  });

  app.delete('/api/media/videos/:id', async (req) => {
    const actor = await actorFrom(ctx, req);
    requireRole(actor, STAFF);
    const video = await ctx.store.videos.get((req.params as { id: string }).id);
    if (!video) throw notFound('Video');
    assertSameGym(actor, video.gymId);
    for (const exercise of await ctx.store.exercises.find({ defaultVideoId: video.id })) await ctx.store.exercises.update(exercise.id, { defaultVideoId: null });
    await ctx.store.videos.remove(video.id);
    return ok({ deleted: true });
  });

  app.get('/api/exercises/:id/videos', async (req) => {
    const actor = await actorFrom(ctx, req);
    return ok(await videosForExercise(ctx, actor.gymId, (req.params as { id: string }).id));
  });

  app.post('/api/media/youtube-playlists', async (req) => {
    const actor = await actorFrom(ctx, req);
    const body = parse(z.object({ url: z.string().min(5).max(300), purpose: z.enum(['exercise', 'music']).default('music') }), req.body);
    return ok(await addYoutubePlaylist(ctx, actor, body.url, body.purpose));
  });

  app.get('/api/media/youtube-playlists', async (req) => {
    const actor = await actorFrom(ctx, req);
    const all = await ctx.store.ytPlaylists.find({ gymId: actor.gymId });
    return ok(all.filter((p) => p.purpose === 'exercise' || p.ownerId === actor.id));
  });

  app.post('/api/media/youtube-playlists/:id/refresh', async (req) => {
    const actor = await actorFrom(ctx, req);
    const playlist = await ctx.store.ytPlaylists.get((req.params as { id: string }).id);
    if (!playlist || playlist.gymId !== actor.gymId) throw notFound('Playlist');
    return ok(await refreshPlaylist(ctx, playlist));
  });

  app.get('/api/media/youtube/quota', async (req) => {
    const actor = await actorFrom(ctx, req);
    requireRole(actor, ['GYM_ADMIN', 'SUPER_ADMIN']);
    return ok({ ...(await quotaStatus(ctx)), dataApiConfigured: Boolean(ctx.env.YOUTUBE_API_KEY) });
  });

  // Byte-range audio for gym-library tracks. Auth is a signed, expiring token (audio tags can't send headers).
  app.get('/api/media/tracks/:id/audio', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const token = parse(z.object({ token: z.string().min(10) }), req.query).token;
    if (!verifyMediaToken(token, `track:${id}`, ctx.now().getTime(), ctx.env.JWT_SECRET)) throw unauthorized('Media link expired');
    const track = await ctx.store.tracks.get(id);
    if (!track) throw notFound('Track');
    const size = (await ctx.storage.size(track.storageKey)) ?? 0;
    const range = parseRange(req.headers.range, size);
    reply.header('accept-ranges', 'bytes').header('content-type', track.mimeType).header('cache-control', 'private, max-age=3600');
    if (range) {
      reply.status(206).header('content-range', `bytes ${range.start}-${range.end}/${size}`).header('content-length', range.end - range.start + 1);
      return reply.send(await ctx.storage.read(track.storageKey, range));
    }
    reply.header('content-length', size);
    return reply.send(await ctx.storage.read(track.storageKey));
  });
}
