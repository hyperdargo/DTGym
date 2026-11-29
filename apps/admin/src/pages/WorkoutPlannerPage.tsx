import { useState } from 'react';
import { DAY_NAMES } from '@gym/ui-core';
import { api } from '../api';
import type { Exercise, Person } from '../types';
import { useAsync } from '../useAsync';

interface Row { exerciseId: string; sets: number; reps: number; targetWeightKg: number | null }
interface Day { dayOfWeek: number; title: string; focus: string; exercises: Row[] }

const FOCI = ['chest', 'back', 'legs', 'shoulders', 'arms', 'cardio', 'recovery', 'full body'];

export function WorkoutPlannerPage() {
  const members = useAsync(() => api.get<Person[]>('/api/members'));
  const self = useAsync(() => api.get<Person>('/api/me'));
  const exercises = useAsync(() => api.get<Exercise[]>('/api/exercises'));
  const [memberId, setMemberId] = useState('');
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [days, setDays] = useState<Day[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const updateDay = (i: number, patch: Partial<Day>) => setDays(days.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const updateRow = (i: number, r: number, patch: Partial<Row>) => updateDay(i, { exercises: (days[i]?.exercises ?? []).map((x, k) => (k === r ? { ...x, ...patch } : x)) });

  const save = async () => {
    try {
      await api.post('/api/plans', { memberId, name, trainerNotes: notes, schedule: days.map((d) => ({ ...d, exercises: d.exercises.map((e) => ({ ...e, notes: '' })) })) });
      setMsg('Plan assigned. The previous plan was archived as an earlier version.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not save');
    }
  };

  return (
    <>
      <h1>Workout Planner</h1>
      <div className="card stack">
        <div className="row">
          <label>Member<select value={memberId} onChange={(e) => setMemberId(e.target.value)}><option value="">Choose…</option>{self.data && <option value={self.data.id}>Me ({self.data.name})</option>}{(members.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          <label>Plan name<input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        </div>
        <label>Trainer instructions (shared with the AI coach only if the member consents)<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        {days.map((d, i) => (
          <div key={i} className="card" style={{ boxShadow: 'none' }}>
            <div className="row">
              <select value={d.dayOfWeek} onChange={(e) => updateDay(i, { dayOfWeek: Number(e.target.value) })} style={{ maxWidth: 150 }}>{DAY_NAMES.map((n, k) => <option key={n} value={k}>{n}</option>)}</select>
              <input className="input" style={{ maxWidth: 220 }} placeholder="Title" value={d.title} onChange={(e) => updateDay(i, { title: e.target.value })} />
              <select value={d.focus} onChange={(e) => updateDay(i, { focus: e.target.value })} style={{ maxWidth: 150 }}>{FOCI.map((f) => <option key={f}>{f}</option>)}</select>
              <button className="btn ghost" onClick={() => setDays(days.filter((_, j) => j !== i))}>Remove day</button>
            </div>
            {d.exercises.map((r, k) => (
              <div key={k} className="row" style={{ marginTop: 6 }}>
                <select value={r.exerciseId} onChange={(e) => updateRow(i, k, { exerciseId: e.target.value })} style={{ maxWidth: 240 }}>{(exercises.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                <input className="input" type="number" style={{ width: 70 }} value={r.sets} onChange={(e) => updateRow(i, k, { sets: Number(e.target.value) })} aria-label="Sets" />×
                <input className="input" type="number" style={{ width: 70 }} value={r.reps} onChange={(e) => updateRow(i, k, { reps: Number(e.target.value) })} aria-label="Reps" />
                <input className="input" type="number" style={{ width: 90 }} placeholder="kg" value={r.targetWeightKg ?? ''} onChange={(e) => updateRow(i, k, { targetWeightKg: e.target.value ? Number(e.target.value) : null })} aria-label="Target kg" />
              </div>
            ))}
            <button className="btn small" style={{ marginTop: 6 }} onClick={() => updateDay(i, { exercises: [...d.exercises, { exerciseId: exercises.data?.[0]?.id ?? '', sets: 3, reps: 10, targetWeightKg: null }] })}>+ Exercise</button>
          </div>
        ))}
        <div className="row">
          <button className="btn" onClick={() => setDays([...days, { dayOfWeek: 1, title: '', focus: 'chest', exercises: [] }])}>+ Day</button>
          <button className="btn primary" disabled={!memberId || !name || days.length === 0} onClick={save}>Assign plan</button>
        </div>
        {msg && <p className="notice">{msg}</p>}
      </div>
    </>
  );
}
