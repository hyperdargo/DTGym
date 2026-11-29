import { assertSameGym, isAdmin, type Actor } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { newId, signMediaToken } from '../lib/crypto.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { MUSIC_CATEGORIES, type MusicCategory, type MusicPlaylist, type MusicPrefs, type PlaylistItem, type Track } from '../store/media-types.js';
import { MAX_GYM_LIBRARY_BYTES, MAX_TRACK_BYTES, MIME_BY_KIND, sniffAudio } from './audio-files.js';

const STREAM_TTL_MS = 6 * 3600 * 1000;
const MAX_RECENT = 50;
const MAX_DOWNLOADS_PER_MEMBER = 300;

export interface UploadInput {
  readonly title: string;
  readonly artist: string;
  readonly category: MusicCategory;
  readonly license: 'owned' | 'licensed';
  readonly licenseNote: string;
  readonly durationSec: number | null;
  readonly data: Buffer;
}

export async function uploadTrack(ctx: AppContext, actor: Actor, input: UploadInput): Promise<Track> {
  if (!isAdmin(actor)) throw forbidden('Only gym admins can upload to the music library.');
  if (input.data.length > MAX_TRACK_BYTES) throw badRequest('File is larger than the 50 MB limit.');
  const kind = sniffAudio(input.data.subarray(0, 16));
  if (!kind) throw badRequest('Unsupported audio. Upload MP3, AAC, FLAC or OGG files you own or have licensed.');
  const used = (await ctx.store.tracks.find({ gymId: actor.gymId })).reduce((acc, t) => acc + t.sizeBytes, 0);
  if (used + input.data.length > MAX_GYM_LIBRARY_BYTES) throw badRequest('The gym music library storage limit has been reached.');
  const id = newId();
  const storageKey = `tracks/${actor.gymId}/${id}.${kind}`;
  await ctx.storage.put(storageKey, input.data);
  return ctx.store.tracks.insert({
    id, gymId: actor.gymId, title: input.title, artist: input.artist, category: input.category,
    durationSec: input.durationSec, mimeType: MIME_BY_KIND[kind], sizeBytes: input.data.length, storageKey,
    license: input.license, licenseNote: input.licenseNote, uploadedBy: actor.id, createdAt: ctx.now(),
  });
}

export async function deleteTrack(ctx: AppContext, actor: Actor, trackId: string): Promise<void> {
  if (!isAdmin(actor)) throw forbidden();
  const track = await loadTrack(ctx, actor, trackId);
  await ctx.storage.remove(track.storageKey);
  await ctx.store.tracks.remove(track.id);
}

export async function loadTrack(ctx: AppContext, actor: Actor, trackId: string): Promise<Track> {
  const track = await ctx.store.tracks.get(trackId);
  if (!track) throw notFound('Track');
  assertSameGym(actor, track.gymId);
  return track;
}

export async function searchTracks(ctx: AppContext, actor: Actor, query: { q?: string; category?: string }): Promise<Track[]> {
  const q = query.q?.trim().toLowerCase();
  return (await ctx.store.tracks.find({ gymId: actor.gymId }))
    .filter((t) => !query.category || t.category === query.category)
    .filter((t) => !q || `${t.title} ${t.artist}`.toLowerCase().includes(q))
    .sort((a, b) => a.title.localeCompare(b.title));
}

export const categories = () => MUSIC_CATEGORIES;

/** Signed, expiring URL for streaming (and offline download) of a library track. */
export async function streamUrl(ctx: AppContext, actor: Actor, trackId: string, purpose: 'stream' | 'download') {
  const track = await loadTrack(ctx, actor, trackId);
  if (purpose === 'download') {
    const grants = await ctx.store.downloads.find({ memberId: actor.id });
    if (!grants.some((g) => g.trackId === track.id)) {
      if (grants.length >= MAX_DOWNLOADS_PER_MEMBER) throw badRequest('Offline download limit reached. Remove some downloads first.');
      await ctx.store.downloads.insert({ id: newId(), memberId: actor.id, trackId: track.id, at: ctx.now() });
    }
  }
  const expiresAt = ctx.now().getTime() + STREAM_TTL_MS;
  const token = signMediaToken(`track:${track.id}`, actor.id, expiresAt, ctx.env.JWT_SECRET);
  return { url: `/api/media/tracks/${track.id}/audio?token=${token}`, expiresAt: new Date(expiresAt).toISOString(), mimeType: track.mimeType, sizeBytes: track.sizeBytes };
}

export async function releaseDownload(ctx: AppContext, actor: Actor, trackId: string): Promise<void> {
  await ctx.store.downloads.removeWhere({ memberId: actor.id, trackId });
}

// ---- Playlists -------------------------------------------------------------------------------

export interface PlaylistInput {
  readonly name: string;
  readonly category: MusicCategory | null;
  readonly workoutFocus: string | null;
  readonly shared: boolean;
  readonly items: readonly PlaylistItem[];
}

