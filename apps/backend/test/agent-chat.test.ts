// The coach as an agent, end to end through /api/coach/chat with a fake model that calls tools.
import { describe, expect, it } from 'vitest';
import type { ChatRequest, ToolCall } from '../src/ai/provider/openai-client.js';
import { httpApp, type FakeReply } from './helpers.js';

let callSeq = 0;
const call = (name: string, args: Record<string, unknown> = {}): ToolCall => ({ id: `call_${++callSeq}`, name, arguments: JSON.stringify(args) });

/** A model that makes the given tool calls on its first round, then answers with `text`. */
function scripted(calls: ToolCall[], text: string) {
  return (req: ChatRequest): string | FakeReply => {
    const last = req.messages.at(-1);
    return last?.role === 'tool' ? text : { text: '', toolCalls: calls };
  };
}

async function setup(user: 'member' | 'trainer' = 'member') {
  const t = await httpApp();
  const who = user === 'member' ? t.member : t.trainer;
  const headers = await t.auth(who);
  const chat = async (message: string, threadId?: string | null) =>
    (await t.app.inject({ method: 'POST', url: '/api/coach/chat', headers, payload: { message, ...(threadId ? { threadId } : {}) } })).json().data;
  const get = async (url: string) => (await t.app.inject({ method: 'GET', url, headers })).json().data;
  return { ...t, headers, chat, get };
}

