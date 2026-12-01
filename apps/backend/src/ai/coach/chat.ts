import type { AppContext } from '../../core/context.js';
import { newId } from '../../lib/crypto.js';
import { notFound } from '../../lib/errors.js';
import type { ChatMessage, ChatThread } from '../../store/ai-types.js';
import type { PlanDay, User } from '../../store/types.js';
import { parseWeekEdit, parseWeeklyRequest } from '../../wellness/weekly-plan.js';
import { describeActiveWeek, proposeEdit, proposeWeek } from '../../wellness/routine-service.js';
import { complete, completeStream } from '../provider/gateway.js';
import { classifyIntent, coachPrompt, describeToday, PAIN_RESPONSE } from './coach.js';
import { dayName, localDateIn, memberTimezone } from '../../core/schedule.js';
import { AppError } from '../../lib/errors.js';
import { videosForPart } from '../../media/part-videos.js';
import { describeProposal, parseAdjustRequest, proposeOverride } from '../../wellness/day-override.js';
import { findPart } from '../../wellness/muscle-parts.js';
import { proposeBodyAdjustment } from '../../wellness/body-stats.js';
import { DIET_REFERRAL } from './safety.js';
import { parseListedExercises, parseLogRequest, proposeLog, reviseProposal, type LogProposal } from '../../wellness/log-workout.js';
import {
  applyBatch, changesFor, describeChanges, describeScheduleProposal, dismissBatch, isApproval, isUndo, lastAppliedBatch,
  parseScheduleRequest, pendingProposals, proposeScheduleChange, type ScheduleChange,
} from '../../wellness/schedule-change.js';
import { actionView, applyAction, lastAppliedActions, pendingActions, undoAction, type ActionView } from '../agent/actions.js';
import { runAgent } from '../agent/agent.js';
import type { Invoke, ToolEnv } from '../agent/types.js';

export interface ChatReply {
  readonly threadId: string | null;
  readonly content: string;
  readonly intent: string;
  readonly source: 'recorded' | 'ai' | 'safety';
  readonly exerciseRefs: readonly { readonly id: string; readonly name: string }[];
  readonly model: { readonly requested: string; readonly served: string | null; readonly fallback: boolean } | null;
  /** Something the UI can act on: confirm a day change, or play part videos. */
  readonly action?: ChatAction | null;
}

export type ChatAction =
  | { readonly type: 'day_override'; readonly overrideId: string; readonly date: string; readonly dayName: string; readonly title: string }
  | { readonly type: 'part_videos'; readonly part: { readonly key: string; readonly label: string }; readonly videos: readonly { readonly youtubeId: string; readonly title: string; readonly source: string }[] }
  | { readonly type: 'weekly_plan'; readonly name: string; readonly schedule: readonly PlanDay[]; readonly replacesTrainerPlan: boolean }
  | ({ readonly type: 'log_workout' } & LogProposal)
  | {
      readonly type: 'schedule_change';
      readonly status: 'proposed' | 'applied' | 'undone';
      readonly overrideIds: readonly string[];
      readonly changes: readonly ScheduleChange[];
      readonly sick: boolean;
    }
  /** Changes the AI agent proposed (or auto-applied) through its tools; each has Apply / Undo. */
  | { readonly type: 'agent_actions'; readonly items: readonly ActionView[] };

