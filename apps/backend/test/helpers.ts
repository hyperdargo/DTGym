import type { AiClient, ChatRequest, ChatResult, ClientOptions, ListModelsResult, ToolCall } from '../src/ai/provider/openai-client.js';
import { ProviderError } from '../src/ai/provider/openai-client.js';
import { loadEnv } from '../src/config/env.js';
import type { AppContext } from '../src/core/context.js';
import { buildApp } from '../src/http/app.js';
import { issueToken } from '../src/auth/auth.js';
import { memoryStorage } from '../src/lib/storage.js';
import { seedDemo } from '../src/seed.js';
import { createMemoryStore } from '../src/store/memory.js';

export const TEST_KEY = 'sk-test-0123456789abcdef-SECRET';

export interface FakeProvider {
  models: ListModelsResult;
  /** Per-model behaviour. Missing model → 404 model_not_found (like iAPI). */
  /** A function may return text, or text plus tool calls (the coach agent). */
  behaviour: Record<string, 'ok' | 'down' | 'timeout' | ((req: ChatRequest) => string | FakeReply)>;
  calls: ChatRequest[];
  lastOptions: ClientOptions | null;
}

export interface FakeReply { text: string; toolCalls?: ToolCall[] }

export function fakeProvider(): FakeProvider {
  return {
    models: { supported: true, models: [{ id: 'Hermes', metadata: { owned_by: 'combo' } }, { id: 'backup-model', metadata: {} }] },
    behaviour: { Hermes: 'ok', 'backup-model': 'ok' },
    calls: [],
    lastOptions: null,
  };
}

function fakeClient(fake: FakeProvider): AiClient {
  const respond = (req: ChatRequest): ChatResult => {
    fake.calls.push(req);
    const b = fake.behaviour[req.model];
    if (!b) throw new ProviderError('No active credentials for provider', 404, 'model_not_found', false);
    if (b === 'down') throw new ProviderError('Provider returned HTTP 502', 502, null, true);
    if (b === 'timeout') throw new ProviderError('Provider request timed out', null, 'timeout', true);
    const out = typeof b === 'function' ? b(req) : `ok from ${req.model}`;
    const { text, toolCalls } = typeof out === 'string' ? { text: out, toolCalls: undefined } : out;
    return { text, servedModel: `${req.model}-served`, usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 }, status: 200, ...(toolCalls?.length ? { toolCalls } : {}) };
  };
  return {
    async listModels() {
      return fake.models;
    },
    async chat(req) {
      return respond(req);
    },
    async *chatStream(req) {
      const res = respond(req);
      for (const word of res.text.split(/(?<= )/)) yield word;
      return res;
    },
  };
}

export interface TestCtx {
  ctx: AppContext;
  fake: FakeProvider;
  clock: { now: Date };
  fetchCalls: string[];
  fetchRoutes: Map<string, { status: number; body: unknown }>;
}

/** Monday 2026-11-30 09:00 UTC by default. */
export function makeCtx(overrides: Record<string, string> = {}): TestCtx {
  const fake = fakeProvider();
  const clock = { now: new Date('2026-11-30T09:00:00Z') };
  const fetchCalls: string[] = [];
  const fetchRoutes = new Map<string, { status: number; body: unknown }>();
  const fetchImpl = (async (input: string | URL) => {
    const url = String(input);
    fetchCalls.push(url);
    const match = [...fetchRoutes.entries()].find(([prefix]) => url.startsWith(prefix));
    const route = match?.[1] ?? { status: 404, body: {} };
    return new Response(JSON.stringify(route.body), { status: route.status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const env = loadEnv({
    NODE_ENV: 'test',
    JWT_SECRET: 'test-secret-test-secret-test-secret-123',
    IAPI_API_KEY: TEST_KEY,
    SECRETS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    ...overrides,
  });
  const ctx: AppContext = {
    env,
    store: createMemoryStore(),
    now: () => clock.now,
    createAiClient: (options) => {
      fake.lastOptions = options;
      return fakeClient(fake);
    },
    fetchImpl,
    storage: memoryStorage(),
  };
  return { ctx, fake, clock, fetchCalls, fetchRoutes };
}

export async function seeded(overrides: Record<string, string> = {}) {
  const t = makeCtx(overrides);
  const seed = await seedDemo(t.ctx, 'demo-password-123');
  const member = await t.ctx.store.users.update(seed.member.id, {
    aiSettings: { ...seed.member.aiSettings, consent: { useWorkoutData: true, useProfile: true, useTrainerNotes: true, acceptedNoticeAt: '2026-11-01T00:00:00Z' } },
  });
  return { ...t, ...seed, member };
}

export async function httpApp(overrides: Record<string, string> = {}) {
  const s = await seeded(overrides);
  const app = await buildApp(s.ctx);
  const tokenFor = (user: { id: string; gymId: string; role: 'SUPER_ADMIN' | 'GYM_ADMIN' | 'TRAINER' | 'MEMBER' }) => issueToken(s.ctx, user);
  const auth = async (user: Parameters<typeof tokenFor>[0]) => ({ authorization: `Bearer ${await tokenFor(user)}` });
  /** Roles are read from the store (not the token), so promote in the store. */
  const superAdmin = async () => {
    const u = await s.ctx.store.users.update(s.admin.id, { role: 'SUPER_ADMIN' });
    return auth(u);
  };
  return { ...s, app, auth, superAdmin };
}

export const exerciseId = async (ctx: AppContext, name: string) => {
  const e = await ctx.store.exercises.findOne({ name });
  if (!e) throw new Error(`no exercise ${name}`);
  return e.id;
};
