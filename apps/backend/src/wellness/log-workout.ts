// "I did today's workout in 1 hour 14 min, save it": the coach proposes the finished session from the
// member's plan (and the time spent), and it is only recorded after the member taps Save.
import type { AppContext } from '../core/context.js';
import { activePlan, dayName, localDateIn, memberTimezone, planDayFor, shiftDate, todaysWorkout, weekdayOfDate } from '../core/schedule.js';
import { newId } from '../lib/crypto.js';
import { badRequest } from '../lib/errors.js';
import type { User, WorkoutSession } from '../store/types.js';
import { bodyWeightFor, estimateSessionKcal } from './training-insights.js';

const SAVE = /\b(record|save|log|mark|add|store|track)\b/i;
const DONE = /\b(did|done|finished|completed|trained|worked out|crushed|smashed)\b/i;
const WHAT = /\b(workout|session|training|it|this|that|all|today|exercises?|routine|day)\b/i;

export interface LogRequest {
  readonly when: 'today' | 'yesterday';
  readonly minutes: number | null;
}

/** Pure: duration like "1 hour 14 min", "74 mins", "1h14m", "1:14 hrs", "90 minutes". */
export function parseDuration(text: string): number | null {
  const t = text.toLowerCase();
  const clock = t.match(/\b(\d{1,2}):([0-5]\d)\s*(h|hr|hrs|hours?)?\b/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const h = t.match(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)\b|(\d+(?:\.\d+)?)\s*h(?=\s*\d)/);
  const m = t.match(/(\d+)\s*(m|min|mins|minute|minutes)\b/);
  const hours = h ? Number(h[1] ?? h[3]) : 0;
  const minutes = m ? Number(m[1]) : 0;
  const total = Math.round(hours * 60 + minutes);
  return total > 0 && total <= 300 ? total : null;
}

