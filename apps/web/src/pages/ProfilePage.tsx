import { useState } from 'react';
import { api } from '../api';
import { useAsync } from '../components/useAsync';
import { useSession, type AiSettings } from '../session';

type Patch = Partial<Omit<AiSettings, 'consent' | 'motivation'>> & {
  consent?: Partial<AiSettings['consent']>;
  motivation?: Partial<Omit<AiSettings['motivation'], 'notifications'>> & { notifications?: Partial<AiSettings['motivation']['notifications']> };
  acceptNotice?: boolean;
};

const TRIGGERS: [keyof AiSettings['motivation']['notifications'], string][] = [
  ['morning', 'Morning message'], ['preWorkout', 'Before workouts'], ['duringWorkout', 'During workouts'], ['postWorkout', 'After workouts'], ['inactivity', 'After a break'],
];

export function ProfilePage() {
  const { me, logout } = useSession();
  const settings = useAsync(() => api.get<AiSettings>('/api/me/ai-settings'));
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
          <section className="card stack">
            <h2>AI coach</h2>
            <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={s.aiEnabled} onChange={(e) => save({ aiEnabled: e.target.checked })} /> AI coach on</label>
            <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={s.chatHistoryEnabled} onChange={(e) => save({ chatHistoryEnabled: e.target.checked })} /> Keep chat history (turning off deletes it)</label>
            <button className="btn" onClick={deleteChats}>Delete all conversations</button>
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
          <section className="card stack">
            <h2>Motivation</h2>
            <label>Frequency
              <select value={s.motivation.frequency} onChange={(e) => save({ motivation: { frequency: e.target.value as AiSettings['motivation']['frequency'] } })}>
                <option value="off">Off</option><option value="low">Low (1/day)</option><option value="normal">Normal (up to 3/day)</option><option value="high">High (up to 5/day)</option>
              </select>
            </label>
            <label>Coaching personality
              <select value={s.motivation.personality} onChange={(e) => save({ motivation: { personality: e.target.value as AiSettings['motivation']['personality'] } })}>
                <option value="friendly">Friendly</option><option value="calm">Calm</option><option value="upbeat">Upbeat</option><option value="coach">Direct coach</option>
              </select>
            </label>
            <div className="row">
              <label>Quiet from<input className="input" type="time" value={s.motivation.quietHours?.start ?? ''} onChange={(e) => save({ motivation: { quietHours: { start: e.target.value, end: s.motivation.quietHours?.end ?? '07:00' } } })} /></label>
              <label>until<input className="input" type="time" value={s.motivation.quietHours?.end ?? ''} onChange={(e) => save({ motivation: { quietHours: { start: s.motivation.quietHours?.start ?? '22:00', end: e.target.value } } })} /></label>
            </div>
            {TRIGGERS.map(([key, label]) => (
              <label key={key} className="row" style={{ display: 'flex' }}><input type="checkbox" checked={s.motivation.notifications[key]} onChange={(e) => save({ motivation: { notifications: { [key]: e.target.checked } } })} /> {label}</label>
            ))}
          </section>
        </div>
      )}
    </>
  );
}
