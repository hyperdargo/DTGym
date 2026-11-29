import { withInfo } from '../wellness/exercise-library.js';
import { assertSameGym, type Actor } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { newId } from '../lib/crypto.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import type { YoutubePlaylist, YoutubeVideo } from '../store/media-types.js';
import { fetchPlaylistMeta, fetchVideoMeta } from './youtube-client.js';
import { parsePlaylistId, parseVideoId } from './youtube-ids.js';

const STALE_MS = 24 * 3600 * 1000;

export interface AddVideoInput {
  readonly url: string;
  readonly muscleGroup: string;
  readonly description?: string;
  readonly exerciseIds?: readonly string[];
}

export async function addVideo(ctx: AppContext, actor: Actor, input: AddVideoInput): Promise<YoutubeVideo> {
  const youtubeId = parseVideoId(input.url);
  if (!youtubeId) throw badRequest('That is not a valid YouTube video URL.');
  const existing = await ctx.store.videos.findOne({ gymId: actor.gymId, youtubeId });
  if (existing) return existing;
  const meta = await fetchVideoMeta(ctx, youtubeId);
  return ctx.store.videos.insert({
    id: newId(),
    gymId: actor.gymId,
    youtubeId,
    title: meta.title || 'YouTube video',
    description: input.description ?? meta.description,
    thumbnailUrl: meta.thumbnailUrl,
    channelTitle: meta.channelTitle,
    durationSec: meta.durationSec,
    embeddable: meta.embeddable,
    status: meta.status,
    metadataSource: meta.source,
    metadataFetchedAt: ctx.now(),
    muscleGroup: input.muscleGroup,
    exerciseIds: input.exerciseIds ?? [],
    addedBy: actor.id,
    createdAt: ctx.now(),
  });
}

async function loadVideo(ctx: AppContext, actor: Actor, videoId: string): Promise<YoutubeVideo> {
  const video = await ctx.store.videos.get(videoId);
  if (!video) throw notFound('Video');
  assertSameGym(actor, video.gymId);
  return video;
}

/** Links a video to an exercise; optionally makes it the exercise's default demo. */
export async function linkVideoToExercise(ctx: AppContext, actor: Actor, videoId: string, exerciseId: string, makeDefault: boolean) {
  const video = await loadVideo(ctx, actor, videoId);
  const exercise = await ctx.store.exercises.get(exerciseId);
  if (!exercise) throw notFound('Exercise');
  if (exercise.gymId !== null && exercise.gymId !== actor.gymId) throw forbidden();
  const exerciseIds = video.exerciseIds.includes(exerciseId) ? video.exerciseIds : [...video.exerciseIds, exerciseId];
  const updated = await ctx.store.videos.update(video.id, { exerciseIds });
  if (makeDefault) await ctx.store.exercises.update(exerciseId, { defaultVideoId: video.id });
  return updated;
}

export async function refreshVideo(ctx: AppContext, video: YoutubeVideo): Promise<YoutubeVideo> {
  const meta = await fetchVideoMeta(ctx, video.youtubeId);
  // Keep the last good title when a refresh can't reach YouTube.
  if (meta.status === 'unknown') return ctx.store.videos.update(video.id, { metadataFetchedAt: ctx.now() });
  return ctx.store.videos.update(video.id, {
    status: meta.status,
    title: meta.title || video.title,
    thumbnailUrl: meta.thumbnailUrl,
    channelTitle: meta.channelTitle || video.channelTitle,
    durationSec: meta.durationSec ?? video.durationSec,
    embeddable: meta.embeddable,
    metadataSource: meta.source,
    metadataFetchedAt: ctx.now(),
  });
}

/** Videos for an exercise, default demo first. Unavailable videos are returned with status for UI. */
export async function videosForExercise(ctx: AppContext, gymId: string, exerciseId: string) {
  const exercise = await ctx.store.exercises.get(exerciseId);
  if (!exercise) throw notFound('Exercise');
  const all = (await ctx.store.videos.find({ gymId })).filter((v) => v.exerciseIds.includes(exerciseId));
  const sorted = [...all].sort((a, b) => Number(b.id === exercise.defaultVideoId) - Number(a.id === exercise.defaultVideoId));
  return { exercise: withInfo(exercise), defaultVideoId: exercise.defaultVideoId, videos: sorted };
}

export async function videosByMuscleGroup(ctx: AppContext, gymId: string) {
  const videos = await ctx.store.videos.find({ gymId });
  return videos.reduce<Record<string, YoutubeVideo[]>>((acc, v) => ({ ...acc, [v.muscleGroup]: [...(acc[v.muscleGroup] ?? []), v] }), {});
}

export async function addYoutubePlaylist(ctx: AppContext, actor: Actor, url: string, purpose: 'exercise' | 'music'): Promise<YoutubePlaylist> {
  const youtubePlaylistId = parsePlaylistId(url);
  if (!youtubePlaylistId) throw badRequest('That is not a valid YouTube playlist URL.');
  if (purpose === 'exercise' && actor.role === 'MEMBER') throw forbidden('Only trainers and admins can add workout video playlists.');
  const existing = await ctx.store.ytPlaylists.findOne({ ownerId: actor.id, youtubePlaylistId });
  if (existing) return existing;
  const meta = await fetchPlaylistMeta(ctx, youtubePlaylistId);
  return ctx.store.ytPlaylists.insert({
    id: newId(), gymId: actor.gymId, ownerId: actor.id, purpose, youtubePlaylistId,
    title: meta.title || 'YouTube playlist', thumbnailUrl: meta.thumbnailUrl, items: meta.items, itemsKnown: meta.itemsKnown,
    status: meta.status, refreshedAt: ctx.now(), createdAt: ctx.now(),
  });
}

export async function refreshPlaylist(ctx: AppContext, playlist: YoutubePlaylist): Promise<YoutubePlaylist> {
  const meta = await fetchPlaylistMeta(ctx, playlist.youtubePlaylistId);
  if (meta.status === 'unknown') return ctx.store.ytPlaylists.update(playlist.id, { refreshedAt: ctx.now() });
  return ctx.store.ytPlaylists.update(playlist.id, {
    status: meta.status,
    title: meta.title || playlist.title,
    thumbnailUrl: meta.thumbnailUrl || playlist.thumbnailUrl,
    items: meta.itemsKnown ? meta.items : playlist.items,
    itemsKnown: meta.itemsKnown || playlist.itemsKnown,
    refreshedAt: ctx.now(),
  });
}

/** Background job: refresh cached metadata older than a day (respects quota via the client). */
export async function refreshStaleMedia(ctx: AppContext): Promise<{ videos: number; playlists: number }> {
  const cutoff = ctx.now().getTime() - STALE_MS;
  const stale = <T extends { refreshedAt?: Date | null; metadataFetchedAt?: Date | null }>(x: T) =>
    ((x.metadataFetchedAt ?? x.refreshedAt)?.getTime() ?? 0) < cutoff;
  const videos = (await ctx.store.videos.find()).filter(stale).slice(0, 50);
  for (const video of videos) await refreshVideo(ctx, video);
  const playlists = (await ctx.store.ytPlaylists.find()).filter(stale).slice(0, 20);
  for (const playlist of playlists) await refreshPlaylist(ctx, playlist);
  return { videos: videos.length, playlists: playlists.length };
}
