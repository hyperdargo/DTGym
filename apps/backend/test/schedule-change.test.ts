import { describe, expect, it } from 'vitest';
import { classifyIntent } from '../src/ai/coach/coach.js';
import { restDayChecker } from '../src/core/schedule.js';
import type { PlanDay } from '../src/store/types.js';
import { isApproval, isUndo, parseScheduleRequest, planScheduleChange, SICK_NOTE } from '../src/wellness/schedule-change.js';
import { computeStreak } from '../src/wellness/visits.js';
import { httpApp } from './helpers.js';

// The member's exact messages from the production bug report.
const SICK_MESSAGE = 'so i am sick today so make today a rest day and shift monday to tuesday to Tuesday to Wednesday';
const APPROVE_MESSAGE = 'i approve so shift it';

describe('schedule-change parser', () => {
  it('reads the sick-day message as rest today + shift the following days', () => {
    expect(parseScheduleRequest(SICK_MESSAGE)).toEqual({ kind: 'rest', day: 'today', shift: true, sick: true });
    expect(classifyIntent(SICK_MESSAGE)).toBe('schedule_change');
  });

  it('understands rest, postpone, move and swap requests', () => {
    expect(parseScheduleRequest("I'm sick, skip today")).toEqual({ kind: 'rest', day: 'today', shift: false, sick: true });
    expect(parseScheduleRequest("push today's workout to tomorrow")).toEqual({ kind: 'rest', day: 'today', shift: true, sick: false });
    expect(parseScheduleRequest('postpone my workout and move the rest of the week along')).toMatchObject({ kind: 'rest', shift: true });
    expect(parseScheduleRequest('make thursday a rest day')).toEqual({ kind: 'rest', day: 4, shift: false, sick: false });
    expect(parseScheduleRequest("move monday's workout to thursday")).toEqual({ kind: 'move', from: 1, to: 4, sick: false });
    expect(parseScheduleRequest('swap tuesday and thursday')).toEqual({ kind: 'swap', a: 2, b: 4, sick: false });
  });

  it('leaves questions, past events and exercise swaps alone', () => {
    expect(parseScheduleRequest("what's my rest day?")).toBeNull();
    expect(parseScheduleRequest('how many rest days should I take?')).toBeNull();
    expect(parseScheduleRequest('I was sick yesterday but trained today')).toBeNull();
    expect(parseScheduleRequest("I'm sick of bench press")).toBeNull();
    expect(parseScheduleRequest('I can only do 3 chest and 3 shoulder today')).toBeNull();
    expect(classifyIntent('I can only do 3 chest and 3 shoulder today')).toBe('adjust_day');
    expect(classifyIntent('make tuesday legs only in my plan')).toBe('edit_week');
  });

  it('recognises a clear approval or undo, and not a hedge', () => {
    for (const yes of [APPROVE_MESSAGE, 'yes', 'Yes please', 'ok do it', 'go ahead', 'sounds good']) expect(isApproval(yes)).toBe(true);
    for (const no of ['no', "don't do it", 'wait', 'yes but not tuesday', 'what does that change?']) expect(isApproval(no)).toBe(false);
    expect(isUndo('undo')).toBe(true);
    expect(isUndo('change it back please')).toBe(true);
    expect(isUndo('how do I undo a set?')).toBe(false);
  });
});

describe('schedule-change planner', () => {
  const day = (title: string, dow: number): PlanDay => ({ dayOfWeek: dow, title, focus: title.toLowerCase(), exercises: [{ exerciseId: title, sets: 3, reps: 10, targetWeightKg: null, notes: '' }] });
  // 2026-11-30 is a Monday. Mon chest, Tue back, Wed rest, Thu legs.
  const week: Record<string, PlanDay | null> = { '2026-11-30': day('Chest', 1), '2026-12-01': day('Back', 2), '2026-12-02': null, '2026-12-03': day('Legs', 4) };
  const dayOn = (date: string) => week[date] ?? null;

  it('rests today and pushes each workout one day, stopping at the next rest day', () => {
    const { plan } = planScheduleChange({ kind: 'rest', day: 'today', shift: true, sick: true }, { a: '2026-11-30', b: null }, dayOn);
    expect(plan.changes.map((c) => [c.date, c.rest ? 'rest' : c.title, c.was])).toEqual([
      ['2026-11-30', 'rest', 'Chest'], ['2026-12-01', 'Chest', 'Back'], ['2026-12-02', 'Back', null],
    ]);
    expect(plan.dropped).toBeNull();
  });

  it('says when a workout no longer fits, and when nothing changes', () => {
    const everyDay = (date: string) => day(`W${date.slice(-2)}`, 0);
    expect(planScheduleChange({ kind: 'rest', day: 'today', shift: true, sick: false }, { a: '2026-11-30', b: null }, everyDay).plan.dropped).toBe('W07');
    expect(planScheduleChange({ kind: 'rest', day: 'today', shift: false, sick: false }, { a: '2026-12-02', b: null }, dayOn).plan).toMatchObject({ changes: [], note: expect.stringContaining('already a rest day') });
  });

  it('moves and swaps days', () => {
    const moved = planScheduleChange({ kind: 'move', from: 1, to: 3, sick: false }, { a: '2026-11-30', b: '2026-12-02' }, dayOn).plan;
    expect(moved.changes.map((c) => [c.date, c.rest ? 'rest' : c.title])).toEqual([['2026-11-30', 'rest'], ['2026-12-02', 'Chest']]);
    const swapped = planScheduleChange({ kind: 'swap', a: 2, b: 4, sick: false }, { a: '2026-12-01', b: '2026-12-03' }, dayOn).plan;
    expect(swapped.changes.map((c) => [c.date, c.title])).toEqual([['2026-12-01', 'Legs'], ['2026-12-03', 'Back']]);
  });
});

