import { describe, expect, it } from 'vitest';
import { complete } from '../src/ai/provider/gateway.js';
import { getGlobalProvider } from '../src/ai/provider/provider-config.js';
import { summarizeUsage } from '../src/ai/provider/usage.js';
import { httpApp, seeded, TEST_KEY } from './helpers.js';

const msg = [{ role: 'user' as const, content: 'hello' }];

describe('AI gateway', () => {
  it('enforces per-member daily limits and resets the next UTC day', async () => {
    const { ctx, member, clock } = await seeded();
    const p = await getGlobalProvider(ctx);
    await ctx.store.aiProviders.update(p.id, { limits: { ...p.limits, perMemberDailyRequests: 2 } });
    await complete(ctx, { gymId: member.gymId, memberId: member.id, feature: 't', messages: msg });
    await complete(ctx, { gymId: member.gymId, memberId: member.id, feature: 't', messages: msg });
    await expect(complete(ctx, { gymId: member.gymId, memberId: member.id, feature: 't', messages: msg })).rejects.toMatchObject({ statusCode: 429 });
    clock.now = new Date('2026-12-01T00:01:00Z');
    await expect(complete(ctx, { gymId: member.gymId, memberId: member.id, feature: 't', messages: msg })).resolves.toBeTruthy();
  });

  it('enforces the gym/global cap and caches non-personal prompts', async () => {
    const { ctx, member, fake } = await seeded();
    const p = await getGlobalProvider(ctx);
    await ctx.store.aiProviders.update(p.id, { limits: { ...p.limits, dailyRequests: 1 } });
    const first = await complete(ctx, { gymId: member.gymId, memberId: null, feature: 'tip', messages: msg, cacheTtlSec: 60 });
    const second = await complete(ctx, { gymId: member.gymId, memberId: null, feature: 'tip', messages: msg, cacheTtlSec: 60 });
    expect([first.cached, second.cached]).toEqual([false, true]);
    expect(fake.calls).toHaveLength(1);
    await expect(complete(ctx, { gymId: member.gymId, memberId: null, feature: 'x', messages: [{ role: 'user', content: 'other' }] })).rejects.toMatchObject({ statusCode: 429 });
  });

  it('retries transient errors once, then falls back', async () => {
    const { ctx, member, fake } = await seeded();
    const p = await getGlobalProvider(ctx);
    await ctx.store.aiProviders.update(p.id, { fallbackModels: ['backup-model'] });
    fake.behaviour.Hermes = 'down';
    const res = await complete(ctx, { gymId: member.gymId, memberId: member.id, feature: 't', messages: msg });
    expect(res).toMatchObject({ requestedModel: 'backup-model', usedFallback: true });
    expect(fake.calls.map((c) => c.model)).toEqual(['Hermes', 'Hermes', 'backup-model']);
    const stats = summarizeUsage(await ctx.store.aiRequests.find());
    expect(stats).toMatchObject({ requests: 3, failures: 2, fallbackUses: 1, tokens: { total: 15, reported: 1 } });
  });

  it('respects gym-level, member-level and admin switches', async () => {
    const { ctx, member, gym } = await seeded();
    await ctx.store.users.update(member.id, { aiBlocked: true });
    await expect(complete(ctx, { gymId: gym.id, memberId: member.id, feature: 't', messages: msg })).rejects.toThrow(/disabled for your account/);
    await ctx.store.gyms.update(gym.id, { aiEnabled: false });
    await expect(complete(ctx, { gymId: gym.id, memberId: null, feature: 't', messages: msg })).rejects.toThrow(/turned off for this gym/);
  });

  it('reports unconfigured credentials as unavailable', async () => {
    const { ctx, member } = await seeded({ IAPI_API_KEY: '' });
    await expect(complete(ctx, { gymId: member.gymId, memberId: member.id, feature: 't', messages: msg })).rejects.toMatchObject({ code: 'ai_unavailable' });
  });
});

