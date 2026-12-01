import { api } from '../api';
import { useAsync } from '../useAsync';

interface CoachAction { id: string; tool: string; summary: string; status: string; autoApplied: boolean; actorId: string; createdAt: string }

const STATUS: Record<string, string> = { proposed: 'Waiting for them', applied: 'Applied', undone: 'Undone', failed: 'Failed' };

interface DayOverride { id: string; date: string; title: string; focus: string; exercises: unknown[]; status: 'proposed' | 'active' | 'dismissed'; request: string }

const fmt = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

/** Dated changes a member confirmed with the coach (rest/sick days, shifts, swaps). The assigned plan itself is unchanged. */
export function MemberScheduleChanges({ memberId, name, onClose }: { readonly memberId: string; readonly name: string; readonly onClose: () => void }) {
  const changes = useAsync(() => api.get<DayOverride[]>(`/api/members/${memberId}/day-overrides`), [memberId]);
  const active = (changes.data ?? []).filter((o) => o.status === 'active');
  const log = useAsync(() => api.get<CoachAction[]>(`/api/members/${memberId}/coach-actions`), [memberId]);
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>Schedule changes: {name}</h2>
        <button className="btn small" onClick={onClose}>Close</button>
      </div>
      <p className="small muted">Changes the member applied with the AI coach from today on. Your assigned plan stays as it is.</p>
      {changes.loading && <p className="small muted">Loading…</p>}
      {changes.error && <p className="error small">{changes.error}</p>}
      {changes.data && active.length === 0 && <p className="small">No changes. They're following your plan.</p>}
      {active.length > 0 && (
        <table>
          <thead><tr><th>Date</th><th>Workout</th><th>They asked</th></tr></thead>
          <tbody>{active.map((o) => (
            <tr key={o.id}>
              <td>{fmt(o.date)}</td>
              <td>{o.focus === 'rest' && o.exercises.length === 0 ? <strong>{o.title}</strong> : o.title}</td>
              <td className="small muted">“{o.request}”</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <h3 style={{ marginTop: 16 }}>Coach log</h3>
      <p className="small muted">Everything the AI coach changed for this member, or proposed and is still waiting on. Changes made by staff through the coach show here too.</p>
      {log.error && <p className="error small">{log.error}</p>}
      {log.data && log.data.length === 0 && <p className="small">The coach hasn't changed anything for them.</p>}
      {log.data && log.data.length > 0 && (
        <table>
          <thead><tr><th>When</th><th>Change</th><th>Status</th><th>By</th></tr></thead>
          <tbody>{log.data.map((a) => (
            <tr key={a.id}>
              <td className="small">{new Date(a.createdAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
              <td>{a.summary}</td>
              <td className="small">{STATUS[a.status] ?? a.status}{a.autoApplied ? ' (auto)' : ''}</td>
              <td className="small muted">{a.actorId === memberId ? 'Member' : 'Staff'}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
