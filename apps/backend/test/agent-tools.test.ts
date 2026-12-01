// One test per coach tool: each runs its real app route as a signed-in user, then (for writes) is
// applied and, where it can be, undone. Plus the permission rules the registry must keep.
import { describe, expect, it } from 'vitest';
import { applyAction, proposeAction, rejectAction, runRead, undoAction } from '../src/ai/agent/actions.js';
import { ALL_TOOLS, toolByName, toolsFor } from '../src/ai/agent/registry.js';
import type { Invoke, ToolEnv } from '../src/ai/agent/types.js';
import { createUser } from '../src/core/users.js';
import type { User } from '../src/store/types.js';
import { exerciseId, httpApp } from './helpers.js';

type T = Awaited<ReturnType<typeof httpApp>>;

async function envAs(t: T, user: User): Promise<ToolEnv> {
  const headers = await t.auth(user);
  const invoke: Invoke = async (call) => {
    const res = await t.app.inject({ method: call.method, url: call.url, headers, ...(call.payload !== undefined ? { payload: call.payload as object } : {}) });
    let body: { success?: boolean; data?: unknown; error?: unknown } = {};
    try { body = res.json(); } catch { /* not JSON */ }
    const ok = res.statusCode < 300 && body.success !== false;
    return { status: res.statusCode, ok, data: body.data ?? null, error: ok ? null : String(body.error ?? res.statusCode) };
  };
  return { ctx: t.ctx, actor: { id: user.id, gymId: user.gymId, role: user.role }, invoke, message: 'test' };
}

const read = async (env: ToolEnv, name: string, args: Record<string, unknown> = {}) => {
  const tool = toolByName(name)!;
  return runRead(tool, tool.params.parse(args), env);
};

/** Proposes, applies and (if possible) undoes a write; returns the applied action. */
async function write(env: ToolEnv, name: string, args: Record<string, unknown>, opts: { undo?: boolean } = {}) {
  const tool = toolByName(name)!;
  const proposed = await proposeAction(tool, tool.params.parse(args) as Record<string, unknown>, env, null);
  expect(proposed.status).toBe('proposed');
  const applied = await applyAction(env, proposed.id);
  expect(applied.error).toBeNull();
  expect(applied.status).toBe('applied');
  if (opts.undo) {
    expect(applied.undo).not.toBeNull();
    expect((await undoAction(env, applied.id)).status).toBe('undone');
  }
  return applied;
}

const noError = (v: unknown) => expect(v && typeof v === 'object' && 'error' in (v as object) ? (v as { error: unknown }).error : null).toBeNull();

describe('coach tools: reads (member)', () => {
  it.each([
    ['get_today', {}], ['get_week', {}], ['get_schedule_changes', {}], ['get_workout_history', {}], ['get_stats', {}],
    ['get_progress_summary', {}], ['get_gym_time_and_streak', {}], ['get_water_today', {}], ['get_body_stats', {}],
    ['get_food_day', {}], ['find_exercises', { query: 'bench' }], ['get_my_privacy_settings', {}], ['get_coach_action_log', {}],
  ])('%s', async (name, args) => {
    const t = await httpApp();
    noError(await read(await envAs(t, t.member), name, args));
  });

  it('find_exercises, alternatives, how-to and videos use real exercise ids', async () => {
    const t = await httpApp();
    const env = await envAs(t, t.member);
    const found = (await read(env, 'find_exercises', { query: 'bench' })) as { id: string; name: string }[];
    expect(found.map((e) => e.name)).toContain('Bench Press');
    const bench = await exerciseId(t.ctx, 'Bench Press');
    const alts = (await read(env, 'get_exercise_alternatives', { exerciseId: bench })) as { name: string }[];
    expect(alts.map((a) => a.name)).toContain('Push-up');
    expect((await read(env, 'get_exercise_howto', { exerciseId: bench })) as object).toHaveProperty('content');
    noError(await read(env, 'get_exercise_videos', { exerciseId: bench }));
  });
});

