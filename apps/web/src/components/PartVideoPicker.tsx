import { useState } from 'react';
import { YouTubeEmbed } from '@gym/ui-core';
import { api, type PartVideos } from '../api';
import { useAsync } from './useAsync';

interface Part { key: string; label: string; group: string }

/** "Upper chest" → demo videos (trainer-picked first; official YouTube embed only). */
export function PartVideoPicker() {
  const parts = useAsync(() => api.get<Part[]>('/api/media/parts'));
  const [part, setPart] = useState('upper-chest');
  const videos = useAsync(() => api.get<PartVideos>(`/api/media/parts/${part}/videos`), [part]);
  const [index, setIndex] = useState(0);
  const current = videos.data?.videos[index] ?? videos.data?.videos[0];

  return (
    <section className="card" style={{ marginBottom: 16 }}>
      <h2>Videos by muscle part</h2>
      <div className="chips" role="tablist" aria-label="Muscle parts">
        {(parts.data ?? []).map((p) => (
          <button key={p.key} role="tab" aria-selected={p.key === part} className={`chip ${p.key === part ? 'active' : ''}`} onClick={() => { setPart(p.key); setIndex(0); }}>{p.label}</button>
        ))}
      </div>
      {videos.loading && <p className="muted">Loading…</p>}
      {videos.data && videos.data.videos.length === 0 && (
        <p className="muted">No {videos.data.part.label.toLowerCase()} video yet. Your trainer can add one{videos.data.searchEnabled ? '' : ' (automatic YouTube search is off on this server)'}.</p>
      )}
      {current && (
        <div className="part-video">
          <YouTubeEmbed key={current.youtubeId} videoId={current.youtubeId} title={current.title || videos.data?.part.label || 'Video'} />
          {(videos.data?.videos.length ?? 0) > 1 && (
            <div className="chips" style={{ marginTop: 8 }}>
              {videos.data?.videos.map((v, i) => <button key={v.youtubeId} className={`chip ${v.youtubeId === current.youtubeId ? 'active' : ''}`} onClick={() => setIndex(i)}>{v.title || `Video ${i + 1}`}</button>)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