/** Pure: is this the member asking to record a workout they already did? */
export function parseLogRequest(text: string): LogRequest | null {
  const asksToSave = SAVE.test(text) && WHAT.test(text);
  const saysDone = DONE.test(text);
  if (!(asksToSave && (saysDone || /\b(my|today'?s|this) (workout|session|training)\b/i.test(text)))) return null;
  if (/\b(how|can i|where|what)\b.*\b(log|record|save)\b/i.test(text) && !saysDone) return null; // a question about the app
  return { when: /\byesterday\b/i.test(text) ? 'yesterday' : 'today', minutes: parseDuration(text.replace(CARDIO, ' ')) };
}


const CARDIO = /\b(cardio|treadmill|bike|cycling|running|run|walk(?:ing)?|elliptical|rowing machine|stair ?master)\b[^,.;]*?(\d+(?:\.\d+)?)\s*(m|min|mins|minutes?|h|hr|hrs|hours?)\b/i;

/** Pure: "cardio for 20 mins" → 20 (kept apart from the total gym time). */
export function parseCardioMinutes(text: string): number | null {
  const m = text.match(CARDIO);
  if (!m) return null;
  const n = Number(m[2]) * (/^h/i.test(m[3]!) ? 60 : 1);
  return n > 0 && n <= 300 ? Math.round(n) : null;
}

const word = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(?<=..)s$/, '');
const tokens = (s: string) => s.split(/[\s\-/()&]+/).map(word).filter(Boolean);

export interface ListedExercise { exerciseId: string; name: string; muscleGroup: string; sets: number; reps: number; weightKg: number }

/**
 * Pure: exercises the member typed, like "Pec Deck Fly 3 sets 12 reps, Bench Press 3x9 @ 50 kg".
 * Each part is matched to the library by its words; rarer words ("rope") decide between close names.
 */
export function parseListedExercises(
  text: string,
  catalog: readonly { id: string; name: string; muscleGroup: string }[],
): ListedExercise[] {
  const df = new Map<string, number>();
  for (const e of catalog) for (const t of new Set(tokens(e.name))) df.set(t, (df.get(t) ?? 0) + 1);
  const idf = (t: string) => Math.log(1 + catalog.length / (df.get(t) ?? 1));
  const out: ListedExercise[] = [];
  for (const part of text.split(/[,;\n]|\bthen\b|\band\b(?=[^,]*\d+\s*(?:sets?|x|×))/i)) {
    const sr = part.match(/(\d{1,2})\s*sets?\s*(?:of\s*)?(?:x\s*|×\s*)?(\d{1,3})\s*(?:reps?|repetitions?)?/i) ?? part.match(/(\d{1,2})\s*[x×]\s*(\d{1,3})/i);
    if (!sr) continue;
    const seq = tokens(part);
    const words = new Set(seq);
    const phrase = ` ${seq.join(' ')} `;
    let best: { e: (typeof catalog)[number]; score: number } | null = null;
    for (const e of catalog) {
      const t = tokens(e.name);
      if (t.length === 0 || !t.every((x) => words.has(x))) continue;
      // Names typed as a phrase ("rope pushdown" in "triceps rope pushdown") beat scattered words.
      const score = t.reduce((a, x) => a + idf(x), 0) + (phrase.includes(` ${t.join(' ')} `) ? 100 : 0);
      if (!best || score > best.score) best = { e, score };
    }
    if (!best) continue;
    const sets = Number(sr[1]); const reps = Number(sr[2]);
    if (sets < 1 || sets > 10 || reps < 1 || reps > 50) continue;
    const kg = part.match(/(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilos?)\b/i);
    out.push({ exerciseId: best.e.id, name: best.e.name, muscleGroup: best.e.muscleGroup, sets, reps, weightKg: kg ? Math.min(1000, Number(kg[1])) : 0 });
  }
  return out;
}

const titleFor = (groups: readonly string[]) =>
  [...new Set(groups.filter((g) => g !== 'cardio'))].slice(0, 3).map((g) => g[0]!.toUpperCase() + g.slice(1)).join(' & ') || 'Workout';

export interface LoggedExercise { exerciseId: string; name: string; sets: number; reps: number; weightKg: number }
export interface LogProposal { date: string; dayName: string; title: string; minutes: number | null; cardioMinutes: number | null; exercises: LoggedExercise[] }

const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`);

/** Builds what would be saved: sets already logged in an open session, otherwise the plan's day. */
export async function proposeLog(ctx: AppContext, member: User, req: LogRequest, message = ''): Promise<{ text: string; proposal: LogProposal | null }> {
  const tz = await memberTimezone(ctx, member.gymId);
  const today = localDateIn(ctx.now(), tz);
  const date = req.when === 'yesterday' ? shiftDate(today, -1) : today;
  const catalog = await ctx.store.exercises.find();
  const names = new Map(catalog.map((e) => [e.id, e.name] as const));
  const listed = parseListedExercises(message, catalog);
  const cardioMinutes = parseCardioMinutes(message);
  const sessions = await ctx.store.sessions.find({ memberId: member.id });
  const sameDay = sessions.filter((s) => localDateIn(s.startedAt, tz) === date);
  if (sameDay.some((s) => s.completedAt && s.sets.length > 0)) {
    return { text: `Your ${req.when === 'today' ? "today's" : "yesterday's"} workout is already saved. You can see it on the Progress page.`, proposal: null };
  }

  let title: string;
  let exercises: LoggedExercise[];
  const open = sameDay.find((s) => !s.completedAt && s.sets.length > 0);
  if (listed.length > 0) {
    // What the member typed wins over the plan.
    title = titleFor(listed.map((e) => e.muscleGroup));
    exercises = listed.map(({ muscleGroup: _g, ...e }) => e);
  } else if (open) {
    const byId = new Map<string, LoggedExercise>();
    for (const s of open.sets) {
      const e = byId.get(s.exerciseId) ?? { exerciseId: s.exerciseId, name: names.get(s.exerciseId) ?? 'Exercise', sets: 0, reps: s.reps, weightKg: s.weightKg };
      byId.set(s.exerciseId, { ...e, sets: e.sets + 1, weightKg: Math.max(e.weightKg, s.weightKg) });
    }
    title = open.focus;
    exercises = [...byId.values()];
  } else {
    const day = req.when === 'today'
      ? (await todaysWorkout(ctx, member.id, member.gymId)).day
      : await activePlan(ctx, member.id).then((p) => (p ? planDayFor(p, weekdayOfDate(date)) : null));
    if (!day || day.exercises.length === 0) {
      return { text: `${req.when === 'today' ? 'Today' : 'Yesterday'} has no workout in your routine, so there's nothing to fill in. Start a workout on the Workouts page and log each set with "+ Set".`, proposal: null };
    }
    title = day.title;
    exercises = day.exercises.map((e) => ({ exerciseId: e.exerciseId, name: names.get(e.exerciseId) ?? 'Exercise', sets: e.sets, reps: e.reps, weightKg: e.targetWeightKg ?? 0 }));
  }

  const minutes = req.minutes;
  const lines = exercises.map((e) => `- **${e.name}** — ${e.sets} × ${e.reps}${e.weightKg ? ` @ ${e.weightKg} kg` : ''}`);
  const text = [
    `Nice work${minutes ? ` — ${fmtMin(minutes)} in the gym` : ''}. Here's what I'll save for **${dayName(weekdayOfDate(date))}: ${title}**:`,
    '',
    ...lines,
    ...(cardioMinutes ? [`- **Cardio** — ${cardioMinutes} min`] : []),
    '',
    listed.length > 0 ? 'Weights are saved as 0 kg unless you gave them (e.g. "Bench Press 3x9 at 50 kg").' : open ? 'These are the sets you logged.' : 'These are your planned sets and weights. If you lifted something different, change it on the Workouts page next time with "+ Set".',
    'Tap **Save workout** to record it.',
  ].join('\n');
  return { text, proposal: { date, dayName: dayName(weekdayOfDate(date)), title, minutes, cardioMinutes, exercises } };
}