describe('coach tools: writes (member)', () => {
  it('change_schedule: sick today, shift the week, then undo', async () => {
    const t = await httpApp();
    const env = await envAs(t, t.member);
    const a = await write(env, 'change_schedule', { kind: 'rest', day: 'today', shift: true, sick: true });
    expect(a.summary).toMatch(/Mon/);
    expect(((await read(env, 'get_today')) as { day: unknown }).day).toBeNull();
    await undoAction(env, a.id);
    expect(((await read(env, 'get_today')) as { day: { title: string } }).day?.title).toMatch(/Chest/);
  });

  it('change_schedule: a missed past day ("last monday") moves its workout to the next day', async () => {
    const t = await httpApp();
    t.clock.now = new Date('2026-12-01T09:00:00Z'); // Tuesday
    const env = await envAs(t, t.member);
    await write(env, 'change_schedule', { kind: 'rest', day: 'last monday', shift: true, sick: true });
    expect(((await read(env, 'get_today')) as { day: { title: string } }).day?.title).toBe('Chest & Triceps (moved from Monday)');
    await expect(proposeAction(toolByName('adjust_day_exercises')!, { day: 'yesterday', targets: [{ muscle: 'chest', count: 2 }] }, env, null)).rejects.toThrow(/passed/);
  });

  it('adjust_day_exercises', async () => {
    const t = await httpApp();
    await write(await envAs(t, t.member), 'adjust_day_exercises', { day: 'today', targets: [{ muscle: 'chest', count: 2 }] }, { undo: true });
  });

  it('log_water and set_water_settings', async () => {
    const t = await httpApp();
    const env = await envAs(t, t.member);
    await write(env, 'log_water', { ml: 250 }, { undo: true });
    expect(((await read(env, 'get_water_today')) as { totalMl: number }).totalMl).toBe(0);
    await write(env, 'set_water_settings', { waterGoalMl: 3000 }, { undo: true });
  });

  it('gym_check_in and gym_check_out', async () => {
    const t = await httpApp();
    const env = await envAs(t, t.member);
    await write(env, 'gym_check_in', {});
    await write(env, 'gym_check_out', {});
  });

  it('body tracking: on, weight, profile, snooze, off', async () => {
    const t = await httpApp();
    const env = await envAs(t, t.member);
    await write(env, 'turn_on_body_tracking', {});
    await write(env, 'log_weight', { weightKg: 72.5 });
    await write(env, 'set_body_profile', { heightCm: 175 }, { undo: true });
    await write(env, 'snooze_weigh_in', {});
    await write(env, 'turn_off_body_tracking', {});
  });

  it('food log: on, log, delete with undo, off', async () => {
    const t = await httpApp();
    const env = await envAs(t, t.member);
    await write(env, 'set_food_log', { on: true });
    await write(env, 'log_food', { name: 'Rice', kcal: 300, meal: 'lunch' }, { undo: true });
    await write(env, 'log_food', { name: 'Dal', kcal: 200, meal: 'lunch' });
    const day = (await read(env, 'get_food_day')) as { meals: { items: { id: string; name: string }[] }[] };
    const dal = day.meals.flatMap((m) => m.items).find((i) => i.name === 'Dal')!;
    await write(env, 'delete_food', { id: dal.id }, { undo: true });
    await write(env, 'set_food_log', { on: false });
  });

  it('start_workout, log_set, finish_workout', async () => {
    const t = await httpApp();
    const env = await envAs(t, t.member);
    await write(env, 'start_workout', {});
    await write(env, 'log_set', { exerciseId: await exerciseId(t.ctx, 'Bench Press'), weightKg: 60, reps: 8 });
    await write(env, 'finish_workout', {});
    const history = (await read(env, 'get_workout_history')) as { completedAt: string | null; sets: number }[];
    expect(history[0]).toMatchObject({ sets: 1 });
    expect(history[0]?.completedAt).not.toBeNull();
  });

  it('log_completed_workout', async () => {
    const t = await httpApp();
    await write(await envAs(t, t.member), 'log_completed_workout', {
      date: '2026-11-29', minutes: 45, exercises: [{ exerciseId: await exerciseId(t.ctx, 'Back Squat'), sets: 3, reps: 5, weightKg: 80 }],
    });
  });

  it('build_my_routine and edit_my_routine_day refuse a trainer plan, work on the member\'s own', async () => {
    const t = await httpApp();
    const env = await envAs(t, t.member);
    await expect(proposeAction(toolByName('build_my_routine')!, { gymDays: [1, 3, 5], trainingMonths: 6, goal: 'muscle' }, env, null)).rejects.toThrow(/trainer/);
    await expect(proposeAction(toolByName('edit_my_routine_day')!, { dayOfWeek: 1, rest: true }, env, null)).rejects.toThrow(/trainer/);

    const solo = await createUser(t.ctx, { gymId: t.member.gymId, email: 'solo@demo.gym', password: 'demo-password-123', name: 'Solo', role: 'MEMBER' });
    const soloEnv = await envAs(t, solo);
    await write(soloEnv, 'build_my_routine', { gymDays: [1, 3, 5], trainingMonths: 6, goal: 'muscle' });
    await write(soloEnv, 'edit_my_routine_day', { dayOfWeek: 3, rest: true }, { undo: true });
  });

  it('set_privacy and set_coach_auto_apply', async () => {
    const t = await httpApp();
    const env = await envAs(t, t.member);
    await write(env, 'set_privacy', { useTrainerNotes: false });
    await write(env, 'set_coach_auto_apply', { on: true }, { undo: true });
    expect((await t.ctx.store.users.get(t.member.id))?.aiSettings.agentAutoApply).toBe(false);
  });
});

