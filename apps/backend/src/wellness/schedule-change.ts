// "I'm sick, make today a rest day and shift the rest along" → a dated schedule change the member
// confirms with one tap (or a clear "yes" in chat). Each changed date becomes a member-owned
// DayOverride; the trainer's plan is never edited, and trainers see the overrides.
import type { Actor } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import {
  activePlan, dayName, effectiveDay, localDateIn, memberTimezone, nextDateFor, REST_FOCUS, shiftDate, weekdayOfDate,
} from '../core/schedule.js';
import { newId } from '../lib/crypto.js';
import { badRequest } from '../lib/errors.js';
import type { PlanDay } from '../store/types.js';
import type { DayOverride } from '../store/wellness-types.js';
import { applyOverride, dismissOverride } from './day-override.js';

/** number = the next such weekday (0 = Sunday); { last } = the most recent past one ("I was sick Monday"). */
export type DayRef = 'today' | 'tomorrow' | 'yesterday' | number | { readonly last: number };

export type ScheduleRequest =
  | { readonly kind: 'rest'; readonly day: DayRef; readonly shift: boolean; readonly sick: boolean }
  | { readonly kind: 'move'; readonly from: DayRef; readonly to: DayRef; readonly sick: boolean }
  | { readonly kind: 'swap'; readonly a: DayRef; readonly b: DayRef; readonly sick: boolean };

const DAY_WORDS: Readonly<Record<string, DayRef>> = {
  today: 'today', tonight: 'today', tomorrow: 'tomorrow', tmrw: 'tomorrow',
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
};
const DAY_PATTERN = /\b(today|tonight|tomorrow|tmrw|sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)\b/g;

const SICK = /\b(sick|ill|unwell|fever|flu|covid|cold|cough(ing)?|vomit(ing)?|nause(a|ous)|migraine|headache|stomach ?(ache|bug)|food poisoning|under the weather|not feeling (well|good|great)|feel(ing)? (awful|terrible|rough|bad))\b/;
const NOT_SICK = /\b(sick of|sick and tired|ill(ness)? of|sick (gains|pump|workout|set))\b/;
const REST = /\b(rest(ing)?|day off|off day|skip(ping)?|cancel|no (workout|training|gym)|take (it|today|the day|tomorrow) off|not (going|coming|training|working out)|can'?t (go|come|train|make it|work ?out)|won'?t (go|be able|make it|train))\b/;
const SHIFT = /\b(shift(ed|ing)?|postpone|delay|push(ed|ing)?\b[^.!?]{0,30}?\b(back|forward|along|later|to tomorrow|by (a|one) day)|move (everything|the rest|the following|it all|all|my week|the week|my schedule)|following days?|rest of (the|my) week|days? along|one day (later|forward|back))\b/;
const MOVE = /\b(move|reschedule|do)\b/;
/** After a missed day: "shift by one", "push everything along", "catch up". */
const CATCH_UP = /\b(shift(ed|ing)?|by one( day)?|one day (later|forward|back)|push(ed|ing)? (it |everything |them |the rest )?(back|forward|along)|catch(ing)? up|likewise)\b/;
const MISSED = /\b(missed|skipped)\b/;

/** "I was sick Monday, shift everything by one": Monday becomes a rest day and its workout moves to the next day, and so on. */
function catchUpRequest(lower: string, sick: boolean): ScheduleRequest | null {
  if (!CATCH_UP.test(lower)) return null;
  const weekday = dayRefs(lower).find((r): r is number => typeof r === 'number');
  const day: DayRef = /\byesterday\b/.test(lower) || weekday === undefined ? 'yesterday' : { last: weekday };
  return { kind: 'rest', day, shift: true, sick };
}
const SWAP = /\b(swap|switch|exchange|trade|flip)\b/;
const PAST = /\b(yesterday|last (week|night|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|was sick|got sick last)\b/;
const QUESTION = /^\s*(how|what|why|which|when|where|should|is|are|does|do i|did)\b/;
const ASKS_ACTION = /\b(can you|could you|would you|please|pls|plz|make|set|mark|give|i need|i want|i wanna|let'?s|i'?m|i am|feeling)\b/;
const MUSCLE_COUNT = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight)\s+(?:[a-z]+\s+){0,2}?(chest|shoulders?|back|legs?|arms|core|abs|biceps?|triceps?|calves|calf|glutes?|delts?|exercises?|sets?)\b/;

