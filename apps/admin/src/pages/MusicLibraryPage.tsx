import { useState, type FormEvent } from 'react';
import { api } from '../api';
import type { Track } from '../types';
import { useAsync } from '../useAsync';

const MB = 1024 * 1024;

export function MusicLibraryPage() {
  const tracks = useAsync(() => api.get<Track[]>('/api/music/tracks'));
  const categories = useAsync(() => api.get<string[]>('/api/music/categories'));
  const playlists = useAsync(() => api.get<{ id: string; name: string; shared: boolean; workoutFocus: string | null; items: unknown[] }[]>('/api/music/playlists'));
  const [file, setFile] = useState<File | null>(null);
  const [meta, setMeta] = useState({ title: '', artist: '', category: 'Workout Motivation', license: 'owned', licenseNote: '' });
  const [pl, setPl] = useState({ name: '', workoutFocus: '', trackIds: [] as string[] });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const used = (tracks.data ?? []).reduce((a, t) => a + t.sizeBytes, 0);

  const upload = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setMsg(null);
    const form = new FormData();
    Object.entries(meta).forEach(([k, v]) => form.append(k, v));
    form.append('file', file);
    try {
      await api.upload('/api/music/tracks', form);
      setMsg('Uploaded.');
      setFile(null);
      setMeta({ ...meta, title: '', artist: '' });
      void tracks.reload();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  const createPlaylist = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/music/playlists', { name: pl.name, workoutFocus: pl.workoutFocus || null, shared: true, items: pl.trackIds.map((trackId) => ({ source: 'library', trackId })) });
      setPl({ name: '', workoutFocus: '', trackIds: [] });
      void playlists.reload();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not create playlist');
    }
  };

  return (
    <>
      <h1>Music Library</h1>
      <p className="muted small">Upload only audio the gym owns or has licensed. These tracks play without interruption, in the background and offline in the Android app. Storage used: {(used / MB).toFixed(1)} MB of 5 GB · max 50 MB per file.</p>
      {msg && <p className="notice" role="status">{msg}</p>}
      <form className="card row" onSubmit={upload} style={{ marginBottom: 16 }}>
        <input type="file" accept=".mp3,.aac,.m4a,.flac,.ogg,audio/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Audio file" />
        <input className="input" style={{ maxWidth: 180 }} placeholder="Title" value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} required />
        <input className="input" style={{ maxWidth: 160 }} placeholder="Artist" value={meta.artist} onChange={(e) => setMeta({ ...meta, artist: e.target.value })} />
        <select style={{ maxWidth: 180 }} value={meta.category} onChange={(e) => setMeta({ ...meta, category: e.target.value })} aria-label="Category">{(categories.data ?? []).map((c) => <option key={c}>{c}</option>)}</select>
        <select style={{ maxWidth: 130 }} value={meta.license} onChange={(e) => setMeta({ ...meta, license: e.target.value })} aria-label="License"><option value="owned">Owned</option><option value="licensed">Licensed</option></select>
        <input className="input" style={{ maxWidth: 200 }} placeholder="License note" value={meta.licenseNote} onChange={(e) => setMeta({ ...meta, licenseNote: e.target.value })} />
        <button className="btn primary" disabled={!file || busy}>{busy ? 'Uploading…' : 'Upload'}</button>
      </form>
      <div className="grid">
        <section className="card" style={{ gridColumn: '1 / -1' }}>
          <table><thead><tr><th /><th>Title</th><th>Category</th><th>License</th><th>Size</th><th /></tr></thead>
            <tbody>{(tracks.data ?? []).map((t) => (
              <tr key={t.id}>
                <td><input type="checkbox" aria-label={`Add ${t.title} to playlist`} checked={pl.trackIds.includes(t.id)} onChange={(e) => setPl({ ...pl, trackIds: e.target.checked ? [...pl.trackIds, t.id] : pl.trackIds.filter((x) => x !== t.id) })} /></td>
                <td><strong>{t.title}</strong><div className="muted small">{t.artist}</div></td><td>{t.category}</td><td>{t.license}</td><td>{(t.sizeBytes / MB).toFixed(1)} MB</td>
                <td><button className="btn small" onClick={async () => { await api.del(`/api/music/tracks/${t.id}`); void tracks.reload(); }}>Delete</button></td>
              </tr>
            ))}</tbody></table>
        </section>
        <section className="card stack">
          <h2>Gym playlists</h2>
          <form className="stack" onSubmit={createPlaylist}>
            <input className="input" placeholder="Playlist name" value={pl.name} onChange={(e) => setPl({ ...pl, name: e.target.value })} required />
            <select value={pl.workoutFocus} onChange={(e) => setPl({ ...pl, workoutFocus: e.target.value })} aria-label="Workout day"><option value="">Any workout</option>{['chest', 'back', 'legs', 'cardio', 'recovery'].map((f) => <option key={f}>{f}</option>)}</select>
            <button className="btn primary" disabled={!pl.name}>Create with {pl.trackIds.length} selected tracks</button>
          </form>
          {(playlists.data ?? []).filter((p) => p.shared).map((p) => <div key={p.id} className="small">{p.name} {p.workoutFocus && <span className="tag">{p.workoutFocus}</span>} · {p.items.length} items</div>)}
        </section>
      </div>
    </>
  );
}
