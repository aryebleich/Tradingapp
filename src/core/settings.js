// Small per-user settings (JSON values by key): routing preferences, trading speed bumps,
// lessons finished, the workspace layout, the behavioral sign-in profile.
import { cleanNews } from '../../public/events-core.js';
import { one, run, now } from './db.js';
import { tableCache } from './memo.js';
// Read on nearly every request: cached 60 seconds per user and key (dropped on every write).

const SETTINGS = tableCache({ tables: ['user_settings'] });
export const settingsCache = SETTINGS;
export async function getSetting(userId, k, dflt = null) {
  const r = await SETTINGS.get(`${userId}|${k}`, userId, () => one('SELECT v FROM user_settings WHERE user_id = ? AND k = ?', userId, k));
  if (!r) return dflt;
  try { return JSON.parse(r.v); } catch { return dflt; }
}
export async function setSetting(userId, k, v) {
  await run('INSERT INTO user_settings (user_id, k, v, updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id, k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at', userId, k, JSON.stringify(v), now());
  return v;
}

// Preferences the app saves for itself (workspace layout, calm mode).
import express from 'express';
import { cleanBoards } from '../../public/ws-core.js'; // WS-01: "boards"; "workspace" is the layout before it
import { clean as cleanDisplay } from '../../public/display.js'; // U-09
import { byId } from '../../public/indicators.js';
import { cleanCharts } from '../../public/chart-core.js'; // CH-01: chart templates and layouts
import { cleanOrders } from '../../public/orderprefs.js'; // EXEC-01
import { cleanHome } from '../../public/home-core.js'; // MB-07: the cards on Home, in several layouts
import { requireUser } from './auth.js';
const LANG_CODES = ['en', 'en-plain', 'yi', 'es', 'fr', 'de', 'pt', 'ru', 'he', 'ar', 'zh']; // the languages the app has (public/i18n.js LANGS)
const PREFS = { orders: v => cleanOrders(v), charts: v => cleanCharts(v), home: v => cleanHome(v), news: v => cleanNews(v), display: v => cleanDisplay(v), lang: v => (LANG_CODES.includes(v) ? v : 'en'), boards: v => cleanBoards(v, id => !!byId(id)), workspace: v => (Array.isArray(v) ? v.slice(0, 16).map(p => ({ w: String(p.w || '').slice(0, 20), size: p.size === 2 ? 2 : 1, sym: String(p.sym || '').toUpperCase().slice(0, 12) })) : []), calm: v => !!v,
  // Portfolio numbers: update live, show the change since the last look, or both; hide "Today".
  portfolio: v => ({ mode: ['live', 'since', 'both'].includes(v?.mode) ? v.mode : 'live', hideToday: !!v?.hideToday, ...(v?.onboardHidden ? { onboardHidden: true } : {}) }), // onboardHidden: Home's Get started list hidden for good
  // Chart colors: gain/loss (default), one color, a color the user picks, or colorful (blended states).
  chart: v => ({ mode: ['gainloss', 'one', 'custom', 'colorful'].includes(v?.mode) ? v.mode : 'gainloss', color: /^#[0-9a-f]{6}$/i.test(v?.color || '') ? v.color.toLowerCase() : '#2563eb' }),
  // The value of each account the last time the user looked (for "Since you last looked").
  // prev is what "Since you last looked" compares with; cur is this visit.
  seen: v => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).slice(0, 12).filter(([k, x]) => /^[a-z0-9_-]{1,20}$/.test(k) && Number.isFinite(+x?.equity) && Number.isFinite(+x?.at))
    .map(([k, x]) => [k, { equity: +x.equity, at: +x.at, ...(Number.isFinite(+x.prevEquity) && Number.isFinite(+x.prevAt) && x.prevEquity !== null ? { prevEquity: +x.prevEquity, prevAt: +x.prevAt } : {}) }])) };
const SYNCED = new Set(['boards', 'charts', 'home']);
export const prefsRouter = express.Router();
prefsRouter.use(requireUser);
prefsRouter.get('/:key', async (req, res) => { if (!PREFS[req.params.key]) return res.status(404).json({ error: 'Unknown setting' }); const synced = SYNCED.has(req.params.key), [value, at] = await Promise.all([getSetting(req.user.id, 'pref:' + req.params.key), synced ? (await import('./sync.js')).markOf(req.user.id, 'prefs:' + req.params.key) : 0]); if (synced && at) res.setHeader('X-BO-Sync', `prefs:${req.params.key} ${at}`); res.json({ value, ...(synced ? { at } : {}) }); });
prefsRouter.put('/:key', async (req, res) => { const f = PREFS[req.params.key]; if (!f) return res.status(404).json({ error: 'Unknown setting' });
  // A-10: the latest change wins; what it replaced on another screen is kept and named, so the member can bring it back.
  if (!SYNCED.has(req.params.key)) return res.json({ value: await setSetting(req.user.id, 'pref:' + req.params.key, f(req.body.value)) });
  const v = f(req.body.value), S = await import('./sync.js'), replaced = await S.keepVersion(req, 'prefs:' + req.params.key, { base: req.headers['x-bo-base'] ?? req.body.base }); res.json({ value: await setSetting(req.user.id, 'pref:' + req.params.key, v), ...(replaced ? { replaced } : {}) });
});
