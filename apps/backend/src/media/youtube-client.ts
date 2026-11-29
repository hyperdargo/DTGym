// Server-side YouTube metadata. Data API v3 when YOUTUBE_API_KEY is set (quota-tracked);
// otherwise the public oEmbed endpoint (no key, title/thumbnail only, no playlist items).
import type { AppContext } from '../core/context.js';
import type { VideoStatus, YoutubePlaylistItem } from '../store/media-types.js';
import { playlistUrl, thumbnailFor, watchUrl } from './youtube-ids.js';

const DATA_API = 'https://www.googleapis.com/youtube/v3';
const OEMBED = 'https://www.youtube.com/oembed';
const QUOTA_SAFETY = 0.9; // stop at 90% of the daily quota

export interface VideoMeta {
  readonly status: VideoStatus;
  readonly title: string;
  readonly description: string;
  readonly thumbnailUrl: string;
  readonly channelTitle: string;
  readonly durationSec: number | null;
  readonly embeddable: boolean | null;
  readonly source: 'data-api' | 'oembed';
}

export interface PlaylistMeta {
  readonly status: VideoStatus;
  readonly title: string;
  readonly thumbnailUrl: string;
  readonly items: readonly YoutubePlaylistItem[];
  readonly itemsKnown: boolean;
  readonly source: 'data-api' | 'oembed';
}

export function parseIsoDuration(iso: string): number | null {
  const m = iso.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return null;
  const [, d, h, min, s] = m.map((v) => Number(v ?? 0));
  return (d ?? 0) * 86400 + (h ?? 0) * 3600 + (min ?? 0) * 60 + (s ?? 0);
}

const today = (ctx: AppContext) => ctx.now().toISOString().slice(0, 10);

export async function quotaStatus(ctx: AppContext) {
  const day = await ctx.store.quota.get(today(ctx));
  const used = day?.unitsUsed ?? 0;
  return { date: today(ctx), used, limit: ctx.env.YOUTUBE_DAILY_QUOTA, exhausted: used >= ctx.env.YOUTUBE_DAILY_QUOTA * QUOTA_SAFETY };
}

async function spendQuota(ctx: AppContext, units: number): Promise<boolean> {
  const status = await quotaStatus(ctx);
  if (status.exhausted) return false;
  await ctx.store.quota.upsert({ id: status.date, unitsUsed: status.used + units });
  return true;
}

async function getJson(ctx: AppContext, url: string): Promise<{ status: number; json: Record<string, unknown> | null }> {
  try {
    const res = await ctx.fetchImpl(url, { signal: AbortSignal.timeout(10000) });
    const json = res.ok ? ((await res.json()) as Record<string, unknown>) : null;
    return { status: res.status, json };
  } catch {
    return { status: 0, json: null };
  }
}

const dataApiEnabled = (ctx: AppContext) => Boolean(ctx.env.YOUTUBE_API_KEY);

async function oembed(ctx: AppContext, url: string, fallbackThumb: string): Promise<{ status: VideoStatus; title: string; thumbnailUrl: string; channelTitle: string }> {
  const res = await getJson(ctx, `${OEMBED}?format=json&url=${encodeURIComponent(url)}`);
  if (res.json) return { status: 'available', title: String(res.json.title ?? ''), thumbnailUrl: String(res.json.thumbnail_url ?? fallbackThumb), channelTitle: String(res.json.author_name ?? '') };
  const status: VideoStatus = res.status === 401 || res.status === 403 ? 'private' : res.status === 404 || res.status === 400 ? 'unavailable' : 'unknown';
  return { status, title: '', thumbnailUrl: fallbackThumb, channelTitle: '' };
}

