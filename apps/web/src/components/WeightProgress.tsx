// Weight progress on the Progress page: log any day (one entry per day, re-logging replaces it),
// see change since the first entry, the trend, and a week-by-week table.
import { useState, type FormEvent } from 'react';
import { api, type BodySummary } from '../api';
import { WeightTrendChart } from './BodyStats';

interface WeekRow { readonly weekOf: string; readonly avgKg: number; readonly entries: number; readonly deltaKg: number | null }

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Pure: daily logs → weekly averages (weeks start on Sunday), newest first. */
export function weeklyRows(logs: BodySummary['logs']): WeekRow[] {
  const byWeek = new Map<string, number[]>();
  for (const l of logs) {
    const d = new Date(`${l.date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - d.getUTCDay());
    const key = d.toISOString().slice(0, 10);
    byWeek.set(key, [...(byWeek.get(key) ?? []), l.weightKg]);
  }
  const weeks = [...byWeek.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([weekOf, ws]) => ({ weekOf, avgKg: round1(ws.reduce((a, b) => a + b, 0) / ws.length), entries: ws.length }));
  return weeks.map((w, i) => ({ ...w, deltaKg: i === 0 ? null : round1(w.avgKg - weeks[i - 1]!.avgKg) })).reverse();
}

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

export function WeightProgress({ data, onChange }: { readonly data: BodySummary; readonly onChange: (b: BodySummary) => void }) {
  const [kg, setKg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const turnOn = async () => {
    setBusy(true);
    try { onChange(await api.put<BodySummary>('/api/body/consent', { on: true })); } catch (e) { setError(e instanceof Error ? e.message : 'Could not turn on tracking.'); } finally { setBusy(false); }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(kg);
    if (!kg.trim() || !Number.isFinite(n) || n < 25 || n > 350) return setError('Enter a weight between 25 and 350 kg.');
    setBusy(true);
    setError(null);
    try {
      onChange(await api.post<BodySummary>('/api/body', { weightKg: n, tune: false }));
      setKg('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  if (!data.profile.consent) {
    return (
      <section className="card stack">
        <h2>Body weight</h2>
        <p className="muted">Track your weight by day or by week and see how far you've come. It's off until you turn it on, and you can delete it any time in Health.</p>
        <div className="row"><button className="btn primary" disabled={busy} onClick={turnOn}>Turn on weight tracking</button></div>
        {error && <p className="error small" role="alert">{error}</p>}
      </section>
    );
  }

  const first = data.logs[0] ?? null;
  const rows = weeklyRows(data.logs);
  return (
    <section className="card stack">
      <h2>Body weight <span className="tag recorded">Your entries</span></h2>
      <div className="stat-row">
        <div><div className="stat-num">{data.latest ? data.latest.weightKg : '—'}<small>kg</small></div><div className="small muted">Latest{data.latest ? ` · ${data.latest.date}` : ''}</div></div>
        {data.changeKg !== null && first && <div><div className="stat-num">{signed(data.changeKg)}<small>kg</small></div><div className="small muted">Since {first.date}</div></div>}
        {data.trendKgPerWeek !== null && <div><div className="stat-num">{signed(data.trendKgPerWeek)}<small>kg/wk</small></div><div className="small muted">Recent trend</div></div>}
        {data.bmi && <div><div className="stat-num">{data.bmi.value}</div><div className="small muted">BMI · {data.bmi.category}</div></div>}
      </div>
      <form className="row" onSubmit={submit}>
        <input className="input" style={{ maxWidth: 140 }} type="number" step="0.1" min={25} max={350} placeholder="kg" value={kg} onChange={(e) => setKg(e.target.value)} aria-label="Today's weight in kg" />
        <button className="btn primary" disabled={busy}>Log today's weight</button>
        <span className="small muted">Log daily or once a week. Logging again today replaces today's entry.</span>
      </form>
      {error && <p className="error small" role="alert">{error}</p>}
      <WeightTrendChart logs={data.logs} trend={null} />
      {rows.length > 0 && (
        <table>
          <thead><tr><th>Week of</th><th>Average</th><th>Change</th><th>Entries</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.weekOf}><td>{r.weekOf}</td><td>{r.avgKg} kg</td><td>{r.deltaKg === null ? '—' : `${signed(r.deltaKg)} kg`}</td><td>{r.entries}</td></tr>)}</tbody>
        </table>
      )}
      <p className="small muted">{data.bmi ? `${data.note} ` : ''}{data.careNote}</p>
    </section>
  );
}
