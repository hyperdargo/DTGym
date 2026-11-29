export type VideoStatus = 'available' | 'unavailable' | 'private' | 'deleted' | 'unknown';

export interface YoutubeVideo {
  readonly id: string;
  readonly gymId: string;
  readonly youtubeId: string;
  readonly title: string;
  readonly description: string;
  readonly thumbnailUrl: string;
  readonly channelTitle: string;
  readonly durationSec: number | null;
  readonly embeddable: boolean | null;
  readonly status: VideoStatus;
  readonly metadataSource: 'data-api' | 'oembed' | 'manual';
  readonly metadataFetchedAt: Date | null;
  readonly muscleGroup: string;
  readonly exerciseIds: readonly string[];
  readonly addedBy: string;
  readonly createdAt: Date;
}

export interface YoutubePlaylistItem {
  readonly youtubeId: string;
  readonly title: string;
  readonly thumbnailUrl: string;
  readonly position: number;
}

export interface YoutubePlaylist {
  readonly id: string;
  readonly gymId: string;
  readonly ownerId: string;
  readonly purpose: 'exercise' | 'music';
  readonly youtubePlaylistId: string;
  readonly title: string;
  readonly thumbnailUrl: string;
  readonly items: readonly YoutubePlaylistItem[];
  readonly itemsKnown: boolean; // false when items could not be listed (no Data API key)
  readonly status: VideoStatus;
  readonly refreshedAt: Date | null;
  readonly createdAt: Date;
}

export interface QuotaDay {
  readonly id: string; // YYYY-MM-DD (Pacific time is what Google uses; we use UTC and stay conservative)
  readonly unitsUsed: number;
}

export const MUSIC_CATEGORIES = [
  'Workout Motivation', 'Heavy Lifting', 'Cardio', 'Running', 'Electronic',
  'Hip-Hop', 'Rock', 'Relaxation', 'Recovery',
] as const;
export type MusicCategory = (typeof MUSIC_CATEGORIES)[number];

export interface Track {
  readonly id: string;
  readonly gymId: string;
  readonly title: string;
  readonly artist: string;
  readonly category: MusicCategory;
  readonly durationSec: number | null;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly storageKey: string;
  readonly license: 'owned' | 'licensed';
  readonly licenseNote: string;
  readonly uploadedBy: string;
  readonly createdAt: Date;
}

export type PlaylistItem =
  | { readonly source: 'library'; readonly trackId: string }
  | { readonly source: 'youtube'; readonly playlistRef: string }; // YoutubePlaylist.id

export interface MusicPlaylist {
  readonly id: string;
  readonly gymId: string;
  readonly ownerId: string;
  readonly name: string;
  readonly category: MusicCategory | null;
  readonly workoutFocus: string | null;
  readonly shared: boolean; // gym-wide (admin-curated) vs personal
  readonly items: readonly PlaylistItem[];
  readonly createdAt: Date;
}

export interface MusicPrefs {
  readonly id: string; // memberId
  readonly playlistByFocus: Readonly<Record<string, string>>;
  readonly offerOnWorkoutStart: boolean;
  readonly lastWorkoutPlaylistId: string | null;
  readonly favorites: readonly string[]; // track ids
  readonly recent: readonly { readonly trackId: string; readonly at: string }[];
  readonly offlineAutoCleanupDays: number;
}

export interface DownloadGrant {
  readonly id: string;
  readonly memberId: string;
  readonly trackId: string;
  readonly at: Date;
}