export async function fetchVideoMeta(ctx: AppContext, videoId: string): Promise<VideoMeta> {
  if (dataApiEnabled(ctx) && (await spendQuota(ctx, 1))) {
    const res = await getJson(ctx, `${DATA_API}/videos?part=snippet,contentDetails,status&id=${videoId}&key=${ctx.env.YOUTUBE_API_KEY}`);
    if (res.json) {
      const item = (res.json.items as Record<string, any>[] | undefined)?.[0];
      if (!item) return { status: 'deleted', title: '', description: '', thumbnailUrl: thumbnailFor(videoId), channelTitle: '', durationSec: null, embeddable: null, source: 'data-api' };
      const privacy = item.status?.privacyStatus as string | undefined;
      return {
        status: privacy === 'private' ? 'private' : item.status?.uploadStatus === 'processed' || item.status?.uploadStatus === undefined ? 'available' : 'unavailable',
        title: String(item.snippet?.title ?? ''),
        description: String(item.snippet?.description ?? '').slice(0, 2000),
        thumbnailUrl: String(item.snippet?.thumbnails?.high?.url ?? thumbnailFor(videoId)),
        channelTitle: String(item.snippet?.channelTitle ?? ''),
        durationSec: parseIsoDuration(String(item.contentDetails?.duration ?? '')),
        embeddable: typeof item.status?.embeddable === 'boolean' ? item.status.embeddable : null,
        source: 'data-api',
      };
    }
  }
  const o = await oembed(ctx, watchUrl(videoId), thumbnailFor(videoId));
  return { ...o, description: '', durationSec: null, embeddable: o.status === 'available' ? true : null, source: 'oembed' };
}

export async function fetchPlaylistMeta(ctx: AppContext, playlistId: string): Promise<PlaylistMeta> {
  if (dataApiEnabled(ctx) && (await spendQuota(ctx, 2))) {
    const head = await getJson(ctx, `${DATA_API}/playlists?part=snippet,status&id=${playlistId}&key=${ctx.env.YOUTUBE_API_KEY}`);
    const meta = (head.json?.items as Record<string, any>[] | undefined)?.[0];
    if (head.json && !meta) return { status: 'unavailable', title: '', thumbnailUrl: '', items: [], itemsKnown: true, source: 'data-api' };
    if (meta) {
      const list = await getJson(ctx, `${DATA_API}/playlistItems?part=snippet,status&maxResults=50&playlistId=${playlistId}&key=${ctx.env.YOUTUBE_API_KEY}`);
      const items = ((list.json?.items as Record<string, any>[] | undefined) ?? [])
        .filter((i) => i.status?.privacyStatus !== 'private' && i.snippet?.title !== 'Deleted video' && i.snippet?.title !== 'Private video')
        .map((i, index) => ({ youtubeId: String(i.snippet?.resourceId?.videoId ?? ''), title: String(i.snippet?.title ?? ''), thumbnailUrl: String(i.snippet?.thumbnails?.medium?.url ?? ''), position: index }))
        .filter((i) => i.youtubeId);
      return { status: 'available', title: String(meta.snippet?.title ?? ''), thumbnailUrl: String(meta.snippet?.thumbnails?.high?.url ?? ''), items, itemsKnown: Boolean(list.json), source: 'data-api' };
    }
  }
  const o = await oembed(ctx, playlistUrl(playlistId), '');
  return { status: o.status, title: o.title, thumbnailUrl: o.thumbnailUrl, items: [], itemsKnown: false, source: 'oembed' };
}

export interface SearchHit {
  readonly youtubeId: string;
  readonly title: string;
  readonly channelTitle: string;
}

/** search.list costs 100 units; only embeddable, safe-search results. Returns [] when disabled or out of quota. */
export async function searchVideos(ctx: AppContext, query: string, max = 4): Promise<SearchHit[]> {
  if (!dataApiEnabled(ctx) || !(await spendQuota(ctx, 100))) return [];
  const params = new URLSearchParams({
    part: 'snippet', type: 'video', videoEmbeddable: 'true', safeSearch: 'strict', maxResults: String(max), q: query, key: ctx.env.YOUTUBE_API_KEY,
  });
  const res = await getJson(ctx, `${DATA_API}/search?${params.toString()}`);
  const items = (res.json?.items as Record<string, any>[] | undefined) ?? [];
  return items
    .map((i) => ({ youtubeId: String(i.id?.videoId ?? ''), title: String(i.snippet?.title ?? ''), channelTitle: String(i.snippet?.channelTitle ?? '') }))
    .filter((h) => /^[A-Za-z0-9_-]{11}$/.test(h.youtubeId));
}
