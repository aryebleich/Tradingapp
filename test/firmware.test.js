// DEV-CYD part 3: the device firmware registry (src/ext/firmware.js) and Admin → Devices → Flash
// (public/pages/devices-admin.js). Admins only; a merged image is checked and hashed on upload; the hash the admin
// pasted must match; the download is the exact bytes with their SHA-256; beta → stable; retire; flash results audited.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { serve } from './client.js';

const FW = await import('../src/ext/firmware.js');
let srv, cookie, member;
const image = (size = 0x30000, seed = 1) => {
  const b = Buffer.alloc(size, 0xff);
  b[0x1000] = 0xe9; b[0x10000] = 0xe9;
  for (let i = 0x10001; i < size; i += 97) b[i] = (i * seed) & 0xff;
  return b;
};
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const req = (path, { method = 'GET', body, type = 'application/json', csrf = true, auth = true } = {}) =>
  fetch(srv.base + '/api/device-firmware' + path, { method, headers: { 'Content-Type': type, ...(csrf ? { 'X-Requested-With': 'qp' } : {}), ...(auth ? { cookie } : {}) }, body });
const upload = (q, buf, opts) => req('?' + new URLSearchParams(q), { method: 'POST', body: buf, type: 'application/octet-stream', ...opts });

before(async () => {
  srv = await serve();
  const r = await fetch(srv.base + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify({ email: 'fw-owner@example.com', password: 'Str0ngPassword' }) });
  cookie = r.headers.get('set-cookie').split(';')[0];
  const { run } = await import('../src/core/db.js');
  await run("UPDATE users SET role = 'admin' WHERE email = 'fw-owner@example.com'"); (await import('../src/core/auth.js')).AUTH_CACHE.clear();
  member = srv.client(); await member.signup('fw-member@example.com');
});
after(() => srv?.close());

test('an image must be a merged ESP32 image that fits the 4 MB flash; the fields are checked', () => {
  assert.equal(FW.checkImage(image()), true);
  assert.throws(() => FW.checkImage(Buffer.alloc(0)), /merged firmware/);
  assert.throws(() => FW.checkImage(Buffer.alloc(0x100)), /too small/);
  const noBoot = image(); noBoot[0x1000] = 0; assert.throws(() => FW.checkImage(noBoot), /no bootloader/);
  const noApp = image(); noApp[0x10000] = 0; assert.throws(() => FW.checkImage(noApp), /no app/);
  assert.throws(() => FW.checkImage(Buffer.alloc(FW.MAX_BYTES + 1)), /4 MB/);
  assert.throws(() => FW.cleanMeta({ variant: 'esp8266', version: '1.0.0' }), /board revision/);
  assert.throws(() => FW.cleanMeta({ variant: 'cyd', channel: 'nightly', version: '1.0.0' }), /beta or stable/);
  assert.throws(() => FW.cleanMeta({ variant: 'cyd', version: '1.0' }), /version/);
  assert.throws(() => FW.cleanMeta({ variant: 'cyd', version: '1.0.0', sha256: 'abc' }), /64 letters/);
  assert.equal(FW.cleanMeta({ variant: 'cyd', version: '0.3.0-beta.1', notes: '<b>x</b>\nok' }).notes, ' b x /b  ok'.trim());
  const r = FW.cleanResult({ result: 'verified', firmware: '3', chip: 'ESP32-D0WD-V3 (revision v3.1)<script>', mac: 'AA:BB:CC:DD:EE:FF', error: 'x'.repeat(500), seconds: 1e9 });
  assert.equal(r.chip.includes('<'), false); assert.equal(r.mac, 'aa:bb:cc:dd:ee:ff'); assert.equal(r.error.length, 200); assert.equal(r.seconds, 3600);
  assert.equal(FW.cleanResult({ result: 'hacked' }).result, 'failed');
});

test('only admins reach the registry; a write needs the CSRF header', async () => {
  assert.equal((await req('', { auth: false })).status, 401);
  assert.equal((await member('/device-firmware')).status, 403, 'a member gets no firmware');
  assert.equal((await member('/device-firmware/flash-log', { result: 'verified' })).status, 403);
  assert.equal((await upload({ variant: 'cyd', version: '0.0.1' }, image(), { csrf: false })).status, 403, 'no CSRF header, no upload');
  const list = await (await req('')).json();
  assert.deepEqual(Object.keys(list.variants), ['cyd', 'cyd2usb']); assert.deepEqual(list.channels, ['beta', 'stable']);
});

