// Food: an opt-in meal log with today's eaten, burned and remaining calories against a gentle target.
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, type FoodDay, type MealSlot } from '../api';
import { useAsync } from '../components/useAsync';
import { canStep, MEAL_LABELS, MEALS, shiftDay, targetProgress } from '../lib/food';
import './food.css';

const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

export function FoodPage() {
  const [date, setDate] = useState<string | null>(null);
  const load = useAsync(() => api.get<FoodDay>(`/api/food${date ? `?date=${date}` : ''}`), [date]);
  const [now, setNow] = useState<FoodDay | null>(null);
  const d = now && (!date || now.date === date) ? now : load.data;
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<FoodDay>) => {
    setError(null);
    try { setNow(await fn()); } catch (e) { setError(message(e)); }
  };
  const go = (to: string) => { setNow(null); setDate(to); };

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Nutrition</p>
        <h1>Food</h1>
      </header>
      {load.error && <p className="error">{load.error}</p>}
      {load.loading && !d && <div className="skeleton" style={{ height: 120 }} />}
      {error && <p className="error" role="alert">{error}</p>}
      {d && !d.consent && <FoodOff careNote={d.careNote} onOn={() => run(() => api.put<FoodDay>('/api/food/consent', { on: true }))} />}
      {d?.consent && (
        <>
          <div className="row food-days" role="group" aria-label="Day">
            <button className="btn ghost small" disabled={!canStep(d.date, -1, d.today)} onClick={() => go(shiftDay(d.date, -1))} aria-label="Previous day">‹</button>
            <strong>{d.date === d.today ? 'Today' : dayLabel(d.date)}</strong>
            <button className="btn ghost small" disabled={!canStep(d.date, 1, d.today)} onClick={() => go(shiftDay(d.date, 1))} aria-label="Next day">›</button>
            {d.date !== d.today && <button className="link-btn" onClick={() => go(d.today)}>Back to today</button>}
          </div>
          <FoodTotals d={d} />
          <div className="grid food-grid">
            <AddFood date={d.date} onAdd={(body) => run(() => api.post<FoodDay>('/api/food', body))} />
            <MealList d={d} onRemove={(id) => run(() => api.del<FoodDay>(`/api/food/${id}`))} />
            <WeekBars week={d.week} target={d.target?.kcal ?? null} />
            <TargetCard d={d} onOff={() => {
              if (window.confirm('Turn off food logging? This deletes every food entry.')) void run(() => api.put<FoodDay>('/api/food/consent', { on: false }));
            }} />
          </div>
        </>
      )}
    </>
  );
}

function FoodOff({ careNote, onOn }: { readonly careNote: string; readonly onOn: () => void }) {
  return (
    <section className="card stack" style={{ maxWidth: 640 }}>
      <h2>Food logging is off</h2>
      <p className="muted">Log meals with their calories and see what you ate against a daily estimate, with the calories your workouts burned added back. It stays off until you turn it on.</p>
      <p className="small muted">{careNote}</p>
      <div><button className="btn primary" onClick={onOn}>Turn on food logging</button></div>
    </section>
  );
}

function FoodTotals({ d }: { readonly d: FoodDay }) {
  const p = targetProgress(d.eatenKcal, d.target?.kcal ?? null, d.burned.kcal);
  return (
    <section className="card stack food-totals">
      <div className="kpi-row food-tiles">
        <div className="kpi"><div className="stat-label">Eaten</div><div className="stat-num">{d.eatenKcal}<small>kcal</small></div></div>
        <div className="kpi"><div className="stat-label">Burned</div><div className="stat-num">{d.burned.kcal}<small>kcal</small></div><div className="small muted">{d.burned.workouts === 1 ? '1 workout' : `${d.burned.workouts} workouts`}</div></div>
        <div className="kpi"><div className="stat-label">Target</div><div className="stat-num">{d.target?.kcal ?? '—'}{d.target && <small>kcal</small>}</div></div>
        <div className="kpi"><div className="stat-label">{d.remainingKcal !== null && d.remainingKcal < 0 ? 'Over' : 'Remaining'}</div><div className="stat-num">{d.remainingKcal === null ? '—' : Math.abs(d.remainingKcal)}{d.remainingKcal !== null && <small>kcal</small>}</div></div>
      </div>
      {p !== null && (
        <div className="food-bar" role="img" aria-label={`${d.eatenKcal} of ${(d.target?.kcal ?? 0) + d.burned.kcal} kcal`}>
          <span className={p > 100 ? 'over' : ''} style={{ width: `${Math.min(100, p)}%` }} />
        </div>
      )}
    </section>
  );
}

