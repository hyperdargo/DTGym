// Body stats UI: weekly check-in card (dashboard), opt-in profile (Health) and weight trend chart
// (Progress). Everything is off until the member turns it on, and turning it off deletes the data.
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Markdown } from '@gym/ui-core';
import { api, type BodyAdjustment, type BodyGoal, type BodySummary } from '../api';
import { DayOverrideAction } from './ChatActionView';
import { useAsync } from './useAsync';

export const GOALS: readonly { value: BodyGoal; label: string }[] = [
  { value: 'strength', label: 'Get stronger' },
  { value: 'muscle', label: 'Build muscle' },
  { value: 'fat_loss', label: 'Lose fat gradually' },
  { value: 'fitness', label: 'General fitness' },
  { value: 'endurance', label: 'Endurance' },
];

const NOTIFIED_KEY = 'dtgym.bodyCheckInNotified';

function readStore(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeStore(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* private mode: notifications just repeat */ }
}

function AdjustmentView({ adjustment }: { readonly adjustment: BodyAdjustment }) {
  const o = adjustment.override;
  return (
    <div className="stack" style={{ marginTop: 8 }}>
      <Markdown text={adjustment.message} />
      {o && <DayOverrideAction action={{ type: 'day_override', overrideId: o.id, date: o.date, dayName: new Date(`${o.date}T12:00:00`).toLocaleDateString([], { weekday: 'long' }), title: o.title }} />}
    </div>
  );
}

/** Weekly weigh-in prompt. Hidden unless body tracking is on and a check-in is due. */
export function BodyCheckInCard() {
  const body = useAsync(() => api.get<BodySummary>('/api/body').catch(() => null));
  const [kg, setKg] = useState('');
  const [result, setResult] = useState<BodySummary | null>(null);
  const [error, setError] = useState('');
  const check = body.data?.checkIn;

  // One browser notification per due week, outside quiet hours (the server decides notifyNow).
  useEffect(() => {
    if (!check?.notifyNow || readStore(NOTIFIED_KEY) === check.nextDue) return;
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('DTGym weekly check-in', { body: 'Log your weight and your coach will tune your next workout. Skip any week you like.', icon: '/favicon.svg' });
    }
    writeStore(NOTIFIED_KEY, check.nextDue);
  }, [check?.notifyNow, check?.nextDue]);

  if (result) {
    return (
      <section className="card">
        <h2>Weekly check-in</h2>
        <p>Thanks, logged <strong>{result.latest?.weightKg} kg</strong>.</p>
        {result.adjustment && <AdjustmentView adjustment={result.adjustment} />}
        <p className="small muted">{result.careNote}</p>
      </section>
    );
  }
  if (!check?.due) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(kg);
    if (!Number.isFinite(n) || n < 25 || n > 350) { setError('Enter a weight between 25 and 350 kg.'); return; }
    try {
      setResult(await api.post<BodySummary>('/api/body', { weightKg: n }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    }
  };
  const skip = async () => {
    await api.post('/api/body/check-in/snooze').catch(() => null);
    void body.reload();
  };
  return (
    <section className="card">
      <h2>Weekly check-in</h2>
      <p>{check.prompt}</p>
      <form className="row" onSubmit={submit}>
        <input className="input" style={{ maxWidth: 140 }} type="number" step="0.1" min={25} max={350} placeholder="kg" value={kg} onChange={(e) => setKg(e.target.value)} aria-label="Weight in kg" />
        <button className="btn primary">Log &amp; tune</button>
        <button type="button" className="btn ghost" onClick={skip}>Not now</button>
      </form>
      {error && <p className="error small">{error}</p>}
    </section>
  );
}

