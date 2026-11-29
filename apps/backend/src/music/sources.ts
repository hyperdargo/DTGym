// Extensible music-source registry. New licensed services implement MusicSource and register here.
import type { Actor } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import type { PlaylistItem } from '../store/media-types.js';
import { streamUrl } from './music-service.js';

export type Playback =
  | { readonly kind: 'native-stream'; readonly url: string; readonly mimeType: string; readonly backgroundPlayback: true; readonly offline: true }
  | { readonly kind: 'youtube-embed'; readonly youtubePlaylistId: string; readonly backgroundPlayback: false; readonly offline: false; readonly notice: string };

export interface MusicSource {
  readonly id: PlaylistItem['source'];
  readonly label: string;
  readonly supportsOffline: boolean;
  readonly supportsBackground: boolean;
  resolve(ctx: AppContext, actor: Actor, item: PlaylistItem): Promise<Playback[]>;
}

export const YOUTUBE_NOTICE =
  'Played with the official YouTube player. YouTube controls ads, availability and background playback; this app does not block, skip or alter them.';

const library: MusicSource = {
  id: 'library',
  label: 'Gym library (owned / licensed)',
  supportsOffline: true,
  supportsBackground: true,
  async resolve(ctx, actor, item) {
    if (item.source !== 'library') return [];
    const s = await streamUrl(ctx, actor, item.trackId, 'stream');
    return [{ kind: 'native-stream', url: s.url, mimeType: s.mimeType, backgroundPlayback: true, offline: true }];
  },
};

const youtube: MusicSource = {
  id: 'youtube',
  label: 'YouTube (official player)',
  supportsOffline: false,
  supportsBackground: false,
  async resolve(ctx, _actor, item) {
    if (item.source !== 'youtube') return [];
    const playlist = await ctx.store.ytPlaylists.get(item.playlistRef);
    if (!playlist || playlist.status === 'private' || playlist.status === 'deleted' || playlist.status === 'unavailable') return [];
    return [{ kind: 'youtube-embed', youtubePlaylistId: playlist.youtubePlaylistId, backgroundPlayback: false, offline: false, notice: YOUTUBE_NOTICE }];
  },
};

export const MUSIC_SOURCES: readonly MusicSource[] = [library, youtube];

export async function resolvePlaylist(ctx: AppContext, actor: Actor, items: readonly PlaylistItem[]): Promise<Playback[]> {
  const resolved = await Promise.all(items.map(async (item) => {
    const source = MUSIC_SOURCES.find((s) => s.id === item.source);
    return source ? source.resolve(ctx, actor, item).catch(() => []) : [];
  }));
  return resolved.flat();
}
