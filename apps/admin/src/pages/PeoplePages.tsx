import { useState, type FormEvent } from 'react';
import { api } from '../api';
import type { Person } from '../types';
import { MemberAiSettings } from './MemberAiSettings';
import { MemberScheduleChanges } from './MemberScheduleChanges';
import { useAsync } from '../useAsync';

function AddPerson({ role, trainers, onAdded }: { role: 'MEMBER' | 'TRAINER'; trainers: Person[]; onAdded: () => void }) {
  const [form, setForm] = useState({ name: '', email: '', password: '', trainerId: '' });
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/users', { ...form, role, trainerId: form.trainerId || null });
      setForm({ name: '', email: '', password: '', trainerId: '' });
      onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add');
    }
  };
  return (
    <form className="card row" onSubmit={submit} style={{ marginBottom: 16 }}>
      <input className="input" style={{ maxWidth: 180 }} placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
      <input className="input" style={{ maxWidth: 220 }} type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
      <input className="input" style={{ maxWidth: 200 }} type="password" placeholder="Temporary password (10+)" minLength={10} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
      {role === 'MEMBER' && (
        <select style={{ maxWidth: 180 }} value={form.trainerId} onChange={(e) => setForm({ ...form, trainerId: e.target.value })} aria-label="Trainer">
          <option value="">No trainer</option>
          {trainers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      )}
      <button className="btn primary">Add {role === 'MEMBER' ? 'member' : 'trainer'}</button>
      {error && <span className="error small">{error}</span>}
    </form>
  );
}

export function MembersPage() {
  const members = useAsync(() => api.get<Person[]>('/api/members'));
  const trainers = useAsync(() => api.get<Person[]>('/api/trainers').catch(() => [] as Person[]));
  const toggleAi = async (m: Person) => {
    await api.patch(`/api/admin/members/${m.id}/ai`, { aiBlocked: !m.aiBlocked });
    void members.reload();
  };
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const [aiFor, setAiFor] = useState<Person | null>(null);
  const [changesFor, setChangesFor] = useState<Person | null>(null);
  // Members can't recover passwords themselves; the gym admin sets a new one and tells them in person.
  const resetPassword = async (m: Person) => {
    const pw = window.prompt(`New password for ${m.name} (at least 10 characters). Give it to them in person.`);
    if (!pw) return;
    try {
      await api.post(`/api/users/${m.id}/password`, { password: pw });
      setResetMsg(`Password updated for ${m.name}.`);
    } catch (e) {
      setResetMsg(e instanceof Error ? e.message : 'Could not reset the password.');
    }
  };
  const trainerName = (id: string | null) => trainers.data?.find((t) => t.id === id)?.name ?? '—';
  return (
    <>
      <h1>Members</h1>
      <AddPerson role="MEMBER" trainers={trainers.data ?? []} onAdded={() => void members.reload()} />
      <div className="card">
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Trainer</th><th>AI coach</th><th>AI settings</th><th>Schedule changes</th><th>Password</th></tr></thead>
          <tbody>{(members.data ?? []).map((m) => (
            <tr key={m.id}><td>{m.name}</td><td>{m.email}</td><td>{trainerName(m.trainerId)}</td>
              <td><button className="btn small" onClick={() => toggleAi(m)}>{m.aiBlocked ? 'Disabled — enable' : 'Enabled — disable'}</button></td>
              <td><button className="btn small" onClick={() => setAiFor(m)}>Edit</button></td>
              <td><button className="btn small" onClick={() => setChangesFor(m)}>View</button></td>
              <td><button className="btn small" onClick={() => resetPassword(m)}>Set new password</button></td></tr>
          ))}</tbody>
        </table>
        {resetMsg && <p className="small" role="status">{resetMsg}</p>}
      </div>
      {changesFor && <div style={{ marginTop: 16 }}><MemberScheduleChanges key={changesFor.id} memberId={changesFor.id} name={changesFor.name} onClose={() => setChangesFor(null)} /></div>}
      {aiFor && <div style={{ marginTop: 16 }}><MemberAiSettings key={aiFor.id} memberId={aiFor.id} name={aiFor.name} onClose={() => setAiFor(null)} /></div>}
    </>
  );
}

export function TrainersPage() {
  const trainers = useAsync(() => api.get<Person[]>('/api/trainers'));
  return (
    <>
      <h1>Trainers</h1>
      <AddPerson role="TRAINER" trainers={[]} onAdded={() => void trainers.reload()} />
      <div className="card"><table><thead><tr><th>Name</th><th>Email</th></tr></thead>
        <tbody>{(trainers.data ?? []).map((t) => <tr key={t.id}><td>{t.name}</td><td>{t.email}</td></tr>)}</tbody></table></div>
    </>
  );
}
