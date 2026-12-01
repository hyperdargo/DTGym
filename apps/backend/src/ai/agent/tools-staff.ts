// Tools for trainers and gym admins. Each wraps a route that already enforces the same role and
// member-access checks (a trainer only reaches their own members).
import { z } from 'zod';
import { dayName } from '../../core/schedule.js';
import { defineTool, ToolError, type AnyTool, type ToolEnv } from './types.js';

const STAFF = ['TRAINER', 'GYM_ADMIN', 'SUPER_ADMIN'] as const;
const ADMINS = ['GYM_ADMIN', 'SUPER_ADMIN'] as const;
const id = z.string().min(1).max(64);
const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

const planExercise = z.object({
  exerciseId: id, sets: z.number().int().min(1).max(10), reps: z.number().int().min(1).max(50),
  targetWeightKg: z.number().min(0).max(1000).nullable().default(null), notes: z.string().max(300).default(''),
});
const planDay = z.object({ dayOfWeek: z.number().int().min(0).max(6).describe('0 = Sunday'), title: z.string().min(1).max(80), focus: z.string().min(1).max(40), exercises: z.array(planExercise).min(1).max(20) });

interface PlanBody { memberId: string; name: string; trainerNotes: string; schedule: unknown[] }

async function currentPlan(env: ToolEnv, memberId: string): Promise<Record<string, unknown> | null> {
  const res = await env.invoke({ method: 'GET', url: `/api/members/${encodeURIComponent(memberId)}/plan` });
  if (!res.ok) throw new ToolError(res.error ?? 'You cannot access that member.');
  return res.data ? obj(res.data) : null;
}

const asBody = (memberId: string, p: Record<string, unknown>): PlanBody => ({
  memberId, name: String(p.name ?? 'Plan'), trainerNotes: String(p.trainerNotes ?? ''), schedule: list(p.schedule),
});

const scheduleText = (schedule: readonly { dayOfWeek: number; title: string }[]) =>
  [...schedule].sort((a, b) => a.dayOfWeek - b.dayOfWeek).map((d) => `${dayName(d.dayOfWeek)} ${d.title}`).join(', ');

