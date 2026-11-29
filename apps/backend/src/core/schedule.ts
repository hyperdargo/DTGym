import type { AppContext } from './context.js';
import type { Plan, PlanDay, WorkoutSession } from '../store/types.js';
import type { DayOverride } from '../store/wellness-types.js';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export const dayName = (dayOfWeek: number): string => DAY_NAMES[dayOfWeek] ?? 'Unknown';

/** Day of week (0 = Sunday) for an instant in the gym's IANA timezone. */
export function dayOfWeekIn(date: Date, timeZone: string): number {
  const short = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone }).format(date);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(short);
}

/** Calendar date (YYYY-MM-DD) of an instant in the given timezone. */
export function localDateIn(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(date);
}

const DAY_MS = 86_400_000;

/** The next date (today included) that falls on [dayOfWeek] in the timezone. */
export function nextDateFor(now: Date, timeZone: string, dayOfWeek: number): string {
  const ahead = (dayOfWeek - dayOfWeekIn(now, timeZone) + 7) % 7;
  return localDateIn(new Date(now.getTime() + ahead * DAY_MS), timeZone);
}

/** Shifts a YYYY-MM-DD date by whole days (calendar arithmetic in UTC, no timezone drift). */
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  return new Date(d.getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

export const weekdayOfDate = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Minutes since local midnight in the given timezone. */
export function minutesIn(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}

export function planDayFor(plan: Plan, dayOfWeek: number): PlanDay | null {
  return plan.schedule.find((d) => d.dayOfWeek === dayOfWeek) ?? null;
}

export async function activePlan(ctx: AppContext, memberId: string): Promise<Plan | null> {
  return ctx.store.plans.findOne({ memberId, status: 'active' });
}

export async function memberTimezone(ctx: AppContext, gymId: string): Promise<string> {
  return (await ctx.store.gyms.get(gymId))?.timezone ?? 'UTC';
}

export async function completedSessions(ctx: AppContext, memberId: string): Promise<WorkoutSession[]> {
  const all = await ctx.store.sessions.find({ memberId });
  return all
    .filter((s) => s.completedAt !== null)
    .sort((a, b) => (b.completedAt as Date).getTime() - (a.completedAt as Date).getTime());
}

export interface TodayWorkout {
  readonly date: string;
  readonly dayOfWeek: number;
  readonly dayName: string;
  readonly planId: string | null;
  readonly planName: string | null;
  readonly day: PlanDay | null; // null = rest day or no plan
  /** Set when the member confirmed a one-day change; the trainer's plan itself is unchanged. */
  readonly override: { readonly id: string; readonly source: DayOverride['source']; readonly request: string; readonly planDay: PlanDay | null } | null;
}

export async function activeOverride(ctx: AppContext, memberId: string, date: string): Promise<DayOverride | null> {
  return (await ctx.store.dayOverrides.find({ memberId, date })).find((o) => o.status === 'active') ?? null;
}

export async function todaysWorkout(ctx: AppContext, memberId: string, gymId: string): Promise<TodayWorkout> {
  const tz = await memberTimezone(ctx, gymId);
  const now = ctx.now();
  const dow = dayOfWeekIn(now, tz);
  const plan = await activePlan(ctx, memberId);
  const date = localDateIn(now, tz);
  const planDay = plan ? planDayFor(plan, dow) : null;
  const override = await activeOverride(ctx, memberId, date);
  return {
    date,
    dayOfWeek: dow,
    dayName: dayName(dow),
    planId: plan?.id ?? null,
    planName: plan?.name ?? null,
    day: override ? { dayOfWeek: dow, title: override.title, focus: override.focus, exercises: override.exercises } : planDay,
    override: override ? { id: override.id, source: override.source, request: override.request, planDay } : null,
  };
}
