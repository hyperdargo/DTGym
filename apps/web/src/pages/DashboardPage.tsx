import { Link } from 'react-router-dom';
import { InstallHint } from '../components/InstallHint';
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

  const dateLabel = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const w = week.data?.recorded;

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">{dateLabel}</p>
        <h1>Hi {me?.name.split(' ')[0]}</h1>
      </header>
      <InstallHint />
      {motivation.data?.delivered && motivation.data.message && (
        <aside className="note-band" aria-label="Today’s note">
          <span className={`tag ${motivation.data.message.source === 'ai' ? 'ai' : ''}`}>{motivation.data.message.source === 'ai' ? 'AI coach' : 'Coach'}</span>
          <div className="note-text"><Markdown text={motivation.data.message.text} /></div>
        </aside>
      )}
      <div className="grid">
        <section className="card hero">
          <h2>Today {today.data && <span className="muted small">{today.data.dayName}</span>}</h2>
          {today.loading && <div className="skeleton" style={{ height: 96 }} />}
          {today.error && <p className="error">{today.error}</p>}
          {today.data && !today.data.day && (
            <div className="stack">
              <OverrideBanner today={today.data} onReverted={() => void today.reload()} />
              <p className="hero-title">{today.data.planId ? 'Rest day' : 'No plan yet'}</p>
              <p className="muted">{today.data.planId ? 'Recovery counts too. Fancy something light anyway?' : 'Your trainer hasn’t assigned a plan. You can still log a free workout.'}</p>
              <div className="row"><Link className="btn" to="/workouts">Log a free workout</Link><CoachLink question="What should I train today?" /></div>
            </div>
          )}
          {today.data?.day && (
            <>
              <OverrideBanner today={today.data} onReverted={() => void today.reload()} />
              <p className="hero-title">{today.data.day.title} <span className="tag">{today.data.day.focus}</span></p>
              <ol className="ex-list">{today.data.day.exercises.map((e) => <li key={e.exerciseId}><span>{name(e.exerciseId)}</span><span className="num">{e.sets}×{e.reps}{e.targetWeightKg ? ` · ${e.targetWeightKg} kg` : ''}</span></li>)}</ol>
              <div className="row"><Link className="btn primary lg" to="/workouts">Start workout</Link><CoachLink question="What should I train today?" /></div>
            </>
          )}
        </section>
        <section className="card">
          <h2>This week <span className="tag recorded">Recorded</span></h2>
          {w ? (
            <div className="stack">
              <div className="stats">
                <div className="stat"><span className="stat-num">{w.sessions}<small>/{w.plannedSessions}</small></span><span className="stat-label">sessions</span></div>
                <div className="stat"><span className="stat-num">{w.consistencyPct ?? '—'}<small>%</small></span><span className="stat-label">consistency</span></div>
                <div className="stat"><span className="stat-num">{w.totalVolumeKg.toLocaleString()}<small>kg</small></span><span className="stat-label">volume</span></div>
              </div>
              <div className="row"><Link className="link" to="/progress">Full progress →</Link><CoachLink question="Summarize my week" label="Weekly summary" /></div>
            </div>
          ) : <div className="skeleton" style={{ height: 88 }} />}
        </section>
        <BodyCheckInCard />
        <GymTimerCard />
        <WaterCard />
        <section className="card">
          <h2>AI Coach</h2>
          <p className="muted">Ask about your plan or form, or say what you can manage today, like “only 3 chest and 3 shoulder today”.</p>
          <Link className="btn" to="/coach">Ask the coach →</Link>
        </section>
      </div>
    </>
  );
}
