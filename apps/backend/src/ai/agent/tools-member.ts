// Tools for anything a member can do in the app. Each wraps an existing route (see types.ts).
import { z } from 'zod';
import { activePlan, dayName } from '../../core/schedule.js';
import { describeChanges, proposeScheduleChange, type DayRef, type ScheduleRequest } from '../../wellness/schedule-change.js';
import { localDateIn, memberTimezone } from '../../core/schedule.js';
import { proposeOverride } from '../../wellness/day-override.js';
import { findPart } from '../../wellness/muscle-parts.js';
import { proposeWeek, routineFromAnswers } from '../../wellness/routine-service.js';
import { defineTool, ToolError, type AnyTool, type ToolEnv } from './types.js';

const EVERYONE = ['MEMBER', 'TRAINER', 'GYM_ADMIN', 'SUPER_ADMIN'] as const;
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const dayArg = z.string().min(3).max(20).describe('"today", "tomorrow", a weekday like "tuesday" (the next one), or a day that already passed: "yesterday" or "last monday"');
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('YYYY-MM-DD');
const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).describe('HH:MM, 24-hour');

function toDayRef(text: string): DayRef {
  const t = text.trim().toLowerCase();
  if (t === 'today' || t === 'tonight') return 'today';
  if (t === 'tomorrow') return 'tomorrow';
  if (t === 'yesterday') return 'yesterday';
  const past = /^(last|past|previous)\s+/.test(t);
  const name = t.replace(/^(last|past|previous|this|next)\s+/, '');
  const i = DAYS.findIndex((d) => d.startsWith(name.slice(0, 3)));
  if (i < 0) throw new ToolError(`"${text}" is not a day. Use today, tomorrow, yesterday, a weekday or "last <weekday>".`);
  return past ? { last: i } : i;
}

/** One-day exercise changes are only for today or a coming day. */
function upcomingDayRef(text: string): 'today' | 'tomorrow' | number {
  const ref = toDayRef(text);
  if (ref === 'yesterday' || typeof ref === 'object') throw new ToolError('That day has passed. Pick today or a coming day.');
  return ref;
}

const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

async function openSessionId(env: ToolEnv): Promise<string> {
  const res = await env.invoke({ method: 'GET', url: '/api/workouts/history' });
  const open = list<{ id: string; completedAt: string | null }>(res.data).find((s) => s.completedAt === null);
  if (!open) throw new ToolError('No workout is in progress. Start one first.');
  return open.id;
}

// ---------------------------------------------------------------- schedule

const changeSchedule = defineTool({
  name: 'change_schedule',
  description: 'Change the member\'s own schedule for specific dates without touching the trainer\'s plan: make a day a rest/sick day (optionally shifting the following workouts one day later), move one day\'s workout to another day, or swap two days. Use this for "I\'m sick", "skip today", "postpone", "move", "swap". For a day they already missed ("I was sick Monday, shift everything by one"), use kind rest, day "last monday" (or "yesterday") and shift true: the missed workout moves to the next day and the rest of the week follows.',
  roles: EVERYONE,
  effect: 'write',
  params: z.object({
    kind: z.enum(['rest', 'move', 'swap']),
    day: dayArg.describe('The day to rest, the day to move from, or the first day to swap'),
    toDay: dayArg.optional().describe('For move: the target day. For swap: the other day.'),
    shift: z.boolean().default(false).describe('For rest: push the following workouts one day later'),
    sick: z.boolean().default(false),
  }),
  async prepare(args, env) {
    const sick = args.sick;
    const req: ScheduleRequest = args.kind === 'rest' ? { kind: 'rest', day: toDayRef(args.day), shift: args.shift, sick }
      : args.kind === 'move' ? { kind: 'move', from: toDayRef(args.day), to: toDayRef(args.toDay ?? 'tomorrow'), sick }
        : { kind: 'swap', a: toDayRef(args.day), b: toDayRef(args.toDay ?? 'tomorrow'), sick };
    const p = await proposeScheduleChange(env.ctx, env.actor, req, env.message ?? `Coach: ${args.kind} ${args.day}`);
    if (p.overrides.length === 0) throw new ToolError(p.plan.note ?? 'Nothing needs to change.');
    const dropped = p.plan.dropped ? ` ${p.plan.dropped} no longer fits this week.` : '';
    return { summary: `Schedule: ${describeChanges(p.plan.changes, p.today).map((l) => l.replace(/^- /, '').replace(/\*\*|_/g, '')).join('; ')}.${dropped}`, data: { ids: p.overrides.map((o) => o.id) } };
  },
  call: (_a, data) => ({ method: 'POST', url: '/api/coach/day-overrides/batch', payload: { ids: data.ids, op: 'apply' } }),
  undo: (_a, _r, data) => ({ method: 'POST', url: '/api/coach/day-overrides/batch', payload: { ids: data.ids, op: 'dismiss' } }),
  release: (data) => ({ method: 'POST', url: '/api/coach/day-overrides/batch', payload: { ids: data.ids, op: 'dismiss' } }),
});

