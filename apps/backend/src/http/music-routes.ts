import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { actorFrom } from '../auth/auth.js';
import type { AppContext } from '../core/context.js';
import { badRequest, notFound } from '../lib/errors.js';
import { parse } from '../lib/validate.js';
import { categories, createPlaylist, deleteTrack, getPrefs, recordPlay, releaseDownload, rememberWorkoutPlaylist, searchTracks, streamUrl, toggleFavorite, updatePlaylist, updatePrefs, uploadTrack, visiblePlaylists, workoutMusicOffer } from '../music/music-service.js';
import { MUSIC_SOURCES, resolvePlaylist, YOUTUBE_NOTICE } from '../music/sources.js';
import { MUSIC_CATEGORIES } from '../store/media-types.js';

const ok = <T>(data: T) => ({ success: true, data });
const category = z.enum(MUSIC_CATEGORIES);
const item = z.discriminatedUnion('source', [
  z.object({ source: z.literal('library'), trackId: z.string() }),
  z.object({ source: z.literal('youtube'), playlistRef: z.string() }),
]);
const playlistSchema = z.object({
  name: z.string().min(1).max(80),
  category: category.nullable().default(null),
  workoutFocus: z.string().max(40).nullable().default(null),
  shared: z.boolean().default(false),
  items: z.array(item).max(500).default([]),
});

export function registerMusicRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/music/categories', async () => ok(categories()));
  app.get('/api/music/sources', async () => ok({
    sources: MUSIC_SOURCES.map((s) => ({ id: s.id, label: s.label, supportsOffline: s.supportsOffline, supportsBackground: s.supportsBackground })),
    youtubeNotice: YOUTUBE_NOTICE,
  }));

  app.get('/api/music/tracks', async (req) => {
    const actor = await actorFrom(ctx, req);
    return ok(await searchTracks(ctx, actor, parse(z.object({ q: z.string().max(100).optional(), category: category.optional() }), req.query)));
  });

  app.post('/api/music/tracks', async (req) => {
    const actor = await actorFrom(ctx, req);
    const file = await req.file();
    if (!file) throw badRequest('Attach an audio file.');
    const data = await file.toBuffer();
    const field = (name: string) => {
      const value = (file.fields[name] as { value?: unknown } | undefined)?.value;
      return typeof value === 'string' ? value : undefined;
    };
    const meta = parse(z.object({
      title: z.string().min(1).max(120),
      artist: z.string().max(120).default('Unknown'),
      category,
      license: z.enum(['owned', 'licensed']),
      licenseNote: z.string().max(300).default(''),
      durationSec: z.coerce.number().int().positive().nullable().default(null),
    }), { title: field('title'), artist: field('artist'), category: field('category'), license: field('license'), licenseNote: field('licenseNote'), durationSec: field('durationSec') ?? null });
    return ok(await uploadTrack(ctx, actor, { ...meta, data }));
  });

  app.delete('/api/music/tracks/:id', async (req) => {
    await deleteTrack(ctx, await actorFrom(ctx, req), (req.params as { id: string }).id);
    return ok({ deleted: true });
  });

  app.get('/api/music/tracks/:id/stream-url', async (req) => {
    const actor = await actorFrom(ctx, req);
    const q = parse(z.object({ purpose: z.enum(['stream', 'download']).default('stream') }), req.query);
    return ok(await streamUrl(ctx, actor, (req.params as { id: string }).id, q.purpose));
  });

  app.delete('/api/music/downloads/:trackId', async (req) => {
    await releaseDownload(ctx, await actorFrom(ctx, req), (req.params as { trackId: string }).trackId);
    return ok({ released: true });
  });

  app.get('/api/music/playlists', async (req) => ok(await visiblePlaylists(ctx, await actorFrom(ctx, req))));
  app.post('/api/music/playlists', async (req) => ok(await createPlaylist(ctx, await actorFrom(ctx, req), parse(playlistSchema, req.body))));
  app.patch('/api/music/playlists/:id', async (req) => ok(await updatePlaylist(ctx, await actorFrom(ctx, req), (req.params as { id: string }).id, parse(playlistSchema.partial(), req.body))));

  app.get('/api/music/playlists/:id/playback', async (req) => {
    const actor = await actorFrom(ctx, req);
    const playlist = (await visiblePlaylists(ctx, actor)).find((p) => p.id === (req.params as { id: string }).id);
    if (!playlist) throw notFound('Playlist');
    const tracks = await ctx.store.tracks.find({ gymId: actor.gymId });
    const byId = new Map(tracks.map((t) => [t.id, t] as const));
    return ok({ playlist, queue: await resolvePlaylist(ctx, actor, playlist.items), tracks: playlist.items.flatMap((i) => (i.source === 'library' && byId.get(i.trackId) ? [byId.get(i.trackId)!] : [])) });
  });

  app.get('/api/music/prefs', async (req) => ok(await getPrefs(ctx, (await actorFrom(ctx, req)).id)));
  app.patch('/api/music/prefs', async (req) => {
    const actor = await actorFrom(ctx, req);
    const body = parse(z.object({ offerOnWorkoutStart: z.boolean(), offlineAutoCleanupDays: z.number().int().min(0).max(365) }).partial(), req.body);
    return ok(await updatePrefs(ctx, actor.id, body));
  });
  app.post('/api/music/favorites/:trackId', async (req) => ok(await toggleFavorite(ctx, await actorFrom(ctx, req), (req.params as { trackId: string }).trackId)));
  app.post('/api/music/plays/:trackId', async (req) => ok(await recordPlay(ctx, await actorFrom(ctx, req), (req.params as { trackId: string }).trackId)));

  app.get('/api/music/workout-offer', async (req) => {
    const actor = await actorFrom(ctx, req);
    return ok(await workoutMusicOffer(ctx, actor, parse(z.object({ focus: z.string().min(1).max(40) }), req.query).focus));
  });
  app.post('/api/music/workout-playlist', async (req) => {
    const actor = await actorFrom(ctx, req);
    const body = parse(z.object({ focus: z.string().min(1).max(40), playlistId: z.string() }), req.body);
    return ok(await rememberWorkoutPlaylist(ctx, actor, body.focus, body.playlistId));
  });
}
