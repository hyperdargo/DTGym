import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Exercise } from '../api';
import { useAsync } from '../components/useAsync';
import { PartVideoPicker } from '../components/PartVideoPicker';

export function ExercisesPage() {
  const list = useAsync(() => api.get<Exercise[]>('/api/exercises'));
  const [q, setQ] = useState('');
  const groups = (list.data ?? [])
    .filter((e) => e.name.toLowerCase().includes(q.toLowerCase()))
    .reduce<Record<string, Exercise[]>>((acc, e) => ({ ...acc, [e.muscleGroup]: [...(acc[e.muscleGroup] ?? []), e] }), {});

  return (
    <>
      <h1>Exercise Library</h1>
      <PartVideoPicker />
      <input className="input" placeholder="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 360, marginBottom: 16 }} aria-label="Search exercises" />
      {list.error && <p className="error">{list.error}</p>}
      <div className="grid">
        {Object.entries(groups).map(([group, items]) => (
          <section key={group} className="card">
            <h2 style={{ textTransform: 'capitalize' }}>{group}</h2>
            <ul>{items.map((e) => <li key={e.id}><Link to={`/exercises/${e.id}`}>{e.name}</Link> <span className="muted small">{e.equipment}</span>{e.defaultVideoId && <span className="tag" style={{ marginLeft: 6 }}>video</span>}</li>)}</ul>
          </section>
        ))}
      </div>
    </>
  );
}
