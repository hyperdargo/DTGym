import { useState } from 'react';
import { api } from '../api';
import type { Dashboard, Provider } from '../types';
import { useAsync } from '../useAsync';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—');
const csv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

export function AiManagementPage({ role }: { role: string }) {
  const dash = useAsync(() => api.get<Dashboard>('/api/admin/ai/dashboard'));
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState('');
  const d = dash.data;
  const p = d?.provider;
  const canEdit = d?.scope === 'gym' || role === 'SUPER_ADMIN';
  // Testing never reveals or changes the key, so every admin can run checks.
  const canCheck = role === 'GYM_ADMIN' || role === 'SUPER_ADMIN';

  const act = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fn();
      setMsg(`${label}: ${typeof res === 'object' && res && 'ok' in res ? ((res as { ok: boolean; error?: string }).ok ? 'success' : `failed — ${(res as { error?: string }).error}`) : 'done'}`);
      await dash.reload();
    } catch (e) {
      setMsg(`${label} failed: ${e instanceof Error ? e.message : 'error'}`);
    } finally {
      setBusy(false);
    }
  };
  const patch = (body: Partial<Provider> | Record<string, unknown>) => act('Saved', () => api.patch(`/api/admin/ai/providers/${p?.id}`, body));

  if (dash.loading && !d) return <p className="muted">Loading…</p>;
  if (dash.error || !d || !p) return <p className="error">{dash.error}</p>;
  const chatModels = d.models.filter((m) => m.available);

  return (
    <>
      <h1>AI Management</h1>
      {msg && <p className="notice" role="status">{msg}</p>}
      <div className="grid">
        <section className="card stack">
          <h2>Provider <span className={`tag ${p.health.status === 'healthy' ? 'recorded' : ''}`}>{p.health.status}</span></h2>
          <div><strong>{p.name}</strong> <span className="muted small">({d.scope === 'platform' ? 'platform default' : 'this gym'})</span></div>
          <div className="small">Endpoint: <code>{p.baseUrl}</code></div>
          <div className="small">Active model: <strong>{p.activeModel}</strong>{p.pinned && ' (pinned)'} · previous: {p.previousWorkingModel ?? '—'}</div>
          <div className="small">Last check: {when(p.health.lastCheckAt)} · last success: {when(p.health.lastSuccessAt)}</div>
          {p.health.lastError && <div className="small error">Last error: {p.health.lastError}</div>}
          <div className="small">Credential: {p.credential.configured ? 'configured' : 'not configured'} — {p.credential.source === 'server-env' ? 'managed by the server environment (never shown or editable here)' : 'stored encrypted, write-only'}</div>
          {p.credential.editable && canEdit && (
            <form className="row" onSubmit={(e) => { e.preventDefault(); void act('Credential updated', () => api.put(`/api/admin/ai/providers/${p.id}/credential`, { apiKey: key })).then(() => setKey('')); }}>
              <input className="input" type="password" autoComplete="off" placeholder="New API key (write-only)" value={key} onChange={(e) => setKey(e.target.value)} style={{ maxWidth: 280 }} />
              <button className="btn" disabled={!key || busy}>Save key</button>
            </form>
          )}
          <div className="row">
            <button className="btn" disabled={busy || !canCheck} onClick={() => act('Connection test', () => api.post(`/api/admin/ai/providers/${p.id}/test`, {}))}>Test connection</button>
            <button className="btn" disabled={busy || !canCheck} onClick={() => act('Health check', () => api.post(`/api/admin/ai/providers/${p.id}/health`, {}))}>Run health check</button>
            <button className="btn" disabled={busy || !canCheck} onClick={() => act('Discovery', () => api.post(`/api/admin/ai/providers/${p.id}/discover`, {}))}>Discover models</button>
          </div>
          {!canEdit && <p className="small muted">You can test this provider. Changing its model or key needs a super admin, or add a gym-specific provider in Settings below.</p>}
        </section>

        <section className="card stack">
          <h2>Usage <span className="tag recorded">Provider-reported</span></h2>
          <div>Requests: <strong>{d.usage.requests}</strong> · failures: {d.usage.failures} · cached: {d.usage.cachedHits} · fallbacks: {d.usage.fallbackUses}</div>
          <div>Average latency: {d.usage.averageLatencyMs ?? '—'} ms · last success: {when(d.usage.lastSuccessAt)}</div>
          <div>Tokens: {d.usage.tokens.total} total ({d.usage.tokens.prompt} in / {d.usage.tokens.completion} out) from {d.usage.tokens.reported} responses that reported usage</div>
          <div className="small muted">Served models: {Object.entries(d.usage.servedModels).map(([m, n]) => `${m} ×${n}`).join(', ') || '—'}</div>
          <div className="small muted">By feature: {Object.entries(d.usage.byFeature).map(([m, n]) => `${m} ×${n}`).join(', ') || '—'}</div>
        </section>

        <section className="card stack" style={{ gridColumn: '1 / -1' }}>
          <h2>Models <span className="muted small">Discovery {p.discovery.supported === false ? 'not supported — manual list in use' : `last ran ${when(p.discovery.lastRunAt)}`}</span></h2>
          {p.discovery.lastError && <p className="error small">{p.discovery.lastError}</p>}
          <div style={{ maxHeight: 320, overflow: 'auto' }}>
            <table>
              <thead><tr><th>Model</th><th>Source</th><th>Context</th><th>Last test</th><th /></tr></thead>
              <tbody>
                {chatModels.map((m) => (
                  <tr key={m.id}>
                    <td><code>{m.modelId}</code>{m.modelId === p.activeModel && <span className="tag recorded" style={{ marginLeft: 6 }}>active</span>}{p.fallbackModels.includes(m.modelId) && <span className="tag" style={{ marginLeft: 6 }}>fallback</span>}</td>
                    <td className="small">{m.source}</td>
                    <td className="small">{typeof m.metadata.context_length === 'number' ? m.metadata.context_length.toLocaleString() : '—'}</td>
                    <td className="small">{m.lastTestOk === null ? '—' : m.lastTestOk ? 'passed' : 'failed'}</td>
                    <td className="row">
                      <button className="btn small" disabled={busy || !canCheck} onClick={() => act(`Test ${m.modelId}`, () => api.post(`/api/admin/ai/providers/${p.id}/test`, { model: m.modelId }))}>Test</button>
                      <button className="btn small" disabled={busy || !canEdit || m.modelId === p.activeModel} onClick={() => act(`Activate ${m.modelId}`, () => api.post(`/api/admin/ai/providers/${p.id}/activate`, { model: m.modelId }))}>Activate</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card stack">
          <h2>Policies</h2>
          <fieldset disabled={!canEdit || busy} className="stack" style={{ border: 0, padding: 0 }}>
            <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={p.enabled} onChange={(e) => patch({ enabled: e.target.checked })} /> AI enabled for this provider</label>
            <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={p.discovery.enabled} onChange={(e) => patch({ discovery: { enabled: e.target.checked } })} /> Automatic model discovery</label>
            <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={p.policy.autoActivate} onChange={(e) => patch({ policy: { autoActivate: e.target.checked } })} /> Auto-activate preferred models (after a passing test)</label>
            <label className="row" style={{ display: 'flex' }}><input type="checkbox" checked={p.pinned} onChange={(e) => patch({ pinned: e.target.checked })} /> Pin active model (no auto-update or rollback)</label>
            <label>Fallback models (comma separated)<input className="input" defaultValue={p.fallbackModels.join(', ')} onBlur={(e) => patch({ fallbackModels: csv(e.target.value) })} /></label>
            <label>Preferred models for auto-update<input className="input" defaultValue={p.policy.preferredModels.join(', ')} onBlur={(e) => patch({ policy: { preferredModels: csv(e.target.value) } })} /></label>
            <label>Manual model list (used if discovery is unsupported)<input className="input" defaultValue={p.manualModels.join(', ')} onBlur={(e) => patch({ manualModels: csv(e.target.value) })} /></label>
            <div className="row">
              <label>Timeout (ms)<input className="input" type="number" defaultValue={p.timeoutMs} onBlur={(e) => patch({ timeoutMs: Number(e.target.value) })} /></label>
              <label>Retries<input className="input" type="number" defaultValue={p.maxRetries} onBlur={(e) => patch({ maxRetries: Number(e.target.value) })} /></label>
              <label>Roll back after failures<input className="input" type="number" defaultValue={p.policy.rollbackAfterFailures} onBlur={(e) => patch({ policy: { rollbackAfterFailures: Number(e.target.value) } })} /></label>
            </div>
            <div className="row">
              <label>Daily requests<input className="input" type="number" defaultValue={p.limits.dailyRequests} onBlur={(e) => patch({ limits: { dailyRequests: Number(e.target.value) } })} /></label>
              <label>Per member / day<input className="input" type="number" defaultValue={p.limits.perMemberDailyRequests} onBlur={(e) => patch({ limits: { perMemberDailyRequests: Number(e.target.value) } })} /></label>
              <label>Max tokens / request<input className="input" type="number" defaultValue={p.limits.maxTokensPerRequest} onBlur={(e) => patch({ limits: { maxTokensPerRequest: Number(e.target.value) } })} /></label>
            </div>
          </fieldset>
        </section>

        <section className="card stack">
          <h2>Update history &amp; notifications</h2>
          <div style={{ maxHeight: 300, overflow: 'auto' }}>
            {d.events.map((e) => <div key={e.id} className="small" style={{ padding: '4px 0', borderBottom: '1px solid var(--line)' }}><span className="tag">{e.type}</span> {e.detail} <span className="muted">{when(e.at)}</span></div>)}
            {d.events.length === 0 && <p className="muted small">No events yet.</p>}
          </div>
        </section>

        <section className="card stack" style={{ gridColumn: '1 / -1' }}>
          <h2>Error log</h2>
          {d.recentErrors.length === 0 ? <p className="muted small">No errors.</p> : (
            <table><thead><tr><th>When</th><th>Feature</th><th>Model</th><th>Status</th><th>Error</th></tr></thead>
              <tbody>{d.recentErrors.map((e) => <tr key={e.id}><td className="small">{when(e.at)}</td><td>{e.feature}</td><td><code>{e.requestedModel}</code></td><td>{e.status ?? '—'}</td><td className="small">{e.error}</td></tr>)}</tbody></table>
          )}
        </section>
      </div>
    </>
  );
}
