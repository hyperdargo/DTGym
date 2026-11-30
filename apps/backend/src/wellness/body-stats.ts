// Body stats: opt-in profile (height, birth year, optional sex, goal), weekly weight check-in, and a
// deterministic "tune my next workout" proposal built from them. The proposal reuses the day-override
// flow: it is only a suggestion until the member taps to accept, and the trainer's plan never changes.
//
// Care rules: no diet advice (the opt-in food log in food.ts owns the only calorie estimate), no pressure about weight. Fast changes or a very
// low BMI never increase training load, and they point the member to a professional instead.
import type { AppContext } from '../core/context.js';
import { activePlan, dayName, localDateIn, memberTimezone, minutesIn, nextDateFor, planDayFor, shiftDate, weekdayOfDate } from '../core/schedule.js';
import { newId } from '../lib/crypto.js';
import { badRequest, forbidden } from '../lib/errors.js';
import type { PlanDay, PlanExercise, User } from '../store/types.js';
import type { BodyGoal, BodyLog, BodySex, DayOverride, WellnessPrefs } from '../store/wellness-types.js';
import { bmi } from './body.js';
import { getWellnessPrefs, updateWellnessPrefs } from './hydration.js';

export const CHECK_IN_EVERY_DAYS = 7;
const DAY_MS = 86_400_000;

export const GOAL_LABELS: Readonly<Record<BodyGoal, string>> = {
  strength: 'Get stronger',
  muscle: 'Build muscle',
  fat_loss: 'Lose fat gradually',
  fitness: 'General fitness',
  endurance: 'Endurance',
};

export const CARE_NOTE =
  'Weight naturally moves up and down day to day. This check-in only tunes your training. It is not a judgement, ' +
  'and it never changes your diet. For nutrition or weight-change advice, talk to a doctor or registered dietitian.';

// ---------------------------------------------------------------- pure helpers

export function ageFrom(birthYear: number | null, now: Date): number | null {
  if (!birthYear) return null;
  const age = now.getUTCFullYear() - birthYear;
  return age >= 13 && age <= 100 ? age : null;
}

/** Least-squares slope in kg per week over the last 28 days of logs; null with too little data. */
export function weeklyTrend(logs: readonly Pick<BodyLog, 'date' | 'weightKg'>[], today: string): number | null {
  const since = shiftDate(today, -28);
  const pts = logs.filter((l) => l.date >= since && l.date <= today)
    .map((l) => ({ x: (Date.parse(`${l.date}T00:00:00Z`) - Date.parse(`${since}T00:00:00Z`)) / (7 * DAY_MS), y: l.weightKg }));
  if (pts.length < 2) return null;
  const span = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
  if (span < 1) return null; // need at least a week between first and last entry
  const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const num = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const den = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  return den === 0 ? null : Math.round((num / den) * 100) / 100;
}

export interface BodyFacts {
  readonly goal: BodyGoal | null;
  readonly age: number | null;
  readonly weightKg: number | null;
  readonly trendKgPerWeek: number | null;
  readonly bmiValue: number | null;
}

/** Percent of body weight changing per week (absolute), or null. */
export function weeklyChangePct(f: Pick<BodyFacts, 'weightKg' | 'trendKgPerWeek'>): number | null {
  if (f.weightKg === null || f.trendKgPerWeek === null) return null;
  return Math.round((Math.abs(f.trendKgPerWeek) / f.weightKg) * 1000) / 10;
}

