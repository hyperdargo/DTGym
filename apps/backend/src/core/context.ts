import type { AiClient, ClientOptions } from '../ai/provider/openai-client.js';
import type { Env } from '../config/env.js';
import type { Store } from '../store/store.js';

/** Everything services need, injected so tests can swap the clock, store and HTTP. */
export interface AppContext {
  readonly env: Env;
  readonly store: Store;
  readonly now: () => Date;
  readonly createAiClient: (options: ClientOptions) => AiClient;
  readonly fetchImpl: typeof fetch;
  readonly storage: BlobStorage;
}

export interface BlobStorage {
  put(key: string, data: Buffer): Promise<void>;
  size(key: string): Promise<number | null>;
  read(key: string, range?: { start: number; end: number }): Promise<NodeJS.ReadableStream>;
  remove(key: string): Promise<void>;
}
