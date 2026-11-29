// "I can only do 3 chest and 3 shoulder on Sunday" → a proposed one-day workout the member
// confirms with one tap. The trainer's plan is never modified; the override only replaces that date.
import type { Actor } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { activePlan, dayName, localDateIn, memberTimezone, nextDateFor, planDayFor, shiftDate, weekdayOfDate } from '../core/schedule.js';
import { newId } from '../lib/crypto.js';
import { badRequest, notFound } from '../lib/errors.js';
import type { Exercise, PlanExercise } from '../store/types.js';
import type { DayOverride } from '../store/wellness-types.js';
import { findPart, partsOf, type MusclePart } from './muscle-parts.js';

const NUMBER_WORDS: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
const GENERIC_WORDS = new Set(['chest', 'shoulders', 'shoulder', 'delts', 'back', 'legs', 'leg', 'arms', 'core', 'abs', 'cardio', 'biceps', 'bicep', 'triceps', 'tricep', 'calves', 'calf']);
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MAX_PER_GROUP = 8;

export interface AdjustTarget {
  readonly part: MusclePart;
  readonly generic: boolean; // "chest" = any chest exercise; "upper chest" = that part only
  readonly count: number;
}

export interface AdjustRequest {
  readonly targets: readonly AdjustTarget[];
  readonly day: 'today' | 'tomorrow' | number | null; // number = weekday
}

const COUNT_THEN_MUSCLE = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight)\s+(?:[a-z]+\s+){0,2}?((?:upper|lower|middle|mid|front|side|rear)\s+[a-z]+|[a-z]+)\b/g;
const INTENT_WORDS = /\b(only|just|can|could|will|want|wanna|gonna|going to|do|instead|change|swap|update|adjust|replace|make)\b/;

