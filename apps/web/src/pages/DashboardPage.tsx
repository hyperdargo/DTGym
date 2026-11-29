import { Link } from 'react-router-dom';
import { Markdown } from '@gym/ui-core';
import { api, type Exercise, type Today } from '../api';
import { CoachLink } from '../components/CoachLink';
import { useAsync } from '../components/useAsync';
import { useSession } from '../session';
import { GymTimerCard, OverrideBanner, WaterCard } from '../components/Wellness';
import { BodyCheckInCard } from '../components/BodyStats';

interface Motivation { delivered: boolean; message?: { text: string; source: 'ai' | 'template' }; reason?: string }
interface Progress { recorded: { sessions: number; plannedSessions: number; consistencyPct: number | null; totalVolumeKg: number } }

export function DashboardPage() {
  const { me } = useSession();
  const today = useAsync(() => api.get<Today>('/api/workouts/today'));
  const exercises = useAsync(() => api.get<Exercise[]>('/api/exercises'));
  const motivation = useAsync(async (): Promise<Motivation | null> => {
    const latest = await api.get<Motivation['message'] | null>('/api/coach/motivation/latest').catch(() => null);
    if (latest) return { delivered: true, message: latest };
    return api.post<Motivation>('/api/coach/motivation', { trigger: 'morning' }).catch(() => null);
  });
  const week = useAsync(() => api.get<Progress>('/api/coach/progress?period=week&ai=0'));
  const name = (id: string) => exercises.data?.find((e) => e.id === id)?.name ?? '…';

  return (
    <>
      <h1>Hi {me?.name.split(' ')[0]}</h1>
      {motivation.data?.delivered && motivation.data.message && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong>Today’s note</strong>
            <span className={`tag ${motivation.data.message.source === 'ai' ? 'ai' : ''}`}>{motivation.data.message.source === 'ai' ? 'AI coach' : 'Coach'}</span>
          </div>
          <Markdown text={motivation.data.message.text} />
        </div>
      )}
      <div className="grid">
        <section className="card">
          <h2>Today {today.data && <span className="muted small">{today.data.dayName}</span>}</h2>
          {today.loading && <p className="muted">Loading…</p>}
          {today.error && <p className="error">{today.error}</p>}
          {today.data && !today.data.day && <p className="muted">{today.data.planId ? 'Rest day — recovery counts too.' : 'No plan assigned yet.'}</p>}
          {today.data?.day && (
            <>
              <OverrideBanner today={today.data} onReverted={() => void today.reload()} />
              <p><strong>{today.data.day.title}</strong> <span className="tag">{today.data.day.focus}</span></p>
              <ul>{today.data.day.exercises.map((e) => <li key={e.exerciseId}>{name(e.exerciseId)} — {e.sets}×{e.reps}{e.targetWeightKg ? ` @ ${e.targetWeightKg} kg` : ''}</li>)}</ul>
              <div className="row"><Link className="btn primary" to="/workouts">Start workout</Link><CoachLink question="What should I train today?" /></div>
            </>
          )}
        </section>
        <section className="card">
          <h2>This week <span className="tag recorded">Recorded</span></h2>
          {week.data ? (
            <div className="stack">
              <div><strong>{week.data.recorded.sessions}</strong> of {week.data.recorded.plannedSessions} planned sessions</div>
              <div>Consistency: <strong>{week.data.recorded.consistencyPct ?? '—'}%</strong></div>
              <div>Volume: <strong>{week.data.recorded.totalVolumeKg} kg</strong></div>
              <div className="row"><Link className="btn" to="/progress">Full progress</Link><CoachLink question="Summarize my week" label="Weekly summary" /></div>
            </div>
          ) : <p className="muted">Loading…</p>}
        </section>
        <BodyCheckInCard />
        <GymTimerCard />
        <WaterCard />
        <section className="card">
          <h2>AI Coach</h2>
          <p className="muted">Ask about your plan or form, or tell it what you can do today, e.g. “I can only do 3 chest and 3 shoulder today”.</p>
          <Link className="btn primary" to="/coach">Open AI Coach</Link>
        </section>
      </div>
    </>
  );
}
