// Food page: off until turned on, shows eaten/burned/remaining, adds and removes entries.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canStep, shiftDay, targetProgress } from '../src/lib/food';
import { FoodPage } from '../src/pages/FoodPage';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const meals = (items: { id: string; name: string; kcal: number }[] = []) => [
  { meal: 'breakfast', kcal: items.reduce((s, i) => s + i.kcal, 0), items: items.map((i) => ({ ...i, date: '2026-11-30', meal: 'breakfast', at: '2026-11-30T08:00:00Z' })) },
  { meal: 'lunch', kcal: 0, items: [] }, { meal: 'dinner', kcal: 0, items: [] }, { meal: 'snack', kcal: 0, items: [] },
];
const day = (over: Record<string, unknown> = {}) => ({
  consent: true, date: '2026-11-30', today: '2026-11-30', meals: meals(), eatenKcal: 0, burned: { kcal: 0, workouts: 0 },
  target: null, missing: ['height'], targetNote: null, remainingKcal: null, week: [{ date: '2026-11-30', kcal: 0 }], careNote: 'Talk to a registered dietitian.', ...over,
});
const reply = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'content-type': 'application/json' } });

describe('food helpers', () => {
  it('steps days within the last 30 and measures progress against target plus burn', () => {
    expect(shiftDay('2026-12-01', -1)).toBe('2026-11-30');
    expect(canStep('2026-11-30', 1, '2026-11-30')).toBe(false);
    expect(canStep('2026-11-30', -1, '2026-11-30')).toBe(true);
    expect(canStep('2026-10-31', -1, '2026-11-30')).toBe(false);
    expect(targetProgress(1000, 1800, 200)).toBe(50);
    expect(targetProgress(1000, null, 200)).toBeNull();
  });
});

describe('food page', () => {
  it('asks before anything is logged', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply(day({ consent: false }))).mockResolvedValueOnce(reply(day()));
    render(<MemoryRouter><FoodPage /></MemoryRouter>);
    fireEvent.click(await screen.findByText('Turn on food logging'));
    await waitFor(() => expect(screen.getByText('Add food')).toBeTruthy());
    expect(String(fetch.mock.calls[1]?.[0])).toContain('/api/food/consent');
    expect(screen.getByText(/add height on the/)).toBeTruthy();
  });

  it('shows totals with a target and sends a new entry', async () => {
    const withTarget = day({ eatenKcal: 400, meals: meals([{ id: 'f1', name: 'Eggs', kcal: 400 }]), burned: { kcal: 150, workouts: 1 },
      target: { kcal: 1820, restingKcal: 1780, maintenanceKcal: 2140, adjustment: -320, basis: ['Resting burn about 1780 kcal.'] }, missing: [], remainingKcal: 1570 });
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply(withTarget)).mockResolvedValueOnce(reply(withTarget));
    render(<MemoryRouter><FoodPage /></MemoryRouter>);
    expect(await screen.findByText('1570')).toBeTruthy();
    expect(screen.getByText('Eggs')).toBeTruthy();
    expect(screen.getByText('1 workout')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Food name'), { target: { value: 'Banana' } });
    fireEvent.change(screen.getByLabelText('Calories'), { target: { value: '105' } });
    fireEvent.click(screen.getByText('Add'));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    const [, init] = fetch.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ name: 'Banana', kcal: 105, meal: 'breakfast', date: '2026-11-30' });
  });

  it('checks the calories field before sending', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply(day()));
    render(<MemoryRouter><FoodPage /></MemoryRouter>);
    fireEvent.change(await screen.findByLabelText('Food name'), { target: { value: 'Cake' } });
    fireEvent.change(screen.getByLabelText('Calories'), { target: { value: '9000' } });
    fireEvent.submit(screen.getByLabelText('Calories').closest('form') as HTMLFormElement); // skips the browser's own max check
    expect(await screen.findByText(/whole number from 0 to 5000/)).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