export async function listThreads(ctx: AppContext, member: User): Promise<ChatThread[]> {
  return (await ctx.store.chatThreads.find({ memberId: member.id })).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

export async function threadMessages(ctx: AppContext, member: User, threadId: string): Promise<ChatMessage[]> {
  const thread = await ctx.store.chatThreads.get(threadId);
  if (!thread || thread.memberId !== member.id) throw notFound('Conversation');
  return (await ctx.store.chatMessages.find({ threadId })).sort((a, b) => a.at.getTime() - b.at.getTime());
}

export async function deleteThread(ctx: AppContext, member: User, threadId: string): Promise<void> {
  const thread = await ctx.store.chatThreads.get(threadId);
  if (!thread || thread.memberId !== member.id) throw notFound('Conversation');
  await ctx.store.chatMessages.removeWhere({ threadId });
  await ctx.store.chatThreads.remove(threadId);
}

export async function deleteAllChats(ctx: AppContext, member: User): Promise<number> {
  await ctx.store.chatMessages.removeWhere({ memberId: member.id });
  return ctx.store.chatThreads.removeWhere({ memberId: member.id });
}

async function exerciseRefs(ctx: AppContext, text: string) {
  const all = await ctx.store.exercises.find();
  const lower = text.toLowerCase();
  return all.filter((e) => lower.includes(e.name.toLowerCase())).slice(0, 8).map((e) => ({ id: e.id, name: e.name }));
}

async function ensureThread(ctx: AppContext, member: User, threadId: string | null, firstMessage: string): Promise<ChatThread | null> {
  if (!member.aiSettings.chatHistoryEnabled) return null; // privacy: nothing persisted
  if (threadId) {
    const thread = await ctx.store.chatThreads.get(threadId);
    if (!thread || thread.memberId !== member.id) throw notFound('Conversation');
    return thread;
  }
  return ctx.store.chatThreads.insert({ id: newId(), memberId: member.id, title: firstMessage.slice(0, 60), createdAt: ctx.now(), updatedAt: ctx.now() });
}

async function persist(ctx: AppContext, member: User, thread: ChatThread | null, role: 'user' | 'assistant', content: string, meta: Record<string, unknown> = {}) {
  if (!thread) return;
  await ctx.store.chatMessages.insert({ id: newId(), threadId: thread.id, memberId: member.id, role, content, meta, at: ctx.now() });
  await ctx.store.chatThreads.update(thread.id, { updatedAt: ctx.now() });
}

async function history(ctx: AppContext, thread: ChatThread | null) {
  if (!thread) return [];
  const messages = (await ctx.store.chatMessages.find({ threadId: thread.id })).sort((a, b) => a.at.getTime() - b.at.getTime());
  return messages.map((m) => ({ role: m.role, content: m.content }));
}

/** The action on the coach's last reply in the thread (null without history or when it had none). */
async function lastAction(ctx: AppContext, thread: ChatThread | null): Promise<ChatAction | null> {
  if (!thread) return null;
  const messages = (await ctx.store.chatMessages.find({ threadId: thread.id })).sort((a, b) => b.at.getTime() - a.at.getTime());
  const lastReply = messages.find((m) => m.role === 'assistant');
  return ((lastReply?.meta as { action?: ChatAction | null } | undefined)?.action) ?? null;
}

type LocalReply = Omit<ChatReply, 'threadId'>;

/** A clear "yes / I approve / do it" right after the coach proposed a schedule or day change applies it. */
async function approvePending(ctx: AppContext, member: User, message: string, previous: ChatAction | null): Promise<LocalReply | null> {
  if (!isApproval(message)) return null;
  if (previous && previous.type !== 'schedule_change' && previous.type !== 'day_override') return null;
  const pending = await pendingProposals(ctx, member.id);
  if (pending.length === 0) return null;
  const applied = await applyBatch(ctx, member, pending.map((o) => o.id));
  const today = localDateIn(ctx.now(), await memberTimezone(ctx, member.gymId));
  const changes = await changesFor(ctx, member.id, applied);
  const sick = previous?.type === 'schedule_change' && previous.sick;
  const content = `Done. Your schedule is updated:\n\n${describeChanges(changes, today).join('\n')}\n\n` +
    `Your trainer's plan is unchanged. Tap **Undo** or say "undo" to switch back.${sick ? ' Feel better soon.' : ''}`;
  return { content, intent: 'schedule_change', source: 'recorded', exerciseRefs: [], model: null,
    action: { type: 'schedule_change', status: 'applied', overrideIds: applied.map((o) => o.id), changes, sick } };
}

/** "undo" puts the last applied coach change back to the trainer's plan. */
async function undoLast(ctx: AppContext, member: User, message: string, previous: ChatAction | null): Promise<LocalReply | null> {
  if (!isUndo(message)) return null;
  const today = localDateIn(ctx.now(), await memberTimezone(ctx, member.gymId));
  const ids = previous?.type === 'schedule_change' && previous.status === 'applied'
    ? previous.overrideIds
    : (await lastAppliedBatch(ctx, member.id, today)).map((o) => o.id);
  if (ids.length === 0) return null;
  const undone = await dismissBatch(ctx, member, ids);
  const changes = await changesFor(ctx, member.id, undone);
  return { content: "Undone. Those days are back to your trainer's plan.", intent: 'schedule_change', source: 'recorded', exerciseRefs: [], model: null,
    action: { type: 'schedule_change', status: 'undone', overrideIds: ids, changes, sick: false } };
}

async function scheduleAnswer(ctx: AppContext, member: User, message: string): Promise<LocalReply | null> {
  const request = parseScheduleRequest(message);
  if (!request) return null;
  try {
    const proposal = await proposeScheduleChange(ctx, member, request, message);
    const content = describeScheduleProposal(proposal);
    const action: ChatAction | null = proposal.overrides.length > 0
      ? { type: 'schedule_change', status: 'proposed', overrideIds: proposal.overrides.map((o) => o.id), changes: proposal.plan.changes, sick: proposal.sick }
      : null;
    return { content, intent: 'schedule_change', source: 'recorded', exerciseRefs: [], model: null, action };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { content: error.message, intent: 'schedule_change', source: 'recorded', exerciseRefs: [], model: null };
  }
}

const envFor = (ctx: AppContext, member: User, invoke: Invoke): ToolEnv => ({ ctx, actor: { id: member.id, gymId: member.gymId, role: member.role }, invoke });

function agentReply(content: string, items: readonly ActionView[]): LocalReply {
  return { content, intent: 'agent_action', source: 'recorded', exerciseRefs: [], model: null, action: { type: 'agent_actions', items } };
}

/** "yes" / "I approve" after the coach proposed tool actions: apply them, like tapping Apply. */
async function approveAgent(ctx: AppContext, member: User, message: string, previous: ChatAction | null, invoke: Invoke | null): Promise<LocalReply | null> {
  if (!invoke || !isApproval(message) || (previous && previous.type !== 'agent_actions')) return null;
  const pending = await pendingActions(ctx, member.id);
  if (pending.length === 0) return null;
  const env = envFor(ctx, member, invoke);
  const results = [];
  for (const p of pending) results.push(await applyAction(env, p.id));
  const done = results.filter((a) => a.status === 'applied').map((a) => `- ${a.summary}`);
  const failed = results.filter((a) => a.status === 'failed').map((a) => `- ${a.summary}: ${a.error ?? 'failed'}`);
  const content = [done.length ? `Done:\n\n${done.join('\n')}` : '', failed.length ? `Couldn't do:\n\n${failed.join('\n')}` : '',
    done.length ? 'Tap **Undo** or say "undo" to reverse it.' : ''].filter(Boolean).join('\n\n');
  return agentReply(content, results.map(actionView));
}

/** "undo" after the coach applied tool actions. */
async function undoAgent(ctx: AppContext, member: User, message: string, previous: ChatAction | null, invoke: Invoke | null): Promise<LocalReply | null> {
  if (!invoke || !isUndo(message)) return null;
  const ids = previous?.type === 'agent_actions' ? previous.items.map((i) => i.id) : (await lastAppliedActions(ctx, member.id)).map((a) => a.id);
  const current = (await Promise.all(ids.map((id) => ctx.store.agentActions.get(id)))).filter((a) => a?.status === 'applied' && a.undo);
  if (current.length === 0) return null;
  const env = envFor(ctx, member, invoke);
  const results = [];
  for (const a of current) {
    try { results.push(await undoAction(env, a!.id)); } catch (error) { if (!(error instanceof AppError)) throw error; }
  }
  if (results.length === 0) return { content: "I couldn't undo that. It may have changed since.", intent: 'agent_action', source: 'recorded', exerciseRefs: [], model: null };
  return agentReply(`Undone:\n\n${results.map((a) => `- ${a.summary}`).join('\n')}`, results.map(actionView));
}

/** Does a trainer's or admin's message name one of their members (or say "member" / "client")? */
async function mentionsMember(ctx: AppContext, staff: User, message: string): Promise<boolean> {
  const text = message.toLowerCase();
  if (/\b(member|client|trainee)s?\b/.test(text)) return true;
  const members = (await ctx.store.users.find({ gymId: staff.gymId, role: 'MEMBER' }))
    .filter((m) => staff.role !== 'TRAINER' || m.trainerId === staff.id);
  const words = new Set(text.split(/[^a-z]+/));
  return members.some((m) => m.name.toLowerCase().split(/\s+/).some((part) => part.length >= 3 && words.has(part)));
}

/** Handles deterministic intents locally; returns null when the AI should answer. */
async function localAnswer(ctx: AppContext, member: User, message: string, previous: ChatAction | null = null, invoke: Invoke | null = null): Promise<LocalReply | null> {
  const lastProposal = previous?.type === 'log_workout' ? (previous as unknown as LogProposal) : null;
  const agentFirst = previous?.type === 'agent_actions';
  const confirmed = (agentFirst ? await approveAgent(ctx, member, message, previous, invoke) ?? await undoAgent(ctx, member, message, previous, invoke) : null)
    ?? (await approvePending(ctx, member, message, previous)) ?? (await undoLast(ctx, member, message, previous))
    ?? (await approveAgent(ctx, member, message, previous, invoke)) ?? (await undoAgent(ctx, member, message, previous, invoke));
  if (confirmed) return confirmed;
  if (isUndo(message)) return { content: "There's nothing to undo right now.", intent: 'schedule_change', source: 'recorded', exerciseRefs: [], model: null };
  const intent = classifyIntent(message);
  if (intent === 'pain') return { content: PAIN_RESPONSE, intent, source: 'safety', exerciseRefs: [], model: null };
  if (intent === 'diet_safety') return { content: DIET_REFERRAL, intent, source: 'safety', exerciseRefs: [], model: null };
  // Staff asking about a member ("make Wednesday a rest day for Sam"): the shortcuts below would
  // change the trainer's own data, so the agent (with its trainer tools) answers instead.
  if (invoke && member.role !== 'MEMBER' && await mentionsMember(ctx, member, message)) return null;
  if (intent === 'schedule_change') {
    const reply = await scheduleAnswer(ctx, member, message);
    if (reply) return reply;
  }
  // "bench press is 5 and the others are 20 kg" right after a proposal: revise it, keep the Save button.
  if (lastProposal && !(intent === 'log_workout' && parseListedExercises(message, await ctx.store.exercises.find()).length > 0)) {
    const revised = reviseProposal(lastProposal, message);
    if (revised) {
      return { content: revised.text, intent: 'log_workout', source: 'recorded', exerciseRefs: await exerciseRefs(ctx, revised.text), model: null,
        action: { type: 'log_workout' as const, ...revised.proposal } };
    }
  }
  if (intent === 'body_adjust') {
    try {
      const adj = await proposeBodyAdjustment(ctx, member);
      const o = adj.override;
      return { content: adj.message, intent, source: 'recorded', exerciseRefs: await exerciseRefs(ctx, adj.message), model: null,
        ...(o ? { action: { type: 'day_override', overrideId: o.id, date: o.date, dayName: dayName(o.dayOfWeek), title: o.title } } : {}) };
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      return { content: `${error.message} Then add your goal and weigh in, and I can tune your next workout.`, intent, source: 'recorded', exerciseRefs: [], model: null };
    }
  }
  if (intent === 'adjust_day') {
    const request = parseAdjustRequest(message);
    if (request) {
      try {
        const proposal = await proposeOverride(ctx, member, request, message);
        const today = localDateIn(ctx.now(), await memberTimezone(ctx, member.gymId));
        const text = describeProposal(proposal, today);
        const o = proposal.override;
        return { content: text, intent, source: 'recorded', exerciseRefs: await exerciseRefs(ctx, text), model: null,
          action: { type: 'day_override', overrideId: o.id, date: o.date, dayName: dayName(o.dayOfWeek), title: o.title } };
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        return { content: error.message, intent, source: 'recorded', exerciseRefs: [], model: null };
      }
    }
  }
  if (intent === 'part_video') {
    const part = findPart(message);
    if (part) {
      const result = await videosForPart(ctx, member.gymId, part.key);
      const content = result.videos.length > 0
        ? `Here ${result.videos.length === 1 ? 'is a demo' : 'are some demos'} for **${result.part.label}**. Watch the form cues and start light.`
        : `I don't have a **${result.part.label}** video yet. Ask your trainer to add one in the admin dashboard${result.searchEnabled ? '' : ' (YouTube search is not enabled on this server)'}.`;
      return { content, intent, source: 'recorded', exerciseRefs: [], model: null,
        action: { type: 'part_videos', part: result.part, videos: result.videos.map((v) => ({ youtubeId: v.youtubeId, title: v.title, source: v.source })) } };
    }
  }
  if (intent === 'weekly_plan') {
    const request = parseWeeklyRequest(message);
    if (request) {
      const proposal = await proposeWeek(ctx, member, request);
      return { content: proposal.text, intent, source: 'recorded', exerciseRefs: await exerciseRefs(ctx, proposal.text), model: null,
        action: { type: 'weekly_plan', name: proposal.name, schedule: proposal.schedule, replacesTrainerPlan: proposal.replacesTrainerPlan } };
    }
  }
  if (intent === 'edit_week') {
    const edit = parseWeekEdit(message);
    const proposal = edit ? await proposeEdit(ctx, member, edit) : null;
    if (proposal) {
      return { content: `Updated routine:\n\n${proposal.text.split('\n').slice(1).join('\n')}`, intent, source: 'recorded',
        exerciseRefs: await exerciseRefs(ctx, proposal.text), model: null,
        action: { type: 'weekly_plan', name: proposal.name, schedule: proposal.schedule, replacesTrainerPlan: proposal.replacesTrainerPlan } };
    }
  }
  if (intent === 'log_workout') {
    const req = parseLogRequest(message);
    if (req) {
      const { text, proposal } = await proposeLog(ctx, member, req, message);
      return { content: text, intent, source: 'recorded', exerciseRefs: await exerciseRefs(ctx, text), model: null,
        ...(proposal ? { action: { type: 'log_workout' as const, ...proposal } } : {}) };
    }
  }
  if (intent === 'week_view') {
    const text = await describeActiveWeek(ctx, member);
    return { content: text, intent, source: 'recorded', exerciseRefs: await exerciseRefs(ctx, text), model: null };
  }
  if (intent === 'today_workout') {
    const { text } = await describeToday(ctx, member);
    return { content: text, intent, source: 'recorded', exerciseRefs: await exerciseRefs(ctx, text), model: null };
  }
  return null;
}

/** The AI answer when an app route invoker is available: the tool-using agent. */
async function agentAnswer(ctx: AppContext, member: User, thread: ChatThread | null, past: readonly { role: 'user' | 'assistant'; content: string }[], message: string, invoke: Invoke): Promise<ChatReply> {
  const res = await runAgent(ctx, member, invoke, thread?.id ?? null, message, await coachPrompt(ctx, member, past, message));
  const action: ChatAction | null = res.actions.length > 0 ? { type: 'agent_actions', items: res.actions.map(actionView) } : null;
  const reply: ChatReply = {
    threadId: thread?.id ?? null, content: res.text, intent: action ? 'agent_action' : 'general', source: 'ai',
    exerciseRefs: await exerciseRefs(ctx, res.text), model: res.model, action,
  };
  await persist(ctx, member, thread, 'assistant', res.text, { source: 'ai', model: reply.model, intent: reply.intent, action });
  return reply;
}

export async function sendMessage(ctx: AppContext, member: User, threadId: string | null, message: string, invoke: Invoke | null = null): Promise<ChatReply> {
  const thread = await ensureThread(ctx, member, threadId, message);
  const past = await history(ctx, thread);
  const previous = await lastAction(ctx, thread);
  await persist(ctx, member, thread, 'user', message);
  const local = await localAnswer(ctx, member, message, previous, invoke);
  if (local) {
    await persist(ctx, member, thread, 'assistant', local.content, { intent: local.intent, source: local.source, action: local.action ?? null });
    return { ...local, threadId: thread?.id ?? null };
  }
  if (invoke) return agentAnswer(ctx, member, thread, past, message, invoke);
  const res = await complete(ctx, { gymId: member.gymId, memberId: member.id, feature: 'chat', messages: await coachPrompt(ctx, member, past, message) });
  const reply: ChatReply = {
    threadId: thread?.id ?? null,
    content: res.text,
    intent: 'general',
    source: 'ai',
    exerciseRefs: await exerciseRefs(ctx, res.text),
    model: { requested: res.requestedModel, served: res.servedModel, fallback: res.usedFallback },
  };
  await persist(ctx, member, thread, 'assistant', res.text, { source: 'ai', model: reply.model });
  return reply;
}

export type StreamEvent =
  | { readonly type: 'meta'; readonly threadId: string | null; readonly intent: string; readonly source: string; readonly action?: ChatAction | null }
  | { readonly type: 'delta'; readonly text: string }
  | { readonly type: 'done'; readonly reply: ChatReply };

export async function* streamMessage(ctx: AppContext, member: User, threadId: string | null, message: string, invoke: Invoke | null = null): AsyncGenerator<StreamEvent> {
  const thread = await ensureThread(ctx, member, threadId, message);
  const past = await history(ctx, thread);
  const previous = await lastAction(ctx, thread);
  await persist(ctx, member, thread, 'user', message);
  const local = await localAnswer(ctx, member, message, previous, invoke);
  if (local) {
    yield { type: 'meta', threadId: thread?.id ?? null, intent: local.intent, source: local.source, action: local.action ?? null };
    yield { type: 'delta', text: local.content };
    await persist(ctx, member, thread, 'assistant', local.content, { intent: local.intent, source: local.source, action: local.action ?? null });
    yield { type: 'done', reply: { ...local, threadId: thread?.id ?? null } };
    return;
  }
  if (invoke) {
    // Tool rounds aren't streamed; the finished answer arrives as one delta.
    // Meta goes first so a provider failure still arrives as a stream error event.
    yield { type: 'meta', threadId: thread?.id ?? null, intent: 'general', source: 'ai' };
    const reply = await agentAnswer(ctx, member, thread, past, message, invoke);
    yield { type: 'delta', text: reply.content };
    yield { type: 'done', reply };
    return;
  }
  yield { type: 'meta', threadId: thread?.id ?? null, intent: 'general', source: 'ai' };
  const stream = completeStream(ctx, { gymId: member.gymId, memberId: member.id, feature: 'chat', messages: await coachPrompt(ctx, member, past, message) });
  let step = await stream.next();
  while (!step.done) {
    yield { type: 'delta', text: step.value };
    step = await stream.next();
  }
  const res = step.value;
  const reply: ChatReply = {
    threadId: thread?.id ?? null,
    content: res.text,
    intent: 'general',
    source: 'ai',
    exerciseRefs: await exerciseRefs(ctx, res.text),
    model: { requested: res.requestedModel, served: res.servedModel, fallback: res.usedFallback },
  };
  await persist(ctx, member, thread, 'assistant', res.text, { source: 'ai', model: reply.model });
  yield { type: 'done', reply };
}