const adjustDay = defineTool({
  name: 'adjust_day_exercises',
  description: 'Replace one day\'s workout with a set number of exercises per muscle (e.g. only 3 chest and 3 shoulder today). Saved as the member\'s own change for that date.',
  roles: EVERYONE,
  effect: 'write',
  params: z.object({
    day: dayArg,
    targets: z.array(z.object({ muscle: z.string().min(2).max(40).describe('e.g. chest, upper chest, triceps, legs'), count: z.number().int().min(1).max(8) })).min(1).max(6),
  }),
  async prepare(args, env) {
    const targets = args.targets.map((t) => {
      const part = findPart(t.muscle);
      if (!part) throw new ToolError(`I don't know the muscle "${t.muscle}".`);
      return { part, generic: t.muscle.trim().split(/\s+/).length === 1, count: t.count };
    });
    const p = await proposeOverride(env.ctx, env.actor, { targets, day: upcomingDayRef(args.day) }, env.message ?? 'Coach: adjust day');
    const names = p.override.exercises.map((e) => p.names.get(e.exerciseId) ?? 'Exercise');
    return { summary: `${dayName(p.override.dayOfWeek)} ${p.override.date}: ${p.override.title} (${names.join(', ')})`, data: { id: p.override.id } };
  },
  call: (_a, data) => ({ method: 'POST', url: `/api/coach/day-overrides/${String(data.id)}/apply` }),
  undo: (_a, _r, data) => ({ method: 'POST', url: `/api/coach/day-overrides/${String(data.id)}/dismiss` }),
  release: (data) => ({ method: 'POST', url: `/api/coach/day-overrides/${String(data.id)}/dismiss` }),
});

// ---------------------------------------------------------------- reads

