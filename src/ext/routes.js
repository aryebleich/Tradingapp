// /api/brokerages: connect and disconnect the other brokerages. accountsFor() lists every account
// the signed-in user can trade (served at /api/accounts for the account pickers in the app).
import express from 'express';
import { extraAlpaca } from '../alpaca/connections.js';
import { audit } from '../core/db.js';
import { requireUser } from '../core/auth.js';
import { getSetting } from '../core/settings.js';
import { EXT, catalog, getExtCred, saveExtCred, removeExtCred, withExt } from './brokers.js';
import { snapAccounts } from './snaptrade.js';
import { finishState } from '../core/connect-state.js';
import { tradingFor } from '../alpaca/connections.js';

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });

// manual: also the accounts where the member confirms every order (SnapTrade, SNAP-01); automations never list them.
export async function accountsFor(userId, { manual = false } = {}) {
  const out = [{ id: 'paper', name: 'Paper account', live: false, connected: true }];
  const t = await tradingFor(userId).catch(() => null);
  out.push({ id: 'alpaca', name: 'Alpaca', live: !!t?.live, connected: !!t });
  for (const x of await extraAlpaca(userId)) out.push({ id: x.id, name: `Alpaca · ${x.label}`, live: x.live, connected: true, role: x.role });
  for (const b of Object.values(EXT)) {
    const c = await getExtCred(userId, b.id);
    out.push({ id: b.id, name: b.name, live: !!c?.live, connected: !!c });
  }
  if (manual) {
    out.push(...await snapAccounts(userId));
    const d = await getSetting(userId, 'defaultAccount', null), x = d && out.find(a => a.id === d && a.connected); if (x) x.isDefault = true; // BROK-01
  }
  return out;
}

export const router = express.Router();
router.use(requireUser);

router.get('/', async (req, res) => {
  const list = await Promise.all(catalog().map(async b => {
    const c = await getExtCred(req.user.id, b.id);
    return { ...b, connected: !!c, live: !!c?.live, account: c ? String(c.accountNumber || c.account || '').slice(-4) : null };
  }));
  res.json(list);
});

// Token brokers: the credentials are checked against the broker before they are stored.
router.post('/:id/connect', async (req, res) => {
  const b = EXT[req.params.id];
  if (!b || b.kind !== 'token') throw bad('Unknown brokerage');
  const c = await b.connect(req.body);
  await saveExtCred(req.user.id, b.id, c);
  await audit(req.user.id, 'brokerage_connected', { broker: b.id, live: c.live }, req.ip);
  res.json({ ok: true, live: c.live });
});

// OAuth brokers: returns the broker's sign-in page.
router.post('/:id/start', async (req, res) => {
  const b = EXT[req.params.id];
  if (!b || b.kind !== 'oauth') throw bad('Unknown brokerage');
  if (!b.enabled()) throw bad(`${b.name} is not set up on this server yet`, 409);
  res.json({ url: await b.startUrl(req.user.id, { sim: !!req.body.sim }) });
});

router.get('/:id/summary', async (req, res) => {
  res.json(await withExt(req.user.id, req.params.id, (b, c, save) => b.summary(c, save)));
});

router.delete('/:id', async (req, res) => {
  if (!EXT[req.params.id]) throw bad('Unknown brokerage');
  await removeExtCred(req.user.id, req.params.id);
  await audit(req.user.id, 'brokerage_disconnected', { broker: req.params.id }, req.ip);
  res.json({ ok: true });
});

// Redirect target after signing in at Schwab or TradeStation (mounted outside /api). A failure goes back as one
// short code; the page has the words (public/pages/brokers.js WHY), so a made-up link can't put its text there.
export async function oauthCallback(req, res) {
  res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer');
  const id = req.path.split('/')[2], b = EXT[id], q = k => (typeof req.query[k] === 'string' ? req.query[k].slice(0, 4000) : '');
  const back = async (why, detail) => {
    console.warn(`${id} sign-in: ${why}${detail ? ` (${detail})` : ''}`);
    if (req.user) await audit(req.user.id, 'brokerage_connect_failed', { broker: id, reason: why }, req.ip).catch(() => {});
    res.redirect('/app#/brokers?error=' + why);
  };
  if (!b || b.kind !== 'oauth') return back('failed');
  const st = await finishState(q('state'), req.user?.id, [id, id + ':sim']);
  if (st.why) return back(st.why);
  if (q('error')) return back(q('error') === 'access_denied' ? 'denied' : 'failed');
  if (!q('code')) return back('failed', 'no code');
  let c;
  try { c = await b.exchange(q('code'), { sim: st.env.endsWith(':sim') }); }
  catch (e) { return back(e.why || (!e.http || e.http >= 500 || e.http === 429 ? 'busy' : 'failed'), e.http ? 'http ' + e.http : e.name); }
  await saveExtCred(st.userId, id, c);
  await audit(st.userId, 'brokerage_connected', { broker: id, live: c.live }, req.ip);
  res.redirect('/app#/brokers?connected=' + id);
}
