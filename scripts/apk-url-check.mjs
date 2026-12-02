#!/usr/bin/env node
// Refuses a release APK that would talk to a development server. A release once shipped with the
// emulator address (http://10.0.2.2:4000) baked in, so sign-in and self-update broke on real phones.
//   usage: node scripts/apk-url-check.mjs <app-release.apk> [expected https base URL]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { zipEntries } from './secret-scan.mjs';

export const PRODUCTION_BASE = 'https://gyms.ankitgupta.com.np';

/** Plain-http hosts that only appear as XML namespace / feature ids inside libraries, never fetched. */
const NAMESPACE_HOSTS = new Set(['www.w3.org', 'xml.org', 'xmlpull.org', 'schemas.android.com', 'ns.adobe.com', 'purl.org']);

const DEV_HOST = /\b(10\.0\.2\.2|10\.0\.3\.2|127\.0\.0\.1|0\.0\.0\.0|localhost)\b/;

/** Problems with one dex/resource text; empty when it's fine. */
export function urlProblems(text) {
  const problems = new Set();
  for (const m of text.matchAll(/\b(https?):\/\/([a-zA-Z0-9.-]+)(:\d+)?/g)) {
    const [url, scheme, host] = m;
    if (DEV_HOST.test(host)) problems.add(`development address: ${url}`);
    else if (scheme === 'http' && !NAMESPACE_HOSTS.has(host.toLowerCase())) problems.add(`plain http: ${url}`);
  }
  for (const m of text.matchAll(/\b10\.0\.2\.2(:\d+)?\b/g)) problems.add(`development address: ${m[0]}`);
  return [...problems];
}

/** Checks every dex file in an APK buffer, and that the expected API base is compiled in. */
export function checkApk(buffer, expectedBase = PRODUCTION_BASE) {
  const dex = zipEntries(buffer).filter((e) => /^classes\d*\.dex$/.test(e.name));
  if (dex.length === 0) return ['no classes.dex found: not an Android APK?'];
  const text = dex.map((e) => e.data().toString('latin1')).join('\n');
  const problems = urlProblems(text);
  if (!text.includes(expectedBase)) problems.push(`the API base ${expectedBase} is not compiled in`);
  return problems;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [apk, expected = PRODUCTION_BASE] = process.argv.slice(2);
  if (!apk) { console.error('usage: node scripts/apk-url-check.mjs <apk> [expected base URL]'); process.exit(2); }
  const problems = checkApk(readFileSync(apk), expected);
  if (problems.length) {
    console.error(`REFUSED ${apk}:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  process.stdout.write(`OK: ${apk} talks only to ${expected}\n`);
}