function dayRefs(lower: string): DayRef[] {
  const refs: DayRef[] = [];
  for (const m of lower.matchAll(DAY_PATTERN)) {
    const ref = DAY_WORDS[m[1] ?? ''];
    if (ref !== undefined) refs.push(ref);
  }
  return refs;
}

/** Pure parser. Returns null when the message isn't a request to rest, shift, move or swap days. */
export function parseScheduleRequest(text: string): ScheduleRequest | null {
  const lower = text.toLowerCase().replace(/[’`]/g, "'");
  if (QUESTION.test(lower) && !ASKS_ACTION.test(lower)) return null;
  if (MUSCLE_COUNT.test(lower)) return null; // "only 3 chest today" is a one-day exercise swap, not a schedule change
  const sick = SICK.test(lower) && !NOT_SICK.test(lower);
  // A day that already passed: only a catch-up request changes anything ("I was sick yesterday but trained today" doesn't).
  if (PAST.test(lower) || MISSED.test(lower)) return catchUpRequest(lower, sick);
  const refs = dayRefs(lower);
  const distinct = refs.filter((r, i) => refs.indexOf(r) === i);

  if (SWAP.test(lower) && distinct.length >= 2 && /\b(days?|workouts?|sessions?|and|with)\b/.test(lower)) {
    return { kind: 'swap', a: distinct[0] as DayRef, b: distinct[1] as DayRef, sick };
  }
  const wantsShift = SHIFT.test(lower);
  if (REST.test(lower) || sick) return { kind: 'rest', day: refs[0] ?? 'today', shift: wantsShift, sick };
  if (wantsShift) return { kind: 'rest', day: refs[0] ?? 'today', shift: true, sick };
  if (MOVE.test(lower) && /\b(to|on|until|till)\b/.test(lower) && distinct.length >= 2 && /\b(workout|session|training|day|it)\b/.test(lower)) {
    return { kind: 'move', from: distinct[0] as DayRef, to: distinct[1] as DayRef, sick };
  }
  return null;
}

export interface ScheduleChange {
  readonly date: string;
  readonly dayName: string;
  readonly rest: boolean;
  readonly title: string; // what the day becomes
  readonly was: string | null; // what it was (null = rest)
}

export interface SchedulePlan {
  readonly changes: readonly ScheduleChange[];
  readonly dropped: string | null; // a workout pushed past the end of the shift window
  readonly note: string | null; // why nothing changes, when that's the case
}

const SHIFT_WINDOW_DAYS = 7;
const titleOf = (d: PlanDay | null) => (d ? d.title : null);

interface Slot { readonly date: string; readonly day: PlanDay | null; readonly origin: string | null }

/** Pure planner: which dates change, and to what. `dayOn` gives the workout currently in effect. */
export function planScheduleChange(req: ScheduleRequest, dates: { readonly a: string; readonly b: string | null }, dayOn: (date: string) => PlanDay | null): { slots: Slot[]; plan: SchedulePlan } {
  const fmt = (date: string) => dayName(weekdayOfDate(date));
  const slots: Slot[] = [];
  let dropped: string | null = null;

  if (req.kind === 'rest') {
    const first = dayOn(dates.a);
    if (!first) return { slots, plan: { changes: [], dropped: null, note: `${fmt(dates.a)} is already a rest day, so there's nothing to move.` } };
    slots.push({ date: dates.a, day: null, origin: null });
    if (req.shift) {
      let carry: PlanDay | null = first;
      let carryFrom = dates.a;
      for (let i = 1; i <= SHIFT_WINDOW_DAYS && carry; i++) {
        const date = shiftDate(dates.a, i);
        const next = dayOn(date);
        slots.push({ date, day: carry, origin: carryFrom });
        carry = next;
        carryFrom = date;
      }
      if (carry) dropped = carry.title;
    }
  } else if (req.kind === 'move') {
    const to = dates.b as string;
    const moving = dayOn(dates.a);
    if (!moving) return { slots, plan: { changes: [], dropped: null, note: `${fmt(dates.a)} is a rest day, so there's no workout to move.` } };
    if (dates.a === to) return { slots, plan: { changes: [], dropped: null, note: 'That is the same day.' } };
    const replaced = dayOn(to);
    slots.push({ date: dates.a, day: null, origin: null }, { date: to, day: moving, origin: dates.a });
    dropped = replaced ? replaced.title : null;
  } else {
    const b = dates.b as string;
    const dayA = dayOn(dates.a);
    const dayB = dayOn(b);
    if (dates.a === b || (!dayA && !dayB)) return { slots, plan: { changes: [], dropped: null, note: 'Those days are the same, so there is nothing to swap.' } };
    slots.push({ date: dates.a, day: dayB, origin: dayB ? b : null }, { date: b, day: dayA, origin: dayA ? dates.a : null });
  }

  const changes = slots
    .filter((s) => titleOf(s.day) !== titleOf(dayOn(s.date)) || (s.day === null) !== (dayOn(s.date) === null))
    .map((s) => ({ date: s.date, dayName: fmt(s.date), rest: s.day === null, title: s.day ? s.day.title : 'Rest day', was: titleOf(dayOn(s.date)) }));
  return { slots: slots.filter((s) => changes.some((c) => c.date === s.date)), plan: { changes, dropped, note: changes.length === 0 ? 'Your schedule already looks like that.' : null } };
}

function resolve(ref: DayRef, today: string, now: Date, tz: string): string {
  if (ref === 'today') return today;
  if (ref === 'tomorrow') return shiftDate(today, 1);
  if (ref === 'yesterday') return shiftDate(today, -1);
  if (typeof ref === 'object') return shiftDate(today, -(((weekdayOfDate(today) - ref.last + 7) % 7) || 7));
  return nextDateFor(now, tz, ref);
}

export const SICK_NOTE =
  "Sorry you're feeling unwell. Rest today, drink plenty of fluids and get some sleep. " +
  "If you have a high fever, trouble breathing or chest pain, or you're not better in a few days, please see a doctor. " +
  'When you feel better, ease back in with a lighter session.';

export interface ScheduleProposal {
  readonly overrides: readonly DayOverride[];
  readonly plan: SchedulePlan;
  readonly today: string;
  readonly sick: boolean;
}

export async function proposeScheduleChange(ctx: AppContext, member: { id: string; gymId: string }, req: ScheduleRequest, message: string): Promise<ScheduleProposal> {
  const tz = await memberTimezone(ctx, member.gymId);
  const now = ctx.now();
  const today = localDateIn(now, tz);
  const plan = await activePlan(ctx, member.id);
  if (!plan) throw badRequest("You don't have a training plan yet, so there's nothing to move. Rest up, and ask your trainer for a plan when you're ready.");
  const a = resolve(req.kind === 'rest' ? req.day : req.kind === 'move' ? req.from : req.a, today, now, tz);
  const b = req.kind === 'move' ? resolve(req.to, today, now, tz) : req.kind === 'swap' ? resolve(req.b, today, now, tz) : null;
  const existing = (await ctx.store.dayOverrides.find({ memberId: member.id })).filter((o) => o.status === 'active');
  const { slots, plan: change } = planScheduleChange(req, { a, b }, (date) => effectiveDay(plan, existing, date));

  const overrides: DayOverride[] = [];
  for (const slot of slots) {
    for (const old of await ctx.store.dayOverrides.find({ memberId: member.id, date: slot.date })) {
      if (old.status === 'proposed') await ctx.store.dayOverrides.update(old.id, { status: 'dismissed' });
    }
    const origin = slot.origin ? ` (moved from ${dayName(weekdayOfDate(slot.origin))})` : '';
    overrides.push(await ctx.store.dayOverrides.insert({
      id: newId(), gymId: member.gymId, memberId: member.id, date: slot.date, dayOfWeek: weekdayOfDate(slot.date),
      title: slot.day ? `${slot.day.title.replace(/ \(moved from \w+\)$/, '')}${origin}` : req.sick && slot.date === a ? 'Sick day: rest' : 'Rest day',
      focus: slot.day ? slot.day.focus : REST_FOCUS,
      exercises: slot.day ? slot.day.exercises : [],
      source: 'ai', status: 'proposed', request: message.slice(0, 300), createdAt: now,
    }));
  }
  return { overrides, plan: change, today, sick: req.sick };
}

const shortDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function describeChanges(changes: readonly ScheduleChange[], today: string): string[] {
  return changes.map((c) => {
    const when = `**${c.dayName} ${shortDate(c.date)}${c.date === today ? ' (today)' : ''}**`;
    const was = c.was ? `was ${c.was}` : 'was a rest day';
    return `- ${when}: ${c.rest ? 'rest day' : c.title} _(${was})_`;
  });
}

export function describeScheduleProposal(p: ScheduleProposal): string {
  const head = p.sick ? `${SICK_NOTE}\n\n` : '';
  if (p.plan.changes.length === 0) return `${head}${p.plan.note ?? 'Nothing needs to change.'}`;
  const dropped = p.plan.dropped ? `\n\n_${p.plan.dropped} doesn't fit in the next week, so it's skipped this time._` : '';
  return `${head}Here's the change:\n\n${describeChanges(p.plan.changes, p.today).join('\n')}${dropped}\n\n` +
    "Tap **Apply** or just say \"yes\" and I'll update your schedule. Your trainer's plan stays the same, and you can undo it any time.";
}

// ---- Confirming and undoing from the chat ---------------------------------------------------

const APPROVAL = /^\s*(yes|yeah|yep|yup|ya|ok|okay|sure|confirm(ed)?|approved?|go ahead|do it|apply|please do|sounds good|perfect|great|let'?s do it)\b|\b(i approve|approved|go ahead|do it|apply it|yes,? (please|do it|shift|apply|go))\b/;
const NEGATION = /\b(no|nope|nah|don'?t|do not|not|cancel|wait|stop|undo|never mind|nevermind)\b/;
const UNDO = /^\s*(undo|revert|cancel (that|it|the change)|change it back|put it back|switch (it )?back|go back to (my|the) (plan|schedule))\b|\bundo (that|it|the (change|shift|rest day))\b/;

export const isApproval = (text: string): boolean => {
  const lower = text.toLowerCase().replace(/[’`]/g, "'");
  return lower.length <= 80 && APPROVAL.test(lower) && !NEGATION.test(lower);
};
export const isUndo = (text: string): boolean => UNDO.test(text.toLowerCase().replace(/[’`]/g, "'"));

const PENDING_WINDOW_MS = 30 * 60_000;

/** The latest batch of coach-proposed changes still waiting for the member's OK (recent ones only). */
export async function pendingProposals(ctx: AppContext, memberId: string): Promise<DayOverride[]> {
  const cutoff = ctx.now().getTime() - PENDING_WINDOW_MS;
  const recent = (await ctx.store.dayOverrides.find({ memberId })).filter((o) => o.status === 'proposed' && o.createdAt.getTime() >= cutoff);
  const latest = Math.max(...recent.map((o) => o.createdAt.getTime()));
  return recent.filter((o) => o.createdAt.getTime() === latest).sort((a, b) => a.date.localeCompare(b.date));
}

/** The latest batch of coach changes the member applied, from today on. */
export async function lastAppliedBatch(ctx: AppContext, memberId: string, today: string): Promise<DayOverride[]> {
  const active = (await ctx.store.dayOverrides.find({ memberId })).filter((o) => o.status === 'active' && o.source === 'ai' && o.date >= today);
  const latest = Math.max(...active.map((o) => o.createdAt.getTime()));
  return active.filter((o) => o.createdAt.getTime() === latest).sort((a, b) => a.date.localeCompare(b.date));
}

export async function applyBatch(ctx: AppContext, actor: Actor, ids: readonly string[]): Promise<DayOverride[]> {
  const out: DayOverride[] = [];
  for (const id of ids) out.push(await applyOverride(ctx, actor, id));
  return out;
}

export async function dismissBatch(ctx: AppContext, actor: Actor, ids: readonly string[]): Promise<DayOverride[]> {
  const out: DayOverride[] = [];
  for (const id of ids) out.push(await dismissOverride(ctx, actor, id));
  return out;
}

/** A change list for overrides that already exist (used after a text "yes"). `was` is the trainer's plan day. */
export async function changesFor(ctx: AppContext, memberId: string, overrides: readonly DayOverride[]): Promise<ScheduleChange[]> {
  const plan = await activePlan(ctx, memberId);
  return overrides.map((o) => {
    const rest = o.focus === REST_FOCUS && o.exercises.length === 0;
    return { date: o.date, dayName: dayName(o.dayOfWeek), rest, title: rest ? 'Rest day' : o.title, was: titleOf(effectiveDay(plan, [], o.date)) };
  });
}
