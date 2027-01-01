// APPDL-01: the Android download comes from this server or Google Play, never from a GitHub link.
import '../server.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { serve } from './client.js';
import { refresh, playUrl } from '../src/core/androidapp.js';

const apk = n => Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(3000, n)]);
const release = (b, over = {}) => async url => /api\.github\.com/.test(url)
  ? Response.json({ body: 'Native app, build 24.', assets: [{ name: 'brightolio.apk', size: b.length, digest: 'sha256:' + crypto.createHash('sha256').update(b).digest('hex'), updated_at: '2026-12-22T02:00:00Z', browser_download_url: 'https://files.example/a.apk', ...over }] })
  : new Response(b);
let srv, base; before(async () => { srv = await serve(); base = srv.url || srv.base; }); after(() => { srv.close(); delete process.env.GITHUB_TOKEN; fs.rmSync(process.env.DB_FILE.replace(/\.db$/, '') + '-downloads', { recursive: true, force: true }); });

test('no public page, app page or README links to a GitHub download', () => {
  const files = [...fs.readdirSync('public').filter(f => /\.(html|js)$/.test(f)).map(f => 'public/' + f), ...fs.readdirSync('public/pages').map(f => 'public/pages/' + f), 'README.md'];
  for (const f of files) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /github\.com\/[^"'\s]*releases/, f);
  for (const f of ['public/index.html', 'public/yi.html']) assert.equal(fs.readFileSync(f, 'utf8').split('/download/android"').length - 1, 2, f);
});

test('the server hands out the checked release itself, and Google Play once it is set', async () => {
  // The release list refuses and there is no copy yet: the file comes from the release's fixed address.
  process.env.GITHUB_TOKEN = 'test-only';
  const seen = []; await refresh({ get: async u => { seen.push(u); return /api\.github/.test(u) ? new Response('', { status: 403 }) : new Response(apk(0)); } });
  assert.equal(seen.length, 3, 'asked with the key, then without it, then the file'); assert.match(seen[2], /^https:\/\/github\.com\/.*\/android-latest\/brightolio\.apk$/);
  const b = apk(1), m = await refresh({ get: release(b) }); assert.equal(m.build, '24');
  // The same file, with the version now named in the release notes: the copy stays and the version is recorded.
  const named = async u => { const r = await release(b)(u); if (!/api\.github\.com/.test(u)) return r; const j = await r.json(); return Response.json({ ...j, body: 'Native Brightolio app, version 4.48.89, build 89.' }); };
  const m2 = await refresh({ get: named }); assert.equal(m2.version, '4.48.89'); assert.equal(m2.build, '89'); assert.equal(m2.file, m.file);
  const back = async u => { const r = await release(b)(u); if (!/api\.github\.com/.test(u)) return r; const j = await r.json(); return Response.json({ ...j, body: 'Native Brightolio app, version 4.40.24, build 24.' }); };
  assert.equal((await refresh({ get: back })).build, '24');
  const get = p => fetch(base + p, { redirect: 'manual' });
  let r = await get('/download/android');
  assert.equal(r.status, 200); assert.equal(r.headers.get('location'), null);
  assert.equal(r.headers.get('content-type'), 'application/vnd.android.package-archive'); assert.match(r.headers.get('content-disposition'), /brightolio\.apk/);
  assert.ok(Buffer.from(await r.arrayBuffer()).equals(b));
  // A wrong checksum, a web page or a failed check never replaces the good copy.
  await assert.rejects(refresh({ get: release(apk(2), { digest: 'sha256:' + 'a'.repeat(64) }) }), /checksum/);
  await assert.rejects(refresh({ get: release(Buffer.alloc(3000, 'x')) }), /not an Android app/);
  await assert.rejects(refresh({ get: async () => new Response('', { status: 503 }) }), /503/);
  assert.ok(Buffer.from(await (await get('/download/brightolio.apk')).arrayBuffer()).equals(b));
  process.env.ANDROID_PLAY = '1';
  try {
    r = await get('/download/android'); assert.equal(r.status, 302); assert.match(r.headers.get('location'), /^https:\/\/play\.google\.com\//);
    assert.equal((await get('/download/brightolio.apk')).status, 200);
    process.env.ANDROID_PLAY_URL = 'https://evil.example/'; assert.equal(playUrl(), null);
  } finally { delete process.env.ANDROID_PLAY; delete process.env.ANDROID_PLAY_URL; }
});

test('the release controls are for admins only', async () => {
  assert.equal((await srv.client()('/admin/android')).status, 401);
  const owner = srv.client(), c = srv.client(); // the first account on an empty site is the owner's
  assert.equal((await owner.signup('apkowner@example.com')).role, 'admin'); assert.equal((await owner('/admin/android')).body.release.build, '24');
  assert.notEqual((await c.signup('apk@example.com')).role, 'admin');
  for (const x of [await c('/admin/android'), await c('/admin/android/refresh', {})]) assert.equal(x.status, 403);
});
