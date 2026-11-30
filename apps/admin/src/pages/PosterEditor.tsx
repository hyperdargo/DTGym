// Edit one exercise's how-to poster: change its text (blank = DTGym default) or upload the gym's own image.
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';

type TextKey = 'title' | 'setup' | 'steps' | 'breathing' | 'mistakes' | 'safety';
interface PosterText { title: string; setup: string[]; steps: string[]; breathing: string; mistakes: string[]; safety: string }
export interface AdminPosterView {
  exerciseId: string; svg: string; alt: string; curated: boolean;
  content: PosterText; overrides: Partial<PosterText>;
  image: { url: string; mime: string; updatedAt: string } | null;
}

const LIST_FIELDS: readonly { key: 'setup' | 'steps' | 'mistakes'; label: string; max: number }[] = [
  { key: 'setup', label: 'Set up (one per line)', max: 6 },
  { key: 'steps', label: 'Steps (one per line)', max: 8 },
  { key: 'mistakes', label: 'Common mistakes (one per line)', max: 4 },
];
const LINE_FIELDS: readonly { key: 'title' | 'breathing' | 'safety'; label: string; max: number }[] = [
  { key: 'title', label: 'Title', max: 80 },
  { key: 'breathing', label: 'Breathing', max: 240 },
  { key: 'safety', label: 'Safety note', max: 300 },
];

type Draft = Record<TextKey, string>;
const draftOf = (o: Partial<PosterText>): Draft => ({
  title: o.title ?? '', breathing: o.breathing ?? '', safety: o.safety ?? '',
  setup: (o.setup ?? []).join('\n'), steps: (o.steps ?? []).join('\n'), mistakes: (o.mistakes ?? []).join('\n'),
});
const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);

/** Turns the draft into the API body; blank fields are sent empty so they fall back to the DTGym text. */
export function bodyOf(d: Draft): Partial<PosterText> {
  return { title: d.title.trim(), breathing: d.breathing.trim(), safety: d.safety.trim(), setup: lines(d.setup), steps: lines(d.steps), mistakes: lines(d.mistakes) };
}

function usePreview(view: AdminPosterView | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!view) return undefined;
    let alive = true;
    let made: string | null = null;
    const load = async () => {
      if (!view.image) return new Blob([view.svg], { type: 'image/svg+xml' });
      const token = api.token();
      const res = await fetch(`${api.baseUrl}${view.image.url}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
      return res.blob();
    };
    load().then((blob) => {
      made = URL.createObjectURL(blob);
      if (alive) setUrl(made);
      else URL.revokeObjectURL(made);
    }).catch(() => { if (alive) setUrl(null); });
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [view]);
  return url;
}

export function PosterEditor({ exerciseId, name, onClose }: { exerciseId: string; name: string; onClose: () => void }) {
  const [view, setView] = useState<AdminPosterView | null>(null);
  const [draft, setDraft] = useState<Draft>(draftOf({}));
  const [status, setStatus] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const preview = usePreview(view);

  const show = (next: AdminPosterView) => { setView(next); setDraft(draftOf(next.overrides)); };
  useEffect(() => {
    api.get<AdminPosterView>(`/api/exercises/${exerciseId}/poster`).then(show).catch((e: unknown) => setStatus({ kind: 'error', text: e instanceof Error ? e.message : 'Could not load the poster' }));
  }, [exerciseId]);

  const act = async (work: () => Promise<AdminPosterView>, done: string) => {
    setBusy(true);
    setStatus(null);
    try {
      show(await work());
      setStatus({ kind: 'ok', text: done });
    } catch (e) {
      setStatus({ kind: 'error', text: e instanceof Error ? e.message : 'Something went wrong' });
    } finally {
      setBusy(false);
    }
  };
  const save = (e: FormEvent) => { e.preventDefault(); void act(() => api.put(`/api/exercises/${exerciseId}/poster`, bodyOf(draft)), 'Poster text saved.'); };
  const upload = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setStatus({ kind: 'error', text: 'The image must be 5 MB or smaller.' }); return; }
    const form = new FormData();
    form.append('file', file);
    void act(() => api.upload(`/api/exercises/${exerciseId}/poster/image`, form), 'Your image is now the poster.');
  };

  return (
    <section className="card stack" aria-label={`Poster for ${name}`}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>Poster · {name}</h2>
        <button type="button" className="btn ghost" onClick={onClose}>Close</button>
      </div>
      <p className="small muted">Leave a field blank to keep the DTGym text. An uploaded image replaces the whole poster for your gym.</p>
      {status && <p className={status.kind === 'error' ? 'error small' : 'small'} role="status">{status.text}</p>}
      {view && (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', alignItems: 'start' }}>
          <div className="stack">
            {preview ? <img src={preview} alt={view.alt} style={{ width: '100%', borderRadius: 12 }} /> : <p className="muted small">Loading preview…</p>}
            <label className="btn ghost" style={{ textAlign: 'center' }}>
              {view.image ? 'Replace image' : 'Upload own image'}
              <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            {view.image && <button type="button" className="btn ghost" disabled={busy} onClick={() => void act(() => api.del(`/api/exercises/${exerciseId}/poster/image`), 'Back to the DTGym poster.')}>Remove image</button>}
            <span className="small muted">PNG, JPEG or WebP, up to 5 MB.</span>
          </div>
          <form className="stack" onSubmit={save}>
            {LINE_FIELDS.map((f) => (
              <label key={f.key} className="stack" style={{ gap: 4 }}>{f.label}
                <input className="input" maxLength={f.max} placeholder={String(view.content[f.key])} value={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
              </label>
            ))}
            {LIST_FIELDS.map((f) => (
              <label key={f.key} className="stack" style={{ gap: 4 }}>{f.label}
                <textarea rows={f.max > 4 ? 4 : 3} placeholder={view.content[f.key].join('\n')} value={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
              </label>
            ))}
            <div className="row">
              <button className="btn primary" disabled={busy}>Save text</button>
              <button type="button" className="btn ghost" disabled={busy} onClick={() => void act(() => api.del(`/api/exercises/${exerciseId}/poster`), 'Text back to DTGym default.')}>Reset text</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