async function validateItems(ctx: AppContext, actor: Actor, items: readonly PlaylistItem[]): Promise<void> {
  for (const item of items) {
    if (item.source === 'library') {
      await loadTrack(ctx, actor, item.trackId);
    } else {
      const yt = await ctx.store.ytPlaylists.get(item.playlistRef);
      if (!yt || yt.gymId !== actor.gymId) throw badRequest('Unknown YouTube playlist in items.');
    }
  }
}

export async function createPlaylist(ctx: AppContext, actor: Actor, input: PlaylistInput): Promise<MusicPlaylist> {
  if (input.shared && !isAdmin(actor) && actor.role !== 'TRAINER') throw forbidden('Only staff can publish gym-wide playlists.');
  await validateItems(ctx, actor, input.items);
  return ctx.store.musicPlaylists.insert({ id: newId(), gymId: actor.gymId, ownerId: actor.id, ...input, createdAt: ctx.now() });
}

export async function updatePlaylist(ctx: AppContext, actor: Actor, playlistId: string, patch: Partial<PlaylistInput>): Promise<MusicPlaylist> {
  const playlist = await ctx.store.musicPlaylists.get(playlistId);
  if (!playlist) throw notFound('Playlist');
  if (playlist.ownerId !== actor.id && !(isAdmin(actor) && playlist.gymId === actor.gymId)) throw forbidden();
  if (patch.items) await validateItems(ctx, actor, patch.items);
  return ctx.store.musicPlaylists.update(playlist.id, patch);
}

export async function visiblePlaylists(ctx: AppContext, actor: Actor): Promise<MusicPlaylist[]> {
  return (await ctx.store.musicPlaylists.find({ gymId: actor.gymId })).filter((p) => p.shared || p.ownerId === actor.id);
}

// ---- Preferences, favorites, recents -----------------------------------------------------------

const defaultPrefs = (memberId: string): MusicPrefs => ({
  id: memberId, playlistByFocus: {}, offerOnWorkoutStart: true, lastWorkoutPlaylistId: null, favorites: [], recent: [], offlineAutoCleanupDays: 30,
});

export async function getPrefs(ctx: AppContext, memberId: string): Promise<MusicPrefs> {
  return (await ctx.store.musicPrefs.get(memberId)) ?? defaultPrefs(memberId);
}

export async function updatePrefs(ctx: AppContext, memberId: string, patch: Partial<Omit<MusicPrefs, 'id'>>): Promise<MusicPrefs> {
  const next = { ...(await getPrefs(ctx, memberId)), ...patch };
  return ctx.store.musicPrefs.upsert(next);
}

export async function toggleFavorite(ctx: AppContext, actor: Actor, trackId: string): Promise<MusicPrefs> {
  await loadTrack(ctx, actor, trackId);
  const prefs = await getPrefs(ctx, actor.id);
  const favorites = prefs.favorites.includes(trackId) ? prefs.favorites.filter((id) => id !== trackId) : [...prefs.favorites, trackId];
  return updatePrefs(ctx, actor.id, { favorites });
}

export async function recordPlay(ctx: AppContext, actor: Actor, trackId: string): Promise<MusicPrefs> {
  await loadTrack(ctx, actor, trackId);
  const prefs = await getPrefs(ctx, actor.id);
  const recent = [{ trackId, at: ctx.now().toISOString() }, ...prefs.recent.filter((r) => r.trackId !== trackId)].slice(0, MAX_RECENT);
  return updatePrefs(ctx, actor.id, { recent });
}

/** Called when a workout starts: offers the member's playlist for that day's focus. */
export async function workoutMusicOffer(ctx: AppContext, actor: Actor, focus: string) {
  const prefs = await getPrefs(ctx, actor.id);
  if (!prefs.offerOnWorkoutStart) return { offer: false as const };
  const playlists = await visiblePlaylists(ctx, actor);
  const preferredId = prefs.playlistByFocus[focus] ?? prefs.lastWorkoutPlaylistId;
  const playlist = playlists.find((p) => p.id === preferredId)
    ?? playlists.find((p) => p.workoutFocus === focus && p.ownerId === actor.id)
    ?? playlists.find((p) => p.workoutFocus === focus)
    ?? playlists.find((p) => p.shared && p.category === 'Workout Motivation');
  return playlist ? { offer: true as const, playlist, remembered: playlist.id === preferredId } : { offer: false as const };
}

export async function rememberWorkoutPlaylist(ctx: AppContext, actor: Actor, focus: string, playlistId: string): Promise<MusicPrefs> {
  const playlist = (await visiblePlaylists(ctx, actor)).find((p) => p.id === playlistId);
  if (!playlist) throw notFound('Playlist');
  const prefs = await getPrefs(ctx, actor.id);
  return updatePrefs(ctx, actor.id, { playlistByFocus: { ...prefs.playlistByFocus, [focus]: playlistId }, lastWorkoutPlaylistId: playlistId });
}
