import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Markdown } from '@gym/ui-core';
import { api, type Exercise, type MusicOffer, type Session, type Today, type WeekView } from '../api';
import { CoachLink } from '../components/CoachLink';
import { useAsync } from '../components/useAsync';
import { OverrideBanner } from '../components/Wellness';
import { RoutineSetup, WeekGrid } from '../components/WeekRoutine';
import { useMusic } from '../music/MusicProvider';

interface Summary {
  recorded: { totalSets: number; totalVolumeKg: number; durationMin: number; improvements: string[]; exercises: { name: string; sets: number; volumeKg: number; top: { weightKg: number; reps: number } | null }[] };
  message: { text: string; source: 'ai' | 'template' } | null;
}

export function WorkoutsPage() {
  const today = useAsync(() => api.get<Today>('/api/workouts/today'));
  const exercises = useAsync(() => api.get<Exercise[]>('/api/exercises'));
  const week = useAsync(() => api.get<WeekView>('/api/workouts/week'));
  const [setupOpen, setSetupOpen] = useState(false);
  const onPlanSaved = () => { setSetupOpen(false); void week.reload(); void today.reload(); };
  const music = useMusic();
  const [session, setSession] = useState<Session | null>(null);
  const [offer, setOffer] = useState<MusicOffer | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [cheer, setCheer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pain, setPain] = useState(false);
  const [draft, setDraft] = useState<Record<string, { kg: string; reps: string }>>({});
  const name = (id: string) => exercises.data?.find((e) => e.id === id)?.name ?? '…';
  const planned = today.data?.day?.exercises.reduce((a, e) => a + e.sets, 0) ?? 0;

  const start = async () => {
    setError(null);
    try {
      const res = await api.post<{ session: Session; music: MusicOffer }>('/api/workouts/start', {});
      setSession(res.session);
      setSummary(null);
      // Workout music starts with the Start tap (the user gesture browsers need for sound).
      // Members turn this off with "offer music on workout start" in their music preferences.
      if (res.music.offer && res.music.playlist) {
        void music.playPlaylist(res.music.playlist.id).catch(() => undefined);
        if (!res.music.remembered) setOffer(res.music);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start');
    }
  };

  const keepMusic = async () => {
    if (!offer?.playlist || !session) return;
    await api.post('/api/music/workout-playlist', { focus: session.focus, playlistId: offer.playlist.id }).catch(() => undefined);
    setOffer(null);
  };
  const stopMusic = () => {
    music.stop();
    setOffer(null);
  };

  const log = async (exerciseId: string) => {
    if (!session) return;
    const d = draft[exerciseId];
    const weightKg = Number(d?.kg ?? 0);
    const reps = Number(d?.reps ?? 0);
    if (!Number.isFinite(weightKg) || !Number.isInteger(reps) || reps <= 0) return setError('Enter weight and reps.');
    try {
      const updated = await api.post<Session>(`/api/workouts/${session.id}/sets`, { exerciseId, weightKg, reps });
      setSession(updated);
      setError(null);
      const m = await api.post<{ delivered: boolean; message?: { text: string } }>('/api/coach/motivation', { trigger: 'duringWorkout', progress: { setsDone: updated.sets.length, setsPlanned: planned } }).catch(() => null);
      if (m?.delivered && m.message) setCheer(m.message.text);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not log set');
    }
  };

  const finish = async () => {
    if (!session) return;
    const res = await api.post<{ summary: Summary }>(`/api/workouts/${session.id}/complete`, { painReported: pain });
    setSummary(res.summary);
    setSession(null);
  };

  if (summary) {
    return (
      <>
        <h1>Workout complete</h1>
        {summary.message && (
          <div className="card" style={{ marginBottom: 16 }}>
            <span className={`tag ${summary.message.source === 'ai' ? 'ai' : ''}`}>{summary.message.source === 'ai' ? 'AI coach' : 'Coach'}</span>
            <Markdown text={summary.message.text} />
          </div>
        )}
        <div className="card stack">
          <h2>What you did <span className="tag recorded">Recorded</span></h2>
          <div>{summary.recorded.totalSets} sets · {summary.recorded.totalVolumeKg} kg volume · {summary.recorded.durationMin} min</div>
          {summary.recorded.improvements.map((i) => <div key={i}>▲ {i}</div>)}
          <table><thead><tr><th>Exercise</th><th>Sets</th><th>Top set</th><th>Volume</th></tr></thead>
            <tbody>{summary.recorded.exercises.map((e) => <tr key={e.name}><td>{e.name}</td><td>{e.sets}</td><td>{e.top ? `${e.top.weightKg} kg × ${e.top.reps}` : '—'}</td><td>{e.volumeKg} kg</td></tr>)}</tbody></table>
          <div className="row"><CoachLink question="How did my last workout go?" label="Discuss with coach" /><Link className="btn" to="/progress">See progress</Link></div>
        </div>
      </>
    );
  }

  return (
    <>
      <h1>Workouts</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {today.data && <OverrideBanner today={today.data} onReverted={() => void today.reload()} />}
      {today.data && !today.data.day && <div className="card"><p className="muted">{today.data.planId ? 'Rest day today.' : 'No plan assigned yet.'}</p><button className="btn" onClick={start}>Log a free workout</button></div>}
      {today.data?.day && (
        <div className="card stack">
          <h2>{today.data.day.title} <span className="tag">{today.data.dayName}</span></h2>
          {!session && <div className="row"><button className="btn primary" onClick={start}>Start workout</button><CoachLink question="What should I train today?" /></div>}
          {offer?.offer && offer.playlist && (
            <div className="notice row" style={{ justifyContent: 'space-between' }}>
              <span>♪ Playing “{offer.playlist.name}”</span>
              <span className="row"><button className="btn primary" onClick={keepMusic}>Always for {session?.focus ?? 'this'} days</button><Link className="btn" to="/music">Change</Link><button className="btn ghost" onClick={stopMusic}>Stop music</button></span>
            </div>
          )}
          {cheer && <div className="notice">{cheer}</div>}
          {today.data.day.exercises.map((e) => {
            const done = session?.sets.filter((s) => s.exerciseId === e.exerciseId) ?? [];
            return (
              <div key={e.exerciseId} className="card" style={{ boxShadow: 'none' }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <Link to={`/exercises/${e.exerciseId}`}><strong>{name(e.exerciseId)}</strong></Link>
                  <span className="muted small">{done.length}/{e.sets} sets · target {e.reps} reps{e.targetWeightKg ? ` @ ${e.targetWeightKg} kg` : ''}</span>
                </div>
                {done.length > 0 && <div className="small muted">{done.map((s) => `${s.weightKg}×${s.reps}`).join(' · ')}</div>}
                {session && (
                  <div className="row" style={{ marginTop: 8 }}>
                    <input className="input" style={{ width: 90 }} inputMode="decimal" placeholder="kg" aria-label={`${name(e.exerciseId)} weight`} value={draft[e.exerciseId]?.kg ?? ''} onChange={(ev) => setDraft({ ...draft, [e.exerciseId]: { kg: ev.target.value, reps: draft[e.exerciseId]?.reps ?? '' } })} />
                    <input className="input" style={{ width: 80 }} inputMode="numeric" placeholder="reps" aria-label={`${name(e.exerciseId)} reps`} value={draft[e.exerciseId]?.reps ?? ''} onChange={(ev) => setDraft({ ...draft, [e.exerciseId]: { kg: draft[e.exerciseId]?.kg ?? '', reps: ev.target.value } })} />
                    <button className="btn" onClick={() => log(e.exerciseId)}>Log set</button>
                    <CoachLink question={`Form cues for ${name(e.exerciseId)}?`} label="Tips" />
                  </div>
                )}
              </div>
            );
          })}
          {session && (
            <div className="row">
              <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={pain} onChange={(e) => setPain(e.target.checked)} /> I felt pain during this workout</label>
              <button className="btn primary" onClick={finish}>Finish workout</button>
            </div>
          )}
        </div>
      )}
      {!session && week.data && (
        <section className="card stack" style={{ marginTop: 16 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2>Your week{week.data.planName ? <span className="tag">{week.data.planName}</span> : null}</h2>
            <span className="row">
              <CoachLink question="Show my weekly routine" label="Change with coach" />
              <button className="btn" onClick={() => setSetupOpen(!setupOpen)}>{setupOpen ? 'Close' : week.data.planId ? 'Build a new routine' : 'Build my routine'}</button>
            </span>
          </div>
          <WeekGrid week={week.data} />
          {(setupOpen || !week.data.planId) && <RoutineSetup onSaved={onPlanSaved} />}
        </section>
      )}
    </>
  );
}