test('upload, list, download the exact bytes with their SHA-256, promote to stable, retire', async () => {
  const buf = image(0x40000, 7), h = sha(buf);
  const bad = await upload({ variant: 'cyd', version: '0.2.1', sha256: 'a'.repeat(64) }, buf);
  assert.equal(bad.status, 400); assert.match((await bad.json()).error, /not the one you pasted/);
  const up = await upload({ variant: 'cyd', version: '0.2.1', channel: 'beta', sha256: h, notes: 'first build' }, buf);
  assert.equal(up.status, 200); const f = await up.json();
  assert.equal(f.sha256, h); assert.equal(f.size, buf.length); assert.equal(f.channel, 'beta'); assert.equal(f.image, undefined, 'the list never carries the image');
  assert.equal((await upload({ variant: 'cyd', version: '0.2.1' }, buf)).status, 409, 'a version is never replaced');
  const dl = await req(`/${f.id}/image`);
  assert.equal(dl.status, 200); assert.equal(dl.headers.get('x-firmware-sha256'), h); assert.equal(dl.headers.get('cache-control'), 'no-store');
  assert.equal(sha(Buffer.from(await dl.arrayBuffer())), h, 'the same bytes come back');
  assert.equal((await FW.latestStable('cyd')), undefined, 'nothing stable yet');
  assert.equal((await req(`/${f.id}/channel`, { method: 'POST', body: JSON.stringify({ channel: 'stable' }) })).status, 200);
  assert.equal((await FW.latestStable('cyd')).id, f.id, 'Recover writes the newest stable build');
  assert.equal((await req(`/${f.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await req(`/${f.id}/image`)).status, 404, 'a retired build is not handed out');
  assert.equal((await req(`/${f.id}`, { method: 'DELETE' })).status, 404);
  const log = await req('/flash-log', { method: 'POST', body: JSON.stringify({ firmware: f.id, result: 'verified', chip: 'ESP32-D0WD-V3', mac: '24:0a:c4:00:00:01', seconds: 41 }) });
  assert.equal(log.status, 200);
  const { all } = await import('../src/core/db.js');
  const ev = (await all("SELECT event, detail FROM audit_log WHERE event LIKE 'firmware%' ORDER BY id")).map(a => a.event);
  for (const e of ['firmware_added', 'firmware_channel', 'firmware_retired', 'firmware_flashed']) assert.ok(ev.includes(e), e);
});

test('a damaged stored image is never handed out', async () => {
  const buf = image(0x30000, 3);
  const f = await (await upload({ variant: 'cyd2usb', version: '0.2.2' }, buf)).json();
  const { run } = await import('../src/core/db.js');
  const broken = Buffer.from(buf); broken[0x20000] ^= 0xff;
  await run('UPDATE device_firmware SET image = ? WHERE id = ?', new Uint8Array(broken), f.id);
  const r = await req(`/${f.id}/image`);
  assert.equal(r.status, 500); assert.match((await r.json()).error, /does not match/);
});

test('the Flash page: Web Serial and the vendored esptool-js, SHA-256 before writing and on the read-back, Recover, confirm, audit', () => {
  const page = fs.readFileSync('public/pages/devices-admin.js', 'utf8');
  assert.match(page, /navigator\.serial/); assert.match(page, /import\('\.\.\/vendor\/esptool-js-0\.7\.1\.js'\)/);
  assert.match(page, /crypto\.subtle\.digest\('SHA-256'/);
  assert.match(page, /readFlash\(0, /, 'the board is read back after writing');
  assert.match(page, /flashMode: 'keep', flashFreq: 'keep', flashSize: 'keep'/, 'the image is written unchanged, so the read-back hash can match');
  assert.match(page, /eraseAll: recover/); assert.match(page, /latestStable|channel === 'stable'/);
  assert.match(page, /confirm\(/); assert.match(page, /\/device-firmware\/flash-log/);
  // The vendored library is byte-for-byte the npm release (Apache-2.0, its licence beside it), with no network calls.
  const lib = fs.readFileSync('public/vendor/esptool-js-0.7.1.js');
  assert.equal(sha(lib), 'd6a4b0b7c9b747a7370cfa976164a962f56332d5faa7c3b45cdb95a2a8b1d456');
  assert.ok(fs.existsSync('public/vendor/esptool-js-LICENSE.txt'));
  assert.doesNotMatch(lib.toString(), /fetch\(|XMLHttpRequest|new Function|\beval\(/);
});
