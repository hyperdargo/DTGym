// Official YouTube IFrame Player API only. We never alter the player, its ads or its controls.
import { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, options: Record<string, unknown>) => YtPlayer; PlayerState: Record<string, number> };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface YtPlayer {
  destroy(): void;
  pauseVideo(): void;
  playVideo(): void;
  nextVideo(): void;
  previousVideo(): void;
}

let loader: Promise<void> | null = null;

export function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (loader) return loader;
  loader = new Promise<void>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => {
      loader = null;
      reject(new Error('YouTube player could not be loaded'));
    };
    document.head.appendChild(script);
  });
  return loader;
}

/** Maps IFrame API error codes to plain-language messages. */
export function youtubeErrorMessage(code: number): string {
  switch (code) {
    case 2: return 'This video link is invalid.';
    case 5: return 'This video cannot be played in this browser.';
    case 100: return 'This video was removed or made private.';
    case 101:
    case 150: return 'The owner does not allow this video to be played outside YouTube.';
    default: return 'This video is unavailable right now.';
  }
}

/** Unplayable playlist items skipped in a row before the player shows the error. */
export const MAX_PLAYLIST_SKIPS = 5;

export const YOUTUBE_NOTICE = 'Played with the official YouTube player. YouTube controls ads and availability.';

export interface YouTubeEmbedProps {
  readonly videoId?: string;
  readonly playlistId?: string;
  readonly title: string;
  readonly onReady?: (player: YtPlayer) => void;
  /** Start playing as soon as the player is ready (only after a user tap; browsers block it otherwise). */
  readonly autoplay?: boolean;
}

export function YouTubeEmbed({ videoId, playlistId, title, onReady, autoplay = false }: YouTubeEmbedProps) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    let player: YtPlayer | null = null;
    let cancelled = false;
    let skipped = 0;
    setState('loading');
    loadYouTubeIframeApi()
      .then(() => {
        if (cancelled || !host.current || !window.YT) return;
        const target = document.createElement('div');
        host.current.replaceChildren(target);
        player = new window.YT.Player(target, {
          videoId,
          host: 'https://www.youtube-nocookie.com',
          playerVars: { controls: 1, rel: 0, playsinline: 1, autoplay: autoplay ? 1 : 0, ...(playlistId ? { listType: 'playlist', list: playlistId } : {}) },
          events: {
            onReady: () => {
              setState('ready');
              if (player && autoplay) player.playVideo();
              if (player) onReady?.(player);
            },
            onError: (e: { data: number }) => {
              // In a playlist, one video the owner won't allow outside YouTube shouldn't end the
              // music: move on to the next item (a few times at most), like YouTube itself does.
              if (playlistId && player && skipped < MAX_PLAYLIST_SKIPS) {
                skipped++;
                player.nextVideo();
                return;
              }
              setState('error');
              setError(youtubeErrorMessage(e.data));
            },
            onStateChange: (e: { data: number }) => {
              if (e.data === 1) skipped = 0; // playing again
            },
          },
        });
      })
      .catch((e: Error) => {
        setState('error');
        setError(e.message);
      });
    return () => {
      cancelled = true;
      player?.destroy();
    };
  }, [videoId, playlistId, onReady, autoplay]);

  return (
    <figure className="yt">
      <div className="yt-frame" aria-label={title} aria-busy={state === 'loading'}>
        <div ref={host} className="yt-host" />
        {state === 'loading' && <div className="yt-overlay">Loading video…</div>}
        {state === 'error' && <div className="yt-overlay yt-error" role="alert">{error}</div>}
      </div>
      <figcaption className="yt-note">{YOUTUBE_NOTICE}</figcaption>
    </figure>
  );
}