export const STAFF_TOOLS: readonly AnyTool[] = [
  defineTool({
    name: 'list_members', description: 'Members you can manage (id, name, trainer).', roles: STAFF, effect: 'read',
    params: z.object({ query: z.string().max(60).default('') }),
    call: () => ({ method: 'GET', url: '/api/members' }),
    view: (d, a) => list<Record<string, unknown>>(d)
      .filter((m) => !a.query || String(m.name).toLowerCase().includes(a.query.toLowerCase()))
      .slice(0, 50).map((m) => ({ id: m.id, name: m.name, trainerId: m.trainerId })),
  }),
  defineTool({
    name: 'get_member_plan', description: "A member's assigned (base) plan.", roles: STAFF, effect: 'read',
    params: z.object({ memberId: id }), call: (a) => ({ method: 'GET', url: `/api/members/${encodeURIComponent(a.memberId)}/plan` }),
  }),
  defineTool({
    name: 'get_member_schedule_changes', consent: 'useWorkoutData', description: "A member's own dated changes (rest days, shifts, swaps) from today on.", roles: STAFF, effect: 'read',
    params: z.object({ memberId: id }), call: (a) => ({ method: 'GET', url: `/api/members/${encodeURIComponent(a.memberId)}/day-overrides` }),
    view: (d) => list<Record<string, unknown>>(d).map((o) => ({ date: o.date, title: o.title, status: o.status, request: o.request })),
  }),
  defineTool({
    name: 'get_member_coach_actions', description: 'What the AI coach changed for a member.', roles: STAFF, effect: 'read',
    params: z.object({ memberId: id }), call: (a) => ({ method: 'GET', url: `/api/members/${encodeURIComponent(a.memberId)}/coach-actions` }),
    view: (d) => list<Record<string, unknown>>(d).slice(0, 20).map((x) => ({ summary: x.summary, status: x.status, at: x.createdAt })),
  }),
  defineTool({
    name: 'assign_plan', description: "Assign a whole new weekly plan to a member (replaces their current plan; the old one is archived and can be restored with Undo).", roles: STAFF, effect: 'destructive',
    params: z.object({ memberId: id, name: z.string().min(1).max(120), trainerNotes: z.string().max(2000).default(''), schedule: z.array(planDay).min(1).max(7) }),
    async prepare(a, env) {
      const before = await currentPlan(env, a.memberId);
      return { summary: `Assign "${a.name}" to the member: ${scheduleText(a.schedule)}`, subjectId: a.memberId, data: { before: before ? asBody(a.memberId, before) : null } };
    },
    call: (a) => ({ method: 'POST', url: '/api/plans', payload: a }),
    undo: (_a, _r, data) => (data.before ? { method: 'POST', url: '/api/plans', payload: data.before } : null),
  }),
  defineTool({
    name: 'edit_member_plan_day', description: "Edit one weekday of a member's assigned plan: new exercises, title, or make it a rest day.", roles: STAFF, effect: 'write',
    params: z.object({
      memberId: id, dayOfWeek: z.number().int().min(0).max(6).describe('0 = Sunday'), rest: z.boolean().default(false),
      title: z.string().max(80).optional(), focus: z.string().max(40).optional(), exercises: z.array(planExercise).max(20).optional(),
    }),
    async prepare(a, env) {
      const plan = await currentPlan(env, a.memberId);
      if (!plan) throw new ToolError('That member has no plan yet. Use assign_plan.');
      const schedule = list<{ dayOfWeek: number; title: string; focus: string; exercises: unknown[] }>(plan.schedule);
      const current = schedule.find((d) => d.dayOfWeek === a.dayOfWeek);
      const others = schedule.filter((d) => d.dayOfWeek !== a.dayOfWeek);
      const next = a.rest ? others : [...others, {
        dayOfWeek: a.dayOfWeek, title: a.title ?? current?.title ?? 'Workout', focus: a.focus ?? current?.focus ?? 'general',
        exercises: a.exercises ?? current?.exercises ?? [],
      }];
      if (!a.rest && (next.at(-1)?.exercises.length ?? 0) === 0) throw new ToolError('Give at least one exercise, or make it a rest day.');
      if (next.length === 0) throw new ToolError('A plan needs at least one training day.');
      const before = asBody(a.memberId, plan);
      return {
        summary: `Member plan, ${dayName(a.dayOfWeek)}: ${a.rest ? 'rest day' : (a.title ?? current?.title ?? 'Workout')}`,
        subjectId: a.memberId, data: { plan: { ...before, schedule: next }, before },
      };
    },
    call: (_a, data) => ({ method: 'POST', url: '/api/plans', payload: data.plan }),
    undo: (_a, _r, data) => ({ method: 'POST', url: '/api/plans', payload: data.before }),
  }),
  defineTool({
    name: 'add_exercise', description: "Add an exercise to the gym's library.", roles: STAFF, effect: 'write',
    params: z.object({ name: z.string().min(1).max(120), muscleGroup: z.string().min(1).max(40), equipment: z.string().max(60).default('bodyweight'), instructions: z.string().max(4000).default('') }),
    prepare: async (a) => ({ summary: `Add "${a.name}" (${a.muscleGroup}, ${a.equipment}) to the exercise library` }),
    call: (a) => ({ method: 'POST', url: '/api/exercises', payload: a }),
  }),
  defineTool({
    name: 'add_muscle_video', description: 'Add a YouTube demo video for a muscle part (e.g. upper-chest) that members see in the coach.', roles: STAFF, effect: 'write',
    params: z.object({ part: z.string().min(2).max(40).describe('Muscle part key, e.g. upper-chest, rear-delts'), url: z.string().min(5).max(300) }),
    prepare: async (a) => ({ summary: `Add video ${a.url} to ${a.part}` }),
    call: (a) => ({ method: 'POST', url: `/api/media/parts/${encodeURIComponent(a.part)}/videos`, payload: { url: a.url } }),
    undo: (_a, r) => { const v = obj(r); return v.id ? { method: 'DELETE', url: `/api/media/part-videos/${String(v.id)}` } : null; },
  }),
  defineTool({
    name: 'remove_muscle_video', description: 'Remove a muscle-part demo video.', roles: STAFF, effect: 'destructive',
    params: z.object({ videoId: id }),
    async prepare(a, env) {
      const all = list<Record<string, unknown>>((await env.invoke({ method: 'GET', url: '/api/media/part-videos' })).data);
      const v = all.find((x) => x.id === a.videoId);
      if (!v) throw new ToolError('Video not found.');
      return { summary: `Remove "${String(v.title ?? v.youtubeId)}" from ${String(v.part)}`, data: { before: { part: v.part, url: `https://youtu.be/${String(v.youtubeId)}` } } };
    },
    call: (a) => ({ method: 'DELETE', url: `/api/media/part-videos/${encodeURIComponent(a.videoId)}` }),
    undo: (_a, _r, data) => { const b = obj(data.before); return { method: 'POST', url: `/api/media/parts/${encodeURIComponent(String(b.part))}/videos`, payload: { url: b.url } }; },
  }),
  defineTool({
    name: 'edit_exercise_howto', description: "Edit an exercise's how-to poster text for this gym (title, setup, steps, breathing, mistakes, safety).", roles: STAFF, effect: 'write',
    params: z.object({
      exerciseId: id, title: z.string().max(80).optional(), setup: z.array(z.string().max(200)).max(6).optional(), steps: z.array(z.string().max(240)).max(8).optional(),
      breathing: z.string().max(240).optional(), mistakes: z.array(z.string().max(160)).max(4).optional(), safety: z.string().max(300).optional(),
    }),
    async prepare(a, env) {
      const poster = obj((await env.invoke({ method: 'GET', url: `/api/exercises/${encodeURIComponent(a.exerciseId)}/poster` })).data);
      if (!poster.exerciseId) throw new ToolError('Exercise not found.');
      const fields = Object.keys(a).filter((k) => k !== 'exerciseId' && a[k as keyof typeof a] !== undefined);
      return { summary: `Edit the how-to for ${String(obj(poster.content).title ?? 'the exercise')}: ${fields.join(', ')}`, data: { hadCustomText: Boolean(poster.customized) } };
    },
    call: (a) => { const { exerciseId, ...text } = a; return { method: 'PUT', url: `/api/exercises/${encodeURIComponent(exerciseId)}/poster`, payload: text }; },
    // Undo resets to the standard text only when there was no custom text before.
    undo: (a, _r, data) => (data.hadCustomText ? null : { method: 'DELETE', url: `/api/exercises/${encodeURIComponent(a.exerciseId)}/poster` }),
  }),
  defineTool({
    name: 'set_member_coach_style', description: "Gym admins: a member's coach personality, motivation frequency, quiet hours and notification types.", roles: ADMINS, effect: 'write',
    params: z.object({
      memberId: id,
      personality: z.enum(['calm', 'upbeat', 'coach', 'friendly']).optional(), frequency: z.enum(['off', 'low', 'normal', 'high']).optional(),
      quietHours: z.object({ start: z.string().regex(/^\d{2}:\d{2}$/), end: z.string().regex(/^\d{2}:\d{2}$/) }).nullable().optional(),
      notifications: z.object({ morning: z.boolean(), preWorkout: z.boolean(), duringWorkout: z.boolean(), postWorkout: z.boolean(), inactivity: z.boolean() }).partial().optional(),
    }),
    async prepare(a, env) {
      const res = await env.invoke({ method: 'GET', url: `/api/admin/members/${encodeURIComponent(a.memberId)}/ai-settings` });
      if (!res.ok) throw new ToolError(res.error ?? 'You cannot change that member.');
      const before = obj(obj(res.data).motivation);
      const { memberId: _m, ...m } = a;
      const keys = Object.keys(m).filter((k) => m[k as keyof typeof m] !== undefined);
      if (keys.length === 0) throw new ToolError('Nothing to change.');
      return { summary: `Coach style for the member: ${keys.map((k) => `${k} ${JSON.stringify(m[k as keyof typeof m])}`).join(', ')}`, subjectId: a.memberId, data: { before: Object.fromEntries(keys.map((k) => [k, before[k] ?? null])) } };
    },
    call: (a) => { const { memberId, ...motivation } = a; return { method: 'PATCH', url: `/api/admin/members/${encodeURIComponent(memberId)}/ai-settings`, payload: { motivation } }; },
    undo: (a, _r, data) => ({ method: 'PATCH', url: `/api/admin/members/${encodeURIComponent(a.memberId)}/ai-settings`, payload: { motivation: data.before } }),
  }),
];
