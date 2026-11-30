// Optional food log with a daily calorie estimate. Off until the member turns it on; turning it off
// deletes every food entry.
//
// Care rules (see ai/coach/safety.ts): the target is a gentle estimate, never an extreme deficit.
// Weight loss is capped at 15% (max 500 kcal) under maintenance and never drops below the member's
// resting burn or a fixed floor. Under-18s, a low BMI or a missing profile get no deficit target.
import type { AppContext } from '../core/context.js';
import { completedSessions, localDateIn, memberTimezone, shiftDate } from '../core/schedule.js';
import { newId } from '../lib/crypto.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import type { BodyGoal, BodySex, FoodLog, MealSlot, WellnessPrefs } from '../store/wellness-types.js';
import { bmi } from './body.js';
import { ageFrom } from './body-stats.js';
import { getWellnessPrefs, updateWellnessPrefs } from './hydration.js';
import { bodyWeightFor, estimateSessionKcal } from './training-insights.js';

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const satisfies readonly MealSlot[];

export const FOOD = {
  activity: 1.2, // daily life without exercise; logged workouts are added on top
  lossPct: 0.15,
  lossMaxKcal: 500,
  gainPct: 0.1,
  gainMaxKcal: 300,
  floor: { female: 1200, male: 1500, other: 1350 } as Readonly<Record<BodySex, number>>,
  minAge: 18,
  lowBmi: 18.5,
  backDays: 30,
} as const;

export const FOOD_CARE_NOTE =
  'Calories here are estimates, not medical advice. The target never asks for a big cut and never goes below your resting burn. ' +
  'For a nutrition plan, talk to a doctor or registered dietitian. If tracking food starts to feel stressful, turn it off. ' +
  'Turning it off deletes your entries.';

// ---------------------------------------------------------------- pure helpers

const SEX_OFFSET: Readonly<Record<BodySex, number>> = { male: 5, female: -161, other: -78 };
const round10 = (n: number) => Math.round(n / 10) * 10;

/** Mifflin-St Jeor resting burn. A missing or "other" sex uses the midpoint of the two formulas. */
export function restingKcal(p: { weightKg: number; heightCm: number; age: number; sex: BodySex | null }): number {
  return Math.round(10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + SEX_OFFSET[p.sex ?? 'other']);
}

export interface TargetInput {
  readonly weightKg: number | null;
  readonly heightCm: number | null;
  readonly age: number | null;
  readonly sex: BodySex | null;
  readonly goal: BodyGoal | null;
}

export interface CalorieTarget {
  readonly kcal: number;
  readonly restingKcal: number;
  readonly maintenanceKcal: number;
  readonly adjustment: number; // kcal relative to maintenance
  readonly basis: readonly string[];
}

export interface TargetResult { readonly target: CalorieTarget | null; readonly missing: readonly string[]; readonly note: string | null }

/** Pure daily target from the body profile, or the list of what's missing. */
export function calorieTarget(p: TargetInput): TargetResult {
  const missing = [
    p.heightCm === null ? 'height' : null,
    p.age === null ? 'birth year' : null,
    p.weightKg === null ? 'a weight entry' : null,
  ].filter((m): m is string => m !== null);
  if (missing.length > 0 || p.weightKg === null || p.heightCm === null || p.age === null) return { target: null, missing, note: null };
  if (p.age < FOOD.minAge) return { target: null, missing: [], note: 'No calorie target under 18. Growing bodies need enough food, so talk to a doctor or dietitian for guidance.' };

  const resting = restingKcal({ weightKg: p.weightKg, heightCm: p.heightCm, age: p.age, sex: p.sex });
  const maintenance = round10(resting * FOOD.activity);
  const basis = [`Resting burn about ${resting} kcal (Mifflin-St Jeor${p.sex === null || p.sex === 'other' ? ', average of the male and female formulas' : ''}).`,
    `About ${maintenance} kcal to maintain on a day without exercise. Workouts you log are added on top.`];
  const lowBmi = (bmi(p.weightKg, p.heightCm)?.value ?? Infinity) < FOOD.lowBmi;

  let kcal = maintenance;
  if (p.goal === 'fat_loss' && lowBmi) {
    basis.push('Your BMI is under 18.5, so the target stays at maintenance. Please check with a doctor before trying to lose weight.');
  } else if (p.goal === 'fat_loss') {
    const floor = Math.max(resting, FOOD.floor[p.sex ?? 'other']);
    kcal = Math.max(round10(maintenance - Math.min(FOOD.lossMaxKcal, maintenance * FOOD.lossPct)), round10(floor));
    basis.push('Goal "lose fat gradually": a small cut, never below your resting burn.');
  } else if (p.goal === 'muscle') {
    kcal = round10(maintenance + Math.min(FOOD.gainMaxKcal, maintenance * FOOD.gainPct));
    basis.push('Goal "build muscle": a small surplus.');
  }
  return { target: { kcal, restingKcal: resting, maintenanceKcal: maintenance, adjustment: kcal - maintenance, basis }, missing: [], note: null };
}

