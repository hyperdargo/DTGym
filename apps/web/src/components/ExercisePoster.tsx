// The DTGym "how to do it" poster on the exercise page: tap for fullscreen and zoom, save or share as an image.
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { canShareFiles, downloadFile, posterFile, type PosterImage } from './poster-files';

export interface PosterContent {
  title: string; setup: string[]; steps: string[]; breathing: string; mistakes: string[]; safety: string;
  groupLabel: string; equipment: string; difficulty: string; primary: string[]; secondary: string[];
}
export interface PosterView {
  exerciseId: string; svg: string; alt: string; content: PosterContent; curated: boolean;
  overrides: Partial<Pick<PosterContent, 'title' | 'setup' | 'steps' | 'breathing' | 'mistakes' | 'safety'>>;
  image: { url: string; mime: string; updatedAt: string } | null;
}

async function loadImage(view: PosterView): Promise<PosterImage> {
  if (!view.image) {
    const blob = new Blob([view.svg], { type: 'image/svg+xml' });
    return { blob, url: URL.createObjectURL(blob), fromUpload: false };
  }
  const token = api.token();
  const res = await fetch(`${api.baseUrl}${view.image.url}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error('Could not load the poster image.');
  const blob = await res.blob();
  return { blob, url: URL.createObjectURL(blob), fromUpload: true };
}

function usePoster(exerciseId: string) {
  const [state, setState] = useState<{ view: PosterView; image: PosterImage } | { error: string } | null>(null);
  useEffect(() => {
    let alive = true;
    let made: PosterImage | null = null;
    setState(null);
    api.get<PosterView>(`/api/exercises/${exerciseId}/poster`)
      .then(async (view) => {
        const image = await loadImage(view);
        made = image;
        if (alive) setState({ view, image });
        else URL.revokeObjectURL(image.url);
      })
      .catch((e: unknown) => { if (alive) setState({ error: e instanceof Error ? e.message : 'Could not load the poster.' }); });
    return () => { alive = false; if (made) URL.revokeObjectURL(made.url); };
  }, [exerciseId]);
  return state;
}

export function ExercisePoster({ exerciseId, name }: { exerciseId: string; name: string }) {
  const state = usePoster(exerciseId);
  const [open, setOpen] = useState(false);
  if (!state) return <div className="poster-frame poster-loading" aria-busy="true"><span className="muted small">Drawing the poster…</span></div>;
  if ('error' in state) return <p className="muted small">{state.error}</p>;
  const { view, image } = state;
  return (
    <figure className="poster">
      <button type="button" className="poster-frame" onClick={() => setOpen(true)} aria-label={`Open the ${name} poster full screen`}>
        <img src={image.url} alt={view.alt} />
        <span className="poster-hint" aria-hidden="true">Tap to zoom</span>
      </button>
      <PosterActions image={image} name={name} />
      <details className="poster-text small">
        <summary>Read the poster as text</summary>
        <PosterText content={view.content} />
      </details>
      {open && <PosterViewer image={image} alt={view.alt} name={name} onClose={() => setOpen(false)} />}
    </figure>
  );
}

function PosterActions({ image, name }: { image: PosterImage; name: string }) {
  const [busy, setBusy] = useState<'save' | 'share' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shareable, setShareable] = useState(false);
  useEffect(() => { setShareable(typeof navigator.share === 'function'); }, []);
  const run = async (kind: 'save' | 'share') => {
    setBusy(kind);
    setError(null);
    try {
      const file = await posterFile(image, name);
      if (kind === 'share' && canShareFiles(file)) await navigator.share({ files: [file], title: `${name} · DTGym` });
      else downloadFile(file);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="row poster-actions">
      <button type="button" className="btn ghost" disabled={busy !== null} onClick={() => run('save')}>{busy === 'save' ? 'Saving…' : 'Save image'}</button>
      {shareable && <button type="button" className="btn ghost" disabled={busy !== null} onClick={() => run('share')}>{busy === 'share' ? 'Sharing…' : 'Share'}</button>}
      {error && <span className="error small">{error}</span>}
    </div>
  );
}

const ZOOMS = [1, 1.5, 2, 3];

function PosterViewer({ image, alt, name, onClose }: { image: PosterImage; alt: string; name: string; onClose: () => void }) {
  const [zoom, setZoom] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // No close() in cleanup: closing fires onClose, which would undo the open under StrictMode.
    const d = dialog.current;
    if (d && !d.open) d.showModal?.();
  }, []);
  const step = (by: number) => setZoom((z) => Math.min(ZOOMS.length - 1, Math.max(0, z + by)));
  return (
    <dialog ref={dialog} className="poster-viewer" aria-label={`${name} poster`} onClose={onClose} onCancel={onClose}>
      <div className="poster-viewer-bar">
        <strong>{name}</strong>
        <div className="row">
          <button type="button" className="btn ghost" onClick={() => step(-1)} disabled={zoom === 0} aria-label="Zoom out">−</button>
          <span className="small" aria-live="polite">{Math.round(ZOOMS[zoom]! * 100)}%</span>
          <button type="button" className="btn ghost" onClick={() => step(1)} disabled={zoom === ZOOMS.length - 1} aria-label="Zoom in">+</button>
          <button type="button" className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
      <div className="poster-viewer-body" onDoubleClick={() => setZoom((z) => (z === 0 ? 2 : 0))}>
        <img src={image.url} alt={alt} style={{ width: `calc(min(100%, 760px) * ${ZOOMS[zoom]!})` }} />
      </div>
    </dialog>
  );
}

function PosterText({ content }: { content: PosterContent }) {
  return (
    <div className="stack" style={{ gap: 6 }}>
      <p><strong>Muscles:</strong> {[...content.primary, ...content.secondary].map((m) => m.replace(/-/g, ' ')).join(', ')} · {content.difficulty}</p>
      <p><strong>Set up:</strong> {content.setup.join(' ')}</p>
      <ol>{content.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      <p><strong>Breathing:</strong> {content.breathing}</p>
      <p><strong>Common mistakes:</strong> {content.mistakes.join(' ')}</p>
      <p><strong>Safety:</strong> {content.safety}</p>
    </div>
  );
}
