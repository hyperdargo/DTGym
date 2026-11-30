import { useState, type FormEvent } from 'react';
import { api, type BodySummary, type VisitSummary, type WellnessPrefs } from '../api';
import { useAsync } from '../components/useAsync';
import { formatMinutes, GymTimerCard, WaterCard } from '../components/Wellness';
import { BodyProfileCard } from '../components/BodyStats';

interface WaterWeekDay { date: string; totalMl: number }

export function HealthPage() {
  const week = useAsync(() => api.get<WaterWeekDay[]>('/api/water/week'));
  const water = useAsync(() => api.get<{ prefs: WellnessPrefs; goalMl: number }>('/api/water/today'));
  const body = useAsync(() => api.get<BodySummary>('/api/body'));
  const visits = useAsync(() => api.get<VisitSummary>('/api/visits/summary'));
  const [weight, setWeight] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const [bodyData, setBodyData] = useState<BodySummary | null>(null);
  const b = bodyData ?? body.data;
  const goal = water.data?.goalMl ?? 3000;
  const maxMl = Math.max(goal, ...(week.data ?? []).map((d) => d.totalMl));

  const logWeight = async (e: FormEvent) => {
    e.preventDefault();
    const kg = Number(weight);
    if (!Number.isFinite(kg) || kg < 25 || kg > 350) return;
    setBodyData(await api.post<BodySummary>('/api/body', { weightKg: kg, tune: false }));
    setWeight('');
  };

  const savePrefs = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await api.patch('/api/wellness/prefs', {
      waterGoalMl: Number(f.get('waterGoalMl')),
      reminderEveryMin: Number(f.get('reminderEveryMin')),
      reminderStart: String(f.get('reminderStart')),
      reminderEnd: String(f.get('reminderEnd')),
      remindersOn: f.get('remindersOn') === 'on',
    });
    setSaved('Saved.');
    void water.reload();
    void week.reload();
  };

  const p = water.data?.prefs;
  return (
    <>
      <h1>Health</h1>
      <div className="grid">
        <WaterCard compact />
        <GymTimerCard />
      </div>

      <div className="grid" style={{ marginTop: 16 }}>
        <section className="card">
          <h2>Water this week</h2>
          <div className="bars" role="img" aria-label="Water per day, last 7 days">
            {(week.data ?? []).map((d) => (
              <div key={d.date} className="bar-col" title={`${d.date}: ${d.totalMl} ml`}>
                <span className={d.totalMl >= goal ? 'met' : ''} style={{ height: `${Math.round((d.totalMl / maxMl) * 100)}%` }} />
                <small>{new Date(`${d.date}T12:00:00`).toLocaleDateString([], { weekday: 'short' })}</small>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <h2>Body weight</h2>
          {b && !b.profile.consent ? <p className="muted">Off. Turn on body tracking below to log your weight.</p> : b?.latest ? (
            <div className="stack">
              <div className="timer">{b.latest.weightKg} kg</div>
              <div className="small muted">
                {b.changeKg !== null && b.logs.length > 1 ? `${b.changeKg > 0 ? '+' : ''}${b.changeKg} kg since ${b.logs[0]?.date}` : 'First entry'}
                {b.bmi ? ` · BMI ${b.bmi.value} (${b.bmi.category})` : ' · add your height for BMI'}
              </div>
              {b.bmi && <div className="small muted">{b.note}</div>}
            </div>
          ) : <p className="muted">No entries yet.</p>}
          {b?.profile.consent && <form className="row" onSubmit={logWeight} style={{ marginTop: 10 }}>
            <input className="input" style={{ maxWidth: 140 }} type="number" step="0.1" min={25} max={350} placeholder="kg" value={weight} onChange={(e) => setWeight(e.target.value)} aria-label="Weight in kg" />
            <button className="btn primary">Log weight</button>
          </form>}
        </section>

        <section className="card">
          <h2>Recent gym visits</h2>
          <table>
            <tbody>
              {(visits.data?.recent ?? []).map((v) => (
                <tr key={v.id}>
                  <td>{new Date(v.checkInAt).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                  <td>{formatMinutes(v.minutes)}{v.autoClosed ? ' (auto-closed)' : v.checkOutAt ? '' : ' · now'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {visits.data?.recent.length === 0 && <p className="muted">No visits yet. Tap “I'm at the gym” when you arrive.</p>}
        </section>
      </div>

      {b && <div style={{ marginTop: 16 }}><BodyProfileCard data={b} onChange={setBodyData} /></div>}

      {p && (
        <form className="card" style={{ marginTop: 16 }} onSubmit={savePrefs}>
          <h2>Reminders &amp; goals</h2>
          <div className="grid">
            <label>Daily water goal (ml)<input className="input" name="waterGoalMl" type="number" min={500} max={8000} step={50} defaultValue={p.waterGoalMl} /></label>
            <label>Remind every (minutes)<input className="input" name="reminderEveryMin" type="number" min={15} max={480} defaultValue={p.reminderEveryMin} /></label>
            <label>From<input className="input" name="reminderStart" type="time" defaultValue={p.reminderStart} /></label>
            <label>Until<input className="input" name="reminderEnd" type="time" defaultValue={p.reminderEnd} /></label>
            <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" name="remindersOn" defaultChecked={p.remindersOn} /><span>Water reminders on</span></label>
          </div>
          <div className="row" style={{ marginTop: 12 }}><button className="btn primary">Save</button>{saved && <span className="small muted">{saved}</span>}</div>
          <p className="small muted" style={{ marginTop: 8 }}>On the web, reminders appear while DTGym is open. The Android app reminds you even when it's closed.</p>
        </form>
      )}
    </>
  );
}
