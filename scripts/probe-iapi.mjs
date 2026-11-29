#!/usr/bin/env node
// Probes the iAPI provider for its real capabilities. Reads the key ONLY from
// process.env.IAPI_API_KEY and never prints it. Output is a JSON capability report.
const BASE = (process.env.IAPI_BASE_URL ?? 'https://route.ankitgupta.com.np/v1').replace(/\/$/, '');
const MODEL = process.env.IAPI_MODEL ?? 'Hermes';
const KEY = process.env.IAPI_API_KEY;
const TIMEOUT_MS = Number(process.env.IAPI_TIMEOUT_MS ?? 60000);

if (!KEY) {
  process.stderr.write('IAPI_API_KEY is not set; aborting probe.\n');
  process.exit(2);
}

const headers = { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' };
const redact = (text) => String(text).split(KEY).join('[REDACTED]');

async function timed(fn) {
  const started = Date.now();
  try {
    const value = await fn();
    return { ok: true, ms: Date.now() - started, ...value };
  } catch (error) {
    return { ok: false, ms: Date.now() - started, error: redact(error?.message ?? error) };
  }
}

async function call(path, init = {}) {
  const res = await fetch(`${BASE}${path}`, { ...init, headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, contentType: res.headers.get('content-type'), json, text: json ? undefined : redact(text.slice(0, 300)) };
}

const chatBody = (stream) => JSON.stringify({
  model: MODEL,
  stream,
  max_tokens: 40,
  messages: [{ role: 'user', content: 'Reply with exactly: pong' }],
});

async function probeStream() {
  const res = await fetch(`${BASE}/chat/completions`, { method: 'POST', headers, body: chatBody(true), signal: AbortSignal.timeout(TIMEOUT_MS) });
  const raw = await res.text();
  const dataLines = raw.split('\n').filter((l) => l.startsWith('data:'));
  const deltas = dataLines
    .map((l) => l.slice(5).trim())
    .filter((d) => d && d !== '[DONE]')
    .map((d) => { try { return JSON.parse(d); } catch { return null; } })
    .filter(Boolean);
  const content = deltas.map((d) => d.choices?.[0]?.delta?.content ?? '').join('');
  return {
    status: res.status,
    contentType: res.headers.get('content-type'),
    sseEvents: dataLines.length,
    endsWithDone: raw.includes('data: [DONE]'),
    content: redact(content.slice(0, 200)),
  };
}

const report = { base: BASE, model: MODEL, probedAt: new Date().toISOString() };

report.models = await timed(async () => {
  const r = await call('/models');
  const ids = Array.isArray(r.json?.data) ? r.json.data.map((m) => m.id) : null;
  const sample = Array.isArray(r.json?.data) ? r.json.data[0] : null;
  return { status: r.status, object: r.json?.object, ids, sampleKeys: sample ? Object.keys(sample) : null, body: ids ? undefined : (r.json ?? r.text) };
});

report.modelById = await timed(async () => {
  const r = await call(`/models/${encodeURIComponent(MODEL)}`);
  return { status: r.status, body: r.json ?? r.text };
});

report.chat = await timed(async () => {
  const r = await call('/chat/completions', { method: 'POST', body: chatBody(false) });
  return {
    status: r.status,
    model: r.json?.model,
    content: r.json?.choices?.[0]?.message?.content,
    finishReason: r.json?.choices?.[0]?.finish_reason,
    usage: r.json?.usage ?? null,
    topKeys: r.json ? Object.keys(r.json) : null,
    body: r.json?.choices ? undefined : (r.json ?? r.text),
  };
});

report.stream = await timed(probeStream);

report.badModel = await timed(async () => {
  const r = await call('/chat/completions', { method: 'POST', body: JSON.stringify({ model: '__nonexistent_model__', messages: [{ role: 'user', content: 'hi' }], max_tokens: 5 }) });
  return { status: r.status, body: r.json ?? r.text };
});

process.stdout.write(`${redact(JSON.stringify(report, null, 2))}\n`);
