import { api } from '../api';
import { useAsync } from '../useAsync';

interface DayOverride { id: string; date: string; title: string; focus: string; exercises: unknown[]; status: 'proposed' | 'active' | 'dismissed'; request: string }

const fmt = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

/** Dated changes a member confirmed with the coach (rest/sick days, shifts, swaps). The assigned plan itself is unchanged. */
export function MemberScheduleChanges({ memberId, name, onClose }: { readonly memberId: string; readonly name: string; readonly onClose: () => void }) {
  const changes = useAsync(() => api.get<DayOverride[]>(`/api/members/${memberId}/day-overrides`), [memberId]);
  const active = (changes.data ?? []).filter((o) => o.status === 'active');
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
    </div>
  );
}
