// Coach schedule changes (sick/rest day, shift, move, swap): Apply and Undo send the whole change as
// one batch, and a change already applied by a "yes" in chat shows Undo straight away.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatAction } from '../src/api';
import { ChatActionView } from '../src/components/ChatActionView';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const action = (status: 'proposed' | 'applied' | 'undone'): ChatAction => ({
  type: 'schedule_change', status, sick: true, overrideIds: ['a', 'b', 'c'],
  changes: [
    { date: '2026-11-30', dayName: 'Monday', rest: true, title: 'Rest day', was: 'Chest & Triceps' },
    { date: '2026-12-01', dayName: 'Tuesday', rest: false, title: 'Chest & Triceps', was: 'Back & Biceps' },
    { date: '2026-12-02', dayName: 'Wednesday', rest: false, title: 'Back & Biceps', was: null },
  ],
});

function mockFetch() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    new Response(JSON.stringify({ success: true, data: [] }), { status: 200, headers: { 'content-type': 'application/json' } }));
}

const bodyOf = (call: unknown[]) => JSON.parse(String((call[1] as RequestInit).body));

describe('schedule change card', () => {
  it('Apply sends all three dates as one batch, then Undo reverts them', async () => {
    const fetch = mockFetch();
    render(<MemoryRouter><ChatActionView action={action('proposed')} /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(screen.getByText(/Schedule updated/)).toBeTruthy());
    expect(String(fetch.mock.calls[0]?.[0])).toContain('/api/coach/day-overrides/batch');
    expect(bodyOf(fetch.mock.calls[0] as unknown[])).toEqual({ ids: ['a', 'b', 'c'], op: 'apply' });

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.getByText("Back to your trainer's plan.")).toBeTruthy());
    expect(bodyOf(fetch.mock.calls[1] as unknown[])).toEqual({ ids: ['a', 'b', 'c'], op: 'dismiss' });
  });

  it('a change approved in chat already shows Undo, and No thanks sends nothing', async () => {
    const fetch = mockFetch();
    render(<MemoryRouter><ChatActionView action={action('applied')} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
    cleanup();
    render(<MemoryRouter><ChatActionView action={action('proposed')} /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'No thanks' }));
    expect(screen.getByText('Kept your current schedule.')).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});
