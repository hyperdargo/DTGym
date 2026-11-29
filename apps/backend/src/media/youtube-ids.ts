// Parses YouTube URLs/ids. Only ids are stored; playback always uses the official embed.

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID = /^(PL|UU|LL|FL|RD|OL)[A-Za-z0-9_-]{10,}$/;
const ALLOWED_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtube-nocookie.com']);

function parseUrl(input: string): URL | null {
  try {
    const url = new URL(input.trim());
    return ALLOWED_HOSTS.has(url.hostname) ? url : null;
  } catch {
    return null;
  }
}

export function parseVideoId(input: string): string | null {
  const raw = input.trim();
  if (VIDEO_ID.test(raw)) return raw;
  const url = parseUrl(raw);
  if (!url) return null;
  const candidate = url.hostname === 'youtu.be'
    ? url.pathname.slice(1)
    : url.searchParams.get('v') ?? url.pathname.match(/^\/(embed|shorts|live)\/([^/?]+)/)?.[2] ?? '';
  return VIDEO_ID.test(candidate) ? candidate : null;
}

export function parsePlaylistId(input: string): string | null {
  const raw = input.trim();
  if (PLAYLIST_ID.test(raw)) return raw;
  const url = parseUrl(raw);
  const list = url?.searchParams.get('list') ?? '';
  return PLAYLIST_ID.test(list) ? list : null;
}

export const thumbnailFor = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
export const watchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`;
export const playlistUrl = (playlistId: string) => `https://www.youtube.com/playlist?list=${playlistId}`;
