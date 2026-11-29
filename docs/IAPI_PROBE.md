# iAPI live probe — 2026-11-28 (UTC 15:05)

Run with `IAPI_API_KEY=... npm run probe:iapi` (script: `scripts/probe-iapi.mjs`, reads the key
from env only and redacts it from all output).

| Capability | Observed | Notes |
|---|---|---|
| Auth | Bearer token required | No key → `401 {"error":"API key required for remote API access"}` |
| `GET /models` | **Supported**, 200, OpenAI `{"object":"list","data":[...]}` | 103 models listed. Entries have `id, object, owned_by, capabilities, context_length, max_completion_tokens` |
| `GET /models/{id}` | **Supported**, 200 | `Hermes`: `owned_by: "combo"`, context 1,000,000, max completion 65,536, capabilities incl. tools, reasoning, vision |
| `POST /chat/completions` | **Supported**, OpenAI-compatible | ~3.2 s for a tiny prompt |
| Streaming (`stream: true`) | **Supported**, `text/event-stream`, ends with `data: [DONE]` | ~5.7 s |
| Token usage | **Returned** in `usage` (`prompt_tokens`, `completion_tokens`, `total_tokens`, reasoning/cached details, `cost`) | |
| Unknown model | `404`, `error.code = "model_not_found"` | Used to detect "active model unavailable" → fallback |

Important behaviour: `Hermes` is a **routing "combo" model**. The response's `model` field was
`beam-free`, i.e. the provider picks an underlying model per request. The backend therefore stores
both the *requested* model and the *served* model for every request and never assumes they match.
Hermes added ~550 prompt tokens of its own to a one-line prompt; usage limits must count
provider-reported tokens, not local estimates.

## Live integration tests — 2026-11-28

`IAPI_LIVE=1 IAPI_API_KEY=... npx vitest run -c vitest.live.config.ts` (in `apps/backend`) runs
`test/live/iapi.live.test.ts` against the real endpoint through the backend's own client, gateway
and model manager. All 4 passed:

1. Discovery stores the real `/models` list (103 models, incl. `Hermes`).
2. `complete` and `completeStream` return text plus provider-reported usage; the request log
   records requested `Hermes` and the served model separately.
3. With a deliberately bogus active model, the real `404 model_not_found` triggers fallback to
   `Hermes`, and the log marks `usedFallback`.
4. Activating an audio model (`nvidia/parakeet-ctc-1.1b-asr`) is refused after a real test
   request fails; a health check on `Hermes` reports `healthy`.

### Token-budget finding

Hermes spends reasoning tokens before it writes visible output. With `max_tokens: 16` the reply
content was **empty** (all budget used on reasoning), which first made the health check report
`degraded`. The model test now uses `TEST_MAX_TOKENS = 256`, and `maxTokensPerRequest` defaults
to 1200. Admins should not set the per-request cap below ~256 for reasoning models.

Not verified live: the auto-update policy against a *newly published* provider model (nothing
new appeared during testing; covered by fake-provider unit tests only).
