// The coach as an agent: the model calls tools (native function calling), reads run at once,
// writes become proposals the user confirms. Every tool call replays an app route as the user.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { AppContext } from '../../core/context.js';
import type { AgentAction } from '../../store/ai-types.js';
import type { User } from '../../store/types.js';
import { complete } from '../provider/gateway.js';
import type { ChatMessageIn, ToolCall } from '../provider/openai-client.js';
import { applyAction, proposeAction, runRead } from './actions.js';
import { toolByName, toolSpecs, toolsFor } from './registry.js';
import { localToday } from './tools-member.js';
import { ToolError, type ConsentKey, type Invoke, type RouteResult, type ToolEnv } from './types.js';

const MAX_ROUNDS = 4;
const MAX_WRITES_PER_REPLY = 3;
const MAX_TOOL_RESULT_CHARS = 6000;

/** Replays an app route as the user who made `req`: same token, same IP (so the same rate limits). */
export function invokerFor(app: FastifyInstance, req: FastifyRequest): Invoke {
  const authorization = req.headers.authorization ?? '';
  return async (call): Promise<RouteResult> => {
    const res = await app.inject({
      method: call.method, url: call.url, remoteAddress: req.ip,
      headers: { authorization }, ...(call.payload !== undefined ? { payload: call.payload as object } : {}),
    });
    let body: { success?: boolean; data?: unknown; error?: unknown } = {};
    try { body = res.json(); } catch { /* not JSON */ }
    const ok = res.statusCode < 300 && body.success !== false;
    return { status: res.statusCode, ok, data: body.data ?? null, error: ok ? null : String(body.error ?? `HTTP ${res.statusCode}`) };
  };
}

export const AGENT_RULES = [
  'You can act in the app for the signed-in user with the tools provided, but only what that user could do themselves.',
  'Use read tools to look things up instead of guessing.',
  'For any change, call the matching tool. The app then shows the user an Apply card; nothing changes until they tap Apply or say yes.',
  'Never say a change is done unless a tool result has status "applied". When a result says "proposed", tell the user what will change and ask them to tap Apply or say yes.',
  'Make at most three changes per reply. Ask before guessing important details (which day, how much, which member).',
  "Never touch another member's data unless you are their trainer or gym admin and use a trainer tool.",
  'You cannot handle payments, memberships, passwords, email or account changes, or AI provider settings: say so and point to the gym.',
  "Members keep their trainer's plan unchanged: change dates with change_schedule or adjust_day_exercises, not the plan itself.",
].join(' ');

export interface AgentReply {
  readonly text: string;
  readonly actions: readonly AgentAction[];
  readonly model: { readonly requested: string; readonly served: string | null; readonly fallback: boolean };
}

function parseArgs(call: ToolCall): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(call.arguments || '{}');
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    throw new ToolError('The tool arguments were not valid JSON.');
  }
}

const CONSENT_TEXT = { useWorkoutData: 'workout history', useBodyStats: 'body stats and food log' } as const;

/** Reads whose data the member hasn't agreed to share with the AI return a refusal instead. */
async function consentRefusal(env: ToolEnv, key: ConsentKey | undefined, args: Record<string, unknown>, user: User): Promise<{ error: string } | null> {
  if (!key) return null;
  const memberId = typeof args.memberId === 'string' ? args.memberId : user.id;
  const member = memberId === user.id ? user : await env.ctx.store.users.get(memberId);
  if (member?.aiSettings.consent[key] === true) return null;
  const who = memberId === user.id ? 'You have' : 'This member has';
  return { error: `${who} not agreed to share ${CONSENT_TEXT[key]} with the AI coach (Profile → Privacy). Don't guess it.` };
}

/** One tool call → what the model sees next. Writes are proposed (or auto-applied when allowed). */
async function runToolCall(call: ToolCall, env: ToolEnv, user: User, threadId: string | null, actions: AgentAction[]): Promise<unknown> {
  const tool = toolByName(call.name);
  if (!tool || !tool.roles.includes(user.role)) return { error: `There is no tool "${call.name}" for this user.` };
  const parsed = tool.params.safeParse(parseArgs(call));
  if (!parsed.success) return { error: `Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ').slice(0, 300)}` };
  if (tool.effect === 'read') {
    const refusal = await consentRefusal(env, tool.consent, parsed.data as Record<string, unknown>, user);
    return refusal ?? runRead(tool, parsed.data, env);
  }
  if (actions.length >= MAX_WRITES_PER_REPLY) return { error: 'Too many changes in one reply. Ask the user to confirm these first.' };
  const proposed = await proposeAction(tool, parsed.data as Record<string, unknown>, env, threadId);
  const autoApply = tool.effect === 'write' && tool.lowRisk === true && user.aiSettings.agentAutoApply === true;
  const action = autoApply ? await applyAction(env, proposed.id, true) : proposed;
  actions.push(action);
  if (action.status === 'applied') return { status: 'applied', summary: action.summary, undo: action.undo ? 'The user can tap Undo.' : 'Cannot be undone.' };
  if (action.status === 'failed') return { status: 'failed', error: action.error };
  return { status: 'proposed', summary: action.summary, note: 'Waiting for the user to tap Apply or say yes. Not done yet.' };
}

/** Runs the tool loop. `messages` is the coach prompt (system + history + the user's message). */
export async function runAgent(ctx: AppContext, user: User, invoke: Invoke, threadId: string | null, message: string, prompt: readonly ChatMessageIn[]): Promise<AgentReply> {
  const env: ToolEnv = { ctx, actor: { id: user.id, gymId: user.gymId, role: user.role }, invoke, message };
  const tools = toolsFor(user.role);
  const today = await localToday(env);
  const [system, ...rest] = prompt;
  const messages: ChatMessageIn[] = [
    { role: 'system', content: `${system?.content ?? ''} ${AGENT_RULES} Today is ${today.date} (${today.timezone}). The user's role is ${user.role}.` },
    ...rest,
  ];
  const actions: AgentAction[] = [];
  let model = { requested: '', served: null as string | null, fallback: false };
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const res = await complete(ctx, { gymId: user.gymId, memberId: user.id, feature: 'chat', messages, tools: round < MAX_ROUNDS - 1 ? toolSpecs(tools) : [] });
    model = { requested: res.requestedModel, served: res.servedModel, fallback: res.usedFallback };
    if (!res.toolCalls?.length) return { text: res.text.trim() || fallbackText(actions), actions, model };
    messages.push({ role: 'assistant', content: res.text, toolCalls: res.toolCalls });
    for (const call of res.toolCalls) {
      let result: unknown;
      try {
        result = await runToolCall(call, env, user, threadId, actions);
      } catch (error) {
        if (!(error instanceof ToolError) && !(error instanceof Error && 'statusCode' in error)) throw error;
        result = { error: (error as Error).message };
      }
      messages.push({ role: 'tool', toolCallId: call.id, content: JSON.stringify(result ?? null).slice(0, MAX_TOOL_RESULT_CHARS) });
    }
  }
  return { text: fallbackText(actions), actions, model };
}

function fallbackText(actions: readonly AgentAction[]): string {
  if (actions.length === 0) return "Sorry, I couldn't finish that. Could you say it another way?";
  const lines = actions.map((a) => `- ${a.summary}${a.status === 'applied' ? ' (done)' : ''}`);
  const pending = actions.some((a) => a.status === 'proposed');
  return `${pending ? 'Here is what I can change for you:' : 'Done:'}\n\n${lines.join('\n')}${pending ? '\n\nTap **Apply** or say "yes".' : ''}`;
}
