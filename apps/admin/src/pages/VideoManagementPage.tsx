import { useState, type FormEvent } from 'react';
import { YouTubeEmbed } from '@gym/ui-core';
import { api } from '../api';
import type { Exercise, Video } from '../types';
import { useAsync } from '../useAsync';

export function VideoManagementPage() {
  const videos = useAsync(() => api.get<Record<string, Video[]>>('/api/media/videos'));
  const exercises = useAsync(() => api.get<Exercise[]>('/api/exercises'));
  const playlists = useAsync(() => api.get<{ id: string; title: string; purpose: string; status: string; items: unknown[]; itemsKnown: boolean }[]>('/api/media/youtube-playlists'));
  const quota = useAsync(() => api.get<{ used: number; limit: number; exhausted: boolean; dataApiConfigured: boolean }>('/api/media/youtube/quota').catch(() => null));
  const [form, setForm] = useState({ url: '', muscleGroup: 'chest', description: '' });
  const [plUrl, setPlUrl] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
      await Promise.all([videos.reload(), playlists.reload(), exercises.reload()]);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Failed');
    }
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    void run(() => api.post('/api/media/videos', form), 'Video added.').then(() => setForm({ ...form, url: '', description: '' }));
  };
  const exerciseName = (id: string) => exercises.data?.find((x) => x.id === id)?.name ?? id;

  return (
    <>
      <h1>Video Management</h1>
      <p className="muted small">Videos are referenced by YouTube id and played with the official YouTube player only. Nothing is downloaded or re-hosted.
        {quota.data && ` Data API: ${quota.data.dataApiConfigured ? `${quota.data.used}/${quota.data.limit} quota units today${quota.data.exhausted ? ' (paused near limit — using oEmbed)' : ''}` : 'not configured — metadata via oEmbed'}.`}</p>
      {msg && <p className="notice" role="status">{msg}</p>}
      <form className="card row" onSubmit={add} style={{ marginBottom: 16 }}>
        <input className="input" style={{ maxWidth: 320 }} placeholder="YouTube video URL" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} required />
        <input className="input" style={{ maxWidth: 140 }} placeholder="Muscle group" value={form.muscleGroup} onChange={(e) => setForm({ ...form, muscleGroup: e.target.value })} required />
        <input className="input" style={{ maxWidth: 260 }} placeholder="Description (optional)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <button className="btn primary">Add video</button>
      </form>
      {preview && <div className="card" style={{ marginBottom: 16, maxWidth: 640 }}><YouTubeEmbed videoId={preview} title="Preview" /><button className="btn" onClick={() => setPreview(null)}>Close preview</button></div>}
      {Object.entries(videos.data ?? {}).map(([group, list]) => (
        <section key={group} className="card" style={{ marginBottom: 16 }}>
          <h2 style={{ textTransform: 'capitalize' }}>{group}</h2>
          <table><tbody>{list.map((v) => (
            <tr key={v.id}>
              <td><img src={v.thumbnailUrl} alt="" width={96} height={54} style={{ objectFit: 'cover', borderRadius: 6 }} /></td>
              <td><strong>{v.title}</strong><div className="muted small">{v.channelTitle} · <span className="tag">{v.status}</span> · {v.metadataSource}</div>
                <div className="small">Linked: {v.exerciseIds.map(exerciseName).join(', ') || '—'}</div></td>
              <td className="row">
                <select aria-label="Link to exercise" onChange={(e) => { const id = e.target.value; if (id) void run(() => api.post(`/api/media/videos/${v.id}/link`, { exerciseId: id, makeDefault: true }), 'Linked as default demo.'); }} defaultValue="">
                  <option value="">Set as default demo for…</option>
                  {(exercises.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}{x.defaultVideoId === v.id ? ' (current)' : ''}</option>)}
                </select>
                <button className="btn small" onClick={() => setPreview(v.youtubeId)}>Preview</button>
                <button className="btn small" onClick={() => run(() => api.post(`/api/media/videos/${v.id}/refresh`), 'Metadata refreshed.')}>Refresh</button>
                <button className="btn small" onClick={() => run(() => api.del(`/api/media/videos/${v.id}`), 'Removed.')}>Remove</button>
              </td>
            </tr>
          ))}</tbody></table>
        </section>
      ))}
      <section className="card stack">
        <h2>Workout video playlists</h2>
        <form className="row" onSubmit={(e) => { e.preventDefault(); void run(() => api.post('/api/media/youtube-playlists', { url: plUrl, purpose: 'exercise' }), 'Playlist added.').then(() => setPlUrl('')); }}>
          <input className="input" style={{ maxWidth: 360 }} placeholder="YouTube playlist URL" value={plUrl} onChange={(e) => setPlUrl(e.target.value)} />
          <button className="btn" disabled={!plUrl}>Add playlist</button>
        </form>
        {(playlists.data ?? []).filter((p) => p.purpose === 'exercise').map((p) => (
          <div key={p.id} className="row" style={{ justifyContent: 'space-between' }}>
            <span>{p.title} <span className="tag">{p.status}</span> <span className="muted small">{p.itemsKnown ? `${p.items.length} videos` : 'item list needs YouTube Data API key'}</span></span>
            <button className="btn small" onClick={() => run(() => api.post(`/api/media/youtube-playlists/${p.id}/refresh`), 'Playlist refreshed.')}>Refresh</button>
          </div>
        ))}
      </section>
    </>
  );
}
