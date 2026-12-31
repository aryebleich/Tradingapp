// The Android app download (APPDL-01). The buttons people see point at /download/android on this server: it goes
// to the Google Play listing once ANDROID_PLAY or ANDROID_PLAY_URL is set in Admin → Keys; until then it hands out
// the latest release itself. The release still comes from GitHub (the "Android app" workflow), but the server
// fetches it, checks it against the checksum GitHub publishes, and keeps a copy, so nobody is sent to GitHub and
// the download keeps working while a new release is being made. Admin → Hosting shows and refreshes it.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { audit, dbFile } from './db.js';
import { rateLimit } from './auth.js';

const NAME = 'brightolio.apk', MAX = 150e6, EVERY = 15 * 60e3;
// Next to the database (the server's lasting disk); beside the app when the database is elsewhere.
const dir = () => (dbFile && dbFile !== ':memory:' ? path.resolve(dbFile).replace(/\.\w+$/, '') + '-downloads' : path.resolve('data', 'downloads'));
const bad = (m, status = 502) => Object.assign(new Error(m), { status });
export const playUrl = () => {
  const u = process.env.ANDROID_PLAY_URL || (process.env.ANDROID_PLAY === '1' ? 'https://play.google.com/store/apps/details?id=com.brightolio.app' : '');
  return /^https:\/\/play\.google\.com\//.test(u) ? u : null;
};

