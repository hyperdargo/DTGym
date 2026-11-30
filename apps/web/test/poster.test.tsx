// Exercise poster: shows the DTGym poster with alt text, opens a zoomable full-screen view, and
// names saved files sensibly.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExercisePoster, type PosterView } from '../src/components/ExercisePoster';
import { posterFileName } from '../src/components/poster-files';

const view: PosterView = {
  exerciseId: 'e1',
  svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
  alt: 'How to do Plank: Lift the body into a straight line.',
  curated: true,
  overrides: {},
  image: null,
  content: { title: 'Plank', setup: ['Forearms down.'], steps: ['Lift the body.', 'Hold.'], breathing: 'Keep breathing.', mistakes: ['Hips sagging.'], safety: 'Stop when form breaks.', groupLabel: 'Core', equipment: 'bodyweight', difficulty: 'Beginner', primary: ['abs'], secondary: ['front-delts'] },
};

beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ success: true, data: view }), { status: 200, headers: { 'content-type': 'application/json' } }));
  URL.createObjectURL = vi.fn(() => 'blob:poster');
  URL.revokeObjectURL = vi.fn();
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute('open', ''); });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute('open'); });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('exercise poster', () => {
  it('shows the poster image with its alt text and a text version', async () => {
    render(<ExercisePoster exerciseId="e1" name="Plank" />);
    const img = await screen.findByAltText(view.alt);
    expect(img.getAttribute('src')).toBe('blob:poster');
    expect(vi.mocked(fetch).mock.calls[0]![0]).toBe('/api/exercises/e1/poster');
    expect(screen.getByText('Read the poster as text')).toBeTruthy();
    expect(screen.getByText('Stop when form breaks.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save image' })).toBeTruthy();
  });

  it('opens full screen and zooms in and out', async () => {
    render(<ExercisePoster exerciseId="e1" name="Plank" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open the Plank poster full screen' }));
    await waitFor(() => expect(screen.getByText('100%')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByText('150%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(screen.getByText('100%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  });

  it('says so when the poster cannot load', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ success: false, error: 'Exercise not found' }), { status: 404 }));
    render(<ExercisePoster exerciseId="nope" name="X" />);
    expect(await screen.findByText('Exercise not found')).toBeTruthy();
  });

  it('names saved files after the exercise', () => {
    expect(posterFileName("Farmer's Walk", 'png')).toBe('farmer-s-walk-dtgym-poster.png');
    expect(posterFileName('  ', 'jpg')).toBe('exercise-dtgym-poster.jpg');
  });
});