const reads: AnyTool[] = [
  defineTool({
    name: 'get_today', description: "Today's date, workout (or rest day) and anything already done today.", roles: EVERYONE, effect: 'read',
    params: z.object({}), call: () => ({ method: 'GET', url: '/api/workouts/today' }),
  }),
  defineTool({
    name: 'get_week', description: 'The weekly routine (the plan for each weekday).', roles: EVERYONE, effect: 'read',
    params: z.object({}), call: () => ({ method: 'GET', url: '/api/workouts/week' }),
  }),
  defineTool({
    name: 'get_schedule_changes', description: "The member's own dated changes from today on (rest days, shifts, swaps).", roles: EVERYONE, effect: 'read',
    params: z.object({}), call: () => ({ method: 'GET', url: '/api/coach/day-overrides' }),
    view: (d) => list<Record<string, unknown>>(d).map((o) => ({ date: o.date, title: o.title, status: o.status })),
  }),
  defineTool({
    name: 'get_workout_history', consent: 'useWorkoutData', description: 'Recent workout sessions (newest first).', roles: EVERYONE, effect: 'read',
    params: z.object({ limit: z.number().int().min(1).max(30).default(10) }),
    call: () => ({ method: 'GET', url: '/api/workouts/history' }),
    view: (d, a) => list<Record<string, unknown>>(d).slice(0, a.limit).map((s) => ({
      id: s.id, startedAt: s.startedAt, completedAt: s.completedAt, focus: s.focus, sets: list(s.sets).length,
    })),
  }),
  defineTool({
    name: 'get_stats', consent: 'useWorkoutData', description: 'Training stats: totals, weekly volume, muscle split, personal records, streak, weight trend, achievements.', roles: EVERYONE, effect: 'read',
    params: z.object({ weeks: z.number().int().min(4).max(52).default(12) }),
    call: (a) => ({ method: 'GET', url: `/api/stats?weeks=${a.weeks}` }),
    view: (d) => { const { days: _days, ...rest } = obj(d); return rest; },
  }),
  defineTool({
    name: 'get_progress_summary', consent: 'useWorkoutData', description: 'A plain summary of this week or month of training.', roles: EVERYONE, effect: 'read',
    params: z.object({ period: z.enum(['week', 'month']).default('week') }),
    call: (a) => ({ method: 'GET', url: `/api/coach/progress?period=${a.period}&ai=0` }),
  }),
  defineTool({
    name: 'get_gym_time_and_streak', consent: 'useWorkoutData', description: 'Gym check-in timer, time this week/month, visit streak, whether checked in now.', roles: EVERYONE, effect: 'read',
    params: z.object({}), call: () => ({ method: 'GET', url: '/api/visits/summary' }),
    view: (d) => { const { calendar: _c, recent: _r, ...rest } = obj(d); return rest; },
  }),
  defineTool({
    name: 'get_water_today', description: "Today's water total, goal and reminder settings.", roles: EVERYONE, effect: 'read',
    params: z.object({}), call: () => ({ method: 'GET', url: '/api/water/today' }),
    view: (d) => { const { logs, ...rest } = obj(d); return { ...rest, entries: list(logs).length }; },
  }),
  defineTool({
    name: 'get_body_stats', consent: 'useBodyStats', description: 'Weight entries, BMI, height, goal and the weekly weigh-in status (only if body tracking is on).', roles: EVERYONE, effect: 'read',
    params: z.object({}), call: () => ({ method: 'GET', url: '/api/body' }),
    view: (d) => { const o = obj(d); return { ...o, logs: list(o.logs).slice(-10) }; },
  }),
  defineTool({
    name: 'get_food_day', consent: 'useBodyStats', description: 'Food log for a day: meals, calories eaten, burned, target and remaining (only if the food log is on).', roles: EVERYONE, effect: 'read',
    params: z.object({ date: DATE.optional() }),
    call: (a) => ({ method: 'GET', url: `/api/food${a.date ? `?date=${a.date}` : ''}` }),
  }),
  defineTool({
    name: 'find_exercises', description: 'Search the gym\'s exercise library by name, muscle group or equipment. Returns ids to use with other tools.', roles: EVERYONE, effect: 'read',
    params: z.object({ query: z.string().max(60).default(''), muscleGroup: z.string().max(40).optional() }),
    call: () => ({ method: 'GET', url: '/api/exercises' }),
    view: (d, a) => {
      const q = a.query.toLowerCase();
      return list<Record<string, unknown>>(d)
        .filter((e) => (!a.muscleGroup || e.muscleGroup === a.muscleGroup.toLowerCase()) && (!q || `${String(e.name)} ${String(e.equipment)}`.toLowerCase().includes(q)))
        .slice(0, 25).map((e) => ({ id: e.id, name: e.name, muscleGroup: e.muscleGroup, equipment: e.equipment }));
    },
  }),
  defineTool({
    name: 'get_exercise_alternatives', description: 'Other exercises for the same muscle group (e.g. when equipment is busy).', roles: EVERYONE, effect: 'read',
    params: z.object({ exerciseId: z.string().max(64) }),
    call: () => ({ method: 'GET', url: '/api/exercises' }),
    view: (d, a) => {
      const all = list<Record<string, unknown>>(d);
      const current = all.find((e) => e.id === a.exerciseId);
      if (!current) return { error: 'Exercise not found' };
      return all.filter((e) => e.muscleGroup === current.muscleGroup && e.id !== a.exerciseId).slice(0, 10).map((e) => ({ id: e.id, name: e.name, equipment: e.equipment }));
    },
  }),
  defineTool({
    name: 'get_exercise_howto', description: 'How to do an exercise: setup, steps, breathing, common mistakes, safety (the how-to poster text).', roles: EVERYONE, effect: 'read',
    params: z.object({ exerciseId: z.string().max(64) }),
    call: (a) => ({ method: 'GET', url: `/api/exercises/${encodeURIComponent(a.exerciseId)}/poster` }),
    view: (d) => { const o = obj(d); return { exerciseId: o.exerciseId, content: o.content, customized: o.customized }; },
  }),
  defineTool({
    name: 'get_exercise_videos', description: 'Demo videos for an exercise.', roles: EVERYONE, effect: 'read',
    params: z.object({ exerciseId: z.string().max(64) }),
    call: (a) => ({ method: 'GET', url: `/api/exercises/${encodeURIComponent(a.exerciseId)}/videos` }),
    view: (d) => list<Record<string, unknown>>(d).slice(0, 5).map((v) => ({ youtubeId: v.youtubeId, title: v.title })),
  }),
  defineTool({
    name: 'get_my_privacy_settings', description: "The member's AI privacy choices (what data the coach may use, chat history).", roles: EVERYONE, effect: 'read',
    params: z.object({}), call: () => ({ method: 'GET', url: '/api/me/ai-settings' }),
  }),
  defineTool({
    name: 'get_coach_action_log', description: 'What the coach changed or proposed for this user recently.', roles: EVERYONE, effect: 'read',
    params: z.object({}), call: () => ({ method: 'GET', url: '/api/coach/actions' }),
    view: (d) => list<Record<string, unknown>>(d).slice(0, 15).map((a) => ({ summary: a.summary, status: a.status, at: a.createdAt })),
  }),
];

