import { describe, expect, it } from 'vitest';
import { createOpenAiClient, ProviderError } from '../src/ai/provider/openai-client.js';

const KEY = 'sk-unit-key';

function client(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const seen: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { c: createOpenAiClient({ baseUrl: 'https://api.example/v1/', apiKey: KEY, timeoutMs: 1000, fetchImpl }), seen };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('openai-compatible client', () => {
  it('lists models with metadata and sends a bearer token', async () => {
    const { c, seen } = client(() => json(200, { object: 'list', data: [{ id: 'Hermes', owned_by: 'combo', context_length: 1000000 }, { bad: true }] }));
    const res = await c.listModels();
    expect(res).toEqual({ supported: true, models: [{ id: 'Hermes', metadata: { owned_by: 'combo', context_length: 1000000 } }] });
    expect(seen[0]!.url).toBe('https://api.example/v1/models');
    expect((seen[0]!.init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
  });

  it('treats 404 / non-list responses as "discovery unsupported"', async () => {
    expect(await client(() => json(404, {})).c.listModels()).toEqual({ supported: false, status: 404 });
    expect(await client(() => json(200, { models: [] })).c.listModels()).toEqual({ supported: false, status: 200 });
  });

  it('raises auth errors on /models', async () => {
    await expect(client(() => json(401, { error: 'API key required for remote API access' })).c.listModels()).rejects.toMatchObject({ status: 401, message: 'API key required for remote API access', retryable: false });
  });

  it('parses chat completions including served model and usage', async () => {
    const { c, seen } = client(() => json(200, { model: 'beam-free', choices: [{ message: { content: 'pong' } }], usage: { prompt_tokens: 612, completion_tokens: 22, total_tokens: 634 } }));
    const res = await c.chat({ model: 'Hermes', messages: [{ role: 'user', content: 'ping' }], maxTokens: 10, temperature: 0.2 });
    expect(res).toEqual({ text: 'pong', servedModel: 'beam-free', usage: { promptTokens: 612, completionTokens: 22, totalTokens: 634 }, status: 200 });
    expect(JSON.parse(String(seen[0]!.init.body))).toMatchObject({ model: 'Hermes', stream: false, max_tokens: 10, temperature: 0.2 });
  });

  it('maps model_not_found to a non-retryable "model unavailable" error', async () => {
    const err = await client(() => json(404, { error: { message: 'No active credentials', code: 'model_not_found' } })).c.chat({ model: 'x', messages: [] }).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.modelUnavailable).toBe(true);
    expect(err.retryable).toBe(false);
  });

  it('marks 5xx/429 as retryable and rejects empty content', async () => {
    expect(await client(() => new Response('oops', { status: 502 })).c.chat({ model: 'x', messages: [] }).catch((e) => e.retryable)).toBe(true);
    expect(await client(() => json(200, { choices: [] })).c.chat({ model: 'x', messages: [] }).catch((e) => e.code)).toBe('bad_response');
  });

  it('reports network failures and timeouts as retryable provider errors', async () => {
    const net = await client(() => { throw new TypeError('fetch failed'); }).c.chat({ model: 'x', messages: [] }).catch((e) => e);
    expect(net).toMatchObject({ code: 'network', retryable: true });
    const timeout = await client(() => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }); }).c.chat({ model: 'x', messages: [] }).catch((e) => e);
    expect(timeout).toMatchObject({ code: 'timeout' });
  });

  it('streams SSE deltas split across chunks and returns the final result', async () => {
    const events = [
      'data: {"model":"beam-free","choices":[{"delta":{"content":"po"}}]}\n\ndata: {"choices":[{"del',
      'ta":{"content":"ng"}}]}\n\n: keep-alive\n\ndata: {"choices":[],"usage":{"prompt_tokens":3,"completion_tokens":1,"total_tokens":4}}\n\ndata: [DONE]\n\n',
    ];
    const body = new ReadableStream({ start(controller) { events.forEach((e) => controller.enqueue(new TextEncoder().encode(e))); controller.close(); } });
    const { c } = client(() => new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    const stream = c.chatStream({ model: 'Hermes', messages: [] });
    const deltas: string[] = [];
    let step = await stream.next();
    while (!step.done) {
      deltas.push(step.value);
      step = await stream.next();
    }
    expect(deltas).toEqual(['po', 'ng']);
    expect(step.value).toEqual({ text: 'pong', servedModel: 'beam-free', usage: { promptTokens: 3, completionTokens: 1, totalTokens: 4 }, status: 200 });
  });

  it('throws when the stream request fails', async () => {
    const stream = client(() => json(404, { error: { code: 'model_not_found' } })).c.chatStream({ model: 'x', messages: [] });
    await expect(stream.next()).rejects.toBeInstanceOf(ProviderError);
  });
});
