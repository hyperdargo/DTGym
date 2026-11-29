import { useState } from 'react';
import { Markdown } from '@gym/ui-core';
import { api, type BodySummary, type StatsOverview } from '../api';
import { KpiRow, MuscleCard, RANGES, RecordsCard, StreakCard, WeeklyCard, WeightCard } from '../components/StatsDashboard';
import { CoachLink } from '../components/CoachLink';
import { useAsync } from '../components/useAsync';
import { WeightProgress } from '../components/WeightProgress';

interface Report {
  recorded: { sessions: number; plannedSessions: number; consistencyPct: number | null; totalSets: number; totalVolumeKg: number; volumeByMuscle: Record<string, number>; bestSets: { exercise: string; weightKg: number; reps: number }[] };
  estimates: { oneRepMaxKg: { exercise: string; first: number; latest: number; changePct: number }[]; pushPullRatio: number | null; imbalanceNote: string | null };
  ai: { text: string; label: string } | null;
}

export function ProgressPage() {
  const [weeks, setWeeks] = useState<number>(12);
  const stats = useAsync(() => api.get<StatsOverview>(`/api/stats?weeks=${weeks}`), [weeks]);
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const r = useAsync(() => api.get<Report>(`/api/coach/progress?period=${period}&ai=1`), [period]);
  const body = useAsync(() => api.get<BodySummary>('/api/body').catch(() => null));
  const [bodyNow, setBodyNow] = useState<BodySummary | null>(null);
  const bodyData = bodyNow ?? body.data;
  const max = Math.max(1, ...Object.values(r.data?.recorded.volumeByMuscle ?? {}));

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Your numbers</p>
        <h1>Progress</h1>
      </header>
      <div className="filter-bar" role="group" aria-label="Date range">
        {RANGES.map((r) => <button key={r.weeks} className={`chip ${weeks === r.weeks ? 'active' : ''}`} aria-pressed={weeks === r.weeks} onClick={() => setWeeks(r.weeks)}>Last {r.label}</button>)}
      </div>
      {stats.error && <p className="error">{stats.error}</p>}
      {stats.loading && !stats.data && <div className="skeleton" style={{ height: 120 }} />}
      {stats.data && (
        <div className={`stats-board ${stats.loading ? 'refetching' : ''}`}>
          <KpiRow s={stats.data} rangeLabel={RANGES.find((x) => x.weeks === weeks)?.label ?? `${weeks} weeks`} />
          <div className="stats-grid">
            <StreakCard s={stats.data} />
            <WeeklyCard s={stats.data} />
            <WeightCard s={stats.data} />
            <MuscleCard s={stats.data} />
            <RecordsCard s={stats.data} />
          </div>
        </div>
      )}
      <div className="row section-head" style={{ justifyContent: 'space-between' }}>
        <h2>Coach report</h2>
        <div className="row" role="tablist">
          {(['week', 'month'] as const).map((p) => <button key={p} role="tab" aria-selected={period === p} className={`btn small ${period === p ? 'primary' : ''}`} onClick={() => setPeriod(p)}>{p === 'week' ? 'This week' : 'This month'}</button>)}
        </div>
      </div>
      {r.loading && <p className="muted">Loading…</p>}
      {r.error && <p className="error">{r.error}</p>}
      {r.data && (
        <div className="grid">
          <section className="card stack">
            <h2>Recorded <span className="tag recorded">From your logs</span></h2>
            <div>Sessions: <strong>{r.data.recorded.sessions}</strong> / {r.data.recorded.plannedSessions} planned ({r.data.recorded.consistencyPct ?? '—'}%)</div>
            <div>Sets: <strong>{r.data.recorded.totalSets}</strong> · Volume: <strong>{r.data.recorded.totalVolumeKg} kg</strong></div>
            {Object.entries(r.data.recorded.volumeByMuscle).map(([g, v]) => (
              <div key={g} className="small"><div className="row" style={{ justifyContent: 'space-between' }}><span style={{ textTransform: 'capitalize' }}>{g}</span><span>{v} kg</span></div>
                <div style={{ height: 6, background: 'var(--surface-2)', borderRadius: 3 }}><div style={{ width: `${(v / max) * 100}%`, height: 6, background: 'var(--ok)', borderRadius: 3 }} /></div></div>
            ))}
            <h3 className="small muted">Best sets</h3>
            {r.data.recorded.bestSets.map((b) => <div key={b.exercise} className="small">{b.exercise}: {b.weightKg} kg × {b.reps}</div>)}
          </section>
          <section className="card stack">
            <h2>Estimates <span className="tag">Calculated</span></h2>
            <p className="small muted">Estimated one-rep max (Epley formula) — not a measured lift.</p>
            {r.data.estimates.oneRepMaxKg.length === 0 && <p className="muted small">Log the same lift twice to see a trend.</p>}
            {r.data.estimates.oneRepMaxKg.map((e) => <div key={e.exercise}>{e.exercise}: ~{e.first} → ~{e.latest} kg ({e.changePct > 0 ? '+' : ''}{e.changePct}%)</div>)}
            {r.data.estimates.pushPullRatio !== null && <div className="small">Push : pull volume ≈ {r.data.estimates.pushPullRatio}</div>}
            {r.data.estimates.imbalanceNote && <div className="notice">{r.data.estimates.imbalanceNote}</div>}
          </section>
          <section className="card">
            <h2>Coach’s read <span className="tag ai">{r.data.ai?.label ?? 'AI estimate'}</span></h2>
            {r.data.ai ? <Markdown text={r.data.ai.text} /> : <p className="muted small">AI summary unavailable — share workout data with the coach in Profile to enable it.</p>}
            <CoachLink question={`What should my next goals be based on this ${period}?`} label="Set next goals" />
          </section>
          {bodyData && <WeightProgress data={bodyData} onChange={(b) => { setBodyNow(b); void stats.reload(); }} />}
        </div>
      )}
    </>
  );
}
