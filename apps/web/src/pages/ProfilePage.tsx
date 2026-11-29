import { useState } from 'react';
import { AccountSettings } from '@gym/ui-core';
import { api } from '../api';
import { useAsync } from '../components/useAsync';
import { useSession, type AiSettings } from '../session';

/** What members see: only their own privacy choices. AI coach behaviour is set by the gym. */
interface Privacy { consent: AiSettings['consent']; chatHistoryEnabled: boolean }
type Patch = { chatHistoryEnabled?: boolean; consent?: Partial<AiSettings['consent']>; acceptNotice?: boolean };

export function ProfilePage() {
  const { me, logout, refresh } = useSession();
  const settings = useAsync(() => api.get<Privacy>('/api/me/ai-settings'));
  const notice = useAsync(() => api.get<{ text: string[] }>('/api/coach/privacy-notice'));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const s = settings.data;

  const save = async (patch: Patch) => {
    setError(null);
    setSaved(false);
    try {
      await api.patch('/api/me/ai-settings', patch);
      await settings.reload();
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  };

  const deleteChats = async () => {
    if (!window.confirm('Delete all AI coach conversations? This cannot be undone.')) return;
    await api.del('/api/coach/threads');
    setSaved(true);
  };

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between' }}><h1>Profile</h1><button className="btn" onClick={logout}>Sign out</button></div>
      <p className="muted">{me?.name} · {me?.email}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {saved && <p className="small" role="status">Saved.</p>}
      {s && (
        <div className="grid">
          {me && <AccountSettings api={api} user={me} onChanged={() => void refresh()} />}
          <section className="card stack">
            <h2>Chat history</h2>
            <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={s.chatHistoryEnabled} onChange={(e) => save({ chatHistoryEnabled: e.target.checked })} /> Keep chat history (turning off deletes it)</label>
            <button className="btn" onClick={deleteChats}>Delete all conversations</button>
            <p className="small muted">AI coach settings (on/off, motivation messages) are managed by your gym.</p>
          </section>
          <section className="card stack">
            <h2>Privacy &amp; consent</h2>
            <ul className="small">{(notice.data?.text ?? []).map((t) => <li key={t}>{t}</li>)}</ul>
            <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={s.consent.useWorkoutData} onChange={(e) => save({ consent: { useWorkoutData: e.target.checked }, acceptNotice: true })} /> Share workout history</label>
            <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={s.consent.useProfile} onChange={(e) => save({ consent: { useProfile: e.target.checked }, acceptNotice: true })} /> Share goals, experience &amp; equipment</label>
            <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={s.consent.useTrainerNotes} onChange={(e) => save({ consent: { useTrainerNotes: e.target.checked }, acceptNotice: true })} /> Share trainer instructions</label>
            <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={s.consent.useBodyStats ?? false} onChange={(e) => save({ consent: { useBodyStats: e.target.checked }, acceptNotice: true })} /> Share body stats (age, height, latest weight, goal; never sex)</label>
            {s.consent.acceptedNoticeAt && <p className="small muted">Notice accepted {new Date(s.consent.acceptedNoticeAt).toLocaleDateString()}</p>}
          </section>
        </div>
      )}
    </>
  );
}