describe('coach HTTP API', () => {
  it('streams chat over SSE and persists history; deletion removes it', async () => {
    const { app, member, auth } = await httpApp();
    const headers = await auth(member);
    const res = await app.inject({ method: 'POST', url: '/api/coach/chat/stream', headers, payload: { message: 'Tips for better sleep?' } });
    expect(res.headers['content-type']).toBe('text/event-stream');
    const events = res.body.split('\n\n').filter(Boolean).map((l) => JSON.parse(l.slice(6)));
    expect(events[0]).toMatchObject({ type: 'meta', source: 'ai' });
    expect(events.filter((e) => e.type === 'delta').map((e) => e.text).join('')).toBe('ok from Hermes');
    const done = events.at(-1);
    expect(done.reply.model.served).toBe('Hermes-served');
    const threads = (await app.inject({ method: 'GET', url: '/api/coach/threads', headers })).json().data;
    expect(threads).toHaveLength(1);
    const messages = (await app.inject({ method: 'GET', url: `/api/coach/threads/${threads[0].id}`, headers })).json().data;
    expect(messages.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant']);
    await app.inject({ method: 'DELETE', url: `/api/coach/threads/${threads[0].id}`, headers });
    expect((await app.inject({ method: 'GET', url: '/api/coach/threads', headers })).json().data).toHaveLength(0);
  });

  it('streams an error event when AI fails mid-request', async () => {
    const { app, member, auth, fake } = await httpApp();
    fake.behaviour = {};
    const res = await app.inject({ method: 'POST', url: '/api/coach/chat/stream', headers: await auth(member), payload: { message: 'hello coach' } });
    expect(res.body).toContain('"type":"error"');
  });

  it('privacy: turning chat history off deletes and stops storing conversations', async () => {
    const { app, member, auth, ctx } = await httpApp();
    const headers = await auth(member);
    await app.inject({ method: 'POST', url: '/api/coach/chat', headers, payload: { message: 'hello coach' } });
    const patched = await app.inject({ method: 'PATCH', url: '/api/me/ai-settings', headers, payload: { chatHistoryEnabled: false } });
    expect(patched.json().data).toMatchObject({ chatHistoryEnabled: false, managedByGym: true });
    expect(patched.json().data).not.toHaveProperty('motivation');
    expect(await ctx.store.chatThreads.find()).toHaveLength(0);
    const reply = (await app.inject({ method: 'POST', url: '/api/coach/chat', headers, payload: { message: 'hello again' } })).json().data;
    expect(reply.threadId).toBeNull();
    expect(await ctx.store.chatMessages.find()).toHaveLength(0);
  });

  it('exposes the privacy notice, suggestions, progress and recommendations endpoints', async () => {
    const { app, member, trainer, auth } = await httpApp();
    const headers = await auth(member);
    expect((await app.inject({ method: 'GET', url: '/api/coach/privacy-notice' })).json().data.text.length).toBeGreaterThan(3);
    expect((await app.inject({ method: 'GET', url: '/api/coach/suggestions' })).json().data).toContain('What should I train today?');
    expect((await app.inject({ method: 'GET', url: '/api/coach/progress?period=month&ai=0', headers })).json().data.period).toBe('month');
    expect((await app.inject({ method: 'POST', url: '/api/coach/recommendations/generate', headers })).statusCode).toBe(200);
    const trainerView = await app.inject({ method: 'GET', url: `/api/coach/recommendations?memberId=${member.id}`, headers: await auth(trainer) });
    expect(trainerView.statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/api/coach/motivation', headers, payload: { trigger: 'morning' } })).json().data.delivered).toBe(true);
  });

  it('rejects unauthenticated and invalid requests', async () => {
    const { app, member, auth } = await httpApp();
    expect((await app.inject({ method: 'POST', url: '/api/coach/chat', payload: { message: 'hi' } })).statusCode).toBe(401);
    const bad = await app.inject({ method: 'POST', url: '/api/coach/chat', headers: await auth(member), payload: { message: '' } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toMatch(/Invalid input/);
  });
});

describe('admin AI management HTTP API', () => {
  it('blocks non-admins and lets gym admins create a per-gym provider with a write-only key', async () => {
    const { app, member, admin, auth, ctx } = await httpApp();
    expect((await app.inject({ method: 'GET', url: '/api/admin/ai/dashboard', headers: await auth(member) })).statusCode).toBe(403);
    const headers = await auth(admin);
    const created = (await app.inject({ method: 'POST', url: '/api/admin/ai/providers', headers, payload: { name: 'Other LLM', baseUrl: 'https://llm.example/v1', activeModel: 'm1' } })).json().data;
    expect(created).toMatchObject({ gymId: admin.gymId, credential: { source: 'encrypted', configured: false, editable: true } });
    const put = await app.inject({ method: 'PUT', url: `/api/admin/ai/providers/${created.id}/credential`, headers, payload: { apiKey: 'sk-other-provider-secret' } });
    expect(put.json().data.credential.configured).toBe(true);
    expect(put.body).not.toContain('sk-other-provider-secret');
    const stored = await ctx.store.aiProviders.get(created.id);
    expect(stored?.encryptedKey).toBeTruthy();
    expect(stored?.encryptedKey).not.toContain('sk-other');
    const dash = await app.inject({ method: 'GET', url: '/api/admin/ai/dashboard', headers });
    expect(dash.json().data.scope).toBe('gym');
    expect(dash.body).not.toContain('sk-other-provider-secret');
    expect(dash.body).not.toContain(TEST_KEY);
  });

  it('gym admins cannot modify the platform provider; validation rejects non-HTTPS endpoints', async () => {
    const { app, admin, auth, superAdmin } = await httpApp();
    const headers = await auth(admin);
    const dash = (await app.inject({ method: 'GET', url: '/api/admin/ai/dashboard', headers })).json().data;
    expect((await app.inject({ method: 'PATCH', url: `/api/admin/ai/providers/${dash.provider.id}`, headers, payload: { timeoutMs: 5000 } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: `/api/admin/ai/providers/${dash.provider.id}/activate`, headers, payload: { model: 'backup-model' } })).statusCode).toBe(403);
    // Read-only checks are allowed for gym admins and never return the key.
    const test = await app.inject({ method: 'POST', url: `/api/admin/ai/providers/${dash.provider.id}/test`, headers, payload: {} });
    expect(test.statusCode).toBe(200);
    expect(test.body).not.toContain(TEST_KEY);
    expect((await app.inject({ method: 'POST', url: `/api/admin/ai/providers/${dash.provider.id}/health`, headers, payload: {} })).statusCode).toBe(200);
    expect(dash.provider.name).toBe('API');
    const sa = await superAdmin();
    expect((await app.inject({ method: 'PATCH', url: `/api/admin/ai/providers/${dash.provider.id}`, headers: sa, payload: { baseUrl: 'http://insecure.example' } })).statusCode).toBe(400);
    const ok = await app.inject({ method: 'PATCH', url: `/api/admin/ai/providers/${dash.provider.id}`, headers: sa, payload: { timeoutMs: 5000, discovery: { enabled: false }, policy: { autoActivate: true }, limits: { perMemberDailyRequests: 10 } } });
    expect(ok.json().data).toMatchObject({ timeoutMs: 5000, discovery: { enabled: false }, policy: { autoActivate: true }, limits: { perMemberDailyRequests: 10, dailyRequests: 5000 } });
    for (const action of ['discover', 'test', 'health']) {
      expect((await app.inject({ method: 'POST', url: `/api/admin/ai/providers/${dash.provider.id}/${action}`, headers: sa, payload: {} })).statusCode).toBe(200);
    }
    expect((await app.inject({ method: 'POST', url: `/api/admin/ai/providers/${dash.provider.id}/activate`, headers: sa, payload: { model: 'backup-model' } })).json().data.activeModel).toBe('backup-model');
  });

  it('can disable AI per gym and per member', async () => {
    const { app, admin, member, auth } = await httpApp();
    const headers = await auth(admin);
    expect((await app.inject({ method: 'PATCH', url: `/api/admin/members/${member.id}/ai`, headers, payload: { aiBlocked: true } })).json().data.aiBlocked).toBe(true);
    const chat = await app.inject({ method: 'POST', url: '/api/coach/chat', headers: await auth(member), payload: { message: 'tips?' } });
    expect(chat.statusCode).toBe(403);
    expect((await app.inject({ method: 'PATCH', url: `/api/admin/gyms/${admin.gymId}/ai`, headers, payload: { aiEnabled: false } })).json().data.aiEnabled).toBe(false);
  });
});
