import { useState, type FormEvent } from 'react';
import { api, type MusicPlaylist, type Track, type YtPlaylist } from '../api';
import { useAsync } from '../components/useAsync';
import { useMusic } from '../music/MusicProvider';

interface Prefs { favorites: string[]; recent: { trackId: string; at: string }[] }

export function MusicPage() {
  const music = useMusic();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [ytUrl, setYtUrl] = useState('');
  const [ytError, setYtError] = useState<string | null>(null);
  const categories = useAsync(() => api.get<string[]>('/api/music/categories'));
  const tracks = useAsync(() => api.get<Track[]>(`/api/music/tracks?${new URLSearchParams({ ...(q ? { q } : {}), ...(category ? { category } : {}) })}`), [q, category]);
  const playlists = useAsync(() => api.get<MusicPlaylist[]>('/api/music/playlists'));
  const yt = useAsync(() => api.get<YtPlaylist[]>('/api/media/youtube-playlists'));
  const prefs = useAsync(() => api.get<Prefs>('/api/music/prefs'));
  const allTracks = useAsync(() => api.get<Track[]>('/api/music/tracks'));
  const byId = (id: string) => allTracks.data?.find((t) => t.id === id);

  const favorite = async (id: string) => {
    await api.post(`/api/music/favorites/${id}`);
    void prefs.reload();
  };

  const addYt = async (e: FormEvent) => {
    e.preventDefault();
    setYtError(null);
    try {
      const added = await api.post<YtPlaylist>('/api/media/youtube-playlists', { url: ytUrl, purpose: 'music' });
      await api.post('/api/music/playlists', { name: added.title, items: [{ source: 'youtube', playlistRef: added.id }] });
      setYtUrl('');
      void yt.reload();
      void playlists.reload();
    } catch (err) {
      setYtError(err instanceof Error ? err.message : 'Could not add playlist');
    }
  };

  const favTracks = (prefs.data?.favorites ?? []).map(byId).filter((t): t is Track => Boolean(t));
  const recentTracks = (prefs.data?.recent ?? []).map((r) => byId(r.trackId)).filter((t): t is Track => Boolean(t)).slice(0, 10);

  const workoutMixes = (playlists.data ?? []).filter((p) => p.shared && p.items.some((i) => i.source === 'youtube'));
  const playRandom = () => {
    const pick = workoutMixes[Math.floor(Math.random() * workoutMixes.length)];
    if (pick) void music.playPlaylist(pick.id);
  };

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h1>Music</h1>
        {workoutMixes.length > 0 && <button className="btn primary" onClick={playRandom}>▶ Play something to train to</button>}
      </div>
      {workoutMixes.length > 0 && (
        <section className="stack" aria-labelledby="mixes-h" style={{ marginBottom: 24 }}>
          <h2 id="mixes-h">Workout music</h2>
          <p className="muted small">Hand-picked YouTube playlists. They also start on their own when you tap Start workout.</p>
          <div className="mix-grid">
            {workoutMixes.map((p) => (
              <button key={p.id} className="mix-tile" onClick={() => music.playPlaylist(p.id)} aria-label={`Play ${p.name}`}>
                <span className="mix-cat">{p.category ?? 'Mix'}</span>
                <span className="mix-name">{p.name}</span>
                <span className="mix-play" aria-hidden="true">▶</span>
              </button>
            ))}
          </div>
        </section>
      )}
      <div className="grid">
        <section className="card stack" style={{ gridColumn: '1 / -1' }}>
          <h2>Gym library <span className="tag recorded">Plays in background</span></h2>
          <div className="row">
            <input className="input" style={{ maxWidth: 280 }} placeholder="Search title or artist" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search music" />
            <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ maxWidth: 220 }} aria-label="Category">
              <option value="">All categories</option>
              {(categories.data ?? []).map((c) => <option key={c}>{c}</option>)}
            </select>
            {tracks.data && tracks.data.length > 0 && <button className="btn primary" onClick={() => music.playTracks(tracks.data ?? [])}>Play all</button>}
          </div>
          {tracks.data?.length === 0 && <p className="muted">No tracks match.</p>}
          <table>
            <tbody>
              {(tracks.data ?? []).map((t, i) => (
                <tr key={t.id}>
                  <td><button className="btn ghost" onClick={() => music.playTracks(tracks.data ?? [], i)} aria-label={`Play ${t.title}`}>▶</button></td>
                  <td><strong>{t.title}</strong><div className="muted small">{t.artist}</div></td>
                  <td><span className="tag">{t.category}</span></td>
                  <td><button className="btn ghost" onClick={() => favorite(t.id)} aria-pressed={prefs.data?.favorites.includes(t.id)}>{prefs.data?.favorites.includes(t.id) ? '★' : '☆'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card stack">
          <h2>Playlists</h2>
          {(playlists.data ?? []).map((p) => (
            <div key={p.id} className="row" style={{ justifyContent: 'space-between' }}>
              <span>{p.name} {p.workoutFocus && <span className="tag">{p.workoutFocus} day</span>} {p.shared && <span className="tag">gym</span>}</span>
              <button className="btn" onClick={() => music.playPlaylist(p.id)}>Play</button>
            </div>
          ))}
          {playlists.data?.length === 0 && <p className="muted small">No playlists yet.</p>}
        </section>

        <section className="card stack">
          <h2>Favorites</h2>
          {favTracks.length ? favTracks.map((t, i) => <button key={t.id} className="btn ghost" style={{ textAlign: 'left' }} onClick={() => music.playTracks(favTracks, i)}>★ {t.title}</button>) : <p className="muted small">Star tracks to find them here.</p>}
          <h2>Recently played</h2>
          {recentTracks.length ? recentTracks.map((t, i) => <button key={t.id} className="btn ghost" style={{ textAlign: 'left' }} onClick={() => music.playTracks(recentTracks, i)}>{t.title}</button>) : <p className="muted small">Nothing yet.</p>}
        </section>

        <section className="card stack">
          <h2>YouTube playlists</h2>
          <form className="row" onSubmit={addYt}>
            <input className="input" placeholder="Paste a YouTube playlist URL" value={ytUrl} onChange={(e) => setYtUrl(e.target.value)} aria-label="YouTube playlist URL" />
            <button className="btn" disabled={!ytUrl}>Add</button>
          </form>
          {ytError && <p className="error small">{ytError}</p>}
          {(yt.data ?? []).map((p) => (
            <div key={p.id} className="row" style={{ justifyContent: 'space-between' }}>
              <span className="row">{p.thumbnailUrl && <img src={p.thumbnailUrl} alt="" width={48} height={36} style={{ objectFit: 'cover', borderRadius: 6 }} />}{p.title} {p.status !== 'available' && <span className="tag">{p.status}</span>}</span>
              <button className="btn" disabled={p.status === 'private' || p.status === 'unavailable'} onClick={() => music.playYouTube(p.youtubePlaylistId)}>Play</button>
            </div>
          ))}
          <p className="notice">YouTube plays in the official YouTube player. YouTube controls ads, availability and whether playback continues in the background — this app doesn’t block, skip or change them. Gym-library tracks are the ones that keep playing with the screen off.</p>
        </section>
      </div>
    </>
  );
}
