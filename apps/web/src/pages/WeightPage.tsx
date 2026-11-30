// Weight: today's number, change since the start and BMI up top, then the log form, chart and history.
import { useState } from 'react';
import { api, type BodySummary } from '../api';
import { BmiCard } from '../components/BmiCard';
import { useAsync } from '../components/useAsync';
import { WeightProgress } from '../components/WeightProgress';

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

export function WeightPage() {
  const body = useAsync(() => api.get<BodySummary>('/api/body'));
  const [now, setNow] = useState<BodySummary | null>(null);
  const b = now ?? body.data;

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Body</p>
        <h1>Weight</h1>
      </header>
      {body.error && <p className="error">{body.error}</p>}
      {body.loading && !b && <div className="skeleton" style={{ height: 120 }} />}
      {b && (
        <>
          {b.profile.consent && (
            <div className="kpi-row weight-tiles">
              <div className="kpi"><div className="stat-label">Current</div><div className="stat-num">{b.latest?.weightKg ?? '—'}<small>kg</small></div><div className="small muted">{b.latest ? dayLabel(b.latest.date) : 'No entry yet'}</div></div>
              <div className="kpi"><div className="stat-label">Change</div><div className="stat-num">{b.changeKg !== null && b.logs.length > 1 ? signed(b.changeKg) : '—'}<small>kg</small></div><div className="small muted">{b.logs[0] && b.logs.length > 1 ? `Since ${dayLabel(b.logs[0].date)}` : 'Log twice to compare'}</div></div>
              <div className="kpi"><div className="stat-label">BMI</div><div className="stat-num">{b.bmi?.value ?? '—'}</div><div className="small muted">{b.bmi?.category ?? (b.heightCm ? 'Log your weight' : 'Add your height')}</div></div>
            </div>
          )}
          <div className="grid weight-grid">
            <BmiCard data={b} onChange={setNow} />
            <WeightProgress data={b} onChange={setNow} />
            {b.profile.consent && b.logs.length > 0 && (
              <section className="card stack">
                <h2>Recent entries</h2>
                <ul className="history">
                  {[...b.logs].reverse().slice(0, 10).map((l, i, arr) => {
                    const prev = arr[i + 1];
                    const d = prev ? Math.round((l.weightKg - prev.weightKg) * 10) / 10 : null;
                    return (
                      <li key={l.id}>
                        <span>{dayLabel(l.date)}</span>
                        <span className="history-val">{l.weightKg} kg{d !== null && d !== 0 && <small className="muted"> {signed(d)}</small>}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
        </>
      )}
    </>
  );
}
