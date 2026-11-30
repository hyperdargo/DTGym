// The member's whole week: all seven days at a glance, a routine built from a few setup
// questions, and the "Use this plan" confirmation shared with the coach chat.
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Markdown } from '@gym/ui-core';
import { api, type BodyGoal, type ChatAction, type PlanDay, type RoutineProposal, type WeekView } from '../api';
import { GOALS } from './BodyStats';

const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type Status = 'idle' | 'busy' | 'saved' | 'error';

/** Saves a proposed routine as the member's active plan. */
export function UsePlanButton({ name, schedule, replacesTrainerPlan, onSaved }: {
  readonly name: string; readonly schedule: readonly PlanDay[]; readonly replacesTrainerPlan: boolean; readonly onSaved?: (week: WeekView) => void;
}) {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const save = async () => {
    setStatus('busy');
    try {
      const week = await api.post<WeekView>('/api/me/plan', { name, schedule });
      setStatus('saved');
      onSaved?.(week);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the routine.');
      setStatus('error');
    }
  };
  if (status === 'saved') return <p className="notice" role="status">Saved. “{name}” is now your weekly routine. <Link to="/workouts">See your week</Link></p>;
  return (
    <div className="row" style={{ marginTop: 8 }}>
      <button className="btn primary" disabled={status === 'busy'} onClick={save}>{replacesTrainerPlan ? 'Use this plan instead' : 'Use this plan'}</button>
      <span className="small muted">Not right? Tell the coach what to change.</span>
      {status === 'error' && <span className="error small">{error}</span>}
    </div>
  );
}

export function WeeklyPlanAction({ action }: { readonly action: Extract<ChatAction, { type: 'weekly_plan' }> }) {
  return <UsePlanButton name={action.name} schedule={action.schedule} replacesTrainerPlan={action.replacesTrainerPlan} />;
}

/** All seven days of the active plan, today highlighted. */
export function WeekGrid({ week }: { readonly week: WeekView }) {
  if (!week.planId) return <p className="muted">No weekly routine yet. Answer the questions below, or tell the coach your days.</p>;
  return (
    <div className="week-grid">
      {week.days.map((d) => (
        <div key={d.dayOfWeek} className={`week-day${d.isToday ? ' today' : ''}${d.title ? '' : ' rest'}`}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong>{SHORT[d.dayOfWeek]}</strong>
            {d.isToday && <span className="tag">Today</span>}
          </div>
          <div className="week-title">{d.title ?? 'Rest'}</div>
          {d.exercises.length > 0 && (
            <ul className="week-ex">
              {d.exercises.map((e, i) => (
                <li key={`${e.exerciseId}-${i}`}><Link to={`/exercises/${e.exerciseId}`}>{e.name}</Link> <span className="muted">{e.sets}×{e.reps}{e.targetWeightKg ? ` @ ${e.targetWeightKg} kg` : ''}</span></li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

const toNumber = (v: string): number | null => {
  const n = Number(v);
  return v.trim() && Number.isFinite(n) ? n : null;
};

/** A few questions → a routine sized to the member's days, experience, goal and age. */
export function RoutineSetup({ onSaved }: { readonly onSaved: (week: WeekView) => void }) {
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5]);
  const [months, setMonths] = useState('6');
  const [goal, setGoal] = useState<BodyGoal>('muscle');
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [sex, setSex] = useState<'' | 'female' | 'male' | 'other'>('');
  const [save, setSave] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<RoutineProposal | null>(null);

  const toggle = (d: number) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const trainingMonths = toNumber(months);
    if (days.length === 0) return setError('Pick at least one day the gym is open for you.');
    if (trainingMonths === null || trainingMonths < 0 || !Number.isInteger(trainingMonths)) return setError('Enter how many months you have trained (0 if you are new).');
    setBusy(true);
    setError(null);
    try {
      setProposal(await api.post<RoutineProposal>('/api/me/routine/setup', {
        gymDays: days, trainingMonths, goal, saveBodyStats: save,
        heightCm: toNumber(height), weightKg: toNumber(weight), birthYear: toNumber(birthYear), sex: sex || null,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build a routine.');
    } finally {
      setBusy(false);
    }
  };

  if (proposal) {
    return (
      <div className="stack">
        <Markdown text={proposal.text} />
        <div className="row">
          <UsePlanButton name={proposal.name} schedule={proposal.schedule} replacesTrainerPlan={proposal.replacesTrainerPlan} onSaved={onSaved} />
          <button className="btn ghost" onClick={() => setProposal(null)}>Change answers</button>
        </div>
      </div>
    );
  }

  return (
    <form className="stack" onSubmit={submit}>
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small muted">Which days can you train?</legend>
        <div className="chips">
          {SHORT.map((label, d) => <button type="button" key={label} aria-pressed={days.includes(d)} className={`chip ${days.includes(d) ? 'active' : ''}`} onClick={() => toggle(d)}>{label}</button>)}
        </div>
      </fieldset>
      <div className="form-grid">
        <label className="field">How many months have you trained?<input className="input" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} /></label>
        <label className="field">Goal
          <select className="input" value={goal} onChange={(e) => setGoal(e.target.value as BodyGoal)}>{GOALS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}</select>
        </label>
        <label className="field">Height (cm)<input className="input" inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} placeholder="optional" /></label>
        <label className="field">Weight (kg)<input className="input" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="optional" /></label>
        <label className="field">Birth year<input className="input" inputMode="numeric" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} placeholder="optional" /></label>
        <label className="field">Sex
          <select className="input" value={sex} onChange={(e) => setSex(e.target.value as typeof sex)}>
            <option value="">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option>
          </select>
        </label>
      </div>
      <label className="check small"><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} /><span>Save my height, weight and age to track progress (you can delete them any time in Health)</span></label>
      {error && <p className="error small" role="alert">{error}</p>}
      <div className="row"><button className="btn primary" disabled={busy}>{busy ? 'Building…' : 'Build my routine'}</button></div>
    </form>
  );
}
