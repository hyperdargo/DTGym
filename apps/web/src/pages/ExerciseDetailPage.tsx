import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { YouTubeEmbed } from '@gym/ui-core';
import { api, type Exercise, type Video } from '../api';
import { CoachLink } from '../components/CoachLink';
import { ExercisePoster } from '../components/ExercisePoster';
import { useAsync } from '../components/useAsync';
import { GoalBoxes, GroupIcon, groupLabel } from '../components/ExerciseMeta';
import { estimateSetKcal, KCAL } from '../lib/calories';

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
      <h1 className="row"><GroupIcon group={exercise.muscleGroup} size="lg" /> {exercise.name}</h1>
      <p className="muted"><span className="tag">{groupLabel(exercise.muscleGroup)}</span> <span className="tag">{exercise.equipment}</span>{exercise.kind && <> <span className="tag">{exercise.kind}</span></>}</p>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 2fr) minmax(260px, 1fr)' }}>
        <div className="stack">
        <section className="card" aria-labelledby="how-to-heading">
          <h2 id="how-to-heading">How to do it</h2>
          <ExercisePoster exerciseId={exercise.id} name={exercise.name} />
        </section>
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
        </div>
        <aside className="stack">
          <div className="card">
            <h2>Quick cues</h2>
            <p>{exercise.instructions || 'No instructions yet.'}</p>
            <div className="row"><CoachLink question={`Give me form cues for ${exercise.name}.`} label="Form cues" /><CoachLink question={`Suggest an alternative to ${exercise.name} with my equipment.`} label="Alternative" /></div>
          </div>
          {exercise.ratings && (
            <div className="card">
              <h2>Good for</h2>
              <GoalBoxes ratings={exercise.ratings} />
              <p className="small muted" style={{ marginTop: 8 }}>Coaching guide: 5 boxes = one of the best picks for that goal.</p>
            </div>
          )}
          <CalorieCalculator />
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

function CalorieCalculator() {
  const [kg, setKg] = useState('20');
  const [reps, setReps] = useState('12');
  const [sets, setSets] = useState('3');
  const [body, setBody] = useState(String(KCAL.defaultBodyKg));
  const n = (v: string) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
  const perSet = estimateSetKcal(n(kg), Math.round(n(reps)), n(body) || KCAL.defaultBodyKg);
  return (
    <div className="card stack">
      <h2>Calories</h2>
      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <label>Weight (kg)<input className="input" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} /></label>
        <label>Reps per set<input className="input" inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} /></label>
        <label>Sets<input className="input" inputMode="numeric" value={sets} onChange={(e) => setSets(e.target.value)} /></label>
        <label>Your body weight (kg)<input className="input" inputMode="decimal" value={body} onChange={(e) => setBody(e.target.value)} /></label>
      </div>
      <div><span className="stat-num" style={{ fontSize: 28 }}>~{perSet}</span> kcal per set · <strong>~{Math.round(perSet * Math.round(n(sets)))}</strong> kcal for {Math.round(n(sets))} sets</div>
      <p className="small muted">Estimate from rep time and the load moved. Real burn varies with tempo, rest and your body.</p>
    </div>
  );
}
