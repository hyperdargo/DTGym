// npm run test:scripts — the release APK guard refuses dev addresses and plain http.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { checkApk, PRODUCTION_BASE, urlProblems } from './apk-url-check.mjs';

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

const LIB_STRINGS = 'http://www.w3.org/2000/svg http://xml.org/sax/features/external-general-entities http://xmlpull.org/v1/doc/features.html';

test('a production APK passes', () => {
  assert.deepEqual(checkApk(zip({ 'classes.dex': `API ${PRODUCTION_BASE} ${LIB_STRINGS}` })), []);
});

test('the 1.4.7 emulator build is refused', () => {
  const problems = checkApk(zip({ 'classes.dex': `API http://10.0.2.2:4000 ${LIB_STRINGS}`, 'classes2.dex': 'x' }));
  assert.ok(problems.some((p) => p.includes('10.0.2.2')));
  assert.ok(problems.some((p) => p.includes('is not compiled in')));
});

test('localhost, loopback and any other plain-http host are refused', () => {
  assert.ok(urlProblems('https://localhost:8443/api').length > 0);
  assert.ok(urlProblems('http://127.0.0.1:4000').length > 0);
  assert.deepEqual(urlProblems('http://gyms.ankitgupta.com.np'), ['plain http: http://gyms.ankitgupta.com.np']);
  assert.deepEqual(urlProblems(LIB_STRINGS), []);
});

test('a zip without dex is not an APK', () => {
  assert.deepEqual(checkApk(zip({ 'README.txt': PRODUCTION_BASE })), ['no classes.dex found: not an Android APK?']);
});
