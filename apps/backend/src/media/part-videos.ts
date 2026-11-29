// Videos per muscle part (e.g. upper chest). Order: trainer-curated for the gym → platform
// curated → cached YouTube search (backend only, 7-day cache) → gym videos for the muscle group.
// Playback is always the official embed; nothing is downloaded.
import type { Actor } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { newId } from '../lib/crypto.js';
import { badRequest, notFound } from '../lib/errors.js';
import type { PartVideo } from '../store/wellness-types.js';
import { MUSCLE_PARTS, partByKey } from '../wellness/muscle-parts.js';
import { fetchVideoMeta, searchVideos } from './youtube-client.js';
import { parseVideoId } from './youtube-ids.js';

export const SEARCH_TTL_MS = 7 * 86_400_000;
const MAX_RESULTS = 4;

export interface PartVideoView {
  readonly youtubeId: string;
  readonly title: string;
  readonly channelTitle: string;
  readonly source: 'curated' | 'search' | 'gym-library';
}

/** Platform defaults the project owner chose (verified via oEmbed when seeded). */
export const DEFAULT_PART_VIDEOS: readonly { part: string; youtubeId: string }[] = [
  { part: 'upper-chest', youtubeId: 'R2ANv-6JG3A' },
  { part: 'upper-chest', youtubeId: 'jPLdzuHckI8' },
  { part: 'mid-chest', youtubeId: '4Y2ZdHCOXok' },
  { part: 'lower-chest', youtubeId: '2z8JmcrW-As' },
  { part: 'front-delts', youtubeId: 'gzDawZwDC6Y' },
  { part: 'side-delts', youtubeId: 'XPPfnSEATJA' },
  { part: 'rear-delts', youtubeId: 'FqfYvaRgKyM' },
  { part: 'lats', youtubeId: 'SALxEARiMkw' },
  { part: 'upper-back', youtubeId: 'kBWAon7ItDw' },
  { part: 'lower-back', youtubeId: 'H8Swl1N-uis' },
  { part: 'biceps', youtubeId: 'kwG2ipFRgfo' },
  { part: 'triceps', youtubeId: 'Rc7-euA8FDI' },
  { part: 'quads', youtubeId: 'gcNh17Ckjgg' },
  { part: 'hamstrings', youtubeId: '_oyxCn2iSjU' },
  { part: 'glutes', youtubeId: 'xDmFkJxPzeM' },
  { part: 'calves', youtubeId: 'esdQSIxteQg' },
  { part: 'abs', youtubeId: 'Pr1ieGZ5atk' },
  { part: 'cardio', youtubeId: 'EZ7OkjYGhdY' },
];

export async function seedDefaultPartVideos(ctx: AppContext): Promise<number> {
  let added = 0;
  for (const d of DEFAULT_PART_VIDEOS) {
    if (await ctx.store.partVideos.findOne({ gymId: null, part: d.part, youtubeId: d.youtubeId })) continue;
    const meta = await fetchVideoMeta(ctx, d.youtubeId);
    if (meta.status === 'deleted' || meta.status === 'private' || meta.status === 'unavailable') continue;
    await ctx.store.partVideos.insert({ id: newId(), gymId: null, part: d.part, youtubeId: d.youtubeId, title: meta.title || `${partByKey(d.part)?.label ?? 'Exercise'} demo`, channelTitle: meta.channelTitle, source: 'curated', addedBy: null, fetchedAt: ctx.now() });
    added++;
  }
  return added;
}

const view = (v: Pick<PartVideo, 'youtubeId' | 'title' | 'channelTitle'>, source: PartVideoView['source']): PartVideoView =>
  ({ youtubeId: v.youtubeId, title: v.title, channelTitle: v.channelTitle, source });

export async function videosForPart(ctx: AppContext, gymId: string, partKey: string): Promise<{ part: { key: string; label: string }; videos: PartVideoView[]; searchEnabled: boolean }> {
  const part = partByKey(partKey);
  if (!part) throw notFound('Muscle part');
  const all = await ctx.store.partVideos.find({ part: part.key });
  const curated = [...all.filter((v) => v.source === 'curated' && v.gymId === gymId), ...all.filter((v) => v.source === 'curated' && v.gymId === null)];
  let searched = all.filter((v) => v.source === 'search' && ctx.now().getTime() - v.fetchedAt.getTime() < SEARCH_TTL_MS);
  const searchEnabled = Boolean(ctx.env.YOUTUBE_API_KEY);
  if (curated.length < MAX_RESULTS && searched.length === 0 && searchEnabled) {
    const hits = await searchVideos(ctx, part.query, MAX_RESULTS);
    if (hits.length > 0) {
      await ctx.store.partVideos.removeWhere({ part: part.key, source: 'search' });
      searched = await Promise.all(hits.map((h) => ctx.store.partVideos.insert({ id: newId(), gymId: null, part: part.key, ...h, source: 'search', addedBy: null, fetchedAt: ctx.now() })));
    }
  }
  const library = (await ctx.store.videos.find({ gymId }))
    .filter((v) => v.muscleGroup === part.group && (v.status === 'available' || v.status === 'unknown'))
    .map((v) => view({ youtubeId: v.youtubeId, title: v.title, channelTitle: v.channelTitle }, 'gym-library'));
  const seen = new Set<string>();
  const videos = [...curated.map((v) => view(v, 'curated')), ...searched.map((v) => view(v, 'search')), ...library]
    .filter((v) => (seen.has(v.youtubeId) ? false : (seen.add(v.youtubeId), true)))
    .slice(0, MAX_RESULTS);
  return { part: { key: part.key, label: part.label }, videos, searchEnabled };
}

/** Trainers/admins pin a video (any YouTube URL incl. Shorts) to a part for their gym. */
export async function addPartVideo(ctx: AppContext, actor: Actor, partKey: string, url: string): Promise<PartVideo> {
  if (!partByKey(partKey)) throw notFound('Muscle part');
  const youtubeId = parseVideoId(url);
  if (!youtubeId) throw badRequest('Paste a YouTube video or Shorts link.');
  const meta = await fetchVideoMeta(ctx, youtubeId);
  if (meta.status === 'deleted' || meta.status === 'private' || meta.status === 'unavailable') throw badRequest(`That video is ${meta.status} on YouTube.`);
  if (meta.embeddable === false) throw badRequest("That video's owner doesn't allow embedding.");
  return ctx.store.partVideos.insert({ id: newId(), gymId: actor.gymId, part: partKey, youtubeId, title: meta.title, channelTitle: meta.channelTitle, source: 'curated', addedBy: actor.id, fetchedAt: ctx.now() });
}

export async function removePartVideo(ctx: AppContext, actor: Actor, id: string): Promise<void> {
  const v = await ctx.store.partVideos.get(id);
  if (!v || v.gymId !== actor.gymId) throw notFound('Video');
  await ctx.store.partVideos.remove(id);
}

export async function curatedForGym(ctx: AppContext, gymId: string) {
  return (await ctx.store.partVideos.find({ gymId, source: 'curated' })).sort((a, b) => a.part.localeCompare(b.part));
}

export const partList = () => MUSCLE_PARTS.map((p) => ({ key: p.key, label: p.label, group: p.group }));
