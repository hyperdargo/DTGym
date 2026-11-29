// Upload validation for the gym-owned audio library. Content is sniffed, not trusted from headers.

export const MAX_TRACK_BYTES = 50 * 1024 * 1024;
export const MAX_GYM_LIBRARY_BYTES = 5 * 1024 * 1024 * 1024;

export type AudioKind = 'mp3' | 'aac' | 'flac' | 'ogg' | 'm4a';

export const MIME_BY_KIND: Readonly<Record<AudioKind, string>> = {
  mp3: 'audio/mpeg',
  aac: 'audio/aac',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
};

/** Detects the container from magic bytes. Returns null for anything that isn't supported audio. */
export function sniffAudio(head: Buffer): AudioKind | null {
  if (head.length < 12) return null;
  const ascii = (start: number, end: number) => head.subarray(start, end).toString('latin1');
  if (ascii(0, 3) === 'ID3') return 'mp3';
  if (ascii(0, 4) === 'fLaC') return 'flac';
  if (ascii(0, 4) === 'OggS') return 'ogg';
  if (ascii(4, 8) === 'ftyp') return 'm4a';
  const b0 = head[0] ?? 0;
  const b1 = head[1] ?? 0;
  if (b0 === 0xff && (b1 & 0xf6) === 0xf0) return 'aac'; // ADTS
  if (b0 === 0xff && (b1 & 0xe0) === 0xe0) return 'mp3'; // MPEG frame sync
  return null;
}

/** Parses an HTTP Range header for a single byte range. */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | null {
  if (!header) return null;
  const match = header.match(/^bytes=(\d*)-(\d*)$/);
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;
  const start = rawStart ? Number(rawStart) : Math.max(0, size - Number(rawEnd));
  const end = rawStart && rawEnd ? Math.min(Number(rawEnd), size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : null;
}
