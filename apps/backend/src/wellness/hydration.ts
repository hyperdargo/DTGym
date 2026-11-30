// Water intake tracking and reminder schedule. Reminders are delivered by the clients (web
// Notification API / Android alarm) from this schedule; the server never pushes.
import type { AppContext } from '../core/context.js';
import { localDateIn, memberTimezone, minutesIn } from '../core/schedule.js';
import { newId } from '../lib/crypto.js';
import { notFound } from '../lib/errors.js';
import type { WaterLog, WellnessPrefs } from '../store/wellness-types.js';

export const DEFAULT_WELLNESS = { waterGoalMl: 3000, remindersOn: true, reminderEveryMin: 90, reminderStart: '08:00', reminderEnd: '21:00', heightCm: null,
  bodyConsent: false, bodyConsentAt: null, birthYear: null, sex: null, bodyGoal: null, checkInSnoozedUntil: null, foodConsent: false } as const;
export const GLASS_ML = 250;

export async function getWellnessPrefs(ctx: AppContext, memberId: string): Promise<WellnessPrefs> {
  // older rows predate the body-stats columns; defaults fill the gaps
  const row = await ctx.store.wellnessPrefs.get(memberId);
  return { ...DEFAULT_WELLNESS, ...row, id: memberId };
}

export async function updateWellnessPrefs(ctx: AppContext, memberId: string, patch: Partial<Omit<WellnessPrefs, 'id'>>): Promise<WellnessPrefs> {
  return ctx.store.wellnessPrefs.upsert({ ...(await getWellnessPrefs(ctx, memberId)), ...patch, id: memberId });
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/**
 * Next reminder time (pure). Reminders fire every N minutes after the last drink, inside the
 * daily window, and stop once the goal is met.
 */
export function nextReminderAt(input: { now: Date; nowMinutes: number; prefs: WellnessPrefs; totalMl: number; lastDrinkAt: Date | null }): Date | null {
  const { now, nowMinutes, prefs, totalMl, lastDrinkAt } = input;
  if (!prefs.remindersOn || totalMl >= prefs.waterGoalMl) return null;
  const start = toMinutes(prefs.reminderStart);
  const end = toMinutes(prefs.reminderEnd);
  const every = prefs.reminderEveryMin * 60_000;
  const base = lastDrinkAt && now.getTime() - lastDrinkAt.getTime() < every ? lastDrinkAt.getTime() + every : now.getTime();
  const candidateMinutes = nowMinutes + Math.round((base - now.getTime()) / 60_000);
  if (candidateMinutes < start) return new Date(now.getTime() + (start - nowMinutes) * 60_000);
  if (candidateMinutes > end) return null; // resumes tomorrow; clients re-ask the server then
  return new Date(base);
}

export async function waterToday(ctx: AppContext, member: { id: string; gymId: string }) {
  const tz = await memberTimezone(ctx, member.gymId);
  const now = ctx.now();
  const date = localDateIn(now, tz);
  const prefs = await getWellnessPrefs(ctx, member.id);
  const logs = (await ctx.store.waterLogs.find({ memberId: member.id, date })).sort((a, b) => a.at.getTime() - b.at.getTime());
  const totalMl = logs.reduce((sum, l) => sum + l.ml, 0);
  const lastDrinkAt = logs.at(-1)?.at ?? null;
  return {
    date,
    totalMl,
    goalMl: prefs.waterGoalMl,
    percent: Math.min(100, Math.round((totalMl / prefs.waterGoalMl) * 100)),
    glasses: Math.floor(totalMl / GLASS_ML),
    glassesGoal: Math.ceil(prefs.waterGoalMl / GLASS_ML),
    logs,
    prefs,
    nextReminderAt: nextReminderAt({ now, nowMinutes: minutesIn(now, tz), prefs, totalMl, lastDrinkAt })?.toISOString() ?? null,
  };
}

export async function logWater(ctx: AppContext, member: { id: string; gymId: string }, ml: number): Promise<WaterLog> {
  const tz = await memberTimezone(ctx, member.gymId);
  return ctx.store.waterLogs.insert({ id: newId(), memberId: member.id, date: localDateIn(ctx.now(), tz), ml, at: ctx.now() });
}

export async function removeWater(ctx: AppContext, memberId: string, id: string): Promise<void> {
  const log = await ctx.store.waterLogs.get(id);
  if (!log || log.memberId !== memberId) throw notFound('Water entry');
  await ctx.store.waterLogs.remove(id);
}

/** Last 7 days of totals for a small chart. */
export async function waterWeek(ctx: AppContext, member: { id: string; gymId: string }) {
  const tz = await memberTimezone(ctx, member.gymId);
  const logs = await ctx.store.waterLogs.find({ memberId: member.id });
  const days = Array.from({ length: 7 }, (_, i) => localDateIn(new Date(ctx.now().getTime() - (6 - i) * 86_400_000), tz));
  return days.map((date) => ({ date, totalMl: logs.filter((l) => l.date === date).reduce((s, l) => s + l.ml, 0) }));
}