export interface MealTotal { readonly meal: MealSlot; readonly kcal: number; readonly items: readonly FoodLog[] }

export function byMeal(logs: readonly FoodLog[]): MealTotal[] {
  return MEALS.map((meal) => {
    const items = logs.filter((l) => l.meal === meal).sort((a, b) => a.at.getTime() - b.at.getTime());
    return { meal, kcal: items.reduce((s, l) => s + l.kcal, 0), items };
  });
}

// ---------------------------------------------------------------- services

export async function requireFoodConsent(ctx: AppContext, memberId: string): Promise<WellnessPrefs> {
  const prefs = await getWellnessPrefs(ctx, memberId);
  if (!prefs.foodConsent) throw forbidden('Turn on food logging first (Food page). It is off until you choose to use it.');
  return prefs;
}

export async function setFoodConsent(ctx: AppContext, memberId: string, on: boolean): Promise<WellnessPrefs> {
  if (!on) await ctx.store.foodLogs.removeWhere({ memberId });
  return updateWellnessPrefs(ctx, memberId, { foodConsent: on });
}

async function todayFor(ctx: AppContext, gymId: string): Promise<string> {
  return localDateIn(ctx.now(), await memberTimezone(ctx, gymId));
}

/** A date the member may view or log: today or up to 30 days back. */
export function checkDate(date: string, today: string): string {
  if (date > today || date < shiftDate(today, -FOOD.backDays)) throw badRequest(`Pick today or a day in the last ${FOOD.backDays} days.`);
  return date;
}

export async function addFood(ctx: AppContext, member: { id: string; gymId: string }, input: { name: string; kcal: number; meal: MealSlot; date?: string | undefined }): Promise<FoodLog> {
  await requireFoodConsent(ctx, member.id);
  const today = await todayFor(ctx, member.gymId);
  const date = input.date ? checkDate(input.date, today) : today;
  return ctx.store.foodLogs.insert({ id: newId(), memberId: member.id, date, meal: input.meal, name: input.name.trim(), kcal: input.kcal, at: ctx.now() });
}

export async function removeFood(ctx: AppContext, memberId: string, id: string): Promise<FoodLog> {
  const log = await ctx.store.foodLogs.get(id);
  if (!log || log.memberId !== memberId) throw notFound('Food entry');
  await ctx.store.foodLogs.remove(id);
  return log;
}

/** Calories burned in workouts the member finished on [date] (gym timezone). */
async function burnedOn(ctx: AppContext, member: { id: string; gymId: string }, date: string, tz: string): Promise<{ kcal: number; workouts: number }> {
  const done = (await completedSessions(ctx, member.id)).filter((s) => localDateIn(s.completedAt as Date, tz) === date);
  const body = await bodyWeightFor(ctx, member.id);
  return { kcal: done.reduce((sum, s) => sum + estimateSessionKcal(s.sets, body.kg), 0), workouts: done.length };
}

export async function foodDay(ctx: AppContext, member: { id: string; gymId: string }, requested?: string) {
  const tz = await memberTimezone(ctx, member.gymId);
  const today = localDateIn(ctx.now(), tz);
  const date = requested ? checkDate(requested, today) : today;
  const prefs = await getWellnessPrefs(ctx, member.id);
  if (!prefs.foodConsent) {
    return { consent: false, date, today, meals: byMeal([]), eatenKcal: 0, burned: { kcal: 0, workouts: 0 }, target: null, missing: [], targetNote: null, remainingKcal: null, week: [], careNote: FOOD_CARE_NOTE };
  }
  const all = await ctx.store.foodLogs.find({ memberId: member.id });
  const meals = byMeal(all.filter((l) => l.date === date));
  const eatenKcal = meals.reduce((s, m) => s + m.kcal, 0);
  const burned = await burnedOn(ctx, member, date, tz);

  const latest = prefs.bodyConsent ? (await ctx.store.bodyLogs.find({ memberId: member.id })).sort((a, b) => b.date.localeCompare(a.date))[0] : undefined;
  const { target, missing, note } = prefs.bodyConsent
    ? calorieTarget({ weightKg: latest?.weightKg ?? null, heightCm: prefs.heightCm, age: ageFrom(prefs.birthYear, ctx.now()), sex: prefs.sex, goal: prefs.bodyGoal })
    : { target: null, missing: ['body tracking'], note: null };

  const week = Array.from({ length: 7 }, (_, i) => shiftDate(date, i - 6))
    .map((d) => ({ date: d, kcal: all.filter((l) => l.date === d).reduce((s, l) => s + l.kcal, 0) }));
  return {
    consent: true, date, today, meals, eatenKcal, burned, target, missing, targetNote: note,
    remainingKcal: target ? target.kcal + burned.kcal - eatenKcal : null,
    week, careNote: FOOD_CARE_NOTE,
  };
}