/** Pure parser. Returns null when the message isn't a request to change a day's workout. */
export function parseAdjustRequest(text: string): AdjustRequest | null {
  const lower = text.toLowerCase();
  if (/^\s*(how|what|why|which|when|where|should)\b/.test(lower) || !INTENT_WORDS.test(lower)) return null;
  // "dude where's triceps on sunday?" asks about the plan; it isn't a request to change a day.
  const asksSomething = /\?\s*$/.test(lower) && /\b(where|why|what|how|which|is|are|does|did)\b/.test(lower);
  if (asksSomething && !/\b(can i|could i|i can|i could|i want|i wanna|swap|change|replace|instead)\b/.test(lower)) return null;
  const targets: AdjustTarget[] = [];
  for (const match of lower.matchAll(COUNT_THEN_MUSCLE)) {
    // "3 upper chest" → phrase; "3 sets of chest" → look a little further ahead.
    const phrase = match[2] ?? '';
    const part = findPart(phrase) ?? findPart(lower.slice(match.index ?? 0, (match.index ?? 0) + 28).replace(/^\S+\s+/, ''));
    if (!part) continue;
    const raw = match[1] ?? '';
    const count = Math.min(MAX_PER_GROUP, /^\d+$/.test(raw) ? Number(raw) : NUMBER_WORDS[raw] ?? 0);
    if (count < 1) continue;
    const words = phrase.trim().split(/\s+/);
    const generic = words.length === 1 && GENERIC_WORDS.has(words[0] ?? '');
    if (!targets.some((t) => t.part.key === part.key && t.generic === generic)) targets.push({ part, generic, count });
  }
  if (targets.length === 0) return null;
  const dayWord = lower.match(/\b(today|tonight|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/)?.[1];
  const day = !dayWord ? null : dayWord === 'today' || dayWord === 'tonight' ? 'today' : dayWord === 'tomorrow' ? 'tomorrow' : DAYS.indexOf(dayWord);
  return { targets, day };
}

function matches(target: AdjustTarget, exercise: Exercise): boolean {
  return target.generic ? exercise.muscleGroup === target.part.group : partsOf(exercise).includes(target.part.key);
}

/** Picks exercises: ones already prescribed in the plan day first (keeping their sets/reps), then the catalog. */
export function pickExercises(request: AdjustRequest, catalog: readonly Exercise[], planned: readonly PlanExercise[]) {
  const chosen: PlanExercise[] = [];
  const shortfalls: string[] = [];
  for (const target of request.targets) {
    const pool = catalog.filter((e) => matches(target, e) && !chosen.some((c) => c.exerciseId === e.id));
    const fromPlan = pool.filter((e) => planned.some((p) => p.exerciseId === e.id));
    const ordered = [...fromPlan, ...pool.filter((e) => !fromPlan.includes(e)).sort((a, b) => a.name.localeCompare(b.name))];
    const picked = ordered.slice(0, target.count);
    if (picked.length < target.count) shortfalls.push(`${target.part.label}: only ${picked.length} of ${target.count} available`);
    for (const e of picked) {
      const prescribed = planned.find((p) => p.exerciseId === e.id);
      chosen.push(prescribed ?? { exerciseId: e.id, sets: 3, reps: e.muscleGroup === 'cardio' ? 1 : 10, targetWeightKg: null, notes: 'Added from your request' });
    }
  }
  return { exercises: chosen, shortfalls };
}

function labelFor(request: AdjustRequest): { title: string; focus: string } {
  const labels = request.targets.map((t) => (t.generic ? t.part.group : t.part.label.toLowerCase()));
  const unique = [...new Set(labels)];
  const title = unique.map((l) => l.charAt(0).toUpperCase() + l.slice(1)).join(' & ');
  return { title: `${title} (your pick)`, focus: request.targets[0]?.part.group ?? 'general' };
}

export interface Proposal {
  readonly override: DayOverride;
  readonly shortfalls: readonly string[];
  readonly names: ReadonlyMap<string, string>;
}

export async function proposeOverride(ctx: AppContext, member: { id: string; gymId: string }, request: AdjustRequest, message: string): Promise<Proposal> {
  const tz = await memberTimezone(ctx, member.gymId);
  const now = ctx.now();
  const today = localDateIn(now, tz);
  const date = request.day === null || request.day === 'today' ? today
    : request.day === 'tomorrow' ? shiftDate(today, 1)
    : nextDateFor(now, tz, request.day);
  const dow = weekdayOfDate(date);
  const plan = await activePlan(ctx, member.id);
  const planned = plan ? planDayFor(plan, dow)?.exercises ?? [] : [];
  const catalog = (await ctx.store.exercises.find()).filter((e) => e.gymId === null || e.gymId === member.gymId);
  const { exercises, shortfalls } = pickExercises(request, catalog, planned);
  if (exercises.length === 0) throw badRequest("I couldn't find exercises for that in the gym's library.");
  // A new proposal replaces older unconfirmed ones for the same date.
  for (const old of await ctx.store.dayOverrides.find({ memberId: member.id, date })) {
    if (old.status === 'proposed') await ctx.store.dayOverrides.update(old.id, { status: 'dismissed' });
  }
  const override = await ctx.store.dayOverrides.insert({
    id: newId(), gymId: member.gymId, memberId: member.id, date, dayOfWeek: dow, ...labelFor(request),
    exercises, source: 'ai', status: 'proposed', request: message.slice(0, 300), createdAt: now,
  });
  return { override, shortfalls, names: new Map(catalog.map((e) => [e.id, e.name] as const)) };
}

export function describeProposal(p: Proposal, todayDate: string): string {
  const when = p.override.date === todayDate ? `today (${dayName(p.override.dayOfWeek)})` : `${dayName(p.override.dayOfWeek)} ${p.override.date}`;
  const lines = p.override.exercises.map((e) => `- **${p.names.get(e.exerciseId) ?? 'Exercise'}** — ${e.sets} × ${e.reps}${e.targetWeightKg ? ` @ ${e.targetWeightKg} kg` : ''}`);
  const short = p.shortfalls.length ? `\n\n_Heads up: ${p.shortfalls.join('; ')} in the gym's library._` : '';
  return `Here's **${p.override.title}** for ${when}:\n\n${lines.join('\n')}${short}\n\nTap **Use this workout** to swap it in for that day. Your trainer's plan stays as it is, and you can switch back any time.`;
}

async function ownOverride(ctx: AppContext, actor: Actor, id: string): Promise<DayOverride> {
  const o = await ctx.store.dayOverrides.get(id);
  if (!o || o.memberId !== actor.id) throw notFound('Workout change');
  return o;
}

/** Member's one-tap confirmation. Only one active override per date. */
export async function applyOverride(ctx: AppContext, actor: Actor, id: string): Promise<DayOverride> {
  const o = await ownOverride(ctx, actor, id);
  if (o.status === 'dismissed') throw badRequest('This suggestion was replaced. Ask the coach again.');
  for (const other of await ctx.store.dayOverrides.find({ memberId: actor.id, date: o.date })) {
    if (other.id !== o.id && other.status === 'active') await ctx.store.dayOverrides.update(other.id, { status: 'dismissed' });
  }
  return ctx.store.dayOverrides.update(o.id, { status: 'active' });
}

/** Dismisses a proposal or reverts an active override back to the trainer's plan. */
export async function dismissOverride(ctx: AppContext, actor: Actor, id: string): Promise<DayOverride> {
  const o = await ownOverride(ctx, actor, id);
  return ctx.store.dayOverrides.update(o.id, { status: 'dismissed' });
}

export async function upcomingOverrides(ctx: AppContext, memberId: string, fromDate: string): Promise<DayOverride[]> {
  return (await ctx.store.dayOverrides.find({ memberId }))
    .filter((o) => o.status !== 'dismissed' && o.date >= fromDate)
    .sort((a, b) => a.date.localeCompare(b.date));
}
