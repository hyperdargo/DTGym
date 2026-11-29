import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Exercise, type GoalKey } from '../api';
import { GOAL_LABELS, GoalMeter, GroupIcon, groupLabel } from '../components/ExerciseMeta';
import { PartVideoPicker } from '../components/PartVideoPicker';
import { useAsync } from '../components/useAsync';

const GROUPS = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'core', 'cardio'];

export function ExercisesPage() {
  const list = useAsync(() => api.get<Exercise[]>('/api/exercises'));
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [goal, setGoal] = useState<GoalKey>('muscle');
  const goalLabel = GOAL_LABELS.find((g) => g.key === goal)!.label;
  const query = q.trim().toLowerCase();
  const shown = (list.data ?? [])
    .filter((e) => (!group || e.muscleGroup === group) && (!query || `${e.name} ${e.equipment} ${e.muscleGroup}`.toLowerCase().includes(query)))
    .sort((a, b) => (b.ratings?.[goal] ?? 0) - (a.ratings?.[goal] ?? 0) || a.name.localeCompare(b.name));
  const byGroup = shown.reduce<Record<string, Exercise[]>>((acc, e) => ({ ...acc, [e.muscleGroup]: [...(acc[e.muscleGroup] ?? []), e] }), {});

  return (
    <>
      <div className="page-head"><h1>Exercise library</h1><span className="muted small">{list.data?.length ?? '…'} exercises</span></div>
      <PartVideoPicker />
      <div className="card stack" style={{ marginBottom: 16 }}>
        <input className="input" placeholder="Search exercises or equipment" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 380 }} aria-label="Search exercises" />
        <div className="chips" role="group" aria-label="Muscle group">
          <button className={`chip ${group === null ? 'active' : ''}`} onClick={() => setGroup(null)}>All</button>
          {GROUPS.map((g) => <button key={g} className={`chip ${group === g ? 'active' : ''}`} onClick={() => setGroup(group === g ? null : g)}><GroupIcon group={g} size="sm" /> {groupLabel(g)}</button>)}
        </div>
        <div className="row small">
          <span className="muted">Best for</span>
          <div className="chips" role="group" aria-label="Sort by goal" style={{ marginBottom: 0 }}>
            {GOAL_LABELS.map((g) => <button key={g.key} className={`chip ${goal === g.key ? 'active' : ''}`} onClick={() => setGoal(g.key)}>{g.label}</button>)}
          </div>
        </div>
      </div>
      {list.error && <p className="error">{list.error}</p>}
      {list.loading && <p className="muted">Loading…</p>}
      <div className="grid">
        {GROUPS.filter((g) => byGroup[g]).concat(Object.keys(byGroup).filter((g) => !GROUPS.includes(g))).map((g) => [g, byGroup[g]!] as const).map(([g, items]) => (
          <section key={g} className="card">
            <h2 className="row" style={{ justifyContent: 'flex-start' }}><GroupIcon group={g} /> {groupLabel(g)} <span className="muted small">{items.length}</span></h2>
            {items.map((e) => (
              <Link key={e.id} to={`/exercises/${e.id}`} className="ex-row">
                <span className="grow"><strong>{e.name}</strong><br /><span className="muted small">{e.equipment}{e.kind && e.kind !== e.equipment ? ` · ${e.kind}` : ''}{e.defaultVideoId ? ' · ▶ video' : ''}</span></span>
                {e.ratings && <GoalMeter value={e.ratings[goal]} label={goalLabel} />}
              </Link>
            ))}
          </section>
        ))}
      </div>
      {list.data && shown.length === 0 && <p className="muted">No exercises match.</p>}
    </>
  );
}
