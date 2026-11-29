import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { YouTubeEmbed } from '@gym/ui-core';
import { api, type Exercise, type Video } from '../api';
import { CoachLink } from '../components/CoachLink';
import { useAsync } from '../components/useAsync';

const UNAVAILABLE: Record<string, string> = {
  deleted: 'This demo video was removed from YouTube.',
  private: 'This demo video is private on YouTube.',
  unavailable: 'This demo video is unavailable.',
};

export function ExerciseDetailPage() {
  const { id = '' } = useParams();
  const data = useAsync(() => api.get<{ exercise: Exercise; defaultVideoId: string | null; videos: Video[] }>(`/api/exercises/${id}/videos`), [id]);
  const [selected, setSelected] = useState<string | null>(null);
  if (data.loading) return <p className="muted">Loading…</p>;
  if (data.error || !data.data) return <p className="error">{data.error}</p>;
  const { exercise, videos } = data.data;
  const playable = videos.filter((v) => !UNAVAILABLE[v.status]);
  const current = videos.find((v) => v.id === selected) ?? playable[0] ?? null;

  return (
    <>
      <h1>{exercise.name}</h1>
      <p className="muted"><span className="tag">{exercise.muscleGroup}</span> <span className="tag">{exercise.equipment}</span></p>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 2fr) minmax(260px, 1fr)' }}>
        <section className="card">
          {current ? (
            <>
              <YouTubeEmbed videoId={current.youtubeId} title={current.title} />
              <h2 style={{ marginTop: 12 }}>{current.title}</h2>
              <p className="muted small">{current.channelTitle}</p>
              {current.description && <p className="small">{current.description.slice(0, 400)}</p>}
            </>
          ) : (
            <p className="muted">No demo video yet. Your trainer can add one.</p>
          )}
          {videos.filter((v) => UNAVAILABLE[v.status]).map((v) => <p key={v.id} className="notice">{UNAVAILABLE[v.status]}</p>)}
        </section>
        <aside className="stack">
          <div className="card">
            <h2>How to</h2>
            <p>{exercise.instructions || 'No instructions yet.'}</p>
            <div className="row"><CoachLink question={`Give me form cues for ${exercise.name}.`} label="Form cues" /><CoachLink question={`Suggest an alternative to ${exercise.name} with my equipment.`} label="Alternative" /></div>
          </div>
          {playable.length > 1 && (
            <div className="card">
              <h2>More videos</h2>
              {playable.map((v) => <button key={v.id} className="btn ghost" onClick={() => setSelected(v.id)} style={{ display: 'block', textAlign: 'left' }}>{v.title}</button>)}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
