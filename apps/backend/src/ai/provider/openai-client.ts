// OpenAI-compatible HTTP client. Capabilities verified live against iAPI on 2026-11-28
// (see docs/IAPI_PROBE.md): GET /models, GET /models/{id}, POST /chat/completions, SSE streaming,
// usage reporting, 404 model_not_found for unknown models.

/** A function call the model asked for (OpenAI tool calling, verified live on iAPI 2026-12-01). */
export interface ToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: string; // JSON text, validated by the caller
}

export interface ChatMessageIn {
  readonly role: 'system' | 'user' | 'assistant' | 'tool';
  readonly content: string;
  /** assistant: the calls it made. */
  readonly toolCalls?: readonly ToolCall[];
  /** tool: which call this result answers. */
  readonly toolCallId?: string;
}

export interface ToolSpec {
  readonly type: 'function';
  readonly function: { readonly name: string; readonly description: string; readonly parameters: Readonly<Record<string, unknown>> };
}

export interface ChatRequest {
  readonly model: string;
  readonly messages: readonly ChatMessageIn[];
  readonly maxTokens?: number;
  readonly temperature?: number;
  readonly tools?: readonly ToolSpec[];
}

export interface Usage {
  readonly promptTokens: number | null;
  readonly completionTokens: number | null;
  readonly totalTokens: number | null;
}

export interface ChatResult {
  readonly text: string;
  readonly servedModel: string | null;
  readonly usage: Usage;
  readonly status: number;
  readonly toolCalls?: readonly ToolCall[];
}

export interface ProviderModel {
  readonly id: string;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export type ListModelsResult =
  | { readonly supported: true; readonly models: readonly ProviderModel[] }
  | { readonly supported: false; readonly status: number };

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly status: number | null,
    public readonly code: string | null,
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'ProviderError';
  }

  get modelUnavailable(): boolean {
    return this.code === 'model_not_found' || this.status === 404;
  }
}

export interface ClientOptions {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly timeoutMs: number;
  readonly fetchImpl?: typeof fetch;
}

export interface AiClient {
  listModels(): Promise<ListModelsResult>;
  chat(request: ChatRequest): Promise<ChatResult>;
  chatStream(request: ChatRequest): AsyncGenerator<string, ChatResult>;
}

const toUsage = (raw: unknown): Usage => {
  const u = (raw ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' ? v : null);
  return { promptTokens: num(u.prompt_tokens), completionTokens: num(u.completion_tokens), totalTokens: num(u.total_tokens) };
};

const wireMessage = (m: ChatMessageIn) => {
  if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
  if (m.role === 'assistant' && m.toolCalls?.length) {
    return { role: 'assistant', content: m.content, tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments } })) };
  }
  return { role: m.role, content: m.content };
};

const body = (request: ChatRequest, stream: boolean) =>
  JSON.stringify({
    model: request.model,
    messages: request.messages.map(wireMessage),
    stream,
    ...(request.tools?.length ? { tools: request.tools, tool_choice: 'auto' } : {}),
    ...(request.maxTokens ? { max_tokens: request.maxTokens } : {}),
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
  });

export function createOpenAiClient(options: ClientOptions): AiClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const base = options.baseUrl.replace(/\/$/, '');
  const headers = { authorization: `Bearer ${options.apiKey}`, 'content-type': 'application/json' };

  async function send(path: string, init: RequestInit): Promise<Response> {
    try {
      return await fetchImpl(`${base}${path}`, { ...init, headers, signal: AbortSignal.timeout(options.timeoutMs) });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new ProviderError(timedOut ? 'Provider request timed out' : 'Provider unreachable', null, timedOut ? 'timeout' : 'network', true);
    }
  }

  async function failure(res: Response): Promise<ProviderError> {
    const text = await res.text().catch(() => '');
    let code: string | null = null;
    let message = `Provider returned HTTP ${res.status}`;
    try {
      const json = JSON.parse(text) as { error?: { code?: string; message?: string } | string };
      if (typeof json.error === 'object' && json.error) {
        code = json.error.code ?? null;
        message = json.error.message ?? message;
      } else if (typeof json.error === 'string') {
        message = json.error;
      }
    } catch { /* non-JSON error body */ }
    const retryable = res.status === 429 || res.status >= 500;
    return new ProviderError(message.slice(0, 300), res.status, code, retryable);
  }

  return {
    async listModels() {
      const res = await send('/models', { method: 'GET' });
      if (res.status === 404 || res.status === 405 || res.status === 501) return { supported: false, status: res.status };
      if (!res.ok) throw await failure(res);
      const json = (await res.json()) as { data?: unknown };
      if (!Array.isArray(json.data)) return { supported: false, status: res.status };
      const models = json.data
        .filter((m): m is Record<string, unknown> => typeof m === 'object' && m !== null && typeof (m as { id?: unknown }).id === 'string')
        .map((m) => {
          const { id, ...metadata } = m;
          return { id: id as string, metadata };
        });
      return { supported: true, models };
    },

    async chat(request) {
      const res = await send('/chat/completions', { method: 'POST', body: body(request, false) });
      if (!res.ok) throw await failure(res);
      type RawCall = { id?: string; function?: { name?: string; arguments?: string } };
      const json = (await res.json()) as { model?: string; usage?: unknown; choices?: { message?: { content?: string | null; tool_calls?: RawCall[] } }[] };
      const message = json.choices?.[0]?.message;
      const toolCalls = (message?.tool_calls ?? [])
        .filter((c) => typeof c.function?.name === 'string')
        .map((c, i) => ({ id: c.id ?? `call_${i}`, name: c.function?.name as string, arguments: c.function?.arguments ?? '{}' }));
      const text = message?.content ?? (toolCalls.length > 0 ? '' : undefined);
      if (typeof text !== 'string') throw new ProviderError('Provider response had no message content', res.status, 'bad_response', true);
      return { text, servedModel: json.model ?? null, usage: toUsage(json.usage), status: res.status, ...(toolCalls.length ? { toolCalls } : {}) };
    },

    async *chatStream(request) {
      const res = await send('/chat/completions', { method: 'POST', body: body(request, true) });
      if (!res.ok || !res.body) throw await failure(res);
      const decoder = new TextDecoder();
      let buffer = '';
      let full = '';
      let servedModel: string | null = null;
      let usage: Usage = { promptTokens: null, completionTokens: null, totalTokens: null };
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const data = line.startsWith('data:') ? line.slice(5).trim() : '';
          if (!data || data === '[DONE]') continue;
          const event = safeJson(data);
          if (!event) continue;
          servedModel = (event.model as string | undefined) ?? servedModel;
          if (event.usage) usage = toUsage(event.usage);
          const delta = (event.choices as { delta?: { content?: string } }[] | undefined)?.[0]?.delta?.content;
          if (delta) {
            full += delta;
            yield delta;
          }
        }
      }
      return { text: full, servedModel, usage, status: res.status };
    },
  };
}

function safeJson(text: string): Record<string, unknown> | null {
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}
