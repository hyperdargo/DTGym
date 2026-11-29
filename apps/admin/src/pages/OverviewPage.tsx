import { Link } from 'react-router-dom';
import { api } from '../api';
import { openMemberApp } from '../member-app';
import type { Dashboard, Person, Track } from '../types';
import { useAsync } from '../useAsync';

interface MyToday { dayName: string; day: { title: string; focus: string; exercises: unknown[] } | null; planId: string | null }

const QUICK: [string, string, string][] = [
  ['/members', 'Add a member', 'Create logins and assign a trainer'],
  ['/planner', 'Build a plan', 'Weekly schedules for members or yourself'],
  ['/videos', 'Exercise videos', 'Pick the demo each move shows'],
  ['/ai', 'AI coach', 'Model health, tests and usage'],
];

export function OverviewPage() {
  const members = useAsync(() => api.get<Person[]>('/api/members'));
  const trainers = useAsync(() => api.get<Person[]>('/api/trainers').catch(() => [] as Person[]));
  const tracks = useAsync(() => api.get<Track[]>('/api/music/tracks'));
  const ai = useAsync(() => api.get<Dashboard>('/api/admin/ai/dashboard').catch(() => null));
  const mine = useAsync(() => api.get<MyToday>('/api/workouts/today').catch(() => null));
  const unread = ai.data?.notifications.filter((n) => !n.read) ?? [];
  const health = ai.data?.provider.health.status;

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1>Overview</h1>
      </header>

      <section className="card" aria-label="Gym at a glance" style={{ marginBottom: 14 }}>
        <div className="stats" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }}>
          <div className="stat"><span className="stat-num">{members.data?.length ?? '—'}</span><span className="stat-label">members</span></div>
          <div className="stat"><span className="stat-num">{trainers.data?.length ?? '—'}</span><span className="stat-label">trainers</span></div>
          <div className="stat"><span className="stat-num">{tracks.data?.length ?? '—'}</span><span className="stat-label">library tracks</span></div>
          <div className="stat"><span className="stat-num">{ai.data?.usage.requests ?? 0}</span><span className="stat-label">AI requests · {ai.data?.usage.failures ?? 0} failed</span></div>
        </div>
      </section>

      <div className="grid">
        <section className="card hero">
          <h2>Your training <span className="muted small">{mine.data?.dayName}</span></h2>
          <p className="hero-title">{mine.data?.day ? mine.data.day.title : mine.data?.planId ? 'Rest day' : 'No plan for you yet'}</p>
          <p className="muted">
            {mine.data?.day
              ? `${mine.data.day.exercises.length} exercises planned. Log them in the member app, same account.`
              : 'Admins train too. Build yourself a plan in the planner (pick “Me”), or log a free workout.'}
          </p>
          <div className="row">
            <button type="button" className="btn primary lg" onClick={() => openMemberApp('/workouts')}>Start my workout ↗</button>
            <Link className="btn" to="/planner">Plan for me</Link>
          </div>
        </section>

        <section className="card">
          <h2>AI coach <span className={`tag ${health === 'healthy' ? 'recorded' : ''}`}>{health ?? '—'}</span></h2>
          <p className="small">Active model: <code>{ai.data?.provider.activeModel ?? '—'}</code></p>
          <Link className="btn" to="/ai">Open AI management</Link>
        </section>

        {unread.length > 0 && (
          <section className="card" style={{ gridColumn: '1 / -1' }}>
            <h2>Notifications <span className="tag ai">{unread.length} new</span></h2>
            {unread.slice(0, 8).map((n) => (
              <div key={n.id} className="row small" style={{ justifyContent: 'space-between', padding: '6px 0' }}>
                <span>{n.message}</span>
                <button className="btn ghost small" onClick={async () => { await api.post(`/api/admin/notifications/${n.id}/read`); void ai.reload(); }}>Mark read</button>
              </div>
            ))}
          </section>
        )}

        <section className="card" style={{ gridColumn: '1 / -1' }}>
          <h2>Quick actions</h2>
          <div className="quick">
            {QUICK.map(([to, title, hint]) => <Link key={to} to={to}><strong>{title}</strong><span>{hint}</span></Link>)}
          </div>
        </section>
      </div>
    </>
  );
}
