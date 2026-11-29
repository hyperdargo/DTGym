// Platform workout-music playlists: public YouTube playlists, so every gym has motivating music out
// of the box without uploading tracks or a YouTube Data API key. Playback is always the official
// YouTube player.
//
// Each ID was verified on 2026-11-29 by loading it in the real IFrame player (as the app does) and
// requiring onReady with a non-empty playlist and no error. oEmbed alone is not enough: it only
// proves the playlist page exists, not that its videos may be embedded (error 150).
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
  { youtubePlaylistId: 'PLS4vRQm3IAtFDLA0pVmJbpaibvkyf4tP5', name: 'Insane Workout', category: 'Heavy Lifting' },
  { youtubePlaylistId: 'PLRBp0Fe2GpgklJUWqAx_Yq2-yVjEfDVae', name: 'NCS Workout', category: 'Electronic' },
  { youtubePlaylistId: 'PLSd41Z-zuQw4zGsRRsiJYjEwTD4Zhd2Vg', name: 'Gym Phonk', category: 'Electronic' },
  { youtubePlaylistId: 'PLC1og_v3eb4jNFEE9iuFNdLCQmYhZRNvt', name: 'Trap Workout', category: 'Hip-Hop' },
  { youtubePlaylistId: 'PLChOO_ZAB22WGGOfJOGk1XpdAaFCuXcdD', name: 'EDM Cardio', category: 'Cardio' },
  { youtubePlaylistId: 'PLrZGoH1tnNfAYb1_TO_KfAZT-mBUEcDii', name: 'Running Music', category: 'Running' },
  { youtubePlaylistId: 'PLrxcNWZXdQ2kQg3u2taZN4lPomftEcJLq', name: 'NEFFEX Workout', category: 'Workout Motivation' },
  { youtubePlaylistId: 'PLM0vQkpSVcxTkvXEXCU8ZHuuMeMfm7EVl', name: 'Clean Workout Music', category: 'Workout Motivation' },
  { youtubePlaylistId: 'PLBWZKm-dhAC7ZZ0EI-XWhwQNsvKi06hDw', name: 'Bollywood Gym Songs', category: 'Workout Motivation' },
  { youtubePlaylistId: 'PLhjlj36mOhgPpE11v57Bwf6H9pQoPnrsp', name: 'Punjabi Gym Songs', category: 'Workout Motivation' },
];

/** Earlier defaults whose videos turned out not to be embeddable; removed from every gym. */
export const RETIRED_MUSIC_PLAYLISTS: readonly string[] = [
  'PLvUrtI1UFRjHHdov8w04I3jiZEm4ZEUDd', 'PLChOO_ZAB22Uq8Lmi0JqcgQBtTdWXKG0q', 'PL-FvsdtT_PICePSvo7yaxIEoFvlxjQft9',
  'PLlvqmsYqDoJcXHSh1fLQltX3tW3DzvWAb', 'PLSIMBKpRunwHb_PbtETW0t3wS36elyhz1', 'PLf_ANWupyE3bhSLCyaRhSoRnj3QbOhzXn',
];

export const PLATFORM_OWNER = 'platform';

/** Removes retired platform playlists (only ones the platform added; member/admin picks stay). */
async function retire(ctx: AppContext, gymId: string): Promise<number> {
  let removed = 0;
  const platformYt = (await ctx.store.ytPlaylists.find({ gymId, ownerId: PLATFORM_OWNER }))
    .filter((p) => RETIRED_MUSIC_PLAYLISTS.includes(p.youtubePlaylistId));
  if (platformYt.length === 0) return 0;
  const refs = new Set(platformYt.map((p) => p.id));
  for (const list of await ctx.store.musicPlaylists.find({ gymId, ownerId: PLATFORM_OWNER })) {
    if (list.items.some((i) => i.source === 'youtube' && refs.has(i.playlistRef))) await ctx.store.musicPlaylists.remove(list.id);
  }
  for (const p of platformYt) { await ctx.store.ytPlaylists.remove(p.id); removed++; }
  return removed;
}

/** Adds each default playlist to every gym once (as a shared gym playlist) and retires bad ones. Idempotent. */
export async function ensureDefaultMusic(ctx: AppContext): Promise<number> {
  let added = 0;
  for (const gym of await ctx.store.gyms.find()) {
    await retire(ctx, gym.id);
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
