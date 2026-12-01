import { useState } from 'react';
import { Link } from 'react-router-dom';
import { YouTubeEmbed } from '@gym/ui-core';
import { api, type ChatAction } from '../api';
import { AgentActionsCard } from './AgentActions';
import { WeeklyPlanAction } from './WeekRoutine';

type Status = 'idle' | 'busy' | 'applied' | 'dismissed' | 'error';

export function DayOverrideAction({ action }: { readonly action: Extract<ChatAction, { type: 'day_override' }> }) {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const run = async (verb: 'apply' | 'dismiss') => {
    setStatus('busy');
    try {
      await api.post(`/api/coach/day-overrides/${action.overrideId}/${verb}`);
      setStatus(verb === 'apply' ? 'applied' : 'dismissed');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the workout.');
      setStatus('error');
    }
  };
  if (status === 'applied') return <p className="notice" role="status">Done — {action.dayName} now uses “{action.title}”. <Link to="/workouts">Open workouts</Link></p>;
  if (status === 'dismissed') return <p className="small muted">Kept your trainer's plan.</p>;
  return (
    <div className="row" style={{ marginTop: 8 }}>
      <button className="btn primary" disabled={status === 'busy'} onClick={() => run('apply')}>Use this workout</button>
      <button className="btn" disabled={status === 'busy'} onClick={() => run('dismiss')}>No thanks</button>
      {status === 'error' && <span className="error small">{error}</span>}
    </div>
  );
}

/** Rest day / shift / move / swap: applied or undone as one change. A "yes" in chat arrives already applied. */
export function ScheduleChangeAction({ action, answeredLater = false }: { readonly action: Extract<ChatAction, { type: 'schedule_change' }>; readonly answeredLater?: boolean }) {
  const initial: Status = action.status === 'applied' ? 'applied' : action.status === 'undone' ? 'dismissed' : 'idle';
  const [status, setStatus] = useState<Status>(initial);
  const [error, setError] = useState('');
  const [note, setNote] = useState(initial === 'dismissed' ? "Back to your trainer's plan." : '');
  const run = async (op: 'apply' | 'dismiss', next: Status) => {
    setStatus('busy');
    try {
      await api.post('/api/coach/day-overrides/batch', { ids: action.overrideIds, op });
      if (op === 'dismiss') setNote("Back to your trainer's plan.");
      setStatus(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update your schedule.');
      setStatus('error');
    }
  };
  if (status === 'applied') {
    return (
      <div className="notice row" role="status" style={{ marginTop: 8 }}>
        <span>Schedule updated. <Link to="/workouts">Open workouts</Link></span>
        <button className="btn ghost small" onClick={() => run('dismiss', 'dismissed')}>Undo</button>
      </div>
    );
  }
  if (status === 'dismissed') return <p className="small muted">{note}</p>;
  if (status === 'idle' && answeredLater) return <p className="small muted">Answered below.</p>;
  return (
    <div className="row" style={{ marginTop: 8 }}>
      <button className="btn primary" disabled={status === 'busy'} onClick={() => run('apply', 'applied')}>Apply</button>
      <button className="btn" disabled={status === 'busy'} onClick={() => { setNote('Kept your current schedule.'); setStatus('dismissed'); }}>No thanks</button>
      {status === 'error' && <span className="error small">{error}</span>}
    </div>
  );
}

function PartVideosAction({ action }: { readonly action: Extract<ChatAction, { type: 'part_videos' }> }) {
  const [index, setIndex] = useState(0);
  const current = action.videos[index];
  if (!current) return null;
  return (
    <div className="stack" style={{ marginTop: 8 }}>
      <YouTubeEmbed key={current.youtubeId} videoId={current.youtubeId} title={current.title || action.part.label} />
      {action.videos.length > 1 && (
        <div className="chips">
          {action.videos.map((v, i) => <button key={v.youtubeId} className={`chip ${i === index ? 'active' : ''}`} onClick={() => setIndex(i)}>{v.title || `Video ${i + 1}`}</button>)}
        </div>
      )}
    </div>
  );
}

function LogWorkoutAction({ action }: { readonly action: Extract<ChatAction, { type: 'log_workout' }> }) {
  const [status, setStatus] = useState<Status>('idle');
  const [result, setResult] = useState('');
  const save = async () => {
    setStatus('busy');
    try {
      const r = await api.post<{ kcal: number; minutes: number | null; tomorrow: string }>('/api/workouts/log-completed', {
        date: action.date, minutes: action.minutes, cardioMinutes: action.cardioMinutes ?? null, replace: action.replace ?? false, title: action.title,
        exercises: action.exercises.map(({ exerciseId, sets, reps, weightKg }) => ({ exerciseId, sets, reps, weightKg })),
      });
      setResult(`Saved. About ${r.kcal} kcal${r.minutes ? ` in ${r.minutes} min` : ''}. ${r.tomorrow}`);
      setStatus('applied');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not save the workout.';
      // Tapping Save again (e.g. after reopening the chat) is not a failure: it is already recorded.
      if (/already saved/i.test(message)) {
        setResult('Already saved.');
        setStatus('applied');
        return;
      }
      setResult(message);
      setStatus('error');
    }
  };
  if (status === 'applied') return <p className="notice" role="status">{result} <Link to="/workouts">See it on Workouts</Link> · <Link to="/progress">Your stats</Link></p>;
  if (status === 'dismissed') return <p className="small muted">Not saved.</p>;
  return (
    <div className="row" style={{ marginTop: 8 }}>
      <button className="btn primary" disabled={status === 'busy'} onClick={save}>Save workout</button>
      <button className="btn" disabled={status === 'busy'} onClick={() => setStatus('dismissed')}>Not now</button>
      {status === 'error' && <span className="error small">{result}</span>}
    </div>
  );
}

export function ChatActionView({ action, answeredLater = false }: { readonly action: ChatAction; readonly answeredLater?: boolean }) {
  if (action.type === 'day_override') return <DayOverrideAction action={action} />;
  if (action.type === 'weekly_plan') return <WeeklyPlanAction action={action} />;
  if (action.type === 'log_workout') return <LogWorkoutAction action={action} />;
  if (action.type === 'schedule_change') return <ScheduleChangeAction action={action} answeredLater={answeredLater} />;
  if (action.type === 'agent_actions') return <AgentActionsCard items={action.items} answeredLater={answeredLater} />;
  return <PartVideosAction action={action} />;
}