/** Records a finished workout the member confirmed. Idempotent per day: a second save is refused. */
export async function saveLoggedWorkout(
  ctx: AppContext,
  member: { id: string; gymId: string },
  input: { date: string; minutes: number | null; cardioMinutes?: number | null; title: string; exercises: readonly { exerciseId: string; sets: number; reps: number; weightKg: number }[] },
): Promise<{ session: WorkoutSession; kcal: number; minutes: number | null }> {
  const tz = await memberTimezone(ctx, member.gymId);
  const now = ctx.now();
  const today = localDateIn(now, tz);
  if (input.date !== today && input.date !== shiftDate(today, -1)) throw badRequest('You can save today’s or yesterday’s workout.');
  for (const e of input.exercises) if (!(await ctx.store.exercises.get(e.exerciseId))) throw badRequest('Unknown exercise in this workout.');

  const sessions = await ctx.store.sessions.find({ memberId: member.id });
  const sameDay = sessions.filter((s) => localDateIn(s.startedAt, tz) === input.date);
  if (sameDay.some((s) => s.completedAt && s.sets.length > 0)) throw badRequest('This workout is already saved.');

  const end = input.date === today ? now : new Date(now.getTime() - 86_400_000);
  const minutes = input.minutes;
  const start = new Date(end.getTime() - (minutes ?? 60) * 60_000);
  const planned = input.exercises.flatMap((e) => Array.from({ length: e.sets }, (_, i) => ({
    exerciseId: e.exerciseId, weightKg: e.weightKg, reps: e.reps, at: new Date(start.getTime() + i * 60_000).toISOString(),
  })));

  const open = sameDay.find((s) => !s.completedAt);
  const plan = await activePlan(ctx, member.id);
  const session = open
    ? await ctx.store.sessions.update(open.id, { completedAt: end, sets: open.sets.length ? open.sets : planned })
    : await ctx.store.sessions.insert({
      id: newId(), gymId: member.gymId, memberId: member.id, planId: plan?.id ?? null, dayOfWeek: weekdayOfDate(input.date),
      focus: input.title.slice(0, 40) || 'general', startedAt: start, completedAt: end, sets: planned, painReported: false, notes: `Saved from the AI coach${input.cardioMinutes ? ` · cardio ${input.cardioMinutes} min` : ''}`,
    });

  // Gym time: close a running timer, or record the stated duration if nothing was tracked that day.
  const visits = await ctx.store.gymVisits.find({ memberId: member.id });
  const openVisit = visits.find((v) => v.checkOutAt === null);
  if (openVisit && input.date === today) {
    await ctx.store.gymVisits.update(openVisit.id, { checkOutAt: now, ...(minutes ? { checkInAt: new Date(now.getTime() - minutes * 60_000) } : {}) });
  } else if (minutes && !visits.some((v) => localDateIn(v.checkInAt, tz) === input.date)) {
    await ctx.store.gymVisits.insert({ id: newId(), gymId: member.gymId, memberId: member.id, checkInAt: start, checkOutAt: end, autoClosed: false });
  }
  const body = await bodyWeightFor(ctx, member.id);
  return { session, kcal: estimateSessionKcal(session.sets, body.kg), minutes };
}
