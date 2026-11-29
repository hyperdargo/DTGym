import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run, scanBuffer, zipEntries } from './secret-scan.mjs';

const FAKE_KEY = 'sk-0000aaaa1111bbbb-fake-test';

function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(content));
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

test('detects key patterns, env names, provider URL and live values (incl. UTF-16 in dex)', () => {
  assert.equal(scanBuffer('a.js', Buffer.from(`const k="${FAKE_KEY}"`), []).length, 1);
  assert.ok(scanBuffer('a.js', Buffer.from('fetch("https://route.ankitgupta.com.np/v1")'), []).some((f) => f.issue.includes('endpoint')));
  assert.ok(scanBuffer('a.js', Buffer.from('process.env.IAPI_API_KEY'), []).length > 0);
  const live = [{ name: 'IAPI_API_KEY', value: 'plainvalue123' }];
  assert.ok(scanBuffer('classes.dex', Buffer.from('plainvalue123', 'utf16le'), live).some((f) => f.issue === 'Live value of IAPI_API_KEY'));
  assert.equal(scanBuffer('ok.js', Buffer.from('fetch("/api/coach/chat")'), live).length, 0);
});

test('reads APK (zip) entries and finds planted secrets; clean tree passes', () => {
  const entries = zipEntries(zip({ 'classes.dex': `x${FAKE_KEY}x`, 'res/a.xml': '<a/>' }));
  assert.deepEqual(entries.map((e) => e.name), ['classes.dex', 'res/a.xml']);
  assert.ok(entries[0].data().toString().includes(FAKE_KEY));

  const root = mkdtempSync(join(tmpdir(), 'scan-'));
  for (const d of ['apps/web/dist', 'apps/admin/dist', 'apps/android/app/build/outputs/apk/debug']) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, 'apps/web/dist/index.js'), 'fetch("/api/x")');
  writeFileSync(join(root, 'apps/admin/dist/index.js'), 'ok');
  writeFileSync(join(root, 'apps/android/app/build/outputs/apk/debug/app.apk'), zip({ 'classes.dex': 'clean' }));
  assert.equal(run({ root }).findings.length, 0);
  writeFileSync(join(root, 'apps/android/app/build/outputs/apk/debug/bad.apk'), zip({ 'classes.dex': FAKE_KEY }));
  assert.equal(run({ root }).findings.length, 1);
});