describe('coach tools: trainer and admin', () => {
  it('list_members, member plan, changes and coach log', async () => {
    const t = await httpApp();
    const env = await envAs(t, t.trainer);
    const members = (await read(env, 'list_members')) as { id: string }[];
    expect(members.map((m) => m.id)).toContain(t.member.id);
    noError(await read(env, 'get_member_plan', { memberId: t.member.id }));
    noError(await read(env, 'get_member_schedule_changes', { memberId: t.member.id }));
    noError(await read(env, 'get_member_coach_actions', { memberId: t.member.id }));
  });

  it('edit_member_plan_day and assign_plan change the base plan, with undo', async () => {
    const t = await httpApp();
    const env = await envAs(t, t.trainer);
    const squat = await exerciseId(t.ctx, 'Back Squat');
    const edit = await write(env, 'edit_member_plan_day', { memberId: t.member.id, dayOfWeek: 3, title: 'Legs 2', focus: 'legs', exercises: [{ exerciseId: squat, sets: 3, reps: 8 }] }, { undo: true });
    expect(edit.subjectId).toBe(t.member.id);
    await write(env, 'assign_plan', {
      memberId: t.member.id, name: 'New block', schedule: [{ dayOfWeek: 1, title: 'Legs', focus: 'legs', exercises: [{ exerciseId: squat, sets: 5, reps: 5 }] }],
    }, { undo: true });
  });

  it('add_exercise, muscle videos and how-to text', async () => {
    const t = await httpApp();
    const env = await envAs(t, t.trainer);
    t.fetchRoutes.set('https://www.youtube.com/oembed', { status: 200, body: { title: 'Incline Press Form', author_name: 'Coach', thumbnail_url: 'https://i.ytimg.com/vi/x/hqdefault.jpg' } });
    await write(env, 'add_exercise', { name: 'Cable Fly', muscleGroup: 'chest', equipment: 'cable' });
    const added = await write(env, 'add_muscle_video', { part: 'upper-chest', url: 'https://youtu.be/dQw4w9WgXcQ' });
    const videoId = (await t.app.inject({ method: 'GET', url: '/api/media/part-videos', headers: await t.auth(t.trainer) })).json().data[0].id as string;
    await write(env, 'remove_muscle_video', { videoId }, { undo: true });
    expect(added.undo).not.toBeNull();
    await write(env, 'edit_exercise_howto', { exerciseId: await exerciseId(t.ctx, 'Bench Press'), breathing: 'Breathe in on the way down.' }, { undo: true });
  });

  it('set_member_coach_style is for gym admins only', async () => {
    const t = await httpApp();
    expect(toolsFor('TRAINER').map((x) => x.name)).not.toContain('set_member_coach_style');
    await write(await envAs(t, t.admin), 'set_member_coach_style', { memberId: t.member.id, personality: 'calm' }, { undo: true });
  });
});

