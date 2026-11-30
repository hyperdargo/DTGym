// BMI with a simple scale, or a one-field form to add height when it's missing.
import { useState, type FormEvent } from 'react';
import { api, type BodySummary } from '../api';

const MIN = 15;
const MAX = 40;
const BANDS = [
  { to: 18.5, label: 'Under', cls: 'under' },
  { to: 25, label: 'Healthy', cls: 'healthy' },
  { to: 30, label: 'Over', cls: 'over' },
  { to: MAX, label: 'Obese', cls: 'obese' },
] as const;

const pos = (v: number) => `${((Math.min(MAX, Math.max(MIN, v)) - MIN) / (MAX - MIN)) * 100}%`;

export function BmiCard({ data, onChange }: { readonly data: BodySummary; readonly onChange: (b: BodySummary) => void }) {
  const [cm, setCm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(cm);
    if (!Number.isFinite(n) || n < 100 || n > 250) return setError('Enter your height in cm (100–250).');
    setBusy(true);
    setError(null);
    try {
      onChange(await api.patch<BodySummary>('/api/body/profile', { heightCm: n }));
      setEditing(false);
      setCm('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  const form = (
    <form className="row" onSubmit={save}>
      <input className="input" style={{ maxWidth: 130 }} type="number" min={100} max={250} step="0.5" placeholder="Height cm" value={cm} onChange={(e) => setCm(e.target.value)} aria-label="Height in cm" />
      <button className="btn primary" disabled={busy}>Save height</button>
      {editing && <button type="button" className="btn ghost" onClick={() => setEditing(false)}>Cancel</button>}
    </form>
  );

  if (!data.profile.consent) return null;
  if (!data.bmi || editing) {
    return (
      <section className="card stack bmi-card">
        <h2>BMI</h2>
        <p className="muted">{data.latest ? 'Add your height once and your BMI appears here, updated every time you log your weight.' : 'Add your height and log your weight to see your BMI.'}</p>
        {form}
        {error && <p className="error small" role="alert">{error}</p>}
      </section>
    );
  }

  const v = data.bmi.value;
  return (
    <section className="card stack bmi-card">
      <h2>BMI <span className="tag">Calculated</span></h2>
      <div className="bmi-head">
        <div className="stat-num">{v}</div>
        <div>
          <div className="bmi-cat">{data.bmi.category}</div>
          <div className="small muted">{data.latest?.weightKg} kg · {data.heightCm} cm <button className="link-btn" onClick={() => setEditing(true)}>Change height</button></div>
        </div>
      </div>
      <div className="bmi-scale" role="img" aria-label={`BMI ${v}, ${data.bmi.category}. Healthy range is 18.5 to 25.`}>
        {BANDS.map((b, i) => {
          const from = i === 0 ? MIN : BANDS[i - 1]!.to;
          return <span key={b.cls} className={`bmi-band ${b.cls}`} style={{ width: `${((b.to - from) / (MAX - MIN)) * 100}%` }}><small>{b.label}</small></span>;
        })}
        <span className="bmi-marker" style={{ left: pos(v) }} aria-hidden="true" />
      </div>
      <div className="bmi-ticks small muted" aria-hidden="true">
        {[18.5, 25, 30].map((t) => <span key={t} style={{ left: pos(t) }}>{t}</span>)}
      </div>
      <p className="small muted">{data.note}</p>
    </section>
  );
}