describe('streak with rest and sick days', () => {
  it('a confirmed rest day on a training weekday does not break the streak', () => {
    const visits = new Set(['2026-11-28', '2026-11-29', '2026-12-01']);
    const planOnly = (weekday: number) => weekday === 3; // Wednesday rest
    expect(computeStreak(visits, '2026-12-01', planOnly).current).toBe(1); // Monday 30th missed
    const withSickDay = (weekday: number, date?: string) => date === '2026-11-30' || planOnly(weekday);
    expect(computeStreak(visits, '2026-12-01', withSickDay).current).toBe(3);
  });
});

describe('coach chat: sick day, shift, approve in chat, undo', () => {
  async function setup() {
    const t = await httpApp();
    const headers = await t.auth(t.member);
    const chat = async (message: string, threadId?: string | null) =>
      (await t.app.inject({ method: 'POST', url: '/api/coach/chat', headers, payload: { message, ...(threadId ? { threadId } : {}) } })).json().data;
    const today = async () => (await t.app.inject({ method: 'GET', url: '/api/workouts/today', headers })).json().data;
    return { ...t, headers, chat, today };
  }

  it('runs the exact conversation from the bug report and keeps the trainer plan unchanged', async () => {
    const { app, ctx, member, trainer, auth, clock, chat, today } = await setup();
    const planBefore = await ctx.store.plans.findOne({ memberId: member.id, status: 'active' });

    // 1. "I'm sick, make today a rest day and shift…" → a proposal with a health note, nothing applied yet.
    const proposal = await chat(SICK_MESSAGE);
    expect(proposal.intent).toBe('schedule_change');
    expect(proposal.source).toBe('recorded');
    expect(proposal.content).toContain(SICK_NOTE);
    expect(proposal.content).not.toMatch(/can'?t|settings/i);
    expect(proposal.action).toMatchObject({ type: 'schedule_change', status: 'proposed', sick: true });
    expect(proposal.action.changes.map((c: { date: string; rest: boolean; title: string }) => [c.date, c.rest ? 'rest' : c.title])).toEqual([
      ['2026-11-30', 'rest'], ['2026-12-01', 'Chest & Triceps'], ['2026-12-02', 'Back & Biceps'],
    ]);
    expect((await today()).day?.title).toBe('Chest & Triceps');

    // 2. "i approve so shift it" → applied, like tapping Apply.
    const approved = await chat(APPROVE_MESSAGE, proposal.threadId);
    expect(approved.content).toMatch(/^Done\. Your schedule is updated/);
    expect(approved.action).toMatchObject({ type: 'schedule_change', status: 'applied' });
    expect([...approved.action.overrideIds].sort()).toEqual([...proposal.action.overrideIds].sort());

    const monday = await today();
    expect(monday.day).toBeNull();
    expect(monday.override.request).toBe(SICK_MESSAGE);
    clock.now = new Date('2026-12-01T09:00:00Z');
    expect((await today()).day.title).toBe('Chest & Triceps (moved from Monday)');
    clock.now = new Date('2026-12-02T09:00:00Z');
    expect((await today()).day.title).toBe('Back & Biceps (moved from Tuesday)');
    clock.now = new Date('2026-11-30T09:00:00Z');

    // The trainer's plan is untouched, and the trainer can see the member's changes.
    expect(await ctx.store.plans.findOne({ memberId: member.id, status: 'active' })).toEqual(planBefore);
    const seen = (await app.inject({ method: 'GET', url: `/api/members/${member.id}/day-overrides`, headers: await auth(trainer) })).json().data;
    expect(seen.filter((o: { status: string }) => o.status === 'active').map((o: { date: string; title: string }) => [o.date, o.title])).toEqual([
      ['2026-11-30', 'Sick day: rest'], ['2026-12-01', 'Chest & Triceps (moved from Monday)'], ['2026-12-02', 'Back & Biceps (moved from Tuesday)'],
    ]);

    // The week answer shows the change; the coach context gives the model today's date and the changes.
    expect((await chat('show me my weekly routine', proposal.threadId)).content).toContain('Your changes this week');

    // 3. "undo" → back to the trainer's plan.
    const undone = await chat('undo', proposal.threadId);
    expect(undone.action).toMatchObject({ type: 'schedule_change', status: 'undone' });
    expect((await today()).day.title).toBe('Chest & Triceps');
    clock.now = new Date('2026-12-01T09:00:00Z');
    expect((await today()).day.title).toBe('Back & Biceps');
  });

  it('applies a text approval even with chat history turned off', async () => {
    const { ctx, member, chat, today } = await setup();
    await ctx.store.users.update(member.id, { aiSettings: { ...member.aiSettings, chatHistoryEnabled: false } });
    const proposal = await chat("I'm sick today, make it a rest day");
    expect(proposal.threadId).toBeNull();
    expect(proposal.action.changes).toHaveLength(1);
    expect((await chat('yes')).action).toMatchObject({ status: 'applied' });
    expect((await today()).day).toBeNull();
  });

  it('a "yes" does nothing when there is no pending change', async () => {
    const { chat, today } = await setup();
    const reply = await chat('yes');
    expect(reply.intent).not.toBe('schedule_change');
    expect((await today()).day.title).toBe('Chest & Triceps');
  });

  it('the Apply / Undo buttons use the batch route, and only for your own changes', async () => {
    const { app, trainer, auth, headers, chat, today } = await setup();
    const proposal = await chat('swap today and tuesday');
    expect(proposal.action.changes.map((c: { title: string }) => c.title)).toEqual(['Back & Biceps', 'Chest & Triceps']);
    const ids = proposal.action.overrideIds;
    const foreign = await app.inject({ method: 'POST', url: '/api/coach/day-overrides/batch', headers: await auth(trainer), payload: { ids, op: 'apply' } });
    expect(foreign.statusCode).toBe(404);
    const applied = await app.inject({ method: 'POST', url: '/api/coach/day-overrides/batch', headers, payload: { ids, op: 'apply' } });
    expect(applied.json().data.map((o: { status: string }) => o.status)).toEqual(['active', 'active']);
    expect((await today()).day.title).toBe('Back & Biceps (moved from Tuesday)');
    await app.inject({ method: 'POST', url: '/api/coach/day-overrides/batch', headers, payload: { ids, op: 'dismiss' } });
    expect((await today()).day.title).toBe('Chest & Triceps');
    const bad = await app.inject({ method: 'POST', url: '/api/coach/day-overrides/batch', headers, payload: { ids: [], op: 'apply' } });
    expect(bad.statusCode).toBe(400);
  });

  it('streak treats the applied sick day as rest', async () => {
    const { ctx, member, chat } = await setup();
    await chat("I'm sick, make today a rest day");
    await chat('yes');
    const isRest = await restDayChecker(ctx, member.id);
    expect(isRest(1, '2026-11-30')).toBe(true); // a Monday in the plan, rested today
    expect(isRest(1, '2026-12-07')).toBe(false); // next Monday trains as planned
  });

  it("tells the AI it can make these changes, with the member's local date", async () => {
    const { fake, chat } = await setup();
    await chat('Can you help me plan around a busy week?');
    const system = fake.calls.at(-1)?.messages[0]?.content ?? '';
    expect(system).toContain('You CAN change their schedule');
    expect(system).not.toContain('Never claim to have changed their training plan');
    expect(system).toContain('"date":"2026-11-30"');
  });
});

// From production (2026-12-01): the member missed Monday and asked on Tuesday to shift by one.
const MISSED_MESSAGE = 'so i was sick monday so i want u do shift by one like monday shift to tuesday likewise';

describe('catching up a day that already passed', () => {
  it('reads past-tense catch-up requests, and leaves plain past events alone', () => {
    expect(parseScheduleRequest(MISSED_MESSAGE)).toEqual({ kind: 'rest', day: { last: 1 }, shift: true, sick: true });
    expect(parseScheduleRequest('I missed yesterday, push everything back a day')).toMatchObject({ kind: 'rest', day: 'yesterday', shift: true });
    expect(parseScheduleRequest('I was sick yesterday but trained today')).toBeNull();
    expect(parseScheduleRequest('I missed my workout on monday')).toBeNull();
  });

  it('on Tuesday: Monday becomes a sick day and the missed workout moves to today', async () => {
    const t = await httpApp();
    t.clock.now = new Date('2026-12-01T09:00:00Z'); // Tuesday
    const headers = await t.auth(t.member);
    const chat = async (message: string, threadId?: string) =>
      (await t.app.inject({ method: 'POST', url: '/api/coach/chat', headers, payload: { message, ...(threadId ? { threadId } : {}) } })).json().data;
    const proposal = await chat(MISSED_MESSAGE);
    expect(proposal.action).toMatchObject({ type: 'schedule_change', status: 'proposed', sick: true });
    expect(proposal.action.changes.map((c: { date: string; rest: boolean; title: string }) => [c.date, c.rest ? 'rest' : c.title])).toEqual([
      ['2026-11-30', 'rest'], ['2026-12-01', 'Chest & Triceps'], ['2026-12-02', 'Back & Biceps'],
    ]);
    await chat('yes', proposal.threadId);
    const today = (await t.app.inject({ method: 'GET', url: '/api/workouts/today', headers })).json().data;
    expect(today.day?.title).toBe('Chest & Triceps (moved from Monday)');
  });
});