// ---------------------------------------------------------------- writes

const waterPrefs = z.object({
  waterGoalMl: z.number().int().min(500).max(8000).optional(),
  remindersOn: z.boolean().optional(),
  reminderEveryMin: z.number().int().min(15).max(480).optional(),
  reminderStart: HHMM.optional(),
  reminderEnd: HHMM.optional(),
});

const writes: AnyTool[] = [
  changeSchedule,
  adjustDay,
  defineTool({
    name: 'log_water', description: 'Log water the member drank.', roles: EVERYONE, effect: 'write', lowRisk: true,
    params: z.object({ ml: z.number().int().min(50).max(2000) }),
    prepare: async (a) => ({ summary: `Log ${a.ml} ml of water` }),
    call: (a) => ({ method: 'POST', url: '/api/water', payload: { ml: a.ml } }),
    undo: (_a, r) => {
      const last = list<{ id: string }>(obj(r).logs).at(-1);
      return last ? { method: 'DELETE', url: `/api/water/${last.id}` } : null;
    },
  }),
  defineTool({
    name: 'set_water_settings', description: 'Change the daily water goal or water reminders (on/off, how often, start and end time).', roles: EVERYONE, effect: 'write',
    params: waterPrefs,
    async prepare(a, env) {
      const before = obj(obj((await env.invoke({ method: 'GET', url: '/api/water/today' })).data).prefs);
      const keys = Object.keys(a).filter((k) => a[k as keyof typeof a] !== undefined);
      if (keys.length === 0) throw new ToolError('Nothing to change.');
      return { summary: `Water settings: ${keys.map((k) => `${k} ${String(a[k as keyof typeof a])}`).join(', ')}`, data: { before: Object.fromEntries(keys.map((k) => [k, before[k]])) } };
    },
    call: (a) => ({ method: 'PATCH', url: '/api/wellness/prefs', payload: a }),
    undo: (_a, _r, data) => ({ method: 'PATCH', url: '/api/wellness/prefs', payload: data.before }),
  }),
  defineTool({
    name: 'gym_check_in', description: 'Start the gym timer (check in).', roles: EVERYONE, effect: 'write', lowRisk: true,
    params: z.object({}), prepare: async () => ({ summary: 'Check in at the gym (start the timer)' }),
    call: () => ({ method: 'POST', url: '/api/visits/check-in' }),
    undo: () => ({ method: 'POST', url: '/api/visits/check-out' }),
  }),
  defineTool({
    name: 'gym_check_out', description: 'Stop the gym timer (check out).', roles: EVERYONE, effect: 'write',
    params: z.object({}), prepare: async () => ({ summary: 'Check out of the gym (stop the timer)' }),
    call: () => ({ method: 'POST', url: '/api/visits/check-out' }),
  }),
  defineTool({
    name: 'log_weight', description: 'Log a body weight (needs body tracking on).', roles: EVERYONE, effect: 'write',
    params: z.object({ weightKg: z.number().min(25).max(350) }),
    prepare: async (a) => ({ summary: `Log weight ${a.weightKg} kg` }),
    call: (a) => ({ method: 'POST', url: '/api/body', payload: { weightKg: a.weightKg, tune: false } }),
  }),
  defineTool({
    name: 'set_body_profile', description: 'Set height, birth year, sex or body goal (needs body tracking on).', roles: EVERYONE, effect: 'write',
    params: z.object({
      heightCm: z.number().min(100).max(250).optional(), birthYear: z.number().int().min(1920).max(2015).optional(),
      sex: z.enum(['female', 'male', 'other']).optional(), goal: z.enum(['strength', 'muscle', 'fat_loss', 'fitness', 'endurance']).optional(),
    }),
    async prepare(a, env) {
      const profile = obj(obj((await env.invoke({ method: 'GET', url: '/api/body' })).data).profile);
      const keys = Object.keys(a).filter((k) => a[k as keyof typeof a] !== undefined);
      if (keys.length === 0) throw new ToolError('Nothing to change.');
      return { summary: `Body profile: ${keys.map((k) => `${k} ${String(a[k as keyof typeof a])}`).join(', ')}`, data: { before: Object.fromEntries(keys.map((k) => [k, profile[k] ?? null])) } };
    },
    call: (a) => ({ method: 'PATCH', url: '/api/body/profile', payload: a }),
    undo: (_a, _r, data) => ({ method: 'PATCH', url: '/api/body/profile', payload: data.before }),
  }),
  defineTool({
    name: 'turn_on_body_tracking', description: 'Turn on body tracking (weight, BMI, weekly weigh-in).', roles: EVERYONE, effect: 'write',
    params: z.object({}), prepare: async () => ({ summary: 'Turn on body tracking' }),
    call: () => ({ method: 'PUT', url: '/api/body/consent', payload: { on: true } }),
  }),
  defineTool({
    name: 'turn_off_body_tracking', description: 'Turn off body tracking. This DELETES every weight entry and body profile field.', roles: EVERYONE, effect: 'destructive',
    params: z.object({}), prepare: async () => ({ summary: 'Turn off body tracking and delete all weight entries and body details (cannot be undone)' }),
    call: () => ({ method: 'PUT', url: '/api/body/consent', payload: { on: false } }),
  }),
  defineTool({
    name: 'snooze_weigh_in', description: 'Snooze the weekly weigh-in reminder.', roles: EVERYONE, effect: 'write', lowRisk: true,
    params: z.object({}), prepare: async () => ({ summary: 'Snooze the weekly weigh-in reminder' }),
    call: () => ({ method: 'POST', url: '/api/body/check-in/snooze' }),
  }),
  defineTool({
    name: 'log_food', description: 'Log a food or drink with its calories (needs the food log on).', roles: EVERYONE, effect: 'write', lowRisk: true,
    params: z.object({ name: z.string().trim().min(1).max(80), kcal: z.number().int().min(0).max(5000), meal: z.enum(['breakfast', 'lunch', 'dinner', 'snack']), date: DATE.optional() }),
    prepare: async (a) => ({ summary: `Log ${a.name} (${a.kcal} kcal) for ${a.meal}${a.date ? ` on ${a.date}` : ''}` }),
    call: (a) => ({ method: 'POST', url: '/api/food', payload: a }),
    undo: (a, r) => {
      const items = list<Record<string, unknown>>(obj(r).meals).flatMap((m) => list<{ id: string; name: string; kcal: number; at: string }>(m.items));
      const match = items.filter((i) => i.name === a.name && i.kcal === a.kcal).sort((x, y) => String(y.at).localeCompare(String(x.at)))[0];
      return match ? { method: 'DELETE', url: `/api/food/${match.id}` } : null;
    },
  }),
  defineTool({
    name: 'delete_food', description: 'Delete one food log entry (find its id with get_food_day).', roles: EVERYONE, effect: 'destructive',
    params: z.object({ id: z.string().max(64), date: DATE.optional() }),
    async prepare(a, env) {
      const day = obj((await env.invoke({ method: 'GET', url: `/api/food${a.date ? `?date=${a.date}` : ''}` })).data);
      const item = list<Record<string, unknown>>(day.meals).flatMap((m) => list<Record<string, unknown>>(m.items)).find((i) => i.id === a.id);
      if (!item) throw new ToolError('That food entry was not found on that day.');
      return { summary: `Delete ${String(item.name)} (${String(item.kcal)} kcal, ${String(item.meal)})`, data: { before: { name: item.name, kcal: item.kcal, meal: item.meal, date: item.date } } };
    },
    call: (a) => ({ method: 'DELETE', url: `/api/food/${encodeURIComponent(a.id)}` }),
    undo: (_a, _r, data) => ({ method: 'POST', url: '/api/food', payload: data.before }),
  }),
  defineTool({
    name: 'set_food_log', description: 'Turn the food log on, or off (turning it off DELETES every food entry).', roles: EVERYONE, effect: 'destructive',
    params: z.object({ on: z.boolean() }),
    prepare: async (a) => ({ summary: a.on ? 'Turn on the food log' : 'Turn off the food log and delete every food entry (cannot be undone)' }),
    call: (a) => ({ method: 'PUT', url: '/api/food/consent', payload: { on: a.on } }),
  }),
  defineTool({
    name: 'start_workout', description: "Start a live workout session (today's plan, or a free workout with a focus).", roles: EVERYONE, effect: 'write',
    params: z.object({ focus: z.string().max(40).optional() }),
    prepare: async (a) => ({ summary: `Start a workout${a.focus ? ` (${a.focus})` : ''}` }),
    call: (a) => ({ method: 'POST', url: '/api/workouts/start', payload: a.focus ? { focus: a.focus } : {} }),
  }),
  defineTool({
    name: 'log_set', description: 'Log one set in the workout in progress (find exercise ids with find_exercises or get_today).', roles: EVERYONE, effect: 'write',
    params: z.object({ exerciseId: z.string().max(64), weightKg: z.number().min(0).max(1000), reps: z.number().int().min(0).max(200) }),
    async prepare(a, env) {
      const sessionId = await openSessionId(env);
      const ex = list<Record<string, unknown>>((await env.invoke({ method: 'GET', url: '/api/exercises' })).data).find((e) => e.id === a.exerciseId);
      if (!ex) throw new ToolError('Unknown exercise id. Use find_exercises first.');
      return { summary: `Log a set: ${String(ex.name)} ${a.weightKg} kg × ${a.reps}`, data: { sessionId } };
    },
    call: (a, data) => ({ method: 'POST', url: `/api/workouts/${String(data.sessionId)}/sets`, payload: a }),
  }),
  defineTool({
    name: 'finish_workout', description: 'Finish the workout in progress.', roles: EVERYONE, effect: 'write',
    params: z.object({ painReported: z.boolean().default(false), notes: z.string().max(1000).default('') }),
    async prepare(a, env) { return { summary: `Finish the workout${a.painReported ? ' (pain reported)' : ''}`, data: { sessionId: await openSessionId(env) } }; },
    call: (a, data) => ({ method: 'POST', url: `/api/workouts/${String(data.sessionId)}/complete`, payload: a }),
  }),
  defineTool({
    name: 'log_completed_workout', description: 'Save a workout the member already did (date, minutes, exercises with sets, reps and weight).', roles: EVERYONE, effect: 'write',
    params: z.object({
      date: DATE, minutes: z.number().int().min(1).max(300).nullable().default(null), title: z.string().trim().max(80).default('Workout'),
      exercises: z.array(z.object({ exerciseId: z.string().max(64), sets: z.number().int().min(1).max(10), reps: z.number().int().min(1).max(50), weightKg: z.number().min(0).max(1000) })).min(1).max(20),
    }),
    prepare: async (a) => ({ summary: `Save "${a.title}" on ${a.date}: ${a.exercises.length} exercise${a.exercises.length === 1 ? '' : 's'}${a.minutes ? `, ${a.minutes} min` : ''}` }),
    call: (a) => ({ method: 'POST', url: '/api/workouts/log-completed', payload: { ...a, cardioMinutes: null, replace: false } }),
  }),
  defineTool({
    name: 'build_my_routine', description: "Build and use the member's own weekly routine from their answers (training days, experience, goal). Only for members without a trainer-assigned plan.", roles: EVERYONE, effect: 'destructive',
    params: z.object({ gymDays: z.array(z.number().int().min(0).max(6)).min(1).max(7).describe('0 = Sunday'), trainingMonths: z.number().int().min(0).max(600), goal: z.enum(['strength', 'muscle', 'fat_loss', 'fitness', 'endurance']) }),
    async prepare(a, env) {
      const plan = await activePlan(env.ctx, env.actor.id);
      // Members keep a trainer's plan intact; their own changes go in as dated changes instead.
      if (plan && plan.trainerId !== env.actor.id && env.actor.role === 'MEMBER') {
        throw new ToolError("Your trainer assigned your plan, so I won't replace it. I can change specific days for you (rest, move, swap, or a different workout), or ask your trainer to update the plan.");
      }
      const proposal = await proposeWeek(env.ctx, env.actor, routineFromAnswers({ gymDays: a.gymDays, trainingMonths: a.trainingMonths, goal: a.goal, age: null }), `${a.gymDays.length}-day ${a.goal.replace('_', ' ')} routine`);
      const days = proposal.schedule.map((d) => `${dayName(d.dayOfWeek)} ${d.title}`).join(', ');
      return { summary: `Use "${proposal.name}" as your routine: ${days}`, data: { plan: { name: proposal.name, schedule: proposal.schedule }, before: plan ? { name: plan.name, schedule: plan.schedule } : null } };
    },
    call: (_a, data) => ({ method: 'POST', url: '/api/me/plan', payload: data.plan }),
    undo: (_a, _r, data) => (data.before ? { method: 'POST', url: '/api/me/plan', payload: data.before } : null),
  }),
  defineTool({
    name: 'edit_my_routine_day', description: "Change one weekday in the member's OWN routine (not a trainer-assigned plan): new exercises or make it a rest day. For one-off dates use change_schedule or adjust_day_exercises instead.", roles: EVERYONE, effect: 'write',
    params: z.object({
      dayOfWeek: z.number().int().min(0).max(6).describe('0 = Sunday'),
      rest: z.boolean().default(false),
      title: z.string().max(80).optional(),
      focus: z.string().max(40).optional(),
      exercises: z.array(z.object({ exerciseId: z.string().max(64), sets: z.number().int().min(1).max(10), reps: z.number().int().min(1).max(50), targetWeightKg: z.number().min(0).max(1000).nullable().default(null) })).max(20).optional(),
    }),
    async prepare(a, env) {
      const plan = await activePlan(env.ctx, env.actor.id);
      if (!plan) throw new ToolError('There is no routine yet. Build one first.');
      if (plan.trainerId !== env.actor.id && env.actor.role === 'MEMBER') {
        throw new ToolError("This is your trainer's plan, so I won't edit it. I can change specific dates for you instead, or you can ask your trainer.");
      }
      const others = plan.schedule.filter((d) => d.dayOfWeek !== a.dayOfWeek);
      const current = plan.schedule.find((d) => d.dayOfWeek === a.dayOfWeek);
      let schedule = others;
      if (!a.rest) {
        const exercises = (a.exercises ?? current?.exercises ?? []).map((e) => ({ ...e, targetWeightKg: e.targetWeightKg ?? null, notes: '' }));
        if (exercises.length === 0) throw new ToolError('Give at least one exercise, or make it a rest day.');
        schedule = [...others, { dayOfWeek: a.dayOfWeek, title: a.title ?? current?.title ?? 'Workout', focus: a.focus ?? current?.focus ?? 'general', exercises }];
      }
      if (schedule.length === 0) throw new ToolError("A routine needs at least one training day.");
      return {
        summary: `Your routine, ${dayName(a.dayOfWeek)}: ${a.rest ? 'rest day' : `${a.title ?? current?.title ?? 'Workout'}`}`,
        data: { plan: { name: plan.name, schedule }, before: { name: plan.name, schedule: plan.schedule } },
      };
    },
    call: (_a, data) => ({ method: 'POST', url: '/api/me/plan', payload: data.plan }),
    undo: (_a, _r, data) => ({ method: 'POST', url: '/api/me/plan', payload: data.before }),
  }),
  defineTool({
    name: 'set_privacy', description: 'Change what data the AI coach may use, or turn chat history off (turning it off deletes saved chats).', roles: EVERYONE, effect: 'destructive',
    params: z.object({
      chatHistoryEnabled: z.boolean().optional(),
      useWorkoutData: z.boolean().optional(), useProfile: z.boolean().optional(), useTrainerNotes: z.boolean().optional(), useBodyStats: z.boolean().optional(),
    }),
    async prepare(a) {
      const parts = Object.entries(a).filter(([, v]) => v !== undefined).map(([k, v]) => `${k} ${v ? 'on' : 'off'}`);
      if (parts.length === 0) throw new ToolError('Nothing to change.');
      return { summary: `Privacy: ${parts.join(', ')}${a.chatHistoryEnabled === false ? ' (deletes saved chats)' : ''}` };
    },
    call: (a) => {
      const { chatHistoryEnabled, ...consent } = a;
      const c = Object.fromEntries(Object.entries(consent).filter(([, v]) => v !== undefined));
      return { method: 'PATCH', url: '/api/me/ai-settings', payload: { ...(chatHistoryEnabled !== undefined ? { chatHistoryEnabled } : {}), ...(Object.keys(c).length ? { consent: c } : {}) } };
    },
  }),
  defineTool({
    name: 'set_coach_auto_apply', description: 'Let the coach apply small, undoable changes (water, food, gym check-in) at once, or always ask first (default).', roles: EVERYONE, effect: 'write',
    params: z.object({ on: z.boolean() }),
    prepare: async (a) => ({ summary: a.on ? 'Apply small changes (water, food, check-in) at once, with Undo' : 'Always ask before changing anything' }),
    call: (a) => ({ method: 'PATCH', url: '/api/me/ai-settings', payload: { agentAutoApply: a.on } }),
    undo: (a) => ({ method: 'PATCH', url: '/api/me/ai-settings', payload: { agentAutoApply: !a.on } }),
  }),
];

export const MEMBER_TOOLS: readonly AnyTool[] = [...reads, ...writes];

/** "today" in the member's timezone, for the system prompt. */
export async function localToday(env: Pick<ToolEnv, 'ctx' | 'actor'>): Promise<{ date: string; timezone: string }> {
  const timezone = await memberTimezone(env.ctx, env.actor.gymId);
  return { date: localDateIn(env.ctx.now(), timezone), timezone };
}