export interface Tuning {
  readonly exercises: readonly PlanExercise[];
  readonly reasons: readonly string[];
  readonly careNotes: readonly string[];
  readonly changed: boolean;
  readonly blocked: boolean; // true = we deliberately don't propose changes (care first)
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Tunes one plan day for the member (pure). Only sets and reps move; exercises and weights stay
 * the trainer's. Rules are conservative and explainable.
 */
export function tunePlanDay(day: Pick<PlanDay, 'exercises'>, facts: BodyFacts): Tuning {
  const reasons: string[] = [];
  const careNotes: string[] = [];
  const pct = weeklyChangePct(facts);
  const rapid = pct !== null && pct > 1;
  const low = facts.bmiValue !== null && facts.bmiValue < 18.5;

  if (low && (facts.goal === 'fat_loss' || (facts.trendKgPerWeek ?? 0) < 0)) {
    careNotes.push('Your latest numbers are in a low range, so I won’t suggest training changes aimed at losing weight. Please check in with a doctor or registered dietitian.');
    return { exercises: day.exercises, reasons, careNotes, changed: false, blocked: true };
  }
  if (rapid) {
    careNotes.push(`Your weight changed about ${pct}% per week recently. That’s faster than usual, so I’m keeping the load steady. If it wasn’t intended, a doctor can help work out why.`);
  }

  let exercises = day.exercises.map((e) => ({ ...e }));
  switch (facts.goal) {
    case 'strength':
      exercises = exercises.map((e, i) => (i < 2 ? { ...e, reps: clamp(e.reps, 3, 6), sets: rapid ? e.sets : clamp(e.sets + 1, 1, 5) } : e));
      reasons.push('Strength goal: the first two lifts use lower reps' + (rapid ? '.' : ' with one extra set.'));
      break;
    case 'muscle':
      exercises = exercises.map((e) => ({ ...e, reps: clamp(e.reps, 8, 12) }));
      reasons.push('Muscle goal: reps kept in the 8–12 range.');
      break;
    case 'fat_loss':
    case 'fitness':
    case 'endurance':
      exercises = exercises.map((e) => ({ ...e, reps: clamp(e.reps, 12, 15), targetWeightKg: e.reps < 12 && e.targetWeightKg ? Math.round(e.targetWeightKg * 0.85 * 2) / 2 : e.targetWeightKg }));
      reasons.push(`${facts.goal === 'endurance' ? 'Endurance' : facts.goal === 'fat_loss' ? 'Gradual fat-loss' : 'Fitness'} goal: 12–15 reps with a slightly lighter load where reps went up.`);
      break;
    default:
      break;
  }
  if (facts.age !== null && (facts.age >= 50 || facts.age < 18)) {
    exercises = exercises.map((e) => ({ ...e, sets: Math.min(e.sets, 3), notes: e.notes.includes('warm-up') ? e.notes : `${e.notes ? `${e.notes}; ` : ''}extra warm-up set` }));
    reasons.push(facts.age >= 50 ? 'Age 50+: at most 3 work sets, with an extra warm-up set.' : 'Under 18: at most 3 work sets, with an extra warm-up set and good form first.');
  }
  const changed = JSON.stringify(exercises) !== JSON.stringify(day.exercises);
  return { exercises, reasons, careNotes, changed, blocked: false };
}

// ---------------------------------------------------------------- data access

export interface BodyProfileView {
  readonly consent: boolean;
  readonly consentAt: string | null;
  readonly heightCm: number | null;
  readonly birthYear: number | null;
  readonly age: number | null;
  readonly sex: BodySex | null;
  readonly goal: BodyGoal | null;
}

export function profileView(prefs: WellnessPrefs, now: Date): BodyProfileView {
  return {
    consent: prefs.bodyConsent,
    consentAt: prefs.bodyConsentAt,
    heightCm: prefs.heightCm,
    birthYear: prefs.birthYear,
    age: ageFrom(prefs.birthYear, now),
    sex: prefs.sex,
    goal: prefs.bodyGoal,
  };
}

export async function requireBodyConsent(ctx: AppContext, memberId: string): Promise<WellnessPrefs> {
  const prefs = await getWellnessPrefs(ctx, memberId);
  if (!prefs.bodyConsent) throw forbidden('Turn on body tracking first (Health page). It is off until you choose to use it.');
  return prefs;
}

/** Turning consent on records when; turning it off deletes every body record and profile field. */
export async function setBodyConsent(ctx: AppContext, memberId: string, on: boolean): Promise<WellnessPrefs> {
  if (on) return updateWellnessPrefs(ctx, memberId, { bodyConsent: true, bodyConsentAt: ctx.now().toISOString() });
  return deleteBodyData(ctx, memberId);
}

export async function deleteBodyData(ctx: AppContext, memberId: string): Promise<WellnessPrefs> {
  await ctx.store.bodyLogs.removeWhere({ memberId });
  return updateWellnessPrefs(ctx, memberId, { bodyConsent: false, bodyConsentAt: null, heightCm: null, birthYear: null, sex: null, bodyGoal: null, checkInSnoozedUntil: null });
}

export async function bodyFacts(ctx: AppContext, member: { id: string; gymId: string }): Promise<BodyFacts & { today: string; logs: BodyLog[]; prefs: WellnessPrefs }> {
  const prefs = await getWellnessPrefs(ctx, member.id);
  const today = localDateIn(ctx.now(), await memberTimezone(ctx, member.gymId));
  const logs = (await ctx.store.bodyLogs.find({ memberId: member.id })).sort((a, b) => a.date.localeCompare(b.date));
  const latest = logs.at(-1) ?? null;
  return {
    goal: prefs.bodyGoal,
    age: ageFrom(prefs.birthYear, ctx.now()),
    weightKg: latest?.weightKg ?? null,
    trendKgPerWeek: weeklyTrend(logs, today),
    bmiValue: latest ? bmi(latest.weightKg, prefs.heightCm)?.value ?? null : null,
    today, logs, prefs,
  };
}

const inQuiet = (nowMin: number, quiet: { start: string; end: string } | null): boolean => {
  if (!quiet) return false;
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const s = toMin(quiet.start);
  const e = toMin(quiet.end);
  return s <= e ? nowMin >= s && nowMin < e : nowMin >= s || nowMin < e;
};

/** Is the weekly check-in due? `notifyNow` additionally respects the member's quiet hours. */
export async function checkInStatus(ctx: AppContext, who: { id: string; gymId: string }) {
  const member = await ctx.store.users.get(who.id);
  if (!member) throw forbidden();
  const f = await bodyFacts(ctx, member);
  const last = f.logs.at(-1) ?? null;
  const daysSince = last ? Math.round((Date.parse(`${f.today}T00:00:00Z`) - Date.parse(`${last.date}T00:00:00Z`)) / DAY_MS) : null;
  const snoozed = f.prefs.checkInSnoozedUntil !== null && f.prefs.checkInSnoozedUntil > f.today;
  const due = f.prefs.bodyConsent && !snoozed && (daysSince === null || daysSince >= CHECK_IN_EVERY_DAYS);
  const tz = await memberTimezone(ctx, member.gymId);
  const quiet = member.aiSettings.motivation.quietHours;
  return {
    consent: f.prefs.bodyConsent,
    due,
    notifyNow: due && !inQuiet(minutesIn(ctx.now(), tz), quiet),
    lastDate: last?.date ?? null,
    daysSince,
    nextDue: last ? shiftDate(last.date, CHECK_IN_EVERY_DAYS) : f.today,
    quietHours: quiet,
    prompt: 'Weekly check-in: what do you weigh today? Your coach uses it to tune your training. Skip it any week you like.',
    careNote: CARE_NOTE,
  };
}

export async function snoozeCheckIn(ctx: AppContext, member: { id: string; gymId: string }, days = 2) {
  await requireBodyConsent(ctx, member.id);
  const today = localDateIn(ctx.now(), await memberTimezone(ctx, member.gymId));
  await updateWellnessPrefs(ctx, member.id, { checkInSnoozedUntil: shiftDate(today, days) });
  return checkInStatus(ctx, member);
}

// ---------------------------------------------------------------- proposal

export interface BodyAdjustment {
  readonly override: DayOverride | null;
  readonly message: string;
  readonly reasons: readonly string[];
  readonly careNotes: readonly string[];
}

/** Proposes a tuned version of the member's next training day (today included). */
export async function proposeBodyAdjustment(ctx: AppContext, member: { id: string; gymId: string }): Promise<BodyAdjustment> {
  const f = await bodyFacts(ctx, member);
  if (!f.prefs.bodyConsent) throw forbidden('Turn on body tracking first (Health page).');
  const plan = await activePlan(ctx, member.id);
  const trainingDays = plan ? plan.schedule.filter((d) => d.exercises.length > 0) : [];
  if (!plan || trainingDays.length === 0) {
    return { override: null, message: "You don't have an assigned plan with workouts yet, so there's nothing to tune. Your trainer can assign one.", reasons: [], careNotes: [] };
  }
  const tz = await memberTimezone(ctx, member.gymId);
  const date = trainingDays.map((d) => nextDateFor(ctx.now(), tz, d.dayOfWeek)).sort()[0] ?? f.today;
  const dow = weekdayOfDate(date);
  const day = planDayFor(plan, dow);
  if (!day) throw badRequest('No training day found.');
  if (!f.goal && f.age === null) {
    return { override: null, message: 'Add your goal (and optionally your birth year) on the Health page, and I can tune your workouts to them.', reasons: [], careNotes: [] };
  }
  const tuning = tunePlanDay(day, f);
  if (tuning.blocked || !tuning.changed) {
    const msg = tuning.blocked ? 'I’ll leave your workouts as your trainer set them for now.' : `Your ${dayName(dow)} workout already fits your goal, so no changes this week.`;
    return { override: null, message: [msg, ...tuning.careNotes].join(' '), reasons: tuning.reasons, careNotes: tuning.careNotes };
  }
  for (const old of await ctx.store.dayOverrides.find({ memberId: member.id, date })) {
    if (old.status === 'proposed') await ctx.store.dayOverrides.update(old.id, { status: 'dismissed' });
  }
  const override = await ctx.store.dayOverrides.insert({
    id: newId(), gymId: member.gymId, memberId: member.id, date, dayOfWeek: dow,
    title: `${day.title} (tuned for you)`, focus: day.focus, exercises: tuning.exercises,
    source: 'ai', status: 'proposed', request: 'Weekly body check-in', createdAt: ctx.now(),
  });
  const names = new Map((await ctx.store.exercises.find()).map((e) => [e.id, e.name] as const));
  const lines = tuning.exercises.map((e, i) => {
    const before = day.exercises[i];
    const was = before && (before.sets !== e.sets || before.reps !== e.reps) ? ` _(was ${before.sets} × ${before.reps})_` : '';
    return `- **${names.get(e.exerciseId) ?? 'Exercise'}** — ${e.sets} × ${e.reps}${e.targetWeightKg ? ` @ ${e.targetWeightKg} kg` : ''}${was}`;
  });
  const when = date === f.today ? `today (${dayName(dow)})` : `${dayName(dow)} ${date}`;
  const message = [
    `Based on your check-in, here's **${override.title}** for ${when}:`, '', ...lines, '',
    ...tuning.reasons.map((r) => `- ${r}`), ...tuning.careNotes.map((c) => `> ${c}`), '',
    "Tap **Use this workout** to use it for that day. Your trainer's plan stays exactly as it is.",
  ].join('\n');
  return { override, message, reasons: tuning.reasons, careNotes: tuning.careNotes };
}

/** The only body fields the AI may see, and only with consent. No sex, no raw history. */
export async function aiBodyContext(ctx: AppContext, member: User): Promise<Record<string, unknown> | null> {
  if (!member.aiSettings.consent.useBodyStats) return null;
  const f = await bodyFacts(ctx, member);
  if (!f.prefs.bodyConsent) return null;
  return {
    goal: f.goal ? GOAL_LABELS[f.goal] : null,
    age: f.age,
    heightCm: f.prefs.heightCm,
    latestWeightKg: f.weightKg,
    trendKgPerWeek: f.trendKgPerWeek,
    careRule: 'Never give diet, calorie or weight-loss targets; refer weight or nutrition questions to a doctor or registered dietitian.',
  };
}