describe('coach tools: permissions and hard limits', () => {
  it('every tool is covered by a test above', () => {
    const covered = [
      'get_today', 'get_week', 'get_schedule_changes', 'get_workout_history', 'get_stats', 'get_progress_summary', 'get_gym_time_and_streak',
      'get_water_today', 'get_body_stats', 'get_food_day', 'find_exercises', 'get_my_privacy_settings', 'get_coach_action_log',
      'get_exercise_alternatives', 'get_exercise_howto', 'get_exercise_videos',
      'change_schedule', 'adjust_day_exercises', 'log_water', 'set_water_settings', 'gym_check_in', 'gym_check_out', 'turn_on_body_tracking',
      'log_weight', 'set_body_profile', 'snooze_weigh_in', 'turn_off_body_tracking', 'set_food_log', 'log_food', 'delete_food', 'start_workout',
      'log_set', 'finish_workout', 'log_completed_workout', 'build_my_routine', 'edit_my_routine_day', 'set_privacy', 'set_coach_auto_apply',
      'list_members', 'get_member_plan', 'get_member_schedule_changes', 'get_member_coach_actions', 'edit_member_plan_day', 'assign_plan',
      'add_exercise', 'add_muscle_video', 'remove_muscle_video', 'edit_exercise_howto', 'set_member_coach_style',
    ];
    expect(ALL_TOOLS.map((x) => x.name).sort()).toEqual([...covered].sort());
  });

  it('members get no trainer tools; nothing touches billing, passwords, users or AI provider settings', () => {
    const member = toolsFor('MEMBER').map((x) => x.name);
    for (const staff of ['list_members', 'assign_plan', 'edit_member_plan_day', 'add_exercise', 'add_muscle_video', 'set_member_coach_style']) expect(member).not.toContain(staff);
    for (const tool of ALL_TOOLS) {
      expect(tool.name).not.toMatch(/pay|bill|membership|password|credential|email|provider|api_key|user_create|delete_user/);
    }
  });

  it('a trainer tool still goes through the route\'s own access check (other gym → refused)', async () => {
    const t = await httpApp();
    const gym = await t.ctx.store.gyms.insert({ id: 'gym-2', name: 'Other', timezone: 'UTC', aiEnabled: true, createdAt: t.ctx.now() });
    const stranger = await createUser(t.ctx, { gymId: gym.id, email: 'x@other.gym', password: 'demo-password-123', name: 'X', role: 'MEMBER' });
    const env = await envAs(t, t.trainer);
    expect(await read(env, 'get_member_plan', { memberId: stranger.id })).toHaveProperty('error');
    await expect(proposeAction(toolByName('edit_member_plan_day')!, { memberId: stranger.id, dayOfWeek: 1, rest: true }, env, null)).rejects.toThrow();
  });

  it('a member cannot apply, undo or see someone else\'s action', async () => {
    const t = await httpApp();
    const mine = await proposeAction(toolByName('log_water')!, { ml: 300 }, await envAs(t, t.member), null);
    const other = await createUser(t.ctx, { gymId: t.member.gymId, email: 'o@demo.gym', password: 'demo-password-123', name: 'O', role: 'MEMBER' });
    const otherEnv = await envAs(t, other);
    await expect(applyAction(otherEnv, mine.id)).rejects.toThrow();
    const res = await t.app.inject({ method: 'POST', url: `/api/coach/actions/${mine.id}/apply`, headers: await t.auth(other) });
    expect(res.statusCode).toBe(404);
    const log = await t.app.inject({ method: 'GET', url: '/api/coach/actions', headers: await t.auth(other) });
    expect(log.json().data).toEqual([]);
    const staffOnly = await t.app.inject({ method: 'GET', url: `/api/members/${t.member.id}/coach-actions`, headers: await t.auth(other) });
    expect(staffOnly.statusCode).toBe(403);
  });

  it('declining a schedule proposal drops the draft; a refused route marks the action failed', async () => {
    const t = await httpApp();
    const env = await envAs(t, t.member);
    const p = await proposeAction(toolByName('change_schedule')!, { kind: 'rest', day: 'today', shift: false, sick: false }, env, null);
    expect((await rejectAction(env, p.id)).status).toBe('rejected');
    const drafts = await t.ctx.store.dayOverrides.find({ memberId: t.member.id });
    expect(drafts.every((d) => d.status !== 'proposed')).toBe(true);
    // Food log is off, so the route refuses and nothing changes.
    const food = await proposeAction(toolByName('log_food')!, { name: 'Apple', kcal: 80, meal: 'snack' }, env, null);
    const res = await applyAction(env, food.id);
    expect(res.status).toBe('failed');
    expect(res.error).toBeTruthy();
  });

  it('the trainer sees the member\'s applied coach actions', async () => {
    const t = await httpApp();
    await write(await envAs(t, t.member), 'log_water', { ml: 400 });
    const res = await t.app.inject({ method: 'GET', url: `/api/members/${t.member.id}/coach-actions`, headers: await t.auth(t.trainer) });
    expect(res.json().data.map((a: { summary: string }) => a.summary)).toEqual(['Log 400 ml of water']);
  });
});
