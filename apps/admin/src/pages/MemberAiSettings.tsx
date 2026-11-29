// Per-member AI coach settings. Members can't change these themselves; they only control their
// own privacy choices (what data the coach may use).
import { useEffect, useState } from 'react';
import { api } from '../api';

type Frequency = 'off' | 'low' | 'normal' | 'high';
type Personality = 'friendly' | 'calm' | 'upbeat' | 'coach';
type Trigger = 'morning' | 'preWorkout' | 'duringWorkout' | 'postWorkout' | 'inactivity';
interface Settings {
  aiEnabled: boolean;
  aiBlocked: boolean;
  motivation: { frequency: Frequency; personality: Personality; quietHours: { start: string; end: string } | null; notifications: Record<Trigger, boolean> };
}

const TRIGGERS: [Trigger, string][] = [
  ['morning', 'Morning message'], ['preWorkout', 'Before workouts'], ['duringWorkout', 'During workouts'], ['postWorkout', 'After workouts'], ['inactivity', 'After a break'],
];

export function MemberAiSettings({ memberId, name, onClose }: { memberId: string; name: string; onClose: () => void }) {
  const [s, setS] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const url = `/api/admin/members/${memberId}/ai-settings`;

  useEffect(() => {
    api.get<Settings>(url).then(setS).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load'));
  }, [url]);

  const save = async (patch: { aiEnabled?: boolean; motivation?: Partial<Omit<Settings['motivation'], 'notifications'>> & { notifications?: Partial<Record<Trigger, boolean>> } }) => {
    setError(null);
    setSaved(false);
    try {
      setS(await api.patch<Settings>(url, patch));
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  };

  return (
    <section className="card stack" aria-label={`AI settings for ${name}`}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>AI coach · {name}</h2>
        <button className="btn small" onClick={onClose}>Close</button>
      </div>
      {error && <p className="error small" role="alert">{error}</p>}
      {saved && <p className="small" role="status">Saved.</p>}
      {!s ? <p className="muted">Loading…</p> : (
        <>
          <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={s.aiEnabled} onChange={(e) => save({ aiEnabled: e.target.checked })} /> AI coach on for this member</label>
          {s.aiBlocked && <p className="small muted">AI access is currently disabled for this member in the Members table.</p>}
          <label>Motivation messages
            <select value={s.motivation.frequency} onChange={(e) => save({ motivation: { frequency: e.target.value as Frequency } })}>
              <option value="off">Off</option><option value="low">Low (1/day)</option><option value="normal">Normal (up to 3/day)</option><option value="high">High (up to 5/day)</option>
            </select>
          </label>
          <label>Coaching personality
            <select value={s.motivation.personality} onChange={(e) => save({ motivation: { personality: e.target.value as Personality } })}>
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
        </>
      )}
    </section>
  );
}
