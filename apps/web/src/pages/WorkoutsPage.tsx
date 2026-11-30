import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Markdown } from '@gym/ui-core';
import { api, type Exercise, type LoadSuggestion, type Session, type Suggestions, type Today, type WeekView } from '../api';
import { CoachLink } from '../components/CoachLink';
import { GroupIcon } from '../components/ExerciseMeta';
import { PlanEditor } from '../components/PlanEditor';
import { useAsync } from '../components/useAsync';
import { OverrideBanner } from '../components/Wellness';
import { RoutineSetup, WeekGrid } from '../components/WeekRoutine';
import { estimateSessionKcal, estimateSetKcal } from '../lib/calories';

interface Summary {
  recorded: { totalSets: number; totalVolumeKg: number; durationMin: number; improvements: string[]; exercises: { name: string; sets: number; volumeKg: number; top: { weightKg: number; reps: number } | null }[] };
  message: { text: string; source: 'ai' | 'template' } | null;
  calories?: { kcal: number; bodyKg: number; bodyKgMeasured: boolean };
}

const ACTION_LABEL: Record<LoadSuggestion['action'], string> = { start: 'New', increase: '▲ Go up', hold: '■ Hold', deload: '▼ Back off', more_reps: '+ Reps' };

type Mode = 'view' | 'setup' | 'edit';

