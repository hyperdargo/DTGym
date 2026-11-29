import { describe, expect, it } from 'vitest';
import { currentTrack, cycleRepeat, emptyQueue, enqueue, jumpTo, loadQueue, next, previous, toggleShuffle, type QueueTrack } from '../src/queue';
import { formatTime } from '../src/format';
import { youtubeErrorMessage } from '../src/youtube';

const t = (id: string): QueueTrack => ({ id, title: id, artist: 'a', url: `u/${id}` });
const tracks = ['a', 'b', 'c'].map(t);
const seeded = () => {
  let x = 0.3;
  return () => (x = (x * 9301 + 0.49297) % 1);
};

describe('play queue', () => {
  it('loads, advances, and stops at the end with repeat off', () => {
    let q = loadQueue(emptyQueue, tracks, 1);
    expect(currentTrack(q)?.id).toBe('b');
    q = next(q);
    expect(currentTrack(q)?.id).toBe('c');
    expect(next(q)).toBe(q); // manual skip at the end stays
    expect(next(q, true).position).toBe(-1); // track ended → stop
  });

  it('repeat all wraps both ways; repeat one replays on auto-advance only', () => {
    let q = cycleRepeat(loadQueue(emptyQueue, tracks, 2)); // all
    expect(q.repeat).toBe('all');
    expect(currentTrack(next(q))?.id).toBe('a');
    expect(currentTrack(previous(loadQueue(q, tracks, 0)))?.id).toBe('c');
    q = cycleRepeat(q); // one
    expect(next(q, true)).toBe(q);
    expect(currentTrack(next(q))?.id).toBe('a');
    expect(cycleRepeat(q).repeat).toBe('off');
  });

  it('shuffle keeps the current track playing and covers every track once', () => {
    const q = toggleShuffle(loadQueue(emptyQueue, tracks, 1), seeded());
    expect(currentTrack(q)?.id).toBe('b');
    expect([...q.order].sort()).toEqual([0, 1, 2]);
    const off = toggleShuffle(q);
    expect(off.order).toEqual([0, 1, 2]);
    expect(currentTrack(off)?.id).toBe('b');
  });

  it('enqueue, jump and empty handling', () => {
    let q = enqueue(emptyQueue, t('x'));
    expect(currentTrack(q)?.id).toBe('x');
    q = enqueue(q, t('y'));
    expect(currentTrack(jumpTo(q, 'y'))?.id).toBe('y');
    expect(jumpTo(q, 'nope')).toBe(q);
    expect(loadQueue(q, []).position).toBe(-1);
    expect(previous(emptyQueue)).toBe(emptyQueue);
    expect(next(emptyQueue)).toBe(emptyQueue);
    expect(previous(loadQueue(emptyQueue, tracks, 0)).position).toBe(0);
  });
});

describe('formatting + YouTube errors', () => {
  it('formats times and maps IFrame error codes', () => {
    expect(formatTime(125)).toBe('2:05');
    expect(formatTime(Number.NaN)).toBe('0:00');
    expect(youtubeErrorMessage(150)).toMatch(/does not allow/);
    expect(youtubeErrorMessage(100)).toMatch(/removed or made private/);
    expect(youtubeErrorMessage(2)).toMatch(/invalid/);
    expect(youtubeErrorMessage(5)).toMatch(/cannot be played/);
    expect(youtubeErrorMessage(999)).toMatch(/unavailable/);
  });
});
