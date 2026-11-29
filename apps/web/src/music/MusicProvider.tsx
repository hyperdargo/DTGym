// App-wide player. Lives above the router so playback survives page/exercise navigation.
// Library tracks use an <audio> element + the Media Session API (browser lock-screen/hardware keys).
// YouTube playlists use the official embedded player; we never control its ads.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { currentTrack, cycleRepeat, emptyQueue, loadQueue, next, previous, toggleShuffle, type QueueState, type QueueTrack } from '@gym/ui-core';
import { api, type Playback, type Track } from '../api';

interface MusicApi {
  readonly queue: QueueState;
  readonly playing: boolean;
  readonly time: number;
  readonly duration: number;
  readonly volume: number;
  readonly youtubePlaylistId: string | null;
  readonly error: string | null;
  playTracks(tracks: readonly Track[], start?: number): Promise<void>;
  playPlaylist(playlistId: string): Promise<void>;
  playYouTube(youtubePlaylistId: string): void;
  toggle(): void;
  pause(): void;
  skip(): void;
  back(): void;
  seek(seconds: number): void;
  setVolume(v: number): void;
  shuffle(): void;
  repeat(): void;
  stop(): void;
}

const Ctx = createContext<MusicApi | null>(null);

export function useMusic(): MusicApi {
  const value = useContext(Ctx);
  if (!value) throw new Error('useMusic outside MusicProvider');
  return value;
}

async function toQueueTracks(tracks: readonly Track[]): Promise<QueueTrack[]> {
  return Promise.all(tracks.map(async (t) => {
    const s = await api.get<{ url: string }>(`/api/music/tracks/${t.id}/stream-url`);
    return { id: t.id, title: t.title, artist: t.artist, url: api.mediaUrl(s.url) };
  }));
}

export function MusicProvider({ children }: { readonly children: ReactNode }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [queue, setQueue] = useState<QueueState>(emptyQueue);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVol] = useState(0.8);
  const [youtubePlaylistId, setYt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!audio.current && typeof Audio !== 'undefined') audio.current = new Audio();
  const track = currentTrack(queue);

  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    const onTime = () => setTime(el.currentTime);
    const onMeta = () => setDuration(el.duration || 0);
    const onEnd = () => setQueue((q) => next(q, true));
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onError = () => setError('This track could not be played.');
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('loadedmetadata', onMeta);
    el.addEventListener('ended', onEnd);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('error', onError);
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('loadedmetadata', onMeta);
      el.removeEventListener('ended', onEnd);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('error', onError);
    };
  }, []);

  // Load the current track whenever the queue position changes.
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    if (!track) {
      if (!el.paused) el.pause();
      return;
    }
    if (el.src !== track.url) {
      el.src = track.url;
      setError(null);
      void el.play().catch(() => setPlaying(false));
      void api.post(`/api/music/plays/${track.id}`).catch(() => undefined);
    }
  }, [track]);

  useEffect(() => {
    if (audio.current) audio.current.volume = volume;
  }, [volume]);

  const pause = useCallback(() => audio.current?.pause(), []);
  const toggle = useCallback(() => {
    const el = audio.current;
    if (!el || !track) return;
    if (el.paused) void el.play();
    else el.pause();
  }, [track]);
  const skip = useCallback(() => setQueue((q) => next(q)), []);
  const back = useCallback(() => {
    const el = audio.current;
    if (el && el.currentTime > 3) el.currentTime = 0;
    else setQueue((q) => previous(q));
  }, []);

  // Browser media session: lock screen / keyboard media keys / headset buttons.
  useEffect(() => {
    if (!('mediaSession' in navigator) || !track) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist, album: 'Gym Library' });
    navigator.mediaSession.setActionHandler('play', toggle);
    navigator.mediaSession.setActionHandler('pause', pause);
    navigator.mediaSession.setActionHandler('nexttrack', skip);
    navigator.mediaSession.setActionHandler('previoustrack', back);
  }, [track, toggle, pause, skip, back]);

  const value = useMemo<MusicApi>(() => ({
    queue, playing, time, duration, volume, youtubePlaylistId, error,
    async playTracks(tracks, start = 0) {
      setYt(null);
      try {
        const qt = await toQueueTracks(tracks);
        setQueue((q) => loadQueue(q, qt, start));
      } catch {
        setError('Could not load these tracks.');
      }
    },
    async playPlaylist(playlistId) {
      const pb = await api.get<{ queue: Playback[]; tracks: Track[] }>(`/api/music/playlists/${playlistId}/playback`);
      const yt = pb.queue.find((p): p is Extract<Playback, { kind: 'youtube-embed' }> => p.kind === 'youtube-embed');
      if (pb.tracks.length) await this.playTracks(pb.tracks);
      else if (yt) this.playYouTube(yt.youtubePlaylistId);
    },
    playYouTube(id) {
      audio.current?.pause();
      setQueue(emptyQueue);
      setYt(id);
    },
    toggle, pause, skip, back,
    seek(seconds) {
      if (audio.current) audio.current.currentTime = seconds;
    },
    setVolume: (v) => setVol(Math.min(1, Math.max(0, v))),
    shuffle: () => setQueue((q) => toggleShuffle(q)),
    repeat: () => setQueue((q) => cycleRepeat(q)),
    stop() {
      audio.current?.pause();
      setQueue(emptyQueue);
      setYt(null);
    },
  }), [queue, playing, time, duration, volume, youtubePlaylistId, error, toggle, pause, skip, back]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
