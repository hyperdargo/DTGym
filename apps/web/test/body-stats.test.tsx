// Body stats UI: the trend chart draws the logged points, and the dashboard check-in card stays
// hidden unless body tracking is on and a weigh-in is due.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BodyCheckInCard, WeightTrendChart } from '../src/components/BodyStats';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const checkIn = (due: boolean) => ({ consent: due, due, notifyNow: false, lastDate: null, daysSince: null, nextDue: '2026-11-29', prompt: 'Weekly check-in: what do you weigh today?', careNote: '' });
const body = (due: boolean) => ({ logs: [], latest: null, changeKg: null, heightCm: null, bmi: null, note: '', profile: { consent: due }, trendKgPerWeek: null, careNote: 'care', checkIn: checkIn(due) });

function mockFetch(data: unknown) {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'content-type': 'application/json' } }));
}

describe('body stats UI', () => {
  it('draws one point per entry and labels the trend', () => {
    const logs = [{ id: 'a', date: '2026-11-01', weightKg: 80 }, { id: 'b', date: '2026-11-08', weightKg: 79.6 }, { id: 'c', date: '2026-11-15', weightKg: 79.1 }];
    const { container } = render(<WeightTrendChart logs={logs} trend={-0.45} />);
    expect(container.querySelectorAll('circle')).toHaveLength(3);
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('80 to 79.1 kg');
    expect(screen.getByText(/-0.45 kg per week/)).toBeTruthy();
  });

  it('shows the weekly prompt only when due', async () => {
    mockFetch(body(true));
    render(<MemoryRouter><BodyCheckInCard /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(/what do you weigh today/)).toBeTruthy());
    cleanup();
    mockFetch(body(false));
    const { container } = render(<MemoryRouter><BodyCheckInCard /></MemoryRouter>);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).toBe('');
  });
});