function AddFood({ date, onAdd }: { readonly date: string; readonly onAdd: (b: { name: string; kcal: number; meal: MealSlot; date: string }) => Promise<void> }) {
  const [meal, setMeal] = useState<MealSlot>('breakfast');
  const [name, setName] = useState('');
  const [kcal, setKcal] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(kcal);
    if (!name.trim()) return setErr('Name the food.');
    if (!Number.isInteger(n) || n < 0 || n > 5000) return setErr('Calories must be a whole number from 0 to 5000.');
    setErr(null);
    setBusy(true);
    await onAdd({ name: name.trim(), kcal: n, meal, date });
    setBusy(false);
    setName('');
    setKcal('');
  };
  return (
    <section className="card stack">
      <h2>Add food</h2>
      <form className="stack" onSubmit={submit}>
        <select value={meal} onChange={(e) => setMeal(e.target.value as MealSlot)} aria-label="Meal">
          {MEALS.map((m) => <option key={m} value={m}>{MEAL_LABELS[m]}</option>)}
        </select>
        <input className="input" maxLength={80} placeholder="Food, e.g. Rice and dal" value={name} onChange={(e) => setName(e.target.value)} aria-label="Food name" />
        <div className="row">
          <input className="input" style={{ maxWidth: 140 }} type="number" min={0} max={5000} placeholder="kcal" value={kcal} onChange={(e) => setKcal(e.target.value)} aria-label="Calories" />
          <button className="btn primary" disabled={busy}>Add</button>
        </div>
        {err && <p className="error small" role="alert">{err}</p>}
      </form>
    </section>
  );
}

function MealList({ d, onRemove }: { readonly d: FoodDay; readonly onRemove: (id: string) => void }) {
  return (
    <section className="card stack">
      <h2>Meals</h2>
      {d.eatenKcal === 0 && d.meals.every((m) => m.items.length === 0) && <p className="muted">Nothing logged for this day yet.</p>}
      {d.meals.filter((m) => m.items.length > 0).map((m) => (
        <div key={m.meal}>
          <h3 className="food-meal">{MEAL_LABELS[m.meal]} <span className="muted small">{m.kcal} kcal</span></h3>
          <ul className="history">
            {m.items.map((f) => (
              <li key={f.id}>
                <span>{f.name}</span>
                <span className="history-val">{f.kcal} kcal <button className="link-btn" onClick={() => onRemove(f.id)} aria-label={`Remove ${f.name}`}>Remove</button></span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function WeekBars({ week, target }: { readonly week: FoodDay['week']; readonly target: number | null }) {
  const max = Math.max(1, target ?? 0, ...week.map((w) => w.kcal));
  return (
    <section className="card stack">
      <h2>Last 7 days</h2>
      <div className="bars" role="img" aria-label={week.map((w) => `${dayLabel(w.date)} ${w.kcal} kcal`).join(', ')}>
        {week.map((w) => (
          <div className="bar-col" key={w.date}>
            <span style={{ height: `${(w.kcal / max) * 100}%` }} />
            <small>{new Date(`${w.date}T12:00:00`).toLocaleDateString([], { weekday: 'narrow' })}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function TargetCard({ d, onOff }: { readonly d: FoodDay; readonly onOff: () => void }) {
  return (
    <section className="card stack">
      <h2>Your target {d.target && <span className="tag">Estimate</span>}</h2>
      {d.target ? (
        <ul className="small muted food-basis">{d.target.basis.map((b) => <li key={b}>{b}</li>)}</ul>
      ) : d.targetNote ? (
        <p className="muted">{d.targetNote}</p>
      ) : (
        <p className="muted">
          For a daily estimate, add {d.missing.join(', ')} on the <Link to="/health">Health page</Link>. You can log food without it.
        </p>
      )}
      <p className="small muted">{d.careNote}</p>
      <div><button className="btn ghost small" onClick={onOff}>Turn off food logging</button></div>
    </section>
  );
}
