// Gym check-in/out timer and attendance streak.
import type { AppContext } from '../core/context.js';
import { activePlan, localDateIn, memberTimezone, planDayFor, shiftDate, weekdayOfDate } from '../core/schedule.js';
import { newId } from '../lib/crypto.js';
import { badRequest } from '../lib/errors.js';
import type { GymVisit } from '../store/wellness-types.js';

/** A visit nobody checked out of counts as at most this long (and is closed by maintenance). */
export const MAX_VISIT_MIN = 300;

export function visitMinutes(v: GymVisit, now: Date): number {
  const end = v.checkOutAt ?? now;
  const minutes = (end.getTime() - v.checkInAt.getTime()) / 60_000;
  return Math.max(0, Math.min(MAX_VISIT_MIN, Math.round(minutes)));
}

/**
 * Pure streak rule: consecutive days with a visit. Days with no visit only break the streak if
 * the member's plan had training scheduled; rest days are skipped. Today never breaks it (yet).
 */
export function computeStreak(visitDates: ReadonlySet<string>, today: string, isRestDay: (weekday: number) => boolean, horizonDays = 400) {
  let current = 0;
  for (let i = 0; i < horizonDays; i++) {
    const date = shiftDate(today, -i);
    if (visitDates.has(date)) current++;
    else if (i === 0 || isRestDay(weekdayOfDate(date))) continue;
    else break;
  }
  let best = 0;
  let run = 0;
  const sorted = [...visitDates].sort();
  const first = sorted[0];
  if (first) {
    for (let date = first; date <= today; date = shiftDate(date, 1)) {
      if (visitDates.has(date)) best = Math.max(best, ++run);
      else if (date !== today && !isRestDay(weekdayOfDate(date))) run = 0;
    }
  }
  return { current, best: Math.max(best, current) };
}

async function openVisit(ctx: AppContext, memberId: string): Promise<GymVisit | null> {
  return (await ctx.store.gymVisits.find({ memberId })).find((v) => v.checkOutAt === null) ?? null;
}

export async function checkIn(ctx: AppContext, member: { id: string; gymId: string }): Promise<GymVisit> {
  const open = await openVisit(ctx, member.id);
  if (open && visitMinutes(open, ctx.now()) < MAX_VISIT_MIN) return open;
  if (open) await closeStale(ctx, open);
  return ctx.store.gymVisits.insert({ id: newId(), gymId: member.gymId, memberId: member.id, checkInAt: ctx.now(), checkOutAt: null, autoClosed: false });
}

export async function checkOut(ctx: AppContext, memberId: string): Promise<GymVisit> {
  const open = await openVisit(ctx, memberId);
  if (!open) throw badRequest("You're not checked in.");
  if (visitMinutes(open, ctx.now()) >= MAX_VISIT_MIN) return closeStale(ctx, open);
  return ctx.store.gymVisits.update(open.id, { checkOutAt: ctx.now() });
}

async function closeStale(ctx: AppContext, v: GymVisit): Promise<GymVisit> {
  return ctx.store.gymVisits.update(v.id, { checkOutAt: new Date(v.checkInAt.getTime() + MAX_VISIT_MIN * 60_000), autoClosed: true });
}

/** Maintenance: closes visits left open longer than MAX_VISIT_MIN. */
export async function closeStaleVisits(ctx: AppContext): Promise<number> {
  const stale = (await ctx.store.gymVisits.find()).filter((v) => v.checkOutAt === null && visitMinutes(v, ctx.now()) >= MAX_VISIT_MIN);
  for (const v of stale) await closeStale(ctx, v);
  return stale.length;
}

export async function visitSummary(ctx: AppContext, member: { id: string; gymId: string }) {
  const tz = await memberTimezone(ctx, member.gymId);
  const now = ctx.now();
  const today = localDateIn(now, tz);
  const visits = (await ctx.store.gymVisits.find({ memberId: member.id })).sort((a, b) => b.checkInAt.getTime() - a.checkInAt.getTime());
  const sessions = await ctx.store.sessions.find({ memberId: member.id });
  const plan = await activePlan(ctx, member.id);
  const isRestDay = (weekday: number) => (plan ? planDayFor(plan, weekday) === null : false);

  const minutesByDate = new Map<string, number>();
  for (const v of visits) {
    const date = localDateIn(v.checkInAt, tz);
    minutesByDate.set(date, (minutesByDate.get(date) ?? 0) + visitMinutes(v, now));
  }
  const visitDates = new Set([...minutesByDate.keys(), ...sessions.map((s) => localDateIn(s.startedAt, tz))]);
  const sumSince = (days: number) => [...minutesByDate.entries()].filter(([d]) => d > shiftDate(today, -days)).reduce((s, [, m]) => s + m, 0);
  const open = visits.find((v) => v.checkOutAt === null && visitMinutes(v, now) < MAX_VISIT_MIN) ?? null;
  const totalMinutes = [...minutesByDate.values()].reduce((s, m) => s + m, 0);

  return {
    active: open ? { id: open.id, checkInAt: open.checkInAt.toISOString(), elapsedSec: Math.round((now.getTime() - open.checkInAt.getTime()) / 1000) } : null,
    todayMinutes: minutesByDate.get(today) ?? 0,
    weekMinutes: sumSince(7),
    monthMinutes: sumSince(30),
    totalHours: Math.round((totalMinutes / 60) * 10) / 10,
    visitCount: visits.length,
    streak: computeStreak(visitDates, today, isRestDay),
    calendar: Array.from({ length: 28 }, (_, i) => {
      const date = shiftDate(today, i - 27);
      return { date, minutes: minutesByDate.get(date) ?? 0, visited: visitDates.has(date), restDay: isRestDay(weekdayOfDate(date)) };
    }),
    recent: visits.slice(0, 10).map((v) => ({ id: v.id, checkInAt: v.checkInAt.toISOString(), checkOutAt: v.checkOutAt?.toISOString() ?? null, minutes: visitMinutes(v, now), autoClosed: v.autoClosed })),
  };
}
