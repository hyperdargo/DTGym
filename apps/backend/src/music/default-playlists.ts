// Platform workout-music playlists: public YouTube playlists, so every gym has motivating music out
// of the box without uploading tracks or a YouTube Data API key. IDs were checked via YouTube oEmbed
// (public + embeddable) on 2026-11-29. Playback is always the official YouTube player.
import type { AppContext } from '../core/context.js';
import { newId } from '../lib/crypto.js';
import type { MusicCategory } from '../store/media-types.js';

interface DefaultPlaylist {
  readonly youtubePlaylistId: string;
  readonly name: string;
  readonly category: MusicCategory;
}

/** The first entry is the fallback offered when a workout starts and nothing else fits. */
export const DEFAULT_MUSIC_PLAYLISTS: readonly DefaultPlaylist[] = [
  { youtubePlaylistId: 'PLWEYu6iG-sMPzNA6ycWLrKrECLyRIZCiu', name: 'Gym Motivation Mix', category: 'Workout Motivation' },
  { youtubePlaylistId: 'PLvUrtI1UFRjHHdov8w04I3jiZEm4ZEUDd', name: 'Intense Workout', category: 'Heavy Lifting' },
  { youtubePlaylistId: 'PLChOO_ZAB22Uq8Lmi0JqcgQBtTdWXKG0q', name: 'Motivational Rock', category: 'Rock' },
  { youtubePlaylistId: 'PL-FvsdtT_PICePSvo7yaxIEoFvlxjQft9', name: 'Gym Phonk', category: 'Electronic' },
  { youtubePlaylistId: 'PLlvqmsYqDoJcXHSh1fLQltX3tW3DzvWAb', name: 'Hip-Hop Workout', category: 'Hip-Hop' },
  { youtubePlaylistId: 'PLChOO_ZAB22WGGOfJOGk1XpdAaFCuXcdD', name: 'EDM Cardio', category: 'Cardio' },
  { youtubePlaylistId: 'PLrZGoH1tnNfAYb1_TO_KfAZT-mBUEcDii', name: 'Running Music', category: 'Running' },
  { youtubePlaylistId: 'PLSIMBKpRunwHb_PbtETW0t3wS36elyhz1', name: 'Clean Workout Music', category: 'Workout Motivation' },
  { youtubePlaylistId: 'PLf_ANWupyE3bhSLCyaRhSoRnj3QbOhzXn', name: 'Hindi · English · Punjabi Gym Songs', category: 'Workout Motivation' },
];

export const PLATFORM_OWNER = 'platform';

/** Adds each default playlist to every gym once (as a shared gym playlist). Idempotent. */
export async function ensureDefaultMusic(ctx: AppContext): Promise<number> {
  let added = 0;
  for (const gym of await ctx.store.gyms.find()) {
    const existing = await ctx.store.ytPlaylists.find({ gymId: gym.id });
    for (const def of DEFAULT_MUSIC_PLAYLISTS) {
      if (existing.some((p) => p.youtubePlaylistId === def.youtubePlaylistId)) continue;
      const yt = await ctx.store.ytPlaylists.insert({
        id: newId(), gymId: gym.id, ownerId: PLATFORM_OWNER, purpose: 'music', youtubePlaylistId: def.youtubePlaylistId,
        title: def.name, thumbnailUrl: '', items: [], itemsKnown: false, status: 'available', refreshedAt: ctx.now(), createdAt: ctx.now(),
      });
      await ctx.store.musicPlaylists.insert({
        id: newId(), gymId: gym.id, ownerId: PLATFORM_OWNER, name: def.name, category: def.category, workoutFocus: null,
        shared: true, items: [{ source: 'youtube', playlistRef: yt.id }], createdAt: ctx.now(),
      });
      added++;
    }
  }
  return added;
}
