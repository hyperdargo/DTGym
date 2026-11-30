// Small pure helpers for the Food page.
import type { MealSlot } from '../api';

export const MEALS: readonly MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
export const MEAL_LABELS: Readonly<Record<MealSlot, string>> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };
export const BACK_DAYS = 30; // same limit as the backend

export function shiftDay(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whether stepping by [dir] stays between 30 days ago and today. */
export function canStep(date: string, dir: -1 | 1, today: string): boolean {
  const to = shiftDay(date, dir);
  return to <= today && to >= shiftDay(today, -BACK_DAYS);
}

/** Percent of today's allowance (target plus workout burn) eaten, or null without a target. */
export function targetProgress(eaten: number, target: number | null, burned: number): number | null {
  if (target === null) return null;
  const allowance = target + burned;
  return allowance > 0 ? Math.round((eaten / allowance) * 100) : null;
}
