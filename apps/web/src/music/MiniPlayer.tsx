import { currentTrack, formatTime, YouTubeEmbed } from '@gym/ui-core';
import { useMusic } from './MusicProvider';

/** Compact floating player, usable from any screen including an active workout. */
export function MiniPlayer() {
  const m = useMusic();
  const track = currentTrack(m.queue);
  if (!track && !m.youtubePlaylistId) return null;

  if (m.youtubePlaylistId) {
    return (
      <aside className="mini" aria-label="Music player">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <span className="title">YouTube playlist</span>
          <button className="btn ghost small" onClick={m.stop} aria-label="Close player">✕</button>
        </div>
        <YouTubeEmbed playlistId={m.youtubePlaylistId} title="YouTube playlist" autoplay />
      </aside>
    );
  }

  return (
    <aside className="mini" aria-label="Music player">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div style={{ minWidth: 0 }}>
          <div className="title">{track?.title}</div>
          <div className="muted small">{track?.artist}</div>
        </div>
        <div className="controls">
          <button className="btn ghost" onClick={m.back} aria-label="Previous">⏮</button>
          <button className="btn primary" onClick={m.toggle} aria-label={m.playing ? 'Pause' : 'Play'}>{m.playing ? '❚❚' : '▶'}</button>
          <button className="btn ghost" onClick={m.skip} aria-label="Next">⏭</button>
        </div>
      </div>
      <input type="range" min={0} max={m.duration || 0} step={1} value={m.time} onChange={(e) => m.seek(Number(e.target.value))} aria-label="Seek" />
      <div className="row small muted" style={{ justifyContent: 'space-between' }}>
        <span>{formatTime(m.time)} / {formatTime(m.duration)}</span>
        <span className="row">
          <button className="btn ghost small" onClick={m.shuffle} aria-pressed={m.queue.shuffle}>Shuffle{m.queue.shuffle ? ' ✓' : ''}</button>
          <button className="btn ghost small" onClick={m.repeat}>Repeat: {m.queue.repeat}</button>
          <input type="range" min={0} max={1} step={0.05} value={m.volume} onChange={(e) => m.setVolume(Number(e.target.value))} aria-label="Volume" style={{ width: 70 }} />
        </span>
      </div>
      {m.error && <div className="error small">{m.error}</div>}
    </aside>
  );
}
