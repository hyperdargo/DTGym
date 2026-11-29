#!/usr/bin/env node
// Acceptance 10: verifies that shipped client artifacts (web/admin bundles, Android APKs) and
// client source trees contain no AI key, provider endpoint or server credential.
// Exit code 1 on any finding, 2 if an expected artifact is missing (use --allow-missing to skip).
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export const PATTERNS = [
  { name: 'OpenAI-style secret key', re: /\bsk-[A-Za-z0-9][A-Za-z0-9_-]{15,}/ },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'Private key block', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'Hardcoded bearer token', re: /Bearer\s+[A-Za-z0-9._~+/-]{24,}/ },
  { name: 'Server env var name IAPI_API_KEY', re: /IAPI_API_KEY/ },
  { name: 'Server env var name YOUTUBE_API_KEY', re: /YOUTUBE_API_KEY/ },
  { name: 'Server env var name JWT_SECRET', re: /JWT_SECRET/ },
  { name: 'Server env var name SECRETS_ENCRYPTION_KEY', re: /SECRETS_ENCRYPTION_KEY/ },
  { name: 'AI provider endpoint (clients must only call our backend)', re: /route\.ankitgupta\.com\.np/ },
];

const SECRET_ENV = ['IAPI_API_KEY', 'YOUTUBE_API_KEY', 'JWT_SECRET', 'SECRETS_ENCRYPTION_KEY'];

/** Exact values of live secrets from the scanning environment (never printed). */
export function liveSecretValues(env = process.env) {
  return SECRET_ENV.map((name) => ({ name, value: env[name] ?? '' })).filter((s) => s.value.length >= 8);
}

const TEXT_EXT = new Set(['.js', '.mjs', '.cjs', '.css', '.html', '.json', '.map', '.txt', '.xml', '.kt', '.kts', '.java', '.ts', '.tsx', '.properties', '.toml', '.gradle', '.svg', '.webmanifest', '']);
const BINARY_SCAN_EXT = new Set(['.dex', '.arsc', '.so', '.bin']);

export function scanBuffer(label, buffer, secrets = liveSecretValues()) {
  const text = buffer.toString('latin1');
  const findings = [];
  for (const { name, re } of PATTERNS) if (re.test(text)) findings.push({ file: label, issue: name });
  for (const s of secrets) {
    const utf16 = Buffer.from(s.value, 'utf16le').toString('latin1');
    if (text.includes(s.value) || text.includes(utf16)) findings.push({ file: label, issue: `Live value of ${s.name}` });
  }
  return findings;
}

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (['node_modules', 'build', '.gradle', 'generated'].includes(name) && !dir.endsWith('outputs')) return [];
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

/** Minimal ZIP reader (APK = ZIP). Supports stored and deflated entries. */
export function zipEntries(buffer) {
  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('Not a zip file');
  const count = buffer.readUInt16LE(eocd + 10);
  let ptr = buffer.readUInt32LE(eocd + 16);
  const entries = [];
  for (let i = 0; i < count; i += 1) {
    const method = buffer.readUInt16LE(ptr + 10);
    const compSize = buffer.readUInt32LE(ptr + 20);
    const nameLen = buffer.readUInt16LE(ptr + 28);
    const extraLen = buffer.readUInt16LE(ptr + 30);
    const commentLen = buffer.readUInt16LE(ptr + 32);
    const local = buffer.readUInt32LE(ptr + 42);
    const name = buffer.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    const dataStart = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const raw = buffer.subarray(dataStart, dataStart + compSize);
    entries.push({ name, data: () => (method === 0 ? raw : method === 8 ? inflateRawSync(raw) : Buffer.alloc(0)) });
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

export function scanApk(path, secrets) {
  return zipEntries(readFileSync(path)).flatMap((entry) => {
    const ext = extname(entry.name).toLowerCase();
    if (!TEXT_EXT.has(ext) && !BINARY_SCAN_EXT.has(ext) && !entry.name.endsWith('.dex')) return [];
    return scanBuffer(`${relative(ROOT, path)}!${entry.name}`, entry.data(), secrets);
  });
}

export function scanDir(dir, secrets) {
  return walk(dir).flatMap((file) => (TEXT_EXT.has(extname(file).toLowerCase()) ? scanBuffer(relative(ROOT, file), readFileSync(file), secrets) : []));
}

export function run({ allowMissing = false, root = ROOT } = {}) {
  const secrets = liveSecretValues();
  const bundles = ['apps/web/dist', 'apps/admin/dist'].map((d) => join(root, d));
  const sources = ['apps/web/src', 'apps/admin/src', 'packages/ui-core/src', 'apps/android/app/src/main'].map((d) => join(root, d));
  const apkDir = join(root, 'apps/android/app/build/outputs/apk');
  const apks = walk(apkDir).filter((f) => f.endsWith('.apk'));
  const missing = [...bundles.filter((d) => !existsSync(d)), ...(apks.length ? [] : [apkDir])];
  const findings = [...bundles, ...sources].flatMap((d) => scanDir(d, secrets)).concat(apks.flatMap((a) => scanApk(a, secrets)));
  return { findings, missing, scanned: { bundles: bundles.filter(existsSync).length, apks: apks.length, sources: sources.filter(existsSync).length, liveSecretsChecked: secrets.map((s) => s.name) }, allowMissing };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const result = run({ allowMissing: process.argv.includes('--allow-missing') });
  process.stdout.write(`Scanned ${result.scanned.bundles} web bundle dirs, ${result.scanned.apks} APK(s), ${result.scanned.sources} client source trees. Live secrets checked: ${result.scanned.liveSecretsChecked.join(', ') || 'none set in this environment'}.\n`);
  for (const f of result.findings) process.stdout.write(`FOUND  ${f.issue}  in  ${f.file}\n`);
  for (const m of result.missing) process.stdout.write(`MISSING  ${relative(ROOT, m)} (build it first)\n`);
  if (result.findings.length) process.exit(1);
  if (result.missing.length && !result.allowMissing) process.exit(2);
  process.stdout.write('OK — no credentials or provider endpoints found in client artifacts.\n');
}
