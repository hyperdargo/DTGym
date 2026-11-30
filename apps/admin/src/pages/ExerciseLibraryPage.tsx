import { useState, type FormEvent } from 'react';
import { api } from '../api';
import type { Exercise } from '../types';
import { useAsync } from '../useAsync';
import { PosterEditor } from './PosterEditor';

export function ExerciseLibraryPage() {
  const list = useAsync(() => api.get<Exercise[]>('/api/exercises'));
  const [form, setForm] = useState({ name: '', muscleGroup: 'chest', equipment: 'barbell', instructions: '' });
  const [error, setError] = useState<string | null>(null);
  const [poster, setPoster] = useState<Exercise | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/exercises', form);
      setForm({ ...form, name: '', instructions: '' });
      void list.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add');
    }
  };
  return (
    <>
      <h1>Exercise Library</h1>
      <form className="card row" onSubmit={submit} style={{ marginBottom: 16 }}>
        <input className="input" style={{ maxWidth: 200 }} placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <input className="input" style={{ maxWidth: 140 }} placeholder="Muscle group" value={form.muscleGroup} onChange={(e) => setForm({ ...form, muscleGroup: e.target.value })} required />
        <input className="input" style={{ maxWidth: 140 }} placeholder="Equipment" value={form.equipment} onChange={(e) => setForm({ ...form, equipment: e.target.value })} />
        <input className="input" style={{ maxWidth: 300 }} placeholder="Instructions" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />
        <button className="btn primary">Add exercise</button>
        {error && <span className="error small">{error}</span>}
      </form>
      {poster && <div style={{ marginBottom: 16 }}><PosterEditor key={poster.id} exerciseId={poster.id} name={poster.name} onClose={() => setPoster(null)} /></div>}
      <div className="card"><table><thead><tr><th>Name</th><th>Muscle</th><th>Equipment</th><th>Demo video</th><th>Poster</th></tr></thead>
        <tbody>{(list.data ?? []).map((e) => <tr key={e.id}><td>{e.name}{e.gymId === null && <span className="tag" style={{ marginLeft: 6 }}>global</span>}</td><td>{e.muscleGroup}</td><td>{e.equipment}</td><td>{e.defaultVideoId ? 'set' : '—'}</td><td><button type="button" className="btn ghost" onClick={() => setPoster(e)}>Edit poster</button></td></tr>)}</tbody></table></div>
    </>
  );
}