/** Opt-in profile on the Health page. */
export function BodyProfileCard({ data, onChange }: { readonly data: BodySummary; readonly onChange: (b: BodySummary) => void }) {
  const p = data.profile;
  const [msg, setMsg] = useState('');
  const [adjustment, setAdjustment] = useState<BodyAdjustment | null>(null);

  const toggle = async (on: boolean) => {
    if (!on && !window.confirm('Turn off body tracking? This permanently deletes your weight history, height, birth year, sex and goal.')) return;
    onChange(await api.put<BodySummary>('/api/body/consent', { on }));
    setMsg(on ? 'Body tracking is on.' : 'Body tracking is off and your body data was deleted.');
  };
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const num = (k: string) => { const v = String(f.get(k) ?? ''); return v ? Number(v) : null; };
    const str = (k: string) => { const v = String(f.get(k) ?? ''); return v || null; };
    onChange(await api.patch<BodySummary>('/api/body/profile', { heightCm: num('heightCm'), birthYear: num('birthYear'), sex: str('sex'), goal: str('goal') }));
    setMsg('Saved.');
  };
  const tune = async () => setAdjustment(await api.post<BodyAdjustment>('/api/body/adjust'));

  if (!p.consent) {
    return (
      <section className="card">
        <h2>Body stats</h2>
        <p className="muted">Optional. Add your height, age and goal, and log your weight once a week. Your coach then suggests sets and reps that fit you. Suggestions apply only when you accept them, and your trainer's plan never changes.</p>
        <p className="small muted">Private to you and your gym's coaching tools. Turn it off at any time to delete it all.</p>
        <button className="btn primary" onClick={() => toggle(true)}>Turn on body tracking</button>
        {msg && <p className="small muted">{msg}</p>}
      </section>
    );
  }
  const thisYear = new Date().getFullYear();
  return (
    <form className="card" onSubmit={save}>
      <h2>Body stats</h2>
      <div className="grid">
        <label>Height (cm)<input className="input" name="heightCm" type="number" min={100} max={250} defaultValue={p.heightCm ?? ''} /></label>
        <label>Birth year<input className="input" name="birthYear" type="number" min={1920} max={thisYear - 11} defaultValue={p.birthYear ?? ''} /></label>
        <label>Sex (optional)
          <select className="input" name="sex" defaultValue={p.sex ?? ''}>
            <option value="">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option>
          </select>
        </label>
        <label>Goal
          <select className="input" name="goal" defaultValue={p.goal ?? ''}>
            <option value="">Not set</option>{GOALS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
        </label>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn primary">Save</button>
        <button type="button" className="btn" onClick={tune}>Tune my next workout</button>
        <button type="button" className="btn ghost" onClick={() => toggle(false)}>Turn off &amp; delete</button>
        {msg && <span className="small muted">{msg}</span>}
      </div>
      {adjustment && <AdjustmentView adjustment={adjustment} />}
      <p className="small muted" style={{ marginTop: 8 }}>{data.careNote} Sharing these with the AI coach is a separate switch on your <Link to="/profile">Profile</Link>.</p>
    </form>
  );
}

/** Small dependency-free SVG line chart of weight entries. */
export function WeightTrendChart({ logs, trend }: { readonly logs: BodySummary['logs']; readonly trend: number | null }) {
  if (logs.length < 2) return <p className="muted small">Log your weight on two different days to see a chart.</p>;
  const w = 560; const h = 160; const pad = 28;
  const ys = logs.map((l) => l.weightKg);
  const lo = Math.floor(Math.min(...ys) - 1); const hi = Math.ceil(Math.max(...ys) + 1);
  const t0 = Date.parse(logs[0]!.date); const t1 = Math.max(t0 + 1, Date.parse(logs.at(-1)!.date));
  const x = (d: string) => pad + ((Date.parse(d) - t0) / (t1 - t0)) * (w - pad * 2);
  const y = (v: number) => h - pad - ((v - lo) / (hi - lo)) * (h - pad * 2);
  const path = logs.map((l, i) => `${i ? 'L' : 'M'}${x(l.date).toFixed(1)},${y(l.weightKg).toFixed(1)}`).join(' ');
  const label = `Weight from ${logs[0]!.date} to ${logs.at(-1)!.date}: ${ys[0]} to ${ys.at(-1)} kg`;
  return (
    <div className="stack">
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label={label} style={{ maxWidth: w }}>
        <line x1={pad} x2={w - pad} y1={h - pad} y2={h - pad} stroke="currentColor" opacity={0.2} />
        <text x={4} y={y(hi) + 4} fontSize={11} fill="currentColor" opacity={0.6}>{hi}</text>
        <text x={4} y={y(lo) + 4} fontSize={11} fill="currentColor" opacity={0.6}>{lo}</text>
        <path d={path} fill="none" stroke="var(--accent, #FF5A1F)" strokeWidth={2.5} strokeLinejoin="round" />
        {logs.map((l) => <circle key={l.id} cx={x(l.date)} cy={y(l.weightKg)} r={3.5} fill="var(--accent, #FF5A1F)"><title>{`${l.date}: ${l.weightKg} kg`}</title></circle>)}
        <text x={pad} y={h - 8} fontSize={11} fill="currentColor" opacity={0.6}>{logs[0]!.date}</text>
        <text x={w - pad} y={h - 8} fontSize={11} fill="currentColor" opacity={0.6} textAnchor="end">{logs.at(-1)!.date}</text>
      </svg>
      {trend !== null && <div className="small muted">Recent trend: {trend > 0 ? '+' : ''}{trend} kg per week (last 4 weeks).</div>}
    </div>
  );
}
