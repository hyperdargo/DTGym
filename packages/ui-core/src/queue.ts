// Pure, immutable play-queue logic shared by the web player (and mirrored in Kotlin on Android).

export type RepeatMode = 'off' | 'all' | 'one';

export interface QueueTrack {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly url: string;
}

export interface QueueState {
  readonly tracks: readonly QueueTrack[];
  readonly order: readonly number[]; // play order (indices into tracks)
  readonly position: number; // index into order, -1 when empty
  readonly shuffle: boolean;
  readonly repeat: RepeatMode;
}

export const emptyQueue: QueueState = { tracks: [], order: [], position: -1, shuffle: false, repeat: 'off' };

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Deterministic when given a seeded random; keeps `first` at the front. */
function shuffled(n: number, first: number, random: () => number): number[] {
  const rest = range(n).filter((i) => i !== first);
  const out = [...rest];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as number, out[i] as number];
  }
  return n ? [first, ...out] : [];
}

export function loadQueue(state: QueueState, tracks: readonly QueueTrack[], startIndex = 0, random = Math.random): QueueState {
  if (!tracks.length) return { ...state, tracks: [], order: [], position: -1 };
  const start = Math.min(Math.max(startIndex, 0), tracks.length - 1);
  const order = state.shuffle ? shuffled(tracks.length, start, random) : range(tracks.length);
  return { ...state, tracks, order, position: state.shuffle ? 0 : start };
}

export const currentTrack = (s: QueueState): QueueTrack | null =>
  s.position < 0 ? null : s.tracks[s.order[s.position] ?? -1] ?? null;

/** `auto` = track ended on its own (repeat-one replays); manual skips always advance. */
export function next(s: QueueState, auto = false): QueueState {
  if (s.position < 0) return s;
  if (auto && s.repeat === 'one') return s;
  const last = s.position >= s.order.length - 1;
  if (!last) return { ...s, position: s.position + 1 };
  if (s.repeat === 'all' || (!auto && s.repeat === 'one')) return { ...s, position: 0 };
  return auto ? { ...s, position: -1 } : s;
}

export function previous(s: QueueState): QueueState {
  if (s.position < 0) return s;
  if (s.position > 0) return { ...s, position: s.position - 1 };
  return s.repeat === 'all' ? { ...s, position: s.order.length - 1 } : s;
}

export function toggleShuffle(s: QueueState, random = Math.random): QueueState {
  const currentIdx = s.order[s.position];
  if (s.shuffle) {
    return { ...s, shuffle: false, order: range(s.tracks.length), position: currentIdx ?? -1 };
  }
  const order = currentIdx === undefined ? shuffled(s.tracks.length, 0, random) : shuffled(s.tracks.length, currentIdx, random);
  return { ...s, shuffle: true, order, position: s.tracks.length ? 0 : -1 };
}

export function cycleRepeat(s: QueueState): QueueState {
  const nextMode: Record<RepeatMode, RepeatMode> = { off: 'all', all: 'one', one: 'off' };
  return { ...s, repeat: nextMode[s.repeat] };
}

export function enqueue(s: QueueState, track: QueueTrack): QueueState {
  const tracks = [...s.tracks, track];
  const order = [...s.order, tracks.length - 1];
  return { ...s, tracks, order, position: s.position < 0 ? order.length - 1 : s.position };
}

export function jumpTo(s: QueueState, trackId: string): QueueState {
  const idx = s.tracks.findIndex((t) => t.id === trackId);
  const pos = s.order.indexOf(idx);
  return pos < 0 ? s : { ...s, position: pos };
}
