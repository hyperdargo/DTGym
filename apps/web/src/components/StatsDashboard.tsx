import { Link } from 'react-router-dom';
// The charts half of the Progress page: headline numbers with their change and a weekly sparkline,
// the streak and a day-by-day activity grid, weekly totals, weight over time, muscle split and
// personal records. All from GET /api/stats, scoped by one range control at the top.
import { useState } from 'react';
import type { StatTotals, StatsOverview } from '../api';
import { ActivityHeatmap, ColumnChart, compact, heatLevels, LineChart, MeterList, shortDate, Sparkline, TableView } from './charts';
import { GroupIcon, groupLabel } from './ExerciseMeta';

export const RANGES = [{ weeks: 4, label: '4 weeks' }, { weeks: 12, label: '12 weeks' }, { weeks: 26, label: '6 months' }] as const;

type Metric = keyof StatTotals;
const METRICS: readonly { key: Metric; label: string; unit: string; format: (n: number) => string }[] = [
  { key: 'sessions', label: 'Workouts', unit: '', format: (n) => String(n) },
  { key: 'sets', label: 'Sets', unit: '', format: (n) => String(n) },
  { key: 'volumeKg', label: 'Volume', unit: 'kg', format: (n) => `${compact(n)} kg` },
  { key: 'kcal', label: 'Calories', unit: 'kcal', format: (n) => `${compact(n)} kcal` },
  { key: 'minutes', label: 'Gym time', unit: 'h', format: (n) => (n >= 60 ? `${Math.round(n / 6) / 10} h` : `${n} min`) },
];

/** Pure: signed change against the previous period, or null when there's nothing to compare. */
export function changeOf(now: number, before: number): { pct: number | null; diff: number } {
  return { diff: now - before, pct: before > 0 ? Math.round(((now - before) / before) * 100) : null };
}

function Kpi({ label, value, unit, now, before, spark, rangeLabel }: {
  readonly label: string; readonly value: string; readonly unit?: string; readonly now: number; readonly before: number; readonly spark: number[]; readonly rangeLabel: string;
}) {
  const { pct, diff } = changeOf(now, before);
  const dir = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}{unit && <small>{unit}</small>}</div>
      <div className="kpi-foot">
        <span className={`delta ${dir}`}>
          <span aria-hidden="true">{dir === 'up' ? '▲' : dir === 'down' ? '▼' : '•'}</span>
          {pct === null ? (before === 0 && now > 0 ? 'new' : 'same') : `${Math.abs(pct)}%`}
          <span className="sr-only">{` versus the previous ${rangeLabel}`}</span>
        </span>
        <Sparkline values={spark} label={`${label} by week`} />
      </div>
    </div>
  );
}

export function KpiRow({ s, rangeLabel }: { readonly s: StatsOverview; readonly rangeLabel: string }) {
  const by = (k: Metric) => s.weekly.map((w) => w[k]);
  const hours = Math.round(s.totals.minutes / 6) / 10;
  return (
    <div className="kpi-row">
      <Kpi label="Workouts" value={String(s.totals.sessions)} now={s.totals.sessions} before={s.previous.sessions} spark={by('sessions')} rangeLabel={rangeLabel} />
      <Kpi label="Sets" value={String(s.totals.sets)} now={s.totals.sets} before={s.previous.sets} spark={by('sets')} rangeLabel={rangeLabel} />
      <Kpi label="Volume" value={compact(s.totals.volumeKg)} unit="kg" now={s.totals.volumeKg} before={s.previous.volumeKg} spark={by('volumeKg')} rangeLabel={rangeLabel} />
      <Kpi label="Calories" value={compact(s.totals.kcal)} unit="kcal" now={s.totals.kcal} before={s.previous.kcal} spark={by('kcal')} rangeLabel={rangeLabel} />
      <Kpi label="Gym time" value={String(hours)} unit="h" now={s.totals.minutes} before={s.previous.minutes} spark={by('minutes')} rangeLabel={rangeLabel} />
    </div>
  );
}

export function StreakCard({ s }: { readonly s: StatsOverview }) {
  const levels = heatLevels(s.days.map((d) => d.sets || (d.minutes > 0 ? 1 : 0)));
  const days = s.days.map((d, i) => ({
    date: d.date, restDay: d.restDay, level: levels[i]!,
    label: d.active ? [d.sets ? `${d.sets} sets` : null, d.minutes ? `${d.minutes} min` : null].filter(Boolean).join(' · ') || 'Trained' : d.restDay ? 'Rest day' : 'No training',
  }));
  const pct = Math.round((s.activeDays / Math.max(1, s.days.filter((d) => !d.restDay).length)) * 100);
  return (
    <section className="card stack streak-card">
      <h2>Streak</h2>
      <div className="streak-hero">
        <div>
          <div className="hero-num">{s.streak.current}<small>{s.streak.current === 1 ? 'day' : 'days'}</small></div>
          <div className="small muted">Current streak · rest days don't break it</div>
        </div>
        <div className="streak-side">
          <div><strong>{s.streak.best}</strong> <span className="muted small">best</span></div>
          <div><strong>{s.activeDays}</strong> <span className="muted small">days trained</span></div>
          <div><strong>{Math.min(100, pct)}%</strong> <span className="muted small">of training days</span></div>
        </div>
      </div>
      {s.streak.current > 0 && s.streak.current >= s.streak.best && <p className="notice small">This is your best streak yet. Keep it going.</p>}
      <ActivityHeatmap days={days} />
    </section>
  );
}