export function WorkoutsPage() {
  const today = useAsync(() => api.get<Today>('/api/workouts/today'));
  const exercises = useAsync(() => api.get<Exercise[]>('/api/exercises'));
  const week = useAsync(() => api.get<WeekView>('/api/workouts/week'));
  const suggestions = useAsync(() => api.get<Suggestions>('/api/workouts/suggestions').catch(() => null));
  const [mode, setMode] = useState<Mode>('view');
  const [session, setSession] = useState<Session | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [cheer, setCheer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pain, setPain] = useState(false);
  const [draft, setDraft] = useState<Record<string, { kg: string; reps: string }>>({});
  const byId = new Map((exercises.data ?? []).map((e) => [e.id, e] as const));
  const name = (id: string) => byId.get(id)?.name ?? '…';
  const suggestion = (id: string) => suggestions.data?.suggestions.find((s) => s.exerciseId === id) ?? null;
  const bodyKg = suggestions.data?.bodyKg ?? 70;
  const planned = today.data?.day?.exercises.reduce((a, e) => a + e.sets, 0) ?? 0;

  const onPlanSaved = () => {
    setMode('view');
    void week.reload();
    void today.reload();
    void suggestions.reload();
  };

  const start = async () => {
    setError(null);
    try {
      const res = await api.post<{ session: Session }>('/api/workouts/start', {});
      setSession(res.session);
      setSummary(null);
      // Prefill each exercise with the suggested weight and reps.
      const pre: Record<string, { kg: string; reps: string }> = {};
      for (const e of today.data?.day?.exercises ?? []) {
        const s = suggestion(e.exerciseId);
        pre[e.exerciseId] = { kg: String(s?.weightKg ?? e.targetWeightKg ?? ''), reps: String(s?.reps ?? e.reps) };
      }
      setDraft(pre);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start');
    }
  };

  const log = async (exerciseId: string) => {
    if (!session) return;
    const d = draft[exerciseId];
    const weightKg = Number(d?.kg || 0);
    const reps = Number(d?.reps ?? 0);
    if (!Number.isFinite(weightKg) || weightKg < 0 || !Number.isInteger(reps) || reps <= 0) return setError('Enter weight (0 for bodyweight) and reps.');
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
    void suggestions.reload();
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
          <div className="stat-row">
            <div><div className="stat-num">{summary.recorded.totalSets}</div><div className="small muted">sets</div></div>
            <div><div className="stat-num">{summary.recorded.totalVolumeKg}<small>kg</small></div><div className="small muted">volume</div></div>
            <div><div className="stat-num">{summary.recorded.durationMin}<small>min</small></div><div className="small muted">time</div></div>
            {summary.calories && <div><div className="stat-num">~{summary.calories.kcal}<small>kcal</small></div><div className="small muted">estimated{summary.calories.bodyKgMeasured ? '' : ' (70 kg default)'}</div></div>}
          </div>
          {summary.recorded.improvements.map((i) => <div key={i}>▲ {i}</div>)}
          <table><thead><tr><th>Exercise</th><th>Sets</th><th>Top set</th><th>Volume</th></tr></thead>
            <tbody>{summary.recorded.exercises.map((e) => <tr key={e.name}><td>{e.name}</td><td>{e.sets}</td><td>{e.top ? `${e.top.weightKg} kg × ${e.top.reps}` : '—'}</td><td>{e.volumeKg} kg</td></tr>)}</tbody></table>
          <div className="row"><CoachLink question="How did my last workout go?" label="Discuss with coach" /><Link className="btn" to="/progress">See progress</Link><button className="btn ghost" onClick={() => setSummary(null)}>Back to workouts</button></div>
        </div>
      </>
    );
  }

  const sessionKcal = session ? estimateSessionKcal(session.sets, bodyKg) : 0;

  return (
    <>
      <div className="page-head"><h1>Workouts</h1>{session && <span className="tag">~{sessionKcal} kcal so far</span>}</div>
      {error && <p className="error" role="alert">{error}</p>}
      {today.data && <OverrideBanner today={today.data} onReverted={() => void today.reload()} />}
      {!session && (today.data?.done ?? []).map((d) => (
        <section key={d.sessionId} className="card stack done-card" aria-label="Workout done today">
          <h2 className="row">✓ Done today: {d.title} <span className="tag recorded">{d.sets} sets · ~{d.kcal} kcal</span></h2>
          <ul className="done-list">
            {d.exercises.map((e) => <li key={e.exerciseId}><Link to={`/exercises/${e.exerciseId}`}>{e.name}</Link> <span className="muted">{e.sets} × {e.reps}{e.weightKg ? ` @ ${e.weightKg} kg` : ''}</span></li>)}
          </ul>
          {d.notes && <p className="small muted">{d.notes}</p>}
          {today.data?.tomorrow && d === today.data.done?.[0] && <p className="notice">{today.data.tomorrow}</p>}
          <div className="row"><Link className="btn" to="/progress">See your stats</Link><Link className="btn" to="/coach">✦ Change it with the coach</Link></div>
          <p className="small muted">Today is done. To change what's saved, ask the AI coach to reset today.</p>
        </section>
      ))}
      {today.data && !today.data.day && !session && !today.data.done?.length && <div className="card"><p className="muted">{today.data.planId ? 'Rest day today.' : 'No plan yet. Build one below.'}</p><button className="btn" onClick={start}>Log a free workout</button></div>}
      {today.data?.day && (session || !today.data.done?.length) && (
        <div className="card stack">
          <h2 className="row">{today.data.day.title} <span className="tag">{today.data.dayName}</span></h2>
          {!session && <div className="row"><button className="btn primary" onClick={start}>Start workout</button><CoachLink question="What should I train today?" /></div>}
          {cheer && <div className="notice">{cheer}</div>}
          {today.data.day.exercises.map((e) => {
            const ex = byId.get(e.exerciseId);
            const done = session?.sets.filter((s) => s.exerciseId === e.exerciseId) ?? [];
            const s = suggestion(e.exerciseId);
            const d = draft[e.exerciseId];
            const preview = d && Number(d.reps) > 0 ? estimateSetKcal(Number(d.kg || 0), Number(d.reps), bodyKg) : null;
            return (
              <div key={e.exerciseId} className="card" style={{ boxShadow: 'none' }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="row">{ex && <GroupIcon group={ex.muscleGroup} size="sm" />}<Link to={`/exercises/${e.exerciseId}`}><strong>{name(e.exerciseId)}</strong></Link></span>
                  <span className="muted small">{done.length}/{e.sets} sets · target {e.reps} reps{e.targetWeightKg ? ` @ ${e.targetWeightKg} kg` : ''}</span>
                </div>
                {s && (
                  <div className="suggest" style={{ marginTop: 6 }}>
                    <strong>{ACTION_LABEL[s.action]}{s.weightKg !== null ? ` · ${s.weightKg} kg` : ''} × {s.reps}</strong> — {s.reason}
                    {s.monthChangePct !== null && <span className="muted"> Month: {s.monthChangePct > 0 ? '+' : ''}{s.monthChangePct}% est. 1RM.</span>}
                  </div>
                )}
                {done.length > 0 && <div className="small muted" style={{ marginTop: 6 }}>{done.map((x) => `${x.weightKg}×${x.reps} (~${estimateSetKcal(x.weightKg, x.reps, bodyKg)} kcal)`).join(' · ')}</div>}
                {session && (
                  <div className="log-row">
                    <input className="input" inputMode="decimal" placeholder="kg" aria-label={`${name(e.exerciseId)} weight`} value={d?.kg ?? ''} onChange={(ev) => setDraft({ ...draft, [e.exerciseId]: { kg: ev.target.value, reps: d?.reps ?? '' } })} />
                    <input className="input" inputMode="numeric" placeholder="reps" aria-label={`${name(e.exerciseId)} reps`} value={d?.reps ?? ''} onChange={(ev) => setDraft({ ...draft, [e.exerciseId]: { kg: d?.kg ?? '', reps: ev.target.value } })} />
                    <button className="btn primary" onClick={() => log(e.exerciseId)}>+ Log set</button>
                    {preview !== null && <span className="small muted">~{preview} kcal</span>}
                  </div>
                )}
              </div>
            );
          })}
          {session && (
            <div className="row">
              <label className="check"><input type="checkbox" checked={pain} onChange={(e) => setPain(e.target.checked)} /><span>I felt pain during this workout</span></label>
              <button className="btn primary" onClick={finish}>Finish workout</button>
            </div>
          )}
        </div>
      )}
      {!session && week.data && (
        <section className="card stack" style={{ marginTop: 16 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2>Your week{week.data.planName ? <> <span className="tag">{week.data.planName}</span></> : null}</h2>
            <span className="row">
              <button className={`btn ${mode === 'edit' ? 'primary' : ''}`} onClick={() => setMode(mode === 'edit' ? 'view' : 'edit')}>{mode === 'edit' ? 'Close editor' : '✎ Edit days'}</button>
              <button className={`btn ${mode === 'setup' ? 'primary' : ''}`} onClick={() => setMode(mode === 'setup' ? 'view' : 'setup')}>{mode === 'setup' ? 'Close' : 'Build from questions'}</button>
              <CoachLink question="Show my weekly routine" label="Change with coach" />
            </span>
          </div>
          {mode === 'edit' && exercises.data
            ? <PlanEditor week={week.data} exercises={exercises.data} onSaved={onPlanSaved} onCancel={() => setMode('view')} />
            : <WeekGrid week={week.data} />}
          {(mode === 'setup' || (!week.data.planId && mode === 'view')) && <RoutineSetup onSaved={onPlanSaved} />}
        </section>
      )}
      {!session && suggestions.data && suggestions.data.suggestions.some((s) => !s.today) && (
        <section className="card stack" style={{ marginTop: 16 }}>
          <h2>Next time <span className="tag">From your last 30 days</span></h2>
          {suggestions.data.suggestions.filter((s) => !s.today).slice(0, 8).map((s) => (
            <div key={s.exerciseId} className="ex-row">
              {byId.get(s.exerciseId) && <GroupIcon group={byId.get(s.exerciseId)!.muscleGroup} size="sm" />}
              <span className="grow"><strong>{s.name}</strong><br /><span className="small muted">{s.reason}</span></span>
              <span className="small"><strong>{s.weightKg !== null ? `${s.weightKg} kg` : ''} {s.sets}×{s.reps}</strong></span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
