// Acceptance 9 (web): starting a workout plays the selected playlist; music keeps playing while
// sets are logged and while navigating to an exercise page; the mini player stays available.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MiniPlayer } from '../src/music/MiniPlayer';
import { MusicProvider } from '../src/music/MusicProvider';
import { WorkoutsPage } from '../src/pages/WorkoutsPage';

const playSpy = vi.fn(async function (this: HTMLMediaElement) { Object.defineProperty(this, 'paused', { value: false, configurable: true }); this.dispatchEvent(new Event('play')); });
const pauseSpy = vi.fn();
const posts: { url: string; body: unknown }[] = [];
let sets: { exerciseId: string; weightKg: number; reps: number; at: string }[] = [];

const routes: Record<string, unknown> = {
  '/api/workouts/today': { date: '2026-11-30', dayName: 'Monday', planId: 'p1', planName: 'Plan', day: { dayOfWeek: 1, title: 'Chest & Triceps', focus: 'chest', exercises: [{ exerciseId: 'bench', sets: 4, reps: 8, targetWeightKg: 50, notes: '' }] } },
  '/api/exercises': [{ id: 'bench', name: 'Bench Press', muscleGroup: 'chest', equipment: 'barbell', instructions: '', defaultVideoId: null }],
  '/api/workouts/start': { session: { id: 's1', focus: 'chest', startedAt: '', completedAt: null, sets: [] }, music: { offer: true, remembered: true, playlist: { id: 'pl1', name: 'Chest Day', workoutFocus: 'chest', shared: false, items: [] } } },
  '/api/music/playlists/pl1/playback': { queue: [{ kind: 'native-stream', url: '/api/media/tracks/t1/audio?token=x', mimeType: 'audio/mpeg' }], tracks: [{ id: 't1', title: 'Power Up', artist: 'Gym Band', category: 'Heavy Lifting', durationSec: 180, mimeType: 'audio/mpeg' }] },
  '/api/music/tracks/t1/stream-url': { url: '/api/media/tracks/t1/audio?token=x' },
};

beforeEach(() => {
  posts.length = 0;
  sets = [];
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(playSpy);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pauseSpy);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = url.split('?')[0] as string;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (init?.method === 'POST') posts.push({ url: path, body });
    if (path === '/api/workouts/s1/sets') {
      sets = [...sets, { ...body, at: 'now' }];
      return Response.json({ success: true, data: { id: 's1', focus: 'chest', startedAt: '', completedAt: null, sets } });
    }
    if (path === '/api/coach/motivation') return Response.json({ success: true, data: { delivered: true, message: { text: `${sets.length} of 4 sets done. Nice work so far!` } } });
    const data = routes[path];
    return data === undefined ? Response.json({ success: true, data: {} }) : Response.json({ success: true, data });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  playSpy.mockClear();
  pauseSpy.mockClear();
});

function GoToExercise() {
  const navigate = useNavigate();
  return <button onClick={() => navigate('/exercises/bench')}>go exercise</button>;
}

function renderApp() {
  return render(
    <MusicProvider>
      <MemoryRouter initialEntries={['/workouts']}>
        <GoToExercise />
        <Routes>
          <Route path="/workouts" element={<WorkoutsPage />} />
          <Route path="/exercises/:id" element={<div>Exercise page</div>} />
        </Routes>
        <MiniPlayer />
      </MemoryRouter>
    </MusicProvider>,
  );
}

describe('workout music integration', () => {
  it('auto-plays the remembered playlist on start and keeps playing while logging and navigating', async () => {
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Start workout' }));
    await waitFor(() => expect(screen.getByText('Power Up')).toBeTruthy());
    await waitFor(() => expect(playSpy).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText('Bench Press weight'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Bench Press reps'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log set' }));
    await waitFor(() => expect(screen.getByText('1/4 sets · target 8 reps @ 50 kg')).toBeTruthy());
    expect(screen.getByText(/1 of 4 sets done/)).toBeTruthy();
    expect(posts.some((p) => p.url === '/api/workouts/s1/sets')).toBe(true);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'go exercise' }));
    });
    expect(screen.getByText('Exercise page')).toBeTruthy();
    expect(screen.getByText('Power Up')).toBeTruthy(); // mini player still there
    expect(pauseSpy).not.toHaveBeenCalled(); // tracking & navigation never interrupted playback
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
  });

  it('starts workout music on the Start tap and lets the member keep or stop it', async () => {
    routes['/api/workouts/start'] = { session: { id: 's1', focus: 'chest', startedAt: '', completedAt: null, sets: [] }, music: { offer: true, remembered: false, playlist: { id: 'pl1', name: 'Chest Day', workoutFocus: 'chest', shared: true, items: [] } } };
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Start workout' }));
    expect(await screen.findByText('♪ Playing “Chest Day”')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stop music' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Always for chest days/ }));
    await waitFor(() => expect(posts.some((p) => p.url === '/api/music/workout-playlist')).toBe(true));
    await waitFor(() => expect(playSpy).toHaveBeenCalled());
  });
});