export function WeeklyCard({ s }: { readonly s: StatsOverview }) {
  const [metric, setMetric] = useState<Metric>('volumeKg');
  const m = METRICS.find((x) => x.key === metric)!;
  const data = s.weekly.map((w) => ({ key: w.weekStart, label: shortDate(w.weekStart), value: metric === 'minutes' ? Math.round(w.minutes / 6) / 10 : w[metric], display: m.format(w[metric]) }));
  const avg = s.weekly.reduce((a, w) => a + w[metric], 0) / Math.max(1, s.weekly.length);
  return (
    <section className="card stack weekly-card">
      <h2>Week by week</h2>
      <div className="seg" role="tablist" aria-label="Measure">
        {METRICS.map((x) => <button key={x.key} role="tab" aria-selected={metric === x.key} className={metric === x.key ? 'on' : ''} onClick={() => setMetric(x.key)}>{x.label}</button>)}
      </div>
      <ColumnChart data={data} title={`${m.label} per week`} />
      <p className="small muted">Average {m.format(Math.round(avg * 10) / 10)} a week. Weeks start on Sunday.</p>
      <TableView head={['Week of', 'Workouts', 'Sets', 'Volume', 'Calories', 'Gym time']}
        rows={[...s.weekly].reverse().map((w) => [shortDate(w.weekStart), w.sessions, w.sets, `${w.volumeKg} kg`, `${w.kcal} kcal`, `${w.minutes} min`])} />
    </section>
  );
}

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

export function WeightCard({ s }: { readonly s: StatsOverview }) {
  const w = s.weight;
  if (!w) return null;
  return (
    <section className="card stack">
      <h2>Weight <span className="tag recorded">Your entries</span></h2>
      <div className="stat-row">
        <div><div className="stat-num">{w.latestKg ?? '—'}<small>kg</small></div><div className="stat-label">Latest</div></div>
        {w.rangeChangeKg !== null && <div><div className="stat-num">{signed(w.rangeChangeKg)}<small>kg</small></div><div className="stat-label">In this range</div></div>}
        {w.changeKg !== null && <div><div className="stat-num">{signed(w.changeKg)}<small>kg</small></div><div className="stat-label">Since you started</div></div>}
        {w.minKg !== null && w.maxKg !== null && <div><div className="stat-num">{w.minKg}–{w.maxKg}</div><div className="stat-label">Low – high</div></div>}
        {w.bmi && <div><div className="stat-num">{w.bmi.value}</div><div className="stat-label">BMI · {w.bmi.category}</div></div>}
      </div>
      <Link className="link" to="/weight">{w.bmi ? 'Log weight and see BMI →' : 'Add your height for BMI →'}</Link>
      <LineChart points={w.logs.map((l) => ({ date: l.date, value: l.weightKg }))} unit="kg" title="Body weight" />
      {w.logs.length > 0 && <TableView head={['Date', 'Weight']} rows={[...w.logs].reverse().map((l) => [shortDate(l.date), `${l.weightKg} kg`])} />}
    </section>
  );
}

export function MuscleCard({ s }: { readonly s: StatsOverview }) {
  if (s.muscles.length === 0) return null;
  const total = s.muscles.reduce((a, m) => a + m.sets, 0);
  return (
    <section className="card stack">
      <h2>Muscle split <span className="muted small">sets</span></h2>
      <MeterList rows={s.muscles.map((m) => ({
        key: m.group, value: m.sets, display: `${m.sets} · ${Math.round((m.sets / total) * 100)}%`,
        label: <><GroupIcon group={m.group} size="sm" /> {groupLabel(m.group)}</>,
      }))} />
    </section>
  );
}

export function RecordsCard({ s }: { readonly s: StatsOverview }) {
  if (s.records.length === 0) return null;
  return (
    <section className="card stack">
      <h2>Personal records <span className="tag">Estimated 1RM</span></h2>
      <ul className="records">
        {s.records.map((r) => (
          <li key={r.exerciseId}>
            <GroupIcon group={r.muscleGroup} size="sm" />
            <div className="rec-name">
              <strong>{r.name}</strong>
              <span className="small muted">Best {r.best.weightKg} kg × {r.best.reps} · {shortDate(r.best.date)}</span>
            </div>
            <Sparkline values={r.trend.map((t) => t.e1rmKg)} label={`${r.name} estimated one-rep max over time`} />
            <div className="rec-num">
              <strong>{r.best.e1rmKg}<small> kg</small></strong>
              {r.changePct !== null && <span className={`delta ${r.changePct > 0 ? 'up' : r.changePct < 0 ? 'down' : 'flat'}`}>{signed(r.changePct)}%</span>}
            </div>
          </li>
        ))}
      </ul>
      <p className="small muted">Estimated one-rep max from your best set (Epley formula), not a tested lift.</p>
    </section>
  );
}
