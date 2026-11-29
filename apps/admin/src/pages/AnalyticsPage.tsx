import { api } from '../api';
import type { Dashboard } from '../types';
import { useAsync } from '../useAsync';

export function AnalyticsPage() {
  const ai = useAsync(() => api.get<Dashboard>('/api/admin/ai/dashboard'));
  const quota = useAsync(() => api.get<{ used: number; limit: number; exhausted: boolean; dataApiConfigured: boolean }>('/api/media/youtube/quota'));
  const u = ai.data?.usage;
  const features = Object.entries(u?.byFeature ?? {}).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...features.map(([, n]) => n));
  return (
    <>
      <h1>Analytics</h1>
      <div className="grid">
        <section className="card stack">
          <h2>AI requests by feature</h2>
          {features.length === 0 && <p className="muted small">No AI requests yet.</p>}
          {features.map(([f, n]) => (
            <div key={f} className="small"><div className="row" style={{ justifyContent: 'space-between' }}><span>{f}</span><span>{n}</span></div>
              <div style={{ height: 6, background: 'var(--surface-2)', borderRadius: 3 }}><div style={{ width: `${(n / max) * 100}%`, height: 6, background: 'var(--accent)', borderRadius: 3 }} /></div></div>
          ))}
        </section>
        <section className="card stack">
          <h2>Cost controls</h2>
          <div className="small">Tokens used (provider-reported): {u?.tokens.total ?? 0}</div>
          <div className="small">Cache hits: {u?.cachedHits ?? 0} · Fallback uses: {u?.fallbackUses ?? 0}</div>
          <div className="small">Limits: {ai.data?.provider.limits.dailyRequests} / day · {ai.data?.provider.limits.perMemberDailyRequests} per member · {ai.data?.provider.limits.maxTokensPerRequest} tokens per request</div>
        </section>
        <section className="card stack">
          <h2>YouTube Data API quota</h2>
          {quota.data ? (quota.data.dataApiConfigured
            ? <div>{quota.data.used} / {quota.data.limit} units today {quota.data.exhausted && <span className="tag">paused</span>}</div>
            : <div className="muted small">No Data API key configured. Metadata comes from YouTube oEmbed (no quota).</div>) : <p className="muted small">Loading…</p>}
        </section>
      </div>
    </>
  );
}