describe('coach agent chat', () => {
  it('reads run at once and the result goes back to the model', async () => {
    const t = await setup();
    t.fake.behaviour.Hermes = scripted([call('get_water_today')], 'You have had 0 ml today.');
    const reply = await t.chat('how much water today?');
    expect(reply.content).toBe('You have had 0 ml today.');
    expect(reply.action).toBeNull();
    const second = t.fake.calls.at(-1)!;
    const toolMsg = second.messages.find((m) => m.role === 'tool');
    expect(toolMsg?.content).toContain('goalMl');
    expect(second.messages.find((m) => m.role === 'assistant' && m.toolCalls?.length)?.toolCalls?.[0]?.name).toBe('get_water_today');
  });

  it('a write is a proposal card; "yes" applies it; "undo" reverses it', async () => {
    const t = await setup();
    t.fake.behaviour.Hermes = scripted([call('log_water', { ml: 500 })], 'I can log 500 ml of water. Tap Apply or say yes.');
    const proposal = await t.chat('log half a litre of water for me');
    expect(proposal.action.type).toBe('agent_actions');
    expect(proposal.action.items).toMatchObject([{ tool: 'log_water', status: 'proposed', summary: 'Log 500 ml of water' }]);
    expect((await t.get('/api/water/today')).totalMl).toBe(0);
    // The model was told it is not done yet.
    expect(t.fake.calls.at(-1)!.messages.at(-1)?.content).toContain('"status":"proposed"');

    const yes = await t.chat('yes', proposal.threadId);
    expect(yes.content).toMatch(/^Done:/);
    expect(yes.action.items[0]).toMatchObject({ status: 'applied', canUndo: true });
    expect((await t.get('/api/water/today')).totalMl).toBe(500);

    const undo = await t.chat('undo', proposal.threadId);
    expect(undo.content).toMatch(/^Undone:/);
    expect((await t.get('/api/water/today')).totalMl).toBe(0);
    expect((await t.get('/api/coach/actions'))[0]).toMatchObject({ status: 'undone' });
  });

  it('the card buttons work the same: apply, reject, undo', async () => {
    const t = await setup();
    t.fake.behaviour.Hermes = scripted([call('log_water', { ml: 250 }), call('gym_check_in')], 'Two changes ready.');
    const reply = await t.chat('log a glass of water and check me in');
    const [water, checkIn] = reply.action.items as { id: string }[];
    const post = async (url: string) => (await t.app.inject({ method: 'POST', url, headers: t.headers })).json();
    expect((await post(`/api/coach/actions/${water!.id}/apply`)).data).toMatchObject({ status: 'applied', canUndo: true });
    expect((await post(`/api/coach/actions/${checkIn!.id}/reject`)).data).toMatchObject({ status: 'rejected' });
    expect((await post(`/api/coach/actions/${water!.id}/undo`)).data).toMatchObject({ status: 'undone' });
    // A declined proposal can't be applied later.
    expect((await post(`/api/coach/actions/${checkIn!.id}/apply`)).success).toBe(false);
    // "yes" now has nothing pending, so the model answers instead.
    t.fake.behaviour.Hermes = () => 'Okay!';
    expect((await t.chat('yes', reply.threadId)).content).toBe('Okay!');
  });

  it('auto-apply (opt-in) applies low-risk writes at once, never destructive ones', async () => {
    const t = await setup();
    await t.app.inject({ method: 'PATCH', url: '/api/me/ai-settings', headers: t.headers, payload: { agentAutoApply: true } });
    await t.app.inject({ method: 'PUT', url: '/api/food/consent', headers: t.headers, payload: { on: true } });
    t.fake.behaviour.Hermes = scripted([call('log_water', { ml: 300 }), call('set_food_log', { on: false })], 'Logged your water. Turning off the food log needs your OK.');
    const reply = await t.chat('log 300ml water and turn off my food log');
    expect(reply.action.items).toMatchObject([
      { tool: 'log_water', status: 'applied', autoApplied: true, canUndo: true },
      { tool: 'set_food_log', status: 'proposed', effect: 'destructive' },
    ]);
    expect((await t.get('/api/water/today')).totalMl).toBe(300);
  });

  it('auto-apply is off by default', async () => {
    const t = await setup();
    t.fake.behaviour.Hermes = scripted([call('log_water', { ml: 300 })], 'Ready.');
    expect((await t.chat('log 300ml water')).action.items[0].status).toBe('proposed');
  });

  it('sick day through the agent: shifts the week as the member\'s own change, trainer plan untouched', async () => {
    const t = await setup();
    const planBefore = await t.ctx.store.plans.findOne({ memberId: t.member.id, status: 'active' });
    t.fake.behaviour.Hermes = scripted([call('change_schedule', { kind: 'rest', day: 'today', shift: true, sick: true })], 'Rest up. I can make today a rest day and push the week back.');
    const proposal = await t.chat('rearrange my week please, I need a break today');
    expect(proposal.action.items[0]).toMatchObject({ tool: 'change_schedule', status: 'proposed' });
    expect((await t.get('/api/workouts/today')).day?.title).toBe('Chest & Triceps');

    const yes = await t.chat('i approve so shift it', proposal.threadId);
    expect(yes.action.items[0].status).toBe('applied');
    expect((await t.get('/api/workouts/today')).day).toBeNull();
    t.clock.now = new Date('2026-12-01T09:00:00Z');
    expect((await t.get('/api/workouts/today')).day?.title).toBe('Chest & Triceps (moved from Monday)');

    const planAfter = await t.ctx.store.plans.findOne({ memberId: t.member.id, status: 'active' });
    expect(planAfter?.id).toBe(planBefore?.id);
    expect(planAfter?.schedule).toEqual(planBefore?.schedule);
    // The trainer sees it in the member's coach log.
    const trainerView = (await t.app.inject({ method: 'GET', url: `/api/members/${t.member.id}/coach-actions`, headers: await t.auth(t.trainer) })).json().data;
    expect(trainerView[0]).toMatchObject({ tool: 'change_schedule', status: 'applied' });
  });

  it('a member cannot reach trainer tools, even by naming one', async () => {
    const t = await setup();
    t.fake.behaviour.Hermes = scripted([call('assign_plan', { memberId: t.member.id, name: 'x', schedule: [] })], "I can't change your trainer's plan.");
    const reply = await t.chat('give me a new plan');
    expect(reply.action).toBeNull();
    const req = t.fake.calls.at(-1)!;
    expect(req.messages.at(-1)?.content).toContain('There is no tool');
    expect((req.tools ?? []).map((x) => x.function.name)).not.toContain('assign_plan');
    expect(t.fake.calls[0]!.tools!.map((x) => x.function.name)).toContain('change_schedule');
  });

  it('a trainer gets trainer tools and edits a member\'s base plan through a proposal', async () => {
    const t = await setup('trainer');
    t.fake.behaviour.Hermes = scripted([call('edit_member_plan_day', { memberId: t.member.id, dayOfWeek: 3, rest: true })], 'Ready to make Wednesday a rest day.');
    const reply = await t.chat('update the demo member plan: no training on wednesday');
    expect(t.fake.calls[0]!.tools!.map((x) => x.function.name)).toContain('assign_plan');
    expect(reply.action.items[0]).toMatchObject({ tool: 'edit_member_plan_day', status: 'proposed', subjectId: t.member.id });
  });

  it('reads respect the member\'s AI sharing choices', async () => {
    const t = await setup();
    // Seeded member shares workout data but not body stats.
    t.fake.behaviour.Hermes = scripted([call('get_body_stats'), call('get_stats')], 'Here is what I can see.');
    await t.chat('how is my weight and training going?');
    const results = t.fake.calls.at(-1)!.messages.filter((m) => m.role === 'tool').map((m) => m.content);
    expect(results[0]).toContain('not agreed to share body stats');
    expect(results[1]).toContain('streak');
    await t.app.inject({ method: 'PATCH', url: '/api/me/ai-settings', headers: t.headers, payload: { consent: { useWorkoutData: false } } });
    await t.chat('and my training?');
    expect(t.fake.calls.at(-1)!.messages.filter((m) => m.role === 'tool').at(-1)?.content).toContain('not agreed to share workout history');
  });

  it('bad tool arguments go back to the model, not to the app', async () => {
    const t = await setup();
    t.fake.behaviour.Hermes = scripted([call('log_water', { ml: 99999 })], 'That is too much water to log at once.');
    const reply = await t.chat('log 100 litres');
    expect(reply.action).toBeNull();
    expect(t.fake.calls.at(-1)!.messages.at(-1)?.content).toContain('Invalid arguments');
  });

  it('caps changes per reply and stops after a few rounds', async () => {
    const t = await setup();
    t.fake.behaviour.Hermes = () => ({ text: '', toolCalls: [call('log_water', { ml: 100 }), call('log_water', { ml: 100 }), call('log_water', { ml: 100 }), call('log_water', { ml: 100 })] });
    const reply = await t.chat('spam water');
    expect(reply.action.items).toHaveLength(3);
    expect(reply.content).toContain('Tap **Apply**');
    // The last round is sent without tools so the model has to answer.
    expect(t.fake.calls.at(-1)!.tools ?? []).toHaveLength(0);
  });

  it('streams an agent reply with its action card', async () => {
    const t = await setup();
    t.fake.behaviour.Hermes = scripted([call('log_water', { ml: 250 })], 'Ready to log 250 ml.');
    const res = await t.app.inject({ method: 'POST', url: '/api/coach/chat/stream', headers: t.headers, payload: { message: 'log a glass of water' } });
    const events = res.body.split('\n\n').filter(Boolean).map((l) => JSON.parse(l.slice(6)));
    expect(events[0]).toMatchObject({ type: 'meta', source: 'ai' });
    expect(events.find((e) => e.type === 'delta').text).toBe('Ready to log 250 ml.');
    expect(events.at(-1).reply.action.items[0]).toMatchObject({ tool: 'log_water', status: 'proposed' });
  });
});
