import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Today, type VisitSummary, type WaterDay } from '../api';
import { useAsync } from './useAsync';

const pad = (n: number) => String(n).padStart(2, '0');
export const formatDuration = (sec: number) => `${Math.floor(sec / 3600)}:${pad(Math.floor((sec % 3600) / 60))}:${pad(sec % 60)}`;
export const formatMinutes = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`);

/** Live ticking seconds since a start instant. */
function useElapsed(startIso: string | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startIso) return undefined;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [startIso]);
  return startIso ? Math.max(0, Math.round((now - Date.parse(startIso)) / 1000)) : 0;
}

export function GymTimerCard() {
  const summary = useAsync(() => api.get<VisitSummary>('/api/visits/summary'));
  const [data, setData] = useState<VisitSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const current = data ?? summary.data;
  const elapsed = useElapsed(current?.active?.checkInAt ?? null);

  const act = async (path: 'check-in' | 'check-out') => {
    setBusy(true);
    try {
      setData(await api.post<VisitSummary>(`/api/visits/${path}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card wellness-card">
      <h2>Gym time <span className="streak" title={`Best: ${current?.streak.best ?? 0} days`}>🔥 {current?.streak.current ?? 0}-day streak</span></h2>
      {!current ? <p className="muted">Loading…</p> : (
        <div className="stack">
          <div className="timer" aria-live="polite">{current.active ? formatDuration(elapsed) : formatMinutes(current.todayMinutes)}</div>
          <div className="muted small">{current.active ? 'In the gym now' : 'Today'} · this week {formatMinutes(current.weekMinutes)} · {current.totalHours} h total</div>
          <div className="streak-row" aria-label="Last 28 days">
            {current.calendar.map((d) => (
              <span key={d.date} title={`${d.date}${d.visited ? ` · ${formatMinutes(d.minutes)}` : d.restDay ? ' · rest day' : ''}`} className={`dot ${d.visited ? 'on' : d.restDay ? 'rest' : ''}`} />
            ))}
          </div>
          <div className="row">
            {current.active
              ? <button className="btn" disabled={busy} onClick={() => act('check-out')}>Check out</button>
              : <button className="btn primary" disabled={busy} onClick={() => act('check-in')}>I'm at the gym</button>}
            <span className="small muted">Starting a workout checks you in automatically.</span>
          </div>
        </div>
      )}
    </section>
  );
}

const QUICK_ML = [250, 500] as const;

/** Fires a browser notification at the server-computed time while the site is open. */
function useWaterReminder(next: string | null, onDue: () => void) {
  useEffect(() => {
    if (!next) return undefined;
    const wait = Date.parse(next) - Date.now();
    if (wait > 6 * 3600_000) return undefined;
    const t = window.setTimeout(() => {
      try {
        if ('Notification' in window && Notification.permission === 'granted') new Notification('DTGym — time to drink water', { body: 'A glass of water keeps your training on track.', icon: '/favicon.svg' });
      } catch {
        /* notifications unavailable */
      }
      onDue();
    }, Math.max(1000, wait));
    return () => window.clearTimeout(t);
  }, [next, onDue]);
}

export function WaterCard({ compact = false }: { readonly compact?: boolean }) {
  const day = useAsync(() => api.get<WaterDay>('/api/water/today'));
  const [data, setData] = useState<WaterDay | null>(null);
  const [due, setDue] = useState(false);
  const current = data ?? day.data;
  const markDue = useCallback(() => setDue(true), []);
  useWaterReminder(current?.nextReminderAt ?? null, markDue);

  const add = async (ml: number) => {
    setDue(false);
    setData(await api.post<WaterDay>('/api/water', { ml }));
  };
  const askNotify = async () => {
    try {
      await Notification.requestPermission();
    } catch {
      /* not supported */
    }
  };

  return (
    <section className={`card wellness-card ${due ? 'due' : ''}`}>
      <h2>Water {current && <span className="muted small">{(current.totalMl / 1000).toFixed(2)} / {(current.goalMl / 1000).toFixed(1)} L</span>}</h2>
      {!current ? <p className="muted">Loading…</p> : (
        <div className="stack">
          <div className="water-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={current.percent}><span style={{ width: `${current.percent}%` }} /></div>
          <div className="glasses" aria-label={`${current.glasses} of ${current.glassesGoal} glasses`}>
            {Array.from({ length: current.glassesGoal }, (_, i) => <span key={i} className={i < current.glasses ? 'full' : ''} />)}
          </div>
          {due && <p className="notice" role="status">Time for some water.</p>}
          <div className="row">
            {QUICK_ML.map((ml) => <button key={ml} className="btn primary" onClick={() => add(ml)}>+{ml} ml</button>)}
            {!compact && <Link className="btn" to="/health">Details</Link>}
            {'Notification' in window && Notification.permission === 'default' && current.prefs.remindersOn && <button className="btn ghost small" onClick={askNotify}>Enable reminders</button>}
          </div>
          {current.nextReminderAt && <div className="small muted">Next reminder {new Date(current.nextReminderAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>}
        </div>
      )}
    </section>
  );
}

/** Shown when today's workout is a member-confirmed change rather than the trainer's plan day. */
export function OverrideBanner({ today, onReverted }: { readonly today: Today; readonly onReverted: () => void }) {
  if (!today.override) return null;
  const revert = async () => {
    await api.post(`/api/coach/day-overrides/${today.override?.id}/dismiss`);
    onReverted();
  };
  return (
    <div className="notice override">
      <strong>{today.day ? 'Your pick for today.' : 'Rest day, your call.'}</strong> You asked the coach: “{today.override.request}”.
      {today.override.planDay ? ` Your trainer's plan had ${today.override.planDay.title}.` : ''}{' '}
      <button className="btn ghost small" onClick={revert}>Switch back to the trainer's plan</button>
    </div>
  );
}
