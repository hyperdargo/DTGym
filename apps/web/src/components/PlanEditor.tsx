// Manual routine editor: for each day pick rest or a workout, name it, and choose exercises with
// sets, reps and an optional target weight. Saves as the member's own plan.
import { useMemo, useState } from 'react';
import { api, type Exercise, type PlanDay, type WeekView } from '../api';
import { GroupIcon, groupLabel } from './ExerciseMeta';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface DraftExercise { readonly key: number; readonly exerciseId: string; readonly sets: string; readonly reps: string; readonly kg: string }
interface DraftDay { readonly dayOfWeek: number; readonly rest: boolean; readonly title: string; readonly exercises: readonly DraftExercise[] }

let nextKey = 1;
const draftFrom = (week: WeekView): DraftDay[] => week.days.map((d) => ({
  dayOfWeek: d.dayOfWeek, rest: !d.title, title: d.title ?? '',
  exercises: d.exercises.map((e) => ({ key: nextKey++, exerciseId: e.exerciseId, sets: String(e.sets), reps: String(e.reps), kg: e.targetWeightKg ? String(e.targetWeightKg) : '' })),
}));

const int = (v: string, lo: number, hi: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= lo && n <= hi ? n : null;
};

/** Pure: draft → schedule, or the first problem found. */
export function toSchedule(days: readonly DraftDay[], exercises: ReadonlyMap<string, Exercise>): { schedule: PlanDay[] } | { error: string } {
  const schedule: PlanDay[] = [];
  for (const d of days) {
    if (d.rest) continue;
    const name = DAYS[d.dayOfWeek]!;
    if (d.exercises.length === 0) return { error: `${name}: add at least one exercise or mark it as rest.` };
    const list = [];
    for (const e of d.exercises) {
      const sets = int(e.sets, 1, 10);
      const reps = int(e.reps, 1, 50);
      const kg = e.kg.trim() ? Number(e.kg) : null;
      if (!exercises.has(e.exerciseId)) return { error: `${name}: pick an exercise in every row.` };
      if (sets === null || reps === null) return { error: `${name}: sets must be 1–10 and reps 1–50.` };
      if (kg !== null && (!Number.isFinite(kg) || kg < 0 || kg > 1000)) return { error: `${name}: weight must be 0–1000 kg.` };
      list.push({ exerciseId: e.exerciseId, sets, reps, targetWeightKg: kg, notes: '' });
    }
    const groups = [...new Set(list.map((x) => exercises.get(x.exerciseId)!.muscleGroup))];
    const title = d.title.trim() || groups.map(groupLabel).join(' & ');
    schedule.push({ dayOfWeek: d.dayOfWeek, title: title.slice(0, 80), focus: groups[0] ?? 'general', exercises: list });
  }
  return schedule.length > 0 ? { schedule } : { error: 'Add at least one training day.' };
}

export function PlanEditor({ week, exercises, onSaved, onCancel }: {
  readonly week: WeekView; readonly exercises: readonly Exercise[]; readonly onSaved: (w: WeekView) => void; readonly onCancel: () => void;
}) {
  const [days, setDays] = useState<DraftDay[]>(() => draftFrom(week));
  const [name, setName] = useState(week.planName ?? 'My weekly routine');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e] as const)), [exercises]);
  const grouped = useMemo(() => exercises.reduce<Record<string, Exercise[]>>((acc, e) => ({ ...acc, [e.muscleGroup]: [...(acc[e.muscleGroup] ?? []), e] }), {}), [exercises]);

  const updateDay = (dow: number, fn: (d: DraftDay) => DraftDay) => setDays(days.map((d) => (d.dayOfWeek === dow ? fn(d) : d)));
  const updateEx = (dow: number, key: number, patch: Partial<DraftExercise>) =>
    updateDay(dow, (d) => ({ ...d, exercises: d.exercises.map((e) => (e.key === key ? { ...e, ...patch } : e)) }));
  const addEx = (dow: number) => updateDay(dow, (d) => ({ ...d, rest: false, exercises: [...d.exercises, { key: nextKey++, exerciseId: '', sets: '3', reps: '10', kg: '' }] }));
  const removeEx = (dow: number, key: number) => updateDay(dow, (d) => ({ ...d, exercises: d.exercises.filter((e) => e.key !== key) }));

  const save = async () => {
    const result = toSchedule(days, byId);
    if ('error' in result) return setError(result.error);
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.post<WeekView>('/api/me/plan', { name: name.trim() || 'My weekly routine', schedule: result.schedule }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <label>Routine name<input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} style={{ maxWidth: 360 }} /></label>
      {days.map((d) => (
        <div key={d.dayOfWeek} className="card stack">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong>{DAYS[d.dayOfWeek]}</strong>
            <label className="check small"><input type="checkbox" checked={d.rest} onChange={(e) => updateDay(d.dayOfWeek, (x) => ({ ...x, rest: e.target.checked }))} /><span>Rest day</span></label>
          </div>
          {!d.rest && (
            <>
              <input className="input" placeholder="Workout name (e.g. Chest & Triceps)" value={d.title} maxLength={80} onChange={(e) => updateDay(d.dayOfWeek, (x) => ({ ...x, title: e.target.value }))} aria-label={`${DAYS[d.dayOfWeek]} workout name`} />
              {d.exercises.map((e) => {
                const ex = byId.get(e.exerciseId);
                return (
                  <div key={e.key} className="plan-row">
                    {ex ? <GroupIcon group={ex.muscleGroup} size="sm" /> : <span className="group-icon sm" />}
                    <select className="input grow" value={e.exerciseId} onChange={(ev) => updateEx(d.dayOfWeek, e.key, { exerciseId: ev.target.value })} aria-label="Exercise">
                      <option value="">Choose exercise…</option>
                      {Object.entries(grouped).map(([g, list]) => <optgroup key={g} label={groupLabel(g)}>{list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}
                    </select>
                    <input className="input num" inputMode="numeric" value={e.sets} onChange={(ev) => updateEx(d.dayOfWeek, e.key, { sets: ev.target.value })} aria-label="Sets" title="Sets" />
                    <span className="muted">×</span>
                    <input className="input num" inputMode="numeric" value={e.reps} onChange={(ev) => updateEx(d.dayOfWeek, e.key, { reps: ev.target.value })} aria-label="Reps" title="Reps" />
                    <input className="input num" inputMode="decimal" placeholder="kg" value={e.kg} onChange={(ev) => updateEx(d.dayOfWeek, e.key, { kg: ev.target.value })} aria-label="Target kg (optional)" title="Target kg (optional)" />
                    <button className="btn ghost" onClick={() => removeEx(d.dayOfWeek, e.key)} aria-label="Remove exercise">✕</button>
                  </div>
                );
              })}
              <div><button className="btn" onClick={() => addEx(d.dayOfWeek)}>+ Add exercise</button></div>
            </>
          )}
        </div>
      ))}
      {error && <p className="error small" role="alert">{error}</p>}
      <div className="row">
        <button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save routine'}</button>
        <button className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