let meta = null, busy = null, checkedAt = 0, lastError = null;
async function load() {
  if (meta) return meta;
  try { const m = JSON.parse(await fs.readFile(path.join(dir(), 'android.json'), 'utf8')); await fs.access(path.join(dir(), m.file)); meta = m; } catch { /* no copy yet */ }
  return meta;
}
// Where the newest file is, and what it must look like.
async function latest(get, haveCopy) {
  if (process.env.ANDROID_APK_URL) {
    if (!/^https:\/\//.test(process.env.ANDROID_APK_URL)) throw bad('ANDROID_APK_URL must start with https://');
    return { url: process.env.ANDROID_APK_URL, from: 'ANDROID_APK_URL' };
  }
  const repo = process.env.GITHUB_REPO || 'aryebleich/Tradingapp', tok = process.env.GITHUB_TOKEN;
  const ask = auth => get(`https://api.github.com/repos/${repo}/releases/tags/android-latest`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'app-server', ...auth }, signal: AbortSignal.timeout(15e3) }).catch(() => ({ ok: false, status: 'nothing' }));
  let r = await ask(tok ? { Authorization: `Bearer ${tok}` } : {});
  if (!r.ok && tok) r = await ask({}); // an expired key must not stop updates of a public file
  if (!r.ok) {
    // The list can be refused (GitHub limits anonymous questions per address). A copy from the last 6 hours stays;
    // otherwise take the file from the release's fixed https address, and the next check compares the checksum.
    if (haveCopy) throw bad(`The release list answered ${r.status}`);
    return { url: `https://github.com/${repo}/releases/download/android-latest/${NAME}`, from: 'GitHub release' };
  }
  const d = await r.json(), a = (d.assets || []).find(x => x.name === NAME);
  if (!a) throw bad('The latest release has no Android file yet');
  return { url: a.browser_download_url, from: 'GitHub release', size: a.size, sha: /^sha256:([0-9a-f]{64})$/.exec(a.digest || '')?.[1] || null, builtAt: a.updated_at, build: /build (\d+)/.exec(d.body || '')?.[1] || null, version: /version (\d+\.\d+(?:\.\d+)?)/.exec(d.body || '')?.[1] || null };
}
export function refresh({ get = fetch } = {}) {
  return (busy ||= (async () => {
    try {
      const cur = await load(), l = await latest(get, cur && Date.now() - cur.fetchedAt < 6 * 3600e3);
      if (!(cur && l.sha && cur.sha === l.sha)) {
        const r = await get(l.url, { redirect: 'follow', signal: AbortSignal.timeout(120e3) });
        if (!r.ok) throw bad(`The file answered ${r.status}`);
        if (+r.headers.get('content-length') > MAX) throw bad('The file is too large');
        const b = Buffer.from(await r.arrayBuffer()), sha = crypto.createHash('sha256').update(b).digest('hex');
        // An Android app is a zip file; the size and checksum must be the ones the release names.
        if (b.length > MAX || b.length < 1000 || b.subarray(0, 2).toString() !== 'PK') throw bad('The file is not an Android app');
        if ((l.size && l.size !== b.length) || (l.sha && l.sha !== sha)) throw bad('The file does not match its checksum');
        const file = `brightolio-${sha.slice(0, 16)}.apk`, d = dir(); await fs.mkdir(d, { recursive: true });
        await fs.writeFile(path.join(d, file + '.part'), b); await fs.rename(path.join(d, file + '.part'), path.join(d, file));
        const next = { file, sha, size: b.length, build: l.build || null, version: l.version || null, builtAt: l.builtAt || null, from: l.from, fetchedAt: Date.now() };
        await fs.writeFile(path.join(d, 'android.json'), JSON.stringify(next));
        // The copy before this one stays, for downloads that are still running; older ones go.
        for (const f of await fs.readdir(d)) if (/^brightolio-[0-9a-f]{16}\.apk$/.test(f) && f !== file && f !== cur?.file) await fs.rm(path.join(d, f), { force: true });
        meta = next;
      } else if (l.version && cur.version !== l.version) {
        // The same file, with its version newly named in the release notes: keep the copy, record the version.
        meta = { ...cur, version: l.version, build: l.build || cur.build }; await fs.writeFile(path.join(dir(), 'android.json'), JSON.stringify(meta));
      }
      lastError = null; return meta;
    } catch (e) { lastError = e.message; throw e; } finally { checkedAt = Date.now(); busy = null; }
  })());
}
// The copy to hand out: at once when there is one (a check runs behind it), else fetched now.
async function current() {
  const m = await load();
  if (m) { if (Date.now() - checkedAt > EVERY) refresh().catch(() => {}); return m; }
  if (Date.now() - checkedAt < 30e3 && lastError) return null; // just failed: don't ask again for every visitor
  return refresh().catch(() => null);
}
async function sendApk(req, res) {
  if (!rateLimit('apk:' + req.ip, 60, 3600e3)) return res.status(429).type('text').send('Too many downloads from this address. Try again in an hour.');
  const m = await current();
  if (!m) return res.status(503).set({ 'Retry-After': '60', 'Cache-Control': 'no-store' }).type('html').send('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Android app</title><body style="font-family:system-ui;max-width:32rem;margin:15vh auto;padding:0 16px"><h1>The download is not ready</h1><p>Try again in a minute. Until then, Brightolio works in your phone\'s browser.</p><p><a href="/download/android">Try again</a> · <a href="/app">Open Brightolio</a></p>');
  res.sendFile(m.file, { root: dir(), headers: { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Disposition': `attachment; filename="${NAME}"`, 'Cache-Control': 'no-cache' } });
}
export function mountDownloads(app) {
  app.get('/download/android', (req, res, next) => { const p = playUrl(); if (p) return res.set('Cache-Control', 'no-store').redirect(302, p); sendApk(req, res).catch(next); });
  app.get('/download/brightolio.apk', (req, res, next) => { sendApk(req, res).catch(next); });
}
const status = async () => { const m = await load(); return { play: playUrl(), release: m ? { build: m.build, version: m.version || null, size: m.size, sha: m.sha, builtAt: m.builtAt, fetchedAt: m.fetchedAt, from: m.from } : null, checkedAt: checkedAt || null, error: lastError }; };
// Mounted under /api/admin, which lets only admins in.
export const androidAdminRouter = (() => {
  const r = express.Router();
  r.get('/', async (req, res) => res.json(await status()));
  r.post('/refresh', async (req, res) => {
    if (!rateLimit('apkrefresh:' + req.user.id, 20, 3600e3)) throw bad('Too many checks this hour', 429);
    await refresh().catch(() => {}); await audit(req.user.id, 'android_release_checked', { sha: meta?.sha || null, error: lastError }, req.ip); res.json(await status());
  });
  return r;
})();
