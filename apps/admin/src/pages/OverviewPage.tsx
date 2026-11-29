import { Link } from 'react-router-dom';
import { api } from '../api';
import type { Dashboard, Person, Track } from '../types';
import { useAsync } from '../useAsync';

export function OverviewPage() {
  const members = useAsync(() => api.get<Person[]>('/api/members'));
  const tracks = useAsync(() => api.get<Track[]>('/api/music/tracks'));
  const ai = useAsync(() => api.get<Dashboard>('/api/admin/ai/dashboard').catch(() => null));
  const unread = ai.data?.notifications.filter((n) => !n.read) ?? [];
  return (
    <>
      <h1>Overview</h1>
      <div className="grid">
        <div className="card"><h2>Members</h2><strong style={{ fontSize: 28 }}>{members.data?.length ?? '—'}</strong></div>
        <div className="card"><h2>Music library</h2><strong style={{ fontSize: 28 }}>{tracks.data?.length ?? '—'}</strong> <span className="muted">tracks</span></div>
        <div className="card">
          <h2>AI coach <span className="tag">{ai.data?.provider.health.status ?? '—'}</span></h2>
          <div className="small">Active model: <code>{ai.data?.provider.activeModel ?? '—'}</code></div>
          <div className="small">Requests: {ai.data?.usage.requests ?? 0} · failures: {ai.data?.usage.failures ?? 0}</div>
          <Link className="btn" to="/ai" style={{ marginTop: 8, display: 'inline-block' }}>AI Management</Link>
        </div>
        {unread.length > 0 && (
          <div className="card" style={{ gridColumn: '1 / -1' }}>
            <h2>Notifications</h2>
            {unread.slice(0, 8).map((n) => (
              <div key={n.id} className="row small" style={{ justifyContent: 'space-between' }}>
                <span>{n.message}</span>
                <button className="btn ghost small" onClick={async () => { await api.post(`/api/admin/notifications/${n.id}/read`); void ai.reload(); }}>Mark read</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
