// What the coach changed (or wants to change) through its tools: the chat card and the coach log.
import { useState } from 'react';
import { api, type AgentActionView } from '../api';
import { useAsync } from './useAsync';

type Op = 'apply' | 'reject' | 'undo';

const STATUS_TEXT: Record<AgentActionView['status'], string> = {
  proposed: 'Waiting for you', applied: 'Done', undone: 'Undone', rejected: 'Declined', failed: "Couldn't do it", expired: 'Expired',
};

function ActionRow({ initial, answeredLater }: { readonly initial: AgentActionView; readonly answeredLater: boolean }) {
  const [item, setItem] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (op: Op) => {
    setBusy(true);
    setError('');
    try {
      setItem(await api.post<AgentActionView>(`/api/coach/actions/${item.id}/${op}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update that.');
    } finally {
      setBusy(false);
    }
  };
  const destructive = item.effect === 'destructive';
  return (
    <li className="agent-action" data-status={item.status}>
      <span className="agent-action-summary">{item.summary}</span>
      {item.status === 'proposed' && answeredLater && <span className="small muted">Answered below.</span>}
      {item.status === 'proposed' && !answeredLater && (
        <span className="row">
          <button className={destructive ? 'btn danger small' : 'btn primary small'} disabled={busy} onClick={() => run('apply')}>{destructive ? 'Yes, do it' : 'Apply'}</button>
          <button className="btn small" disabled={busy} onClick={() => run('reject')}>No thanks</button>
        </span>
      )}
      {item.status !== 'proposed' && (
        <span className="row small">
          <span className="muted">{STATUS_TEXT[item.status]}{item.autoApplied ? ' (auto)' : ''}{item.error ? `: ${item.error}` : ''}</span>
          {item.canUndo && <button className="btn ghost small" disabled={busy} onClick={() => run('undo')}>Undo</button>}
        </span>
      )}
      {error && <span className="error small" role="alert">{error}</span>}
    </li>
  );
}

/** The card under a coach reply. A "yes" or "undo" typed later arrives as its own card, so this one says so. */
export function AgentActionsCard({ items, answeredLater = false }: { readonly items: readonly AgentActionView[]; readonly answeredLater?: boolean }) {
  return (
    <ul className="agent-actions" aria-label="Changes from the coach">
      {items.map((a) => <ActionRow key={`${a.id}-${a.status}`} initial={a} answeredLater={answeredLater} />)}
    </ul>
  );
}

/** Everything the coach proposed or did for this user, newest first, plus the auto-apply choice. */
export function CoachActionLog({ autoApply, onAutoApply }: { readonly autoApply: boolean; readonly onAutoApply: (on: boolean) => void }) {
  const log = useAsync(() => api.get<AgentActionView[]>('/api/coach/actions'));
  const items = log.data ?? [];
  return (
    <section className="card stack">
      <h2>Coach changes</h2>
      <label className="check">
        <input type="checkbox" checked={autoApply} onChange={(e) => onAutoApply(e.target.checked)} />
        <span>Let the coach make small changes straight away (water, food, gym check-in). You can still undo them. Bigger changes always ask first.</span>
      </label>
      {log.loading && <p className="small muted">Loading…</p>}
      {!log.loading && items.length === 0 && <p className="small muted">The coach hasn't changed anything for you yet.</p>}
      {items.length > 0 && <AgentActionsCard items={items} />}
    </section>
  );
}
