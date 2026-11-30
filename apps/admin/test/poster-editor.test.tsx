import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bodyOf, PosterEditor, type AdminPosterView } from '../src/pages/PosterEditor';

const content = { title: 'Plank', setup: ['Forearms down.'], steps: ['Lift.', 'Hold.'], breathing: 'Breathe.', mistakes: ['Sagging.'], safety: 'Stop when form breaks.' };
const view = (over: Partial<AdminPosterView> = {}): AdminPosterView => ({ exerciseId: 'e1', svg: '<svg/>', alt: 'How to do Plank', curated: true, content, overrides: {}, image: null, ...over });

let calls: { method: string; url: string; body: unknown }[] = [];
beforeEach(() => {
  calls = [];
  URL.createObjectURL = vi.fn(() => 'blob:p');
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    calls.push({ method, url, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
    const data = method === 'PUT' ? view({ overrides: { safety: 'Go easy.' }, content: { ...content, safety: 'Go easy.' } })
      : method === 'POST' ? view({ image: { url: '/api/exercises/e1/poster/image', mime: 'image/png', updatedAt: '' } })
      : view();
    return url.endsWith('/poster/image') && method === 'GET' ? new Response(new Blob(['x'], { type: 'image/png' })) : Response.json({ success: true, data });
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('poster editor', () => {
  it('sends trimmed lines and blanks so empty fields fall back to DTGym text', () => {
    expect(bodyOf({ title: ' ', breathing: 'In, out ', safety: '', setup: 'A\n\n B ', steps: '', mistakes: 'x' }))
      .toEqual({ title: '', breathing: 'In, out', safety: '', setup: ['A', 'B'], steps: [], mistakes: ['x'] });
  });

  it('shows defaults as placeholders, saves edited text and uploads an image', async () => {
    render(<PosterEditor exerciseId="e1" name="Plank" onClose={() => {}} />);
    const safety = await screen.findByPlaceholderText('Stop when form breaks.');
    fireEvent.change(safety, { target: { value: 'Go easy.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save text' }));
    expect(await screen.findByText('Poster text saved.')).toBeTruthy();
    expect(calls.find((c) => c.method === 'PUT')).toMatchObject({ url: '/api/exercises/e1/poster', body: { safety: 'Go easy.' } });

    const file = new File([new Uint8Array([0x89, 0x50])], 'p.png', { type: 'image/png' });
    fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } });
    expect(await screen.findByText('Your image is now the poster.')).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST' && c.url === '/api/exercises/e1/poster/image')).toBe(true);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove image' })).toBeTruthy());
  });

  it('refuses images over 5 MB before uploading', async () => {
    render(<PosterEditor exerciseId="e1" name="Plank" onClose={() => {}} />);
    await screen.findByPlaceholderText('Stop when form breaks.');
    const big = new File([new Uint8Array(1)], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 6 * 1024 * 1024 });
    fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [big] } });
    expect(screen.getByText('The image must be 5 MB or smaller.')).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });
});
