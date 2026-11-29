import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { useAsync } from '../useAsync';

export function SettingsPage({ gymId }: { gymId: string }) {
  const gym = useAsync(() => api.get<{ id: string; name: string; timezone: string; aiEnabled: boolean }>(`/api/gyms/${gymId}`));
  const [msg, setMsg] = useState<string | null>(null);
  const [provider, setProvider] = useState({ name: '', baseUrl: 'https://', activeModel: '' });

  const toggleAi = async (aiEnabled: boolean) => {
    await api.patch(`/api/admin/gyms/${gymId}/ai`, { aiEnabled });
    void gym.reload();
  };
  const addProvider = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/ai/providers', provider);
      setMsg('Gym-specific provider saved. Set its key and test it on the AI Management page before members use it.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed');
    }
  };

  return (
    <>
      <h1>Settings</h1>
      {msg && <p className="notice">{msg}</p>}
      <div className="grid">
        <section className="card stack">
          <h2>{gym.data?.name ?? 'Gym'}</h2>
          <div className="small">Timezone: {gym.data?.timezone}</div>
          <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={gym.data?.aiEnabled ?? true} onChange={(e) => toggleAi(e.target.checked)} /> AI features enabled for this gym</label>
        </section>
        <section className="card stack">
          <h2>Gym-specific AI provider</h2>
          <p className="small muted">Optional. By default the gym uses the platform iAPI provider, whose key is held in the server environment. A custom OpenAI-compatible provider’s key is stored encrypted and is never shown again.</p>
          <form className="stack" onSubmit={addProvider}>
            <input className="input" placeholder="Name" value={provider.name} onChange={(e) => setProvider({ ...provider, name: e.target.value })} required />
            <input className="input" placeholder="https://provider.example/v1" value={provider.baseUrl} onChange={(e) => setProvider({ ...provider, baseUrl: e.target.value })} required />
            <input className="input" placeholder="Initial model id" value={provider.activeModel} onChange={(e) => setProvider({ ...provider, activeModel: e.target.value })} required />
            <button className="btn">Save provider</button>
          </form>
        </section>
      </div>
    </>
  );
}
