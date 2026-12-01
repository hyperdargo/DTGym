// Proposing, applying, undoing and listing the AI coach's actions (the audit log).
import type { Actor } from '../../core/access.js';
import { canAccessMember } from '../../core/access.js';
import type { AppContext } from '../../core/context.js';
import { newId } from '../../lib/crypto.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import type { AgentAction } from '../../store/ai-types.js';
import { toolByName } from './registry.js';
import { ToolError, type AnyTool, type Invoke, type RouteResult, type ToolEnv } from './types.js';

export { ToolError };

/** A proposal older than this can't be applied with a typed "yes" (the card still works until undone). */
export const PENDING_WINDOW_MS = 30 * 60_000;

function routeError(res: RouteResult): string {
  return res.error ?? `The app refused this (HTTP ${res.status}).`;
}

/** Runs a read tool. Returns what the model sees. */
export async function runRead(tool: AnyTool, args: unknown, env: ToolEnv): Promise<unknown> {
  const call = await tool.call(args, {}, env);
  const res = await env.invoke(call);
  if (!res.ok) return { error: routeError(res) };
  return tool.view ? tool.view(res.data, args) : res.data;
}

/** Records a proposed write. Nothing changes until the user applies it. */
export async function proposeAction(tool: AnyTool, args: Record<string, unknown>, env: ToolEnv, threadId: string | null): Promise<AgentAction> {
  if (tool.effect === 'read') throw new ToolError('Read tools are not proposed.');
  const prepared = tool.prepare ? await tool.prepare(args, env) : { summary: tool.description };
  return env.ctx.store.agentActions.insert({
    id: newId(), gymId: env.actor.gymId, actorId: env.actor.id, subjectId: prepared.subjectId ?? env.actor.id, threadId,
    tool: tool.name, args: { ...args, ...(prepared.data ? { _data: prepared.data } : {}) }, summary: prepared.summary.slice(0, 500),
    effect: tool.effect, status: 'proposed', autoApplied: false, undo: null, error: null, createdAt: env.ctx.now(), decidedAt: null,
  });
}

async function ownAction(ctx: AppContext, actor: Actor, id: string): Promise<AgentAction> {
  const a = await ctx.store.agentActions.get(id);
  if (!a || a.actorId !== actor.id) throw notFound('Coach action');
  return a;
}

const dataOf = (a: AgentAction) => (a.args._data ?? {}) as Readonly<Record<string, unknown>>;
const argsOf = (a: AgentAction) => Object.fromEntries(Object.entries(a.args).filter(([k]) => k !== '_data'));

/** Applies a proposed action by calling its route as the user. Fails cleanly if the app refuses. */
export async function applyAction(env: ToolEnv, id: string, autoApplied = false): Promise<AgentAction> {
  const action = await ownAction(env.ctx, env.actor, id);
  if (action.status === 'applied') return action;
  if (action.status !== 'proposed') throw conflict('This change was already answered. Ask the coach again.');
  const tool = toolByName(action.tool);
  if (!tool || !tool.roles.includes(env.actor.role)) throw forbidden('You can no longer do this.');
  const res = await env.invoke(await tool.call(argsOf(action), dataOf(action), env));
  const now = env.ctx.now();
  if (!res.ok) {
    return env.ctx.store.agentActions.update(action.id, { status: 'failed', error: routeError(res).slice(0, 300), decidedAt: now });
  }
  const undo = tool.undo ? tool.undo(argsOf(action), res.data, dataOf(action)) : null;
  return env.ctx.store.agentActions.update(action.id, { status: 'applied', undo, autoApplied, decidedAt: now });
}

/** Declines a proposal. A draft the tool already saved (a proposed schedule change) is dropped too. */
export async function rejectAction(env: ToolEnv, id: string): Promise<AgentAction> {
  const action = await ownAction(env.ctx, env.actor, id);
  if (action.status !== 'proposed') return action;
  const release = toolByName(action.tool)?.release;
  if (release) await env.invoke(release(dataOf(action)));
  return env.ctx.store.agentActions.update(action.id, { status: 'rejected', decidedAt: env.ctx.now() });
}

/** Reverses an applied action through its undo route, also as the user. */
export async function undoAction(env: ToolEnv, id: string): Promise<AgentAction> {
  const action = await ownAction(env.ctx, env.actor, id);
  if (action.status === 'undone') return action;
  if (action.status !== 'applied') throw badRequest('Only applied changes can be undone.');
  if (!action.undo) throw badRequest("This change can't be undone automatically.");
  const res = await env.invoke(action.undo);
  if (!res.ok) throw badRequest(`Couldn't undo: ${routeError(res)}`);
  return env.ctx.store.agentActions.update(action.id, { status: 'undone', decidedAt: env.ctx.now() });
}

/** The latest batch of proposals from one coach reply that the user hasn't answered yet. */
export async function pendingActions(ctx: AppContext, actorId: string): Promise<AgentAction[]> {
  const cutoff = ctx.now().getTime() - PENDING_WINDOW_MS;
  const recent = (await ctx.store.agentActions.find({ actorId })).filter((a) => a.status === 'proposed' && a.createdAt.getTime() >= cutoff);
  const latest = Math.max(...recent.map((a) => a.createdAt.getTime()));
  return recent.filter((a) => a.createdAt.getTime() === latest);
}

export async function lastAppliedActions(ctx: AppContext, actorId: string): Promise<AgentAction[]> {
  const applied = (await ctx.store.agentActions.find({ actorId })).filter((a) => a.status === 'applied' && a.undo);
  const latest = Math.max(...applied.map((a) => (a.decidedAt ?? a.createdAt).getTime()));
  return applied.filter((a) => (a.decidedAt ?? a.createdAt).getTime() === latest);
}

/** Public view: no internal data, undo route shown only as "can undo". */
export function actionView(a: AgentAction) {
  return {
    id: a.id, tool: a.tool, summary: a.summary, effect: a.effect, status: a.status, autoApplied: a.autoApplied,
    canUndo: a.status === 'applied' && a.undo !== null, error: a.error, createdAt: a.createdAt.toISOString(),
    decidedAt: a.decidedAt?.toISOString() ?? null, actorId: a.actorId, subjectId: a.subjectId,
  };
}
export type ActionView = ReturnType<typeof actionView>;

/** The user's own log: everything the coach proposed or did for them, newest first. */
export async function myActions(ctx: AppContext, actor: Actor, limit = 100): Promise<ActionView[]> {
  const mine = await ctx.store.agentActions.find({ actorId: actor.id });
  const aboutMe = (await ctx.store.agentActions.find({ subjectId: actor.id })).filter((a) => a.actorId !== actor.id);
  return [...mine, ...aboutMe].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit).map(actionView);
}

/** Trainers see what the coach changed for a member they can access (proposals the member declined are left out). */
export async function memberActions(ctx: AppContext, actor: Actor, memberId: string, limit = 100): Promise<ActionView[]> {
  const member = await ctx.store.users.get(memberId);
  if (!member || !canAccessMember(actor, member)) throw forbidden();
  return (await ctx.store.agentActions.find({ subjectId: memberId }))
    .filter((a) => a.status !== 'rejected' && a.status !== 'expired')
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit).map(actionView);
}

export type { Invoke };
