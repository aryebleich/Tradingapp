// Brightolio web server: JSON API + static single-page app.
import { rankTasks } from './src/admin/setup-tasks.js';
import { setMainAddressReaches, setMainAddressHost } from './src/admin/main-address.js';
import './src/core/fetch-timeout.js'; // a time limit on every outside call (PERFORMANCE.md)
import * as SEO from './src/admin/seo.js';
import { agentsRouter } from './src/ai/agents.js';
import { overviewRouter } from './src/market/overview.js';
import { watchlistsRouter } from './src/market/watchlists.js';
import { syncRouter, syncNotices } from './src/core/sync.js';
import { portfolioRiskRouter } from './src/wealth/portfoliorisk.js';
import { adminUsersRouter } from './src/admin/adminusers.js';
import { retirementRouter, isIra, ACCOUNT_TYPES } from './src/wealth/retirement.js';
import { hostingRouter, isActiveHost, startKeepWarm, startHostingSync, thisHost } from './src/admin/hosting.js';
import { replica, replicaGate, replicaInfo } from './src/admin/replica.js';
import { plainResearchRouter } from './src/market/plainresearch.js';
import express from 'express';
import compression from 'compression';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { vonageAdminRouter, vonageAdmins, pictureRoute, mountVonageHooks } from './src/messaging/vonage.js';
import { telegramAdminRouter, telegramAdmins } from './src/messaging/telegram.js';
import { one, all, run, now, audit, persistentDb, needsHostedDb, schemaReport, dbStats, resetDbStats, dbKind, persistentDisk, dbHealth } from './src/core/db.js';
import { encrypt, hashSecret, verifySecret, safeEqual, publicName } from './src/core/crypto.js';
import * as auth from './src/core/auth.js';
import crypto from 'node:crypto';
import { warmupFor, compile, PRESETS } from './src/trading/engine.js';
import { getBars, getCred, accountSummary, placeOrder, listOrders, portfolioHistory, lastPrice, snapshotEquity, priceInfo, ACCOUNT_IDS } from './src/trading/brokers.js';
import * as QC from './src/trading/quantconnect.js';
import { PLANS, COMPARE, GROWTH_COMPARE, TIERS, TRIAL_DAYS, shownPlans, isPaid, adjustForCashflow, revenueSummary, INSTITUTIONAL } from './src/trading/fees.js';
import { llmEnabled, llmInfo } from './src/ai/llm.js';
import { securityRouter, passkeyLoginRouter, stepUpGuard } from './src/core/security.js';
import { lessonsRouter } from './src/trading/lessons.js';
import { execRouter } from './src/trading/execution.js';
import { marginRouter } from './src/trading/margin.js';
import { setSetting, getSetting } from './src/core/settings.js';
import { prefsRouter } from './src/core/settings.js';
import { longtermRouter } from './src/wealth/longterm.js';
import { cpu } from './src/core/cpu.js';
import { shedMiddleware, recordRoute, countUnhandled, stats as relStats, metricsText, recommendedReplicas, load as relLoad } from './src/core/reliability.js';
import { queueStats, userQueue } from './src/trading/orderqueue.js';
import { booksFor, booksCsv } from './src/wealth/books.js';
import { taxSummary, harvestCandidates, form8949Csv, scheduleD, scheduleDCsv, markToMarket } from './src/wealth/tax.js';
import { buildStrategy } from './src/ai/ai.js';
import { userByPhone, HELP, helpText } from './src/messaging/commands.js';
import { memberReply, smsReply } from './src/messaging/member-text.js';
import { aiEnabled } from './src/ai/assistant.js';
import { startScheduler, assessAllFees, runDueJobs, snapshotAll, nextRunOf, recordRun } from './src/core/scheduler.js';
import { nyAt, nyTime } from './src/core/time.js';
import { planWhen } from './src/trading/schedule-plan.js';
import { advancedOf } from './src/trading/brokers.js';
import { closedDays, addDays } from './src/market/market-calendar.js';
import { startKycEvents } from './src/alpaca/kyc.js';
import { riskRouter } from './src/trading/risk.js';
import { ONE_PLAN, ON_SALE } from './src/billing/sale.js';
import { mountDownloads, playUrl, androidAdminRouter } from './src/core/androidapp.js';
import { insightsRouter } from './src/wealth/insights.js';
import { myBriefRouter } from './src/wealth/mybrief.js';
import { mlRouter, forecastSymbol } from './src/ai/ml.js';
import { chatRouter } from './src/ai/chat.js';
import { scannerRouter } from './src/market/scanner.js';
import { basketsRouter } from './src/trading/baskets.js';
import { fleetRouter, channelHook } from './src/trading/fleet.js';
import { marketRouter } from './src/market/market.js';
import { optionsRouter } from './src/trading/options.js';
import { sentimentRouter } from './src/market/sentiment.js';
import { newsFeedRouter } from './src/market/newsfeed.js';
import * as MAIL from './src/messaging/email.js';
import { valuesRouter } from './src/wealth/values.js';
import { altsRouter } from './src/wealth/alts.js';
import { moneyRouter } from './src/wealth/money.js';
import { trustPublicRouter, trustAdminRouter } from './src/admin/trust.js';
import { luachRouter } from './src/wealth/luach.js';
import { deskRouter } from './src/trading/desk.js';
import { orderCenter } from './src/trading/ordercenter.js';
import { heldRouter } from './src/trading/held.js';
import { fundamentalsRouter } from './src/market/fundamentals.js';
import { instrumentsRouter } from './src/trading/instruments.js';
import { taxRatesRouter } from './src/wealth/taxrates.js';
import { commsAdminRouter, registerCalls, inboundSms } from './src/messaging/comms.js';
import { statScanRouter } from './src/market/statscan.js';
import { searchRouter } from './src/market/search.js';
import { bracketsRouter } from './src/trading/brackets.js';
import { stagingRouter } from './src/trading/staging.js';
import { conditionalRouter } from './src/trading/conditional.js';
import { paperOrdersRouter, place as placePaperOrder, cancelAll as cancelPaperOrders, TYPES as PAPER_TYPES } from './src/trading/paperorders.js';
import { startCheckout } from './src/billing/checkout.js';
import { answer as payAnswer, onPageReady, showsForm, withStripe } from './src/billing/onpage.js'; // PAY-05
import { manageRouter, applyCard } from './src/billing/manage.js'; // PAY-06
import * as PT from './src/messaging/paytexts.js'; // PAY-04
import * as BP from './src/billing/bankpay.js'; // PAY-03
import { creatorsRouter, creatorsAdmin, decide as decideCreator } from './src/billing/creators.js';
import { brokerToolsRouter } from './src/ext/brokertools.js';
import { brokerHubRouter } from './src/ext/brokerhub.js';
import { brokerGuideRouter } from './src/ext/brokerguide.js';
import { toolsAdmin, setTool } from './src/admin/brokertools.js';
import { planRouter } from './src/trading/orderplan.js';
import { journalRouter } from './src/wealth/autojournal.js';
import { watchRouter } from './src/wealth/accountwatch.js';
import { replayRouter } from './src/trading/marketreplay.js';
import { verifiedRouter } from './src/trading/verified.js';
import { telegramRouter, telegramHook } from './src/messaging/telegram-members.js';
import { snapRouter, snapWebhook, snapAdmin } from './src/ext/snaptrade.js';
import { cardRouter, cardWebhook, cardAdmin } from './src/ext/debitcard.js';
import { cardReady } from './src/core/card-gate.js';
import { akoyaRouter, akoyaCallback } from './src/wealth/akoya.js';
import { addonsRouter } from './src/billing/addons.js';
import { altLiveRouter } from './src/trading/altlive.js';
import { briefRouter } from './src/wealth/brief.js';
import { taxPilotRouter } from './src/wealth/taxpilot.js';
import { trioOwnRouter } from './src/trading/levtrio-own.js';
import { router as exportsRouter } from './src/wealth/exports.js';
import { rulesRouter } from './src/trading/rules.js';
import { combinedRouter } from './src/trading/consolidate.js';
import { profilesRouter } from './src/trading/profiles.js';
import { sponsoredRouter } from './src/billing/sponsored.js';
import { investRouter } from './src/wealth/invest.js';
import { startStockCardWarmup, stockRouter } from './src/market/stock.js';
import { ratesRouter } from './src/market/rates.js';
import { diversifyRouter } from './src/wealth/diversify.js';
import { newspicksRouter } from './src/market/newspicks.js';
import { intradayRouter } from './src/market/intraday.js';
import { incomeRouter } from './src/wealth/income.js';
import { divscanRouter } from './src/market/divscan.js';
import { regimeRouter } from './src/market/regime.js';
import { momentumRouter } from './src/market/momentum.js';
import { activeRouter } from './src/trading/active.js';
import { hfofiRouter } from './src/market/hfofilab.js';
import { aiFundsRouter } from './src/ai/aifunds.js';
import { aiTeamRouter } from './src/ai/aiteam.js';
import { aiChatRouter } from './src/aichat/routes.js';
import { equalizeRouter } from './src/trading/equalize.js';
import { filterErrors, listIssues, clearIssues } from './src/core/usererrors.js';
import { bizRouter, publicInvoiceRouter } from './src/business/routes.js';
import { scriptsRouter } from './src/trading/scripts.js';
import { quickbooksRouter, finish as qboFinish } from './src/wealth/quickbooks.js';
import { institutionsRouter } from './src/market/institutions.js';
import { roundupRouter } from './src/wealth/roundup.js';
import { codeRouter } from './src/trading/code.js';
import * as N from './src/messaging/notify.js';
import * as PAY from './src/billing/payments.js';
import { router as alpacaRouter } from './src/routes/alpaca.js';
import { oauthCallback, ConnectError, oauthEnabled, tradingFor } from './src/alpaca/connections.js';
import { brokerEnabled } from './src/alpaca/broker.js';
import { dataEnabled, snapshots as dataSnapshots } from './src/alpaca/data.js';
import { router as googleRouter, appRouter as googleAppRouter, googleEnabled } from './src/core/google.js';
import { ownHosts, publicUrl } from './src/core/origin.js';
import { edgeSecret } from './src/admin/edgesetup.js';
import { router as githubRouter, githubEnabled } from './src/admin/github.js';
import { adminSiteRouter } from './src/admin/admin-site.js';
import * as SE from './src/billing/stripe-events.js';
import { mountCommsWebhooks, commsRouter, commsAdminRouter as smsVoiceAdminRouter } from './src/sms-voice/routes.js';
import { logStripe } from './src/billing/stripe-client.js';
import { toolsRouter, toolsAdminRouter } from './src/tradetools/routes.js';
import { tokensRouter, mcpHandler } from './src/ai/mcp.js';
import { agentRouter } from './src/ai/agentic.js';
import { aiBotsRouter } from './src/ai/aibots.js';
import { aiSignalsRouter } from './src/ai/aisignals.js';
import { intelRouter } from './src/market/intel.js';
import { chartCopilotRouter } from './src/ai/chartcopilot.js';
import { chartDrawingsRouter } from './src/market/chartdrawings.js';
import { aiPlanTable } from './src/ai/aiplans.js';
import { notifyUser as notifyAgentUser } from './src/messaging/notify-user.js';
import { wealthRouter } from './src/wealth/wealth.js';
import { news as alpacaNews } from './src/alpaca/data.js';
import { settings as moneySettings, referralReward, nextMilestone } from './src/billing/revenue.js';
import { nodeStatus } from './src/core/runtime-check.js';
import { loadSite, freshSite, applySavedEnv, adviserFor, normalizePhone, siteGet, siteSet, markRemoved } from './src/admin/site.js';
import { version } from './src/billing/upgrades.js';
import { statementRouter } from './src/wealth/statement.js';
import { router as signalsRouter, receive as receiveSignal } from './src/trading/signals.js';
import { router as strategiesRouter } from './src/rotation/routes.js';
import { playbooksRouter } from './src/trading/playbooks.js';
import { keysRouter as apiKeysRouter, v1Router } from './src/core/apiv1.js';
import { router as pairsRouter } from './src/trading/pairs.js';
import { liveRouter as livePairsRouter } from './src/trading/pairslive.js';
import { statArbRouter } from './src/trading/statarb.js';
import { registerHotline } from './src/messaging/hotline.js';
import * as AIX from './src/ai/aiaccess.js';
import { eventsRouter } from './src/market/events.js';
import * as CR from './src/billing/credits.js';
import { router as sp500Router } from './src/market/sp500.js';
import { router as extRouter, oauthCallback as extOauthCallback, accountsFor } from './src/ext/routes.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// The site's address is required in production (src/core/origin.js): without it, stop here with the reason.
{ const why = (await import('./src/core/origin.js')).missingPublicUrl(); if (why) { console.error(why); process.exit(1); } }
const PUBLIC_URL = (process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '');
// Node.js must carry the latest security fixes (security/node-floor.json). In production an
// unpatched runtime refuses to start, so a deploy on it fails its health check and the previous,
// patched one keeps serving. ALLOW_UNPATCHED_NODE=1 overrides this in an emergency.
const runtime = nodeStatus();
if (!runtime.ok) {
  console.error(`SECURITY: Node.js ${runtime.version} is older than the patched release ${runtime.min}. Update Node.js (the Dockerfile's base image, then deploy again) and redeploy.`);
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_UNPATCHED_NODE !== '1' && (process.argv[1] === fileURLToPath(import.meta.url) || process.env.QP_START === '1')) process.exit(1);
}
if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
  console.error('SECURITY: NODE_TLS_REJECT_UNAUTHORIZED=0 turns off HTTPS certificate checks. Remove it.');
  if (process.env.NODE_ENV === 'production' && process.argv[1] === fileURLToPath(import.meta.url)) process.exit(1);
}
// Site settings (admins, business mode, keys saved in Admin) load before the first request.
await loadSite().catch(e => console.warn('site settings', e.message));
await applySavedEnv();
await auth.retireOwner().catch(e => console.warn('admins:', e.message));
// The key store (Admin → Keys): encrypted in the database, read first by secret(), live in every worker.
await (await import('./src/core/keystore.js')).initKeystore().catch(e => console.warn('key store:', e.message));
// Prices the owner entered in Admin → Prices (src/billing/prices.js); nothing is priced until then.
await (await import('./src/billing/prices.js')).loadPrices(true).catch(e => console.warn('prices:', e.message));
export const app = express();
app.set('trust proxy', 1);
// Behind the Cloudflare edge (edge/worker.js) every request comes from Cloudflare: the edge passes
// the visitor's own address, signed with EDGE_SECRET, so rate limits and the security log see the
// real visitor. Without the secret the header is ignored (nobody can fake their address).
// The edge also passes the public address the visitor used (e.g. app.brightolio.com), so sign-in
// return addresses and redirects use it rather than the server's own name.
app.use((req, res, next) => {
  const sec = edgeSecret(), ip = req.headers['x-edge-client-ip'];
  if (sec && req.headers['x-edge-secret'] && safeEqual(String(req.headers['x-edge-secret']), sec)) {
    if (ip && /^[0-9a-f:.]{3,45}$/i.test(String(ip))) Object.defineProperty(req, 'ip', { value: String(ip), configurable: true });
    // x-edge-host first: Caddy on the Oracle server replaces X-Forwarded-Host with its own name.
    const fh = String(req.headers['x-edge-host'] || req.headers['x-forwarded-host'] || '').toLowerCase();
    if (/^[a-z0-9.-]+(:\d+)?$/.test(fh)) req.headers.host = fh;
    req.viaEdge = true;
  }
  next();
});
// Is this request's edge secret the right one? A forwarder asks before it passes the main address here
// (a forwarder in front of this server, such as the Cloudflare edge); the answer is only yes or no.
const BOOT_ID = crypto.randomBytes(8).toString('hex');
app.get('/internal/edge-check', (req, res) => res.json({ trusted: req.viaEdge === true, host: req.viaEdge ? req.headers.host : null, boot: BOOT_ID, hostId: thisHost() }));
// The one-address redirect below is on only while PUBLIC_URL really reaches this app (its edge-check
// answers with this process's id): if the main address pointed anywhere else, redirecting there could
// send visitors round in a loop. Checked at start and every 5 minutes.
let mainReachesUs = false;
const publishReaches = () => setMainAddressReaches(mainReachesUs);
const checkMain = async () => {
  // Also notes which server answered (hostId): another server answering means the site moved away
  // from this one (a failover), and then this server runs no jobs (hosting.js isActiveHost). When no
  // answer can be read, the last known answer stands.
  try {
    const u = new URL(process.env.PUBLIC_URL); if (u.protocol !== 'https:') return (mainReachesUs = false);
    const r = await fetch(u.origin + '/internal/edge-check', { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Brightolio-self-check' } });
    const j = r.ok ? await r.json().catch(() => ({})) : {};
    mainReachesUs = r.ok && j.boot === BOOT_ID;
    if (r.ok) setMainAddressHost(j.hostId || null);
  } catch { mainReachesUs = false; }
  publishReaches();
  return mainReachesUs;
};
export const mainAddressCheck = checkMain;
export const setMainReaches = v => { mainReachesUs = v === true; publishReaches(); }; // for the tests
// One address for the site (PUBLIC_URL, e.g. https://app.brightolio.com): a page asked for on any of
// the server's other addresses (its sslip.io address, an old link) gets a 301 to the same path there,
// so sign-in with Google (registered for that address only), cookies and links all use one address.
// Not redirected: health checks and the workflows' /internal calls, this computer, and anything but
// GET/HEAD (a form post or an app's API call must not be turned into a GET). CANONICAL_REDIRECT=0 turns it off.
const canonicalHost = () => { try { return new URL(process.env.PUBLIC_URL).host.toLowerCase(); } catch { return null; } };
app.use((req, res, next) => {
  const want = canonicalHost(), host = String(req.get('host') || '').toLowerCase();
  if (!want || process.env.CANONICAL_REDIRECT === '0' || !host || host === want || !mainReachesUs) return next();
  // A request from a forwarder whose secret did not match: never redirected (it would come back here).
  if (req.headers['x-edge-secret'] && !req.viaEdge) return next();
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) || !/^https:/.test(process.env.PUBLIC_URL)) return next();
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  // Health, the server's own calls, webhooks and sign-in returns keep working on every address (their registered URLs move to PUBLIC_URL).
  if (/^\/(healthz|readyz|internal|metrics|hook|webhooks|api\/webhooks|api\/v1\/hook|twilio|oauth)(\/|$)/.test(req.path)) return next();
  // The load test runs against this server's own address with its CRON_SECRET (never a visitor).
  if (req.headers['x-qp-loadtest'] && process.env.CRON_SECRET && safeEqual(String(req.headers['x-qp-loadtest']), process.env.CRON_SECRET)) return next();
  res.redirect(301, process.env.PUBLIC_URL.replace(/\/+$/, '') + req.originalUrl);
});
app.disable('x-powered-by');
// The backup server (REPLICA=1) answers health checks and the workflows only; every visitor is pointed
// at the site (src/admin/replica.js).
app.use(replicaGate);
// Server-Sent Events must not be buffered by compression.
app.use(compression({ filter: (req, res) => !String(req.headers.accept).includes('text/event-stream') && compression.filter(req, res) }));

// Minimal access log (no query strings: reset/verify tokens live in the URL fragment, but be safe).
app.use((req, res, next) => {
  const t = Date.now();
  const url = req.originalUrl.split('?')[0].replace(/^\/hook\/.*/, '/hook/[secret]');
  res.on('finish', () => { const ms = Date.now() - t; console.log(`${req.method} ${url} ${res.statusCode} ${ms}ms`); if (url.startsWith('/api/')) recordRoute(req.method, url, ms); });
  next();
});

// Load shedding: under heavy load, optional work is refused first so trading stays responsive.
app.use(shedMiddleware);
// Readiness for Kubernetes: a replica above 95% load stops taking new traffic until it recovers.
app.get('/readyz', (req, res) => (relLoad() >= 0.95 ? res.status(503).json({ ready: false, load: relLoad() }) : res.json({ ready: true, load: +relLoad().toFixed(3) })));
// Prometheus metrics (load, in-flight, shed requests, breakers, recommended replicas, order queue).
app.get('/metrics', async (req, res) => {
  const tok = process.env.METRICS_TOKEN;
  if (tok && !safeEqual(req.headers.authorization || '', `Bearer ${tok}`)) return res.status(401).end();
  const q = await queueStats().catch(() => ({}));
  res.type('text/plain; version=0.0.4').send(metricsText({ qp_order_queue_pending: q.pending || 0, qp_order_queue_oldest_sec: q.oldestPendingSec || 0 }));
});
// Capacity planner for the predictive scaler (deploy/k8s/predictive-scaler.yaml).
app.get('/internal/capacity', (req, res) => {
  const tok = process.env.METRICS_TOKEN;
  if (tok && !safeEqual(req.headers.authorization || '', `Bearer ${tok}`)) return res.status(401).end();
  res.json(recommendedReplicas());
});
// Where to report a security problem (RFC 9116, SEC-28).
app.get('/.well-known/security.txt', (req, res) => { const base = (process.env.PUBLIC_URL || 'https://app.brightolio.com').replace(/\/$/, ''); res.type('text/plain').send(`Contact: ${base}/contact\nExpires: ${new Date(Date.now() + 180 * 864e5).toISOString()}\nPreferred-Languages: en, yi\nCanonical: ${base}/.well-known/security.txt\n`); });
// Android app: Digital Asset Links (the app opens the site without a browser address bar) and the
// download (Google Play, or the latest release from this server: src/core/androidapp.js).
app.get('/.well-known/assetlinks.json', async (req, res) => {
  const fs = await import('node:fs/promises');
  const fp = (process.env.ANDROID_CERT_SHA256 || (await fs.readFile(new URL('./android/cert-sha256.txt', import.meta.url), 'utf8').catch(() => ''))).trim();
  res.json(fp ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'com.brightolio.app', sha256_cert_fingerprints: fp.split(/[\s,]+/).filter(Boolean) } }] : []);
});
mountDownloads(app);

// A short address for the server setup script (typed by hand on a new server): curl -L <site>/vm.sh
app.get('/vm.sh', (req, res) => res.redirect(302, 'https://raw.githubusercontent.com/aryebleich/Tradingapp/main/deploy/vm/setup.sh'));
// Paper stays paper and live stays live: checked by the deploy workflow after every push.
app.get('/healthz/routing', async (req, res) => { const { routingReport } = await import('./src/trading/routingcheck.js'); const r = routingReport(); res.status(r.ok ? 200 : 500).json(r); });
// Company logos next to tickers (served from this site; see src/market/logos.js).
(await import('./src/market/logos.js')).logoRoute(app);
const hostId = () => process.env.HOST_ID || (process.env.NODE_ENV === 'production' ? 'unknown' : 'local');
app.get('/healthz', (req, res) => {
  const d = dbHealth();
  // host: which server answered (its HOST_ID, not a secret), so outside checks can see the site is served by Oracle.
  res.json({ ok: true, host: hostId(), time: new Date().toISOString(), database: { kind: dbKind(), ok: d.ok, lastOkAt: d.okAt, lastErrorAt: d.errAt }, ...(replica() ? { replica: replicaInfo() || { copiedAt: null } } : {}) });
});
// /healthz says the server process answers; it runs no query (a check that reads spends database
// reads, and a restart would not fix a database outage). The database part is what the app's own
// statements saw last. /healthz/full does query the database.
// /healthz/full is the production check: lasting database, complete schema and paper/live
// routing, all at once (run by the deploy workflow after every push). Names only, never secrets.
app.get('/healthz/full', async (req, res) => {
  const { routingReport } = await import('./src/trading/routingcheck.js');
  const problems = [];
  let reachable = false, schema = null;
  try { await one('SELECT 1 AS ok'); reachable = true; } catch { problems.push('The database does not answer.'); }
  if (!persistentDb && needsHostedDb()) problems.push('DATABASE_URL is not set and PERSISTENT_DISK is not 1: accounts and trading data are kept in a local file that is lost on restart.');
  if (reachable) {
    schema = await schemaReport().catch(e => ({ ok: false, error: e.message }));
    if (schema.missingColumns?.length) problems.push(`Database columns missing after migrations: ${schema.missingColumns.join(', ')}.`);
    if (schema.failedMigrations) problems.push(`${schema.failedMigrations} database migration(s) failed at start (see the server log).`);
    if (schema.error) problems.push('The schema check could not run: ' + schema.error);
  }
  const routing = routingReport();
  problems.push(...routing.problems);
  res.status(problems.length ? 500 : 200).json({
    ok: !problems.length, commit: routing.commit, checkedAt: new Date().toISOString(),
    database: { reachable, kind: dbKind(), lasting: persistentDb, persistentDisk: persistentDisk(), schemaOk: !!schema?.ok, checkedColumns: schema?.checkedColumns ?? null },
    routing: { ok: routing.ok, alpacaPaper: routing.paper.alpacaPaper, alpacaLive: routing.live.alpacaLive },
    problems,
  });
});

// Free hosts sleep idle apps, so a GitHub Actions cron calls this to run due jobs.
// Maintenance on or off, for the migration workflow (the same CRON_SECRET as the tick). It works while
// the database refuses reads: the switch is kept in memory first.
app.post('/internal/maintenance', express.json(), async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.authorization || '', `Bearer ${secret}`)) return res.status(401).json({ error: 'unauthorized' });
  const M = await import('./src/admin/maintenance.js');
  res.json(await M.setMaintenance(req.body?.on === true, req.body?.reason || 'migration'));
});
app.get('/internal/maintenance', async (req, res) => res.json((await import('./src/admin/maintenance.js')).maintenance()));
// The migration workflow's other calls (deploy/vm, .github/workflows/oracle-migrate.yml), all behind
// CRON_SECRET and none returning a secret value:
//   POST /internal/standby {on}            this server stops (or resumes) running jobs (until the
//                                          next restart; STANDBY=1 in the server .env makes it last)
//   POST /internal/hosting {servers, active} register servers in this server's own database
//   POST /internal/hosting/activate {id}   the switch (edge or DNS when set up), as Admin → Hosting
//   GET  /internal/verify                  database, schema, row counts, credentials open, maintenance
//   POST /internal/backup                  one backup now
const internalAuth = (req, res, next) => { const secret = process.env.CRON_SECRET; if (!secret || !safeEqual(req.headers.authorization || '', `Bearer ${secret}`)) return res.status(401).json({ error: 'unauthorized' }); next(); };
// The AI loop (.github/workflows/ai-loop.yml) asks before each automatic run whether that assistant may
// run (its cap; $0 by default for per-use billing) and records the run afterwards (src/ai/ai-loop.js).
app.get('/internal/ai-loop/budget', internalAuth, async (req, res) => res.json((await import('./src/ai/ai-loop.js')).budget()));
app.post('/internal/ai-loop/run', express.json(), internalAuth, async (req, res) => {
  try { res.json(await (await import('./src/ai/ai-loop.js')).recordRun(req.body || {})); } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});
// The owner's "Ask AI" requests for the ai-requests workflow (src/ai/ai-requests.js): the list, and the statuses back.
app.get('/internal/ai-requests', internalAuth, async (req, res) => { const Q = await import('./src/ai/ai-requests.js'); res.json({ requests: (await Q.listRequests()).map(r => ({ id: r.id, text: r.text, at: r.at })) }); });
app.post('/internal/ai-requests/status', express.json({ limit: '200kb' }), internalAuth, async (req, res) => { try { res.json(await (await import('./src/ai/ai-requests.js')).applyStatuses(req.body?.statuses)); } catch (e) { res.status(500).json({ error: 'could not save the statuses' }); } });
app.post('/internal/standby', express.json(), internalAuth, async (req, res) => {
  const on = req.body?.on !== false;
  if (on) process.env.STANDBY = '1'; else delete process.env.STANDBY;
  let saved = 'memory only (until the next restart)';
  res.json({ host: thisHost(), standby: on, saved });
});
app.post('/internal/hosting', express.json(), internalAuth, async (req, res) => {
  const H = await import('./src/admin/hosting.js'), c = H.hostingConfig();
  const list = (Array.isArray(req.body?.servers) ? req.body.servers : []).filter(x => /^[a-z0-9-]{2,30}$/.test(x?.id || '') && H.KINDS[x.kind] && /^https:\/\/[a-z0-9.-]+$/i.test(x.url || ''));
  const servers = [...c.servers.filter(x => !list.some(y => y.id === x.id)), ...list.map(x => ({ id: x.id, name: String(x.name || H.KINDS[x.kind].name).slice(0, 40), kind: x.kind, url: x.url, hook: c.servers.find(y => y.id === x.id)?.hook || null, added: Date.now() }))];
  await H.saveHosting({ ...c, servers, active: req.body?.active && servers.some(x => x.id === req.body.active) ? req.body.active : c.active });
  res.json({ servers: servers.map(x => x.id), active: H.hostingConfig().active, thisHostActive: H.isActiveHost() });
});
app.post('/internal/hosting/activate', express.json(), internalAuth, async (req, res) => {
  const H = await import('./src/admin/hosting.js');
  try { res.json(await H.switchTo(String(req.body?.id || ''))); } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});
app.get('/internal/verify', internalAuth, async (req, res) => {
  const A = await import('./src/admin/server-admin.js'), M = await import('./src/admin/maintenance.js'), H = await import('./src/admin/hosting.js');
  const out = { host: thisHost(), active: H.isActiveHost(), standby: H.standby(), maintenance: M.maintenance(), database: {}, problems: [] };
  try {
    const d = await A.databaseStatus(); out.database = { kind: d.kind, bytes: d.bytes, persistentDisk: d.persistentDisk, tables: d.sizes.tables.length, counts: Object.fromEntries(d.sizes.tables.map(t => [t.name, t.rows])), backups: { last: d.backups.last || null, offsite: d.backups.offsite } };
    const sch = await schemaReport(); out.schema = { ok: sch.ok, checkedColumns: sch.checkedColumns, missingColumns: sch.missingColumns, failedMigrations: sch.failedMigrations };
    if (!sch.ok) out.problems.push('schema: ' + (sch.missingColumns || []).join(', '));
    out.credentials = await A.credentialCheck(); if (!out.credentials.ok) out.problems.push('stored credentials do not open with this ENCRYPTION_KEY');
    out.users = Number((await one('SELECT COUNT(*) AS n FROM users')).n);
    if (!out.users) out.problems.push('no users in the database');
  } catch (e) { out.problems.push('database: ' + e.message); }
  out.keys = A.keyReport().missingRequired; if (out.keys.length) out.problems.push('missing settings: ' + out.keys.join(', '));
  out.ok = !out.problems.length; res.status(out.ok ? 200 : 500).json(out);
});
// A paper trade end to end (buy 1 SPY, sell 1 SPY) by a check account made here directly in the
// database: its address is on the reserved .invalid domain and no welcome email is sent. Paper
// orders never reach a broker.
app.post('/internal/check-trade', internalAuth, async (req, res) => {
  const email = 'paper-check@brightolio.invalid';
  try {
    let u = await one('SELECT id FROM users WHERE email = ?', email);
    if (!u) { await run("INSERT INTO users (email, pass_hash, role, plan, created_at, password_set) VALUES (?, ?, 'user', 'free', ?, 0)", email, 'disabled:' + Date.now(), now()); u = await one('SELECT id FROM users WHERE email = ?', email); }
    await run('INSERT OR IGNORE INTO paper_accounts (user_id, cash, start_cash) VALUES (?, 100000, 100000)', u.id);
    const { placeOrder } = await import('./src/trading/brokers.js'), out = {};
    for (const side of ['buy', 'sell']) { const r = await placeOrder(u.id, 'paper', { symbol: 'SPY', side, qty: 1, type: 'market' }, 'check'); out[side] = { status: r.status || 'ok', price: r.fill_price ?? r.price ?? null }; }
    res.json({ ok: true, ...out });
  } catch (e) { res.status(e.status || 500).json({ ok: false, error: e.message }); }
});
// The load test (PERFORMANCE.md, .github/workflows/load-test.yml, CRON_SECRET): a session for one
// paper-only test account on the reserved .invalid domain (made in the database, no email), with
// a paper position or two so the pages have something to show. The load test only reads.
app.post('/internal/loadtest-session', internalAuth, async (req, res) => {
  const email = 'load-test@brightolio.invalid';
  let u = await one('SELECT id FROM users WHERE email = ?', email);
  if (!u) { await run("INSERT INTO users (email, pass_hash, role, plan, created_at, password_set) VALUES (?, ?, 'user', 'free', ?, 0)", email, 'disabled:' + Date.now(), now()); u = await one('SELECT id FROM users WHERE email = ?', email); }
  await run('INSERT OR IGNORE INTO paper_accounts (user_id, cash, start_cash) VALUES (?, 100000, 100000)', u.id);
  const { createSession } = await import('./src/core/auth.js');
  await createSession(res, req, u.id, false);
  res.json({ ok: true, cookie: 'qp_sid=' + res.locals.sessionToken });
});
// Load diagnosis (CRON_SECRET): the load and its three parts, the V8 heap and its real limit, the
// event-loop delay, requests in flight, the last refused requests and the process memory.
app.get('/internal/load', internalAuth, async (req, res) => {
  const R = await import('./src/core/reliability.js'), v8 = await import('node:v8'), { monitorEventLoopDelay } = await import('node:perf_hooks');
  const h = monitorEventLoopDelay({ resolution: 10 }); h.enable(); await new Promise(r => setTimeout(r, 2000)); h.disable();
  const hs = v8.getHeapStatistics(), mb = n => Math.round(n / 1048576), m = process.memoryUsage();
  res.json({ at: new Date().toISOString(), stats: (({ breakers, ...x }) => x)(R.stats()), parts: R.loadParts(),
    lagNow2s: { p50: +(h.percentile(50) / 1e6).toFixed(1), p90: +(h.percentile(90) / 1e6).toFixed(1), p99: +(h.percentile(99) / 1e6).toFixed(1), max: +(h.max / 1e6).toFixed(1) },
    heap: { usedMb: mb(hs.used_heap_size), totalMb: mb(hs.total_heap_size), limitMb: mb(hs.heap_size_limit) }, rssMb: mb(m.rss), externalMb: mb(m.external), arrayBuffersMb: mb(m.arrayBuffers),
    nodeOptions: process.env.NODE_OPTIONS || null, shed: R.shedEvents().slice(-20), routes: R.routeTimes(30), cpus: (await import('node:os')).cpus().length, totalMemMb: mb((await import('node:os')).totalmem()) });
});
app.post('/internal/backup', internalAuth, async (req, res) => {
  const B = await import('./src/admin/backup.js');
  try { const b = await B.backupNow({ kind: 'manual' }); res.json({ ok: true, file: b.file, bytes: b.bytes, tables: b.tables, rows: b.rows }); } catch (e) { res.status(e.status || 500).json({ ok: false, error: e.message }); }
});
app.post('/internal/tick', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.authorization || '', `Bearer ${secret}`)) return res.status(401).json({ error: 'unauthorized' });
  // Only the active server (Admin → Hosting) runs jobs, so nothing runs twice on two servers.
  if (!isActiveHost()) return res.json({ skipped: true, reason: `${thisHost()} is not the active server` });
  const out = await runDueJobs();
  if (req.query.snapshot) await snapshotAll();
  // Whether accounts and sign-ins live in a lasting database (a local file on a host without a lasting disk is wiped on
  // every restart and deploy, which signs everyone out).
  res.json({ ...out, database: process.env.DATABASE_URL ? 'lasting (DATABASE_URL)' : persistentDisk() ? 'lasting (local file on a persistent disk)' : 'local file: wiped on restart' });
});

// What crawlers and AI tools may read (Admin → AI & privacy): AI crawlers blocked unless allowed.
app.get('/media/chart/:file', (req, res, next) => pictureRoute(req, res).catch(next)); // a chart Vonage fetches (VON-01)
app.get('/robots.txt', (req, res) => res.type('text/plain').send(AIX.robotsTxt() + `Sitemap: ${PUBLIC_URL}/sitemap.xml\n`));
app.get('/llms.txt', (req, res) => { const a = AIX.settings(); return a.llmsOn ? res.type('text/plain').send(SEO.llms(a.llms)) : res.status(404).type('text/plain').send('Not published.'); });
// IndexNow key file (Admin → SEO → Announce pages): only the current key, nothing else.
app.get(/^\/([A-Za-z0-9]{16,64})\.txt$/, async (req, res, next) => { const k = await SEO.indexnowKey(); return req.params[0] === k ? res.type('text/plain').send(k) : next(); });
app.use((req, res, next) => { const x = AIX.xRobots(); if (x) res.setHeader('X-Robots-Tag', x); next(); });
app.get('/sitemap.xml', async (req, res) => res.type('application/xml').send(await SEO.sitemap(PUBLIC_URL)));
// The browser demo on the landing page reuses the exact engine the server runs.
app.get('/config.js', (req, res) => res.type('text/javascript').send('window.QP = { api: "" };'));
app.get('/engine.js', (req, res) => res.type('text/javascript').sendFile(path.join(here, 'src/trading/engine.js')));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  // Pyodide (the code lab's Python) loads only from its own jsdelivr folder; Plaid Link from cdn.plaid.com.
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://secure.helcim.app https://cdn.jsdelivr.net/pyodide/ https://cdn.plaid.com; frame-src 'self' https://secure.helcim.app https://cdn.plaid.com; connect-src 'self' https://cdn.jsdelivr.net/pyodide/; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://checkout.stripe.com https://accept.authorize.net https://test.authorize.net"
    .replace(/(script-src|frame-src|connect-src) 'self'/g, (m, k) => (cardReady() ? `${m} ${k === 'connect-src' ? 'https://api.stripe.com' : 'https://js.stripe.com'}` : m))); // CARD-01: Stripe shows the test card's number
  if (showsForm(req.path) && onPageReady()) res.setHeader('Content-Security-Policy', withStripe(res.getHeader('Content-Security-Policy'))); // PAY-05: Stripe's payment form
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()'); // microphone: the web dialer (src/sms-voice), same origin only
  if (process.env.NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

// Every request gets an id (X-Request-Id), so a customer's error can be found in the log. An id sent
// by a proxy is kept only when it is plain (letters, digits, - and _), up to 64 characters.
app.use((req, res, next) => {
  const given = String(req.get('x-request-id') || '');
  req.id = /^[\w-]{8,64}$/.test(given) ? given : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
});
// Stripe needs the raw body for signature checks, so mount it before the JSON parser.
// SMS and voice provider webhooks (flag comms_drawer, off by default): signature checked on the raw body.
mountCommsWebhooks(app);
mountVonageHooks(app); // STOP, START, HELP and delivery results from Vonage, signed (VON-01)

// What the event handlers need beyond the database: the audit log, an alert to the owner (event ids,
// amounts and reasons only, no card or personal data) and an e-mail to the customer.
const stripeDeps = {
  audit,
  alertOwner: async (subject, text) => { for (const to of auth.allAdminEmails()) await N.sendEmail(to, subject, text).catch(() => {}); await telegramAdmins(subject, text).catch(() => {}); await vonageAdmins(subject, text).catch(() => {}); },
  emailUser: (to, subject, text) => N.sendEmail(to, subject, text),
};
// OpenAI webhooks (src/ai/openai-webhook.js): no login, CSRF-exempt, the raw body checked against the
// signing secret (OPENAI_WEBHOOK_SECRET). The answer goes out first; the work follows.
app.post('/api/webhooks/openai', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
  const W = await import('./src/ai/openai-webhook.js'), K = await import('./src/core/keystore.js');
  const raw = req.body.toString('utf8');
  const v = W.verifyStandardWebhook({ raw, headers: req.headers, secret: K.secret('OPENAI_WEBHOOK_SECRET') });
  if (!v.ok) { siteSet('openaiBadSignature', { at: now(), reason: v.reason }).catch(() => {}); return res.status(400).json({ error: v.reason }); }
  let ev; try { ev = JSON.parse(raw); } catch { return res.status(400).json({ error: 'bad payload' }); }
  let state;
  try { state = await W.receive(ev); } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
  if (state === 'duplicate') return res.json({ received: true, duplicate: true });
  res.json({ received: true });
  setImmediate(() => W.processEvent(ev).catch(() => {}));
});
app.post('/webhooks/telegram', express.raw({ type: '*/*', limit: '100kb' }), telegramHook); // BTOOL-01
app.post('/api/qbo/webhook', express.raw({ type: '*/*', limit: '500kb' }), (req, res, next) => import('./src/business/qbosync.js').then(m => m.webhook(req, res)).catch(next)); // QBO-02
app.post('/webhooks/snaptrade', express.raw({ type: '*/*', limit: '200kb' }), snapWebhook); // SNAP-01
app.post('/webhooks/google-play', express.raw({ type: '*/*', limit: '100kb' }), (req, res, next) => import('./src/billing/playpush.js').then(m => m.playPush(req, res)).catch(next)); // OWN-23
app.post('/webhooks/resend', express.raw({ type: '*/*', limit: '200kb' }), (req, res, next) => MAIL.resendWebhook(req, res).catch(next)); // MAIL-01
app.use('/email/off', MAIL.unsubRouter); // the unsubscribe link in emails
app.post('/webhooks/stripe-issuing', express.raw({ type: '*/*', limit: '500kb' }), cardWebhook); // CARD-01, test events only
app.post('/webhooks/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
  const raw = req.body.toString('utf8');
  // The signature is checked on the raw body before anything is parsed or trusted.
  if (!N.verifyStripe(raw, req.headers['stripe-signature'])) { siteSet('stripeBadSignature', { at: now() }).catch(() => {}); return res.status(400).send('bad signature'); }
  let ev; try { ev = JSON.parse(raw); } catch { return res.status(400).send('bad payload'); }
  if (!ev || typeof ev.type !== 'string') return res.status(400).send('bad payload');
  const o = ev.data?.object || {};
  // Shown in Admin → Money & fees → Stripe, so the owner can see events arriving.
  siteSet('stripeLastEvent', { type: ev.type, id: ev.id, livemode: !!ev.livemode, at: now() }).catch(() => {});
  // A live event on a test key (or the reverse) means the endpoint is wired to the wrong account: acknowledge and ignore it.
  if (SE.modeMismatch(ev)) { logStripe('warn', 'event_mode_mismatch', { eventId: ev.id, eventType: ev.type, livemode: !!ev.livemode }); return res.json({ received: true, ignored: 'mode' }); }
  // Each event id is processed once; a failed or abandoned one is processed again when Stripe retries it.
  if (await SE.claimEvent(ev) === 'duplicate') return res.json({ received: true, duplicate: true });
  try {
    // A late event never overwrites newer state (for example "updated" after "deleted").
    if (await SE.isStale(ev)) { await SE.finishEvent(ev); return res.json({ received: true, ignored: 'stale' }); }
    // Stripe retries deliveries, so every ledger write is keyed by a Stripe id (unique index ledger_ref).
    const PAID_LATER = 'checkout.session.async_payment_succeeded', paidNow = ev.type === 'checkout.session.completed' || ev.type === PAID_LATER;
    if (paidNow && o.metadata?.kind === 'subscription' && BP.isUnpaid(o)) {
      await BP.startPending(o, Object.hasOwn(PLANS, o.metadata.plan) ? o.metadata.plan : 'free'); // PAY-03: a bank payment has only started
    } else if (ev.type === PAID_LATER && o.metadata?.kind === 'subscription' && !(await BP.stillOn(o.subscription))) {
      await BP.clearPending(+o.client_reference_id); // cancelled while the money was moving: the payment is kept in the history, no plan
      await run('INSERT OR IGNORE INTO ledger (user_id, kind, amount, status, ref, memo, at) VALUES (?,?,?,?,?,?,?)', +o.client_reference_id, 'subscription', o.amount_total / 100, 'paid', o.invoice || o.id, 'Plan payment (cancelled before it cleared)', now());
    } else if (ev.type === PAID_LATER && o.metadata?.kind === 'subscription' && await BP.settled(+o.client_reference_id, o)) {
      // invoice.paid came first and already turned the plan on, with the exact renewal date.
    } else if (paidNow && o.metadata?.kind === 'subscription') {
      const plan = Object.hasOwn(PLANS, o.metadata.plan) ? o.metadata.plan : 'free';
      // A trial checkout charges $0 now; the first real charge arrives later as invoice.paid.
      const trialing = !(o.amount_total > 0);
      const M = await import('./src/admin/measures.js'); // plan history for churn and conversion (MEAS-01)
      await M.trackPlans('id = ?', [+o.client_reference_id], () => run('UPDATE users SET plan = ?, plan_status = ?, plan_interval = ?, stripe_customer = ?, plan_renews = ?, trial_used = 1, pending_plan = NULL WHERE id = ?',
        plan, trialing ? 'trialing' : 'active', o.metadata.interval === 'year' ? 'year' : 'month', o.customer, now() + (trialing ? TRIAL_DAYS : 31) * 86400e3, +o.client_reference_id));
      if (!trialing) await run('INSERT OR IGNORE INTO ledger (user_id, kind, amount, status, ref, memo, at) VALUES (?,?,?,?,?,?,?)', +o.client_reference_id, 'subscription', o.amount_total / 100, 'paid', o.invoice || o.id, `${PLANS[plan].name} plan`, now());
    } else if (ev.type === 'invoice.paid' && o.amount_paid > 0) {
      const u = await one('SELECT * FROM users WHERE stripe_customer = ?', o.customer);
      if (u) {
        const first = BP.pendingOf(u); // PAY-03: the plan's first bank payment cleared
        if (first && first.invoice === o.id && !first.failed) {
          const M = await import('./src/admin/measures.js');
          await M.trackPlans('id = ?', [u.id], () => run('UPDATE users SET plan = ?, plan_status = ?, plan_interval = ?, trial_used = 1, pending_plan = NULL WHERE id = ?', first.plan, 'active', first.interval, u.id)); u.plan = first.plan;
        }
        await run("UPDATE users SET plan_status = 'active', plan_renews = ? WHERE id = ?", (o.lines?.data?.[0]?.period?.end ?? 0) * 1000 || now() + 31 * 86400e3, u.id);
        await run('INSERT OR IGNORE INTO ledger (user_id, kind, amount, status, ref, memo, at) VALUES (?,?,?,?,?,?,?)', u.id, 'subscription', o.amount_paid / 100, 'paid', o.id, `${PLANS[u.plan]?.name || 'Plan'} ${o.billing_reason === 'subscription_cycle' ? 'renewal' : 'payment'}`, now());
        await rewardReferral(u);
      }
    } else if (ev.type.startsWith('customer.subscription.') && await BP.held(o)) {
      // PAY-03: this subscription's first bank payment has not cleared (or failed), so it changes no plan.
    } else if (ev.type === 'customer.subscription.updated' || ev.type === 'customer.subscription.created') {
      // The plan comes from the price the customer pays now (a switch in the customer portal changes
      // the price, not the metadata saved at checkout); the metadata is the fallback.
      const { planFromPrice } = await import('./src/billing/stripesetup.js');
      const byPrice = planFromPrice(o.items?.data?.[0]?.price?.id, Object.keys(PLANS).filter(k => k !== 'free'));
      const plan = byPrice?.plan || (Object.hasOwn(PLANS, o.metadata?.plan) ? o.metadata.plan : null);
      const ended = ['canceled', 'unpaid', 'incomplete_expired'].includes(o.status);
      // Newer Stripe API versions (a webhook made by hand in the dashboard) keep the period end on the item.
      const M = await import('./src/admin/measures.js');
      await M.trackPlans('stripe_customer = ?', [o.customer], () => run('UPDATE users SET plan_status = ?, plan = CASE WHEN ? THEN \'free\' ELSE COALESCE(?, plan) END, plan_interval = COALESCE(?, plan_interval), plan_renews = ? WHERE stripe_customer = ?',
        o.status, ended ? 1 : 0, plan, byPrice?.interval || null, (o.current_period_end ?? o.items?.data?.[0]?.current_period_end) ? (o.current_period_end ?? o.items.data[0].current_period_end) * 1000 : null, o.customer));
      // GROW-07: a pause in effect shows as 'paused' (free features until billing resumes); the portal's cancel feedback is kept.
      const RT = await import('./src/billing/retention.js'); await RT.syncPause(o); await RT.fromStripe(o);
    } else if (ev.type === 'checkout.session.async_payment_failed' && o.metadata?.kind === 'subscription') {
      await BP.failFirst(+o.client_reference_id, o.subscription, stripeDeps);
    } else if (ev.type === 'checkout.session.async_payment_failed' && o.metadata?.kind === 'credits') {
      await BP.failCredits(o, stripeDeps);
    } else if (ev.type === 'checkout.session.completed' && o.mode === 'setup') {
      await applyCard(o); // PAY-06: a new card or bank account; it changes no plan
    } else if (paidNow && o.metadata?.kind === 'credits') {
      // A credit pack: added once per checkout session, only when the payment went through (a bank payment: days later).
      if (o.payment_status === 'paid') await CR.grant(+o.client_reference_id, +o.metadata.credits, 'purchase', `${(+o.metadata.credits).toLocaleString('en-US')} credits pack`, `stripe:${o.id}`);
    } else if (ev.type === 'checkout.session.completed' && o.metadata?.kind === 'deposit') {
      const id = +o.metadata.ledger_id;
      if ((await one('SELECT status FROM ledger WHERE id = ?', id))?.status !== 'pending') { await SE.finishEvent(ev); return res.json({ received: true }); }
      // The page shows the methods switched on in the Stripe dashboard, so what counts is how the
      // customer paid: a bank transfer is still processing here (it settles days later through
      // checkout.session.async_payment_succeeded / _failed); a payment that is already paid must
      // be a debit card, anything else is refunded.
      if (o.payment_status !== 'paid') {
        await run("UPDATE ledger SET status = 'processing', ref = ? WHERE id = ?", o.payment_intent, id);
      } else if (await N.cardFunding(o.payment_intent) !== 'debit') {
        await N.refund(o.payment_intent);
        await run("UPDATE ledger SET status = 'refunded', memo = 'Only debit cards or bank transfers are accepted' WHERE id = ?", id);
        await run("UPDATE ledger SET status = 'refunded' WHERE kind = 'deposit_fee' AND ref = ?", `fee:${id}`);
      } else {
        // Card funds land in the platform's Stripe balance; moving them into the user's
        // brokerage account requires the Alpaca Broker API (see Admin → README, "Funding").
        await depositReceived(id, o.payment_intent);
      }
    } else if (ev.type === 'checkout.session.async_payment_succeeded' && o.metadata?.kind === 'deposit') {
      await depositReceived(+o.metadata.ledger_id, o.payment_intent);
    } else if (ev.type === 'checkout.session.async_payment_failed' && o.metadata?.kind === 'deposit') {
      await run("UPDATE ledger SET status = 'failed', memo = 'The bank transfer failed' WHERE id = ?", +o.metadata.ledger_id);
      await run("UPDATE ledger SET status = 'failed' WHERE kind = 'deposit_fee' AND ref = ?", `fee:${+o.metadata.ledger_id}`);
    } else if (ev.type === 'customer.subscription.deleted') {
      const M = await import('./src/admin/measures.js');
      await M.trackPlans('stripe_customer = ?', [o.customer], () => run("UPDATE users SET plan = 'free', plan_status = 'canceled', plan_renews = NULL WHERE stripe_customer = ?", o.customer));
      const RT = await import('./src/billing/retention.js'); await RT.syncPause({ ...o, pause_collection: null }); await RT.fromStripe(o);
    } else if (SE.EXTRA_EVENTS.has(ev.type)) {
      // payment_intent.*, charge.refunded, charge.dispute.created, invoice.payment_failed, checkout.session.expired
      await SE.handleExtra(ev, stripeDeps);
    }
    await SE.tagLivemode(ev);   // test-mode payments stay out of revenue reports
    await SE.commitOrder(ev);   // remember how far this subscription / customer's invoices have got
    await SE.finishEvent(ev);
    MAIL.payReceipt(ev).catch(() => {}); // MAIL-01
    PT.payNotice(ev); // PAY-04: picture texts, after everything is saved
  } catch (e) {
    await SE.failEvent(ev).catch(() => {}); // Stripe will deliver it again
    logStripe('error', 'webhook_failed', { eventId: ev.id, eventType: ev.type, livemode: !!ev.livemode, reason: e.name });
    return res.status(500).send('error');
  }
  res.json({ received: true });
});

// Identity documents (base64 images/PDFs) are only accepted on the two onboarding endpoints.
// Nothing sends us compressed request bodies, so none are unpacked: this closes the door on
// decompression bugs (e.g. the Brotli flaw patched in October 2026) whatever the runtime.
app.use((req, res, next) => {
  const enc = String(req.headers['content-encoding'] || 'identity').toLowerCase().trim();
  return enc === 'identity' ? next() : res.status(415).json({ error: 'Compressed request bodies are not accepted' });
});
// Square and Authorize.net confirm card deposits with signed webhooks (raw body needed for the check).
// A deposit counts only when the paid amount matches what was asked for.
async function cardDepositPaid(provider, ref, cents, txn) {
  const sess = await one("SELECT p.*, l.status FROM payment_sessions p JOIN ledger l ON l.id = p.ledger_id WHERE p.provider = ? AND p.secret = ?", provider, String(ref));
  if (!sess || sess.status !== 'pending') return false;
  if (Math.abs(cents / 100 - sess.total) > 0.005) { console.warn(`${provider}: amount mismatch for deposit ${sess.ledger_id}`); return false; }
  await depositReceived(sess.ledger_id, `${provider}:${txn}`);
  return true;
}
app.post('/webhooks/square', express.raw({ type: '*/*' }), async (req, res) => {
  const raw = req.body.toString('utf8');
  if (!PAY.squareValid(`${PUBLIC_URL}/webhooks/square`, raw, req.headers['x-square-hmacsha256-signature'])) return res.status(403).send('bad signature');
  let ev; try { ev = JSON.parse(raw); } catch { return res.status(400).send('bad json'); }
  const p = ev.data?.object?.payment;
  if (/^payment\.(created|updated)$/.test(ev.type) && p?.status === 'COMPLETED' && p.order_id) await cardDepositPaid('square', p.order_id, +p.amount_money?.amount || 0, p.id).catch(e => console.error('square', e));
  res.json({ ok: true });
});
app.post('/webhooks/authorizenet', express.raw({ type: '*/*' }), async (req, res) => {
  const raw = req.body.toString('utf8');
  if (!PAY.anetValid(raw, req.headers['x-anet-signature'])) return res.status(403).send('bad signature');
  let ev; try { ev = JSON.parse(raw); } catch { return res.status(400).send('bad json'); }
  const p = ev.payload || {}, id = /^QP-(\d+)$/.exec(p.invoiceNumber || '')?.[1];
  if (ev.eventType === 'net.authorize.payment.authcapture.created' && +p.responseCode === 1 && id) {
    const sess = await one("SELECT secret FROM payment_sessions WHERE ledger_id = ? AND provider = 'authorizenet'", +id);
    if (sess) await cardDepositPaid('authorizenet', sess.secret, Math.round(+p.authAmount * 100), p.id).catch(e => console.error('authorizenet', e));
  }
  res.json({ ok: true });
});
app.use(['/api/alpaca/broker/accounts', '/api/alpaca/broker/documents'], express.json({ limit: '30mb' }));
app.use('/api/admin/site/readme', express.json({ limit: '700kb' })); // the private README editor
app.use('/api/admin/site/phone/clips', express.json({ limit: '2200kb' })); // Yiddish voice recordings
app.use('/api/altlive/k1', express.json({ limit: '6mb' })); // K-1 PDFs
app.use('/api/watchlists', express.json({ limit: '1mb' })); // a list with its notes (A-08)
app.use('/api/prefs/boards', express.json({ limit: '5mb' })); // the Workspace: any number of boards (WS-03)
app.use('/api/biz/receipts', express.json({ limit: '4mb' })); // receipt photos
app.use('/api/biz/owner/expenses', express.json({ limit: '4mb' })); // an expense with its receipt
app.use(['/api/books/import', '/api/books/rows', '/api/books/invest/import', '/api/books/invest/records'], express.json({ limit: '4mb' })); // a bank's CSV file, a receipt (BOOKS-02)
app.use('/api/biz/bank/import', express.json({ limit: '3mb' })); // bank CSV files
app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: false, limit: '50kb' }));
app.get('/pay/:token', (req, res, next) => PT.payPage(req, res).catch(next)); // PAY-04: the one-time UPGRADE link
app.post('/pay/:token', (req, res, next) => PT.payStart(req, res).catch(next));

// ---------- Twilio: SMS + voice hotline (validated by Twilio signature, not session) ----------
const twiml = (res, body) => res.type('text/xml').send(`<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`);
const twilioOk = req => N.validTwilioSignature(PUBLIC_URL + req.originalUrl, req.body, req.headers['x-twilio-signature']);

app.post('/twilio/sms', async (req, res) => {
  if (!twilioOk(req)) return res.status(403).send('forbidden');
  const user = await userByPhone(req.body.From);
  let reply;
  // Opening a brokerage account by text: whoever texts APPLY (customers without a brokerage
  // account, and people without a Brightolio account), and anyone with an application in progress.
  // Everyone else without an account gets the sign-up by text (src/messaging/smssignup.js).
  const TA = await import('./src/messaging/textapply.js'), text = String(req.body.Body || '').trim();
  const media = [...Array(Math.min(4, +req.body.NumMedia || 0))].map((_, i) => ({ url: req.body['MediaUrl' + i], type: req.body['MediaContentType' + i] })).filter(m => m.url);
  // ALP-SIGNUP: with "Open an account on Alpaca" by text on, OPEN or APPLY answers with Alpaca's sign-up
  // and the Connect link instead of the application by text (src/alpaca/signup.js).
  const AS = await import('./src/alpaca/signup.js');
  if (AS.textOn() && AS.asksToOpen(text) && !(await TA.hasOpen(req.body.From)) && (!user || !(await one('SELECT 1 FROM broker_accounts WHERE user_id = ?', user.id)))) {
    reply = auth.rateLimit('alpsignup:' + req.body.From, 10, 3600e3) ? AS.textReply({ member: !!user }) : 'Too many messages, try again later.';
    return twiml(res, `<Message>${N.xml(reply)}</Message>`);
  }
  // TALK reaches a person instead (the business inbox).
  const applying = !/^talk\b/i.test(text) && (await TA.hasOpen(req.body.From)
    || (TA.settings().enabled && brokerEnabled() && /^apply$/i.test(text) && (!user || !(await one('SELECT 1 FROM broker_accounts WHERE user_id = ?', user.id)))));
  if (applying) {
    // The first message of a new conversation also shows in the business inbox (never one with a number that could be an SSN).
    if (!user && !(await TA.hasOpen(req.body.From)) && !/\d{3}\D?\d{2}\D?\d{4}/.test(text)) await import('./src/messaging/comms.js').then(C => C.record({ channel: 'sms', party: normalizePhone(req.body.From), body: (text || '(photo)') + '  [started Apply by text]', status: 'done' })).catch(() => {});
    if (!auth.rateLimit('textapply:' + req.body.From, 60, 3600e3)) reply = 'Too many messages, try again later.';
    else reply = await TA.handle(req.body.From, text, media, { ip: req.ip }).catch(e => { console.warn('text apply', e.message); return 'Sorry, something went wrong. Reply CONTINUE to try again.'; });
  }
  // Someone who is not a customer: the sign-up by text (welcome, then email + optional referral
  // code); TALK, or sign-up switched off, goes to the business inbox (Admin → Calls, texts & email).
  else if (!user) {
    if (!auth.rateLimit('smssignup:' + req.body.From, 20, 3600e3)) reply = 'Too many messages, try again later.';
    else {
      const SU = await import('./src/messaging/smssignup.js');
      reply = /^talk\b/i.test(text) ? null : await SU.handleSignup(req.body.From, text).catch(e => { console.warn('sms signup', e.message); return 'Sorry, something went wrong. Please reply with your email address again.'; });
      if (reply == null) reply = await inboundSms(req.body.From, String(req.body.Body || '')).catch(() => 'Thanks for your message to Brightolio. We will get back to you soon.');
      else if (!/@/.test(text) && !/^(help|start|stop)$/i.test(text) && text.length > 3) await import('./src/messaging/comms.js').then(C => C.record({ channel: 'sms', party: normalizePhone(req.body.From), body: text + '  [sent the sign-up welcome]' })).catch(() => {});
    }
  }
  // A member: the commands, plan check and credits (src/messaging/member-text.js, shared with the Telnyx text line).
  else reply = await memberReply(user, String(req.body.Body || ''), { from: req.body.From });
  twiml(res, `<Message>${N.xml(reply)}</Message>`);
});

// The phone line's menus (IVR), account opening by phone and its Admin settings: src/messaging/hotline.js.
registerHotline(app, { twilioOk, twiml });
registerCalls(app, { twilioOk, twiml });

// Alerts from TradingView, TrendSpider, Zapier or any script. TradingView sends text/plain unless the
// message is valid JSON, so any body type is accepted.
// Signal channels: a leader's TradingView (or other) alerts broadcast to every follower.
// AI assistants (Claude, Cursor, VS Code) reach the user's account here with a personal token.
const agentDeps = { accountSummary, accountsFor, lastPrice, listOrders, placeOrder, news: alpacaNews, notify: notifyAgentUser };
const mcp = mcpHandler(agentDeps);
app.post('/mcp', (req, res, next) => mcp(req, res).catch(next));
app.get('/mcp', (req, res) => res.status(405).set('Allow', 'POST').json({ error: 'Use POST with JSON-RPC (MCP Streamable HTTP)' }));
app.post('/hook/c/:token', express.text({ type: () => true, limit: '20kb' }), async (req, res) => {
  try { await channelHook(req, res); } catch (e) { console.error('channel hook', e); res.status(500).json({ error: 'Could not process the signal' }); }
});
app.post('/hook/:token', express.text({ type: () => true, limit: '20kb' }), async (req, res) => {
  try { await receiveSignal(req, res); } catch (e) { console.error('webhook', e); res.status(500).json({ error: 'Could not process the signal' }); }
});
app.use('/auth/google', googleRouter);
// Invoices the businesses on Brightolio send to their customers (no sign-in needed to view and pay).
app.use('/i', publicInvoiceRouter);
app.use('/auth/github', githubRouter);
app.get(['/oauth/schwab/callback', '/oauth/tradestation/callback'], auth.sessionMiddleware, extOauthCallback);

// OAuth2 redirect target after the user approves access in Alpaca.
app.get('/oauth/alpaca/callback', auth.sessionMiddleware, async (req, res) => {
  res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer');
  const q = k => (typeof req.query[k] === 'string' ? req.query[k].slice(0, 2000) : '');
  try {
    const r = await oauthCallback({ state: q('state'), code: q('code'), error: q('error'), errorText: q('error_description') }, req.user?.id);
    await audit(r.userId, 'alpaca_oauth_connected', { live: r.live }, req.ip);
    res.redirect('/app#/account?connected=oauth');
  } catch (e) {
    const code = e instanceof ConnectError ? e.code : 'failed';
    // Only our code and Alpaca's one-word reason: never the address, the sign-in code or a token.
    console.warn(`alpaca connect: ${code}${e.detail ? ` (${e.detail})` : e instanceof ConnectError ? '' : ` ${e.name}`}`);
    if (req.user) await audit(req.user.id, 'alpaca_oauth_failed', { reason: code, detail: e.detail || null }, req.ip).catch(() => {});
    res.redirect('/app#/account?error=' + code);
  }
});

// Google Drive for the owner (Admin → README → Save to Drive): connect, then come back.
app.get('/oauth/google-drive/start', auth.sessionMiddleware, auth.requireUser, auth.requireAdmin, async (req, res) => {
  const D = await import('./src/admin/drive.js');
  if (!D.driveReady()) return res.redirect('/app#/admin-readme?drive=' + encodeURIComponent('Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Admin → Keys first'));
  res.redirect(D.authUrl(req.user.id));
});
app.get('/oauth/google-drive/callback', auth.sessionMiddleware, auth.requireUser, auth.requireAdmin, async (req, res) => {
  const D = await import('./src/admin/drive.js');
  try {
    if (req.query.error) throw new Error(String(req.query.error) === 'access_denied' ? 'Drive access was not allowed' : String(req.query.error));
    await D.finish(req.user.id, { code: String(req.query.code || ''), state: String(req.query.state || '') });
    await audit(req.user.id, 'drive_connected', null, req.ip);
    res.redirect('/app#/admin-readme?drive=connected');
  } catch (e) { res.redirect('/app#/admin-readme?drive=' + encodeURIComponent(e.message)); }
});

app.get('/api/qbo/callback', auth.sessionMiddleware, auth.requireUser, async (req, res, next) => { // the owner's own books (QBO-01); a member's own QuickBooks has a state without dots
  if (!String(req.query.state || '').includes('.')) return memberQuickBooks(req, res);
  auth.requireAdmin(req, res, async () => {
    try { const { requireOwner } = await import('./src/business/ownerbooks.js'); await requireOwner(req, res, async () => (await import('./src/business/textbooks.js')).qboCallback(req, res)); } catch (e) { next(e); }
  });
});
app.get('/oauth/openrouter/:state', auth.sessionMiddleware, (req, res, next) => import('./src/ai/memberkeys.js').then(m => m.signInCallback(req, res), next)); // AIM-02
app.get('/oauth/akoya/callback', auth.sessionMiddleware, akoyaCallback); // AKO-01
// QuickBooks Online (Taxes → bookkeeping): connect, then come back to the tax page.
app.get('/oauth/quickbooks/callback', auth.sessionMiddleware, auth.requireUser, (req, res) => memberQuickBooks(req, res));
async function memberQuickBooks(req, res) {
  try {
    if (req.query.error) throw new Error(String(req.query.error) === 'access_denied' ? 'QuickBooks access was not allowed' : String(req.query.error));
    await qboFinish(req.user.id, { code: String(req.query.code || ''), state: String(req.query.state || ''), realmId: String(req.query.realmId || '') });
    await audit(req.user.id, 'quickbooks_connected', null, req.ip);
    res.redirect('/app#/tax?qbo=connected');
  } catch (e) { res.redirect('/app#/tax?qbo=' + encodeURIComponent(e.message)); }
}

// A deposit's money has arrived: mark it (and the owner's service fee on it) received.
async function depositReceived(ledgerId, ref) {
  await run("UPDATE ledger SET status = 'received', ref = ? WHERE id = ? AND status IN ('pending', 'processing')", ref, ledgerId);
  await run("UPDATE ledger SET status = 'collected' WHERE kind = 'deposit_fee' AND ref = ?", `fee:${ledgerId}`);
}

// Credits whoever invited this user, once, when the invited user's first real payment arrives.
async function rewardReferral(u) {
  if (!u.referred_by || u.referral_rewarded) return;
  const claim = await run('UPDATE users SET referral_rewarded = 1 WHERE id = ? AND referral_rewarded = 0', u.id);
  if (!claim.changes) return;
  const ref = await one('SELECT id, stripe_customer FROM users WHERE id = ?', u.referred_by);
  if (!ref) return;
  const r = await referralReward(ref.id);
  for (const [amount, memo] of [[r.credit, 'A friend you invited subscribed'], [r.bonus, `Bonus: ${r.paying} paying friends`]]) {
    if (!(amount > 0)) continue;
    let status = 'earned';
    if (ref.stripe_customer && N.stripeEnabled()) {
      try { await N.creditCustomer(ref.stripe_customer, amount, memo, N.idemKey('refcredit', ref.id, u.id, memo)); status = 'applied'; } catch (e) { console.warn('referral credit', e.message); }
    }
    await run('INSERT INTO ledger (user_id, kind, amount, status, memo, at) VALUES (?,?,?,?,?,?)', ref.id, 'referral_credit', amount, status, memo, now());
  }
}

// Owner metrics: where people drop off between signing up and paying.
async function funnel() {
  const since = d => now() - d * 86400e3;
  const n = async (sql, ...a) => (await one(sql, ...a)).n;
  const signups = await n('SELECT COUNT(*) n FROM users'), signups30 = await n('SELECT COUNT(*) n FROM users WHERE created_at > ?', since(30));
  const connected = await n("SELECT COUNT(DISTINCT user_id) n FROM (SELECT user_id FROM credentials WHERE provider IN ('alpaca', 'alpaca_oauth') UNION SELECT user_id FROM broker_accounts)");
  const traded = await n('SELECT COUNT(DISTINCT user_id) n FROM fills');
  const trialing = await n("SELECT COUNT(*) n FROM users WHERE plan != 'free' AND plan_status = 'trialing'");
  const paying = await n("SELECT COUNT(*) n FROM users WHERE plan != 'free' AND COALESCE(plan_status, 'active') = 'active'");
  const rows = await all("SELECT plan, plan_interval, COUNT(*) n FROM users WHERE plan != 'free' AND COALESCE(plan_status, 'active') = 'active' GROUP BY plan, plan_interval");
  const mrr = rows.reduce((a, r) => a + r.n * (r.plan_interval === 'year' ? (PLANS[r.plan]?.yearly || 0) / 12 : PLANS[r.plan]?.monthly || 0), 0);
  const revenue30 = (await one("SELECT COALESCE(SUM(amount), 0) n FROM ledger WHERE (kind IN ('subscription', 'performance_fee', 'deposit_fee') AND status IN ('paid', 'collected') OR kind = 'broker_commission') AND COALESCE(livemode, 1) = 1 AND at > ?", since(30))).n;
  return { signups, signups30, connected, traded, trialing, paying, mrr: +mrr.toFixed(2), arr: +(mrr * 12).toFixed(2), revenue30, conversion: signups ? +(paying / signups * 100).toFixed(1) : 0 };
}

// ---------- JSON API ----------
const api = express.Router();
// Customers read only errors about what they typed; set-up and server faults go to the owner (src/core/usererrors.js).
api.use(filterErrors);
// The landing page copy on GitHub Pages calls the public demo endpoints cross-origin (no cookies).
const PUBLIC_ORIGINS = (process.env.PUBLIC_ORIGINS || 'https://aryebleich.github.io').split(',').map(o => o.trim());
api.get('/public/prices', async (req, res) => {
  const P = await import('./src/billing/prices.js'); await P.loadPrices();
  const C = (await import('./src/billing/credits.js')).config();
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ plans: Object.fromEntries(ON_SALE.map(k => [k, { month: P.priceOf(`plan:${k}:month`), year: P.priceOf(`plan:${k}:year`) }])), institutional: P.priceOf('plan:institutional:month'), packs: C.packs.map(p => ({ id: p.id, credits: p.credits, price: P.priceOf(`credits:${p.id}`) })) });
});
api.use('/public', (req, res, next) => {
  if (PUBLIC_ORIGINS.includes(req.headers.origin)) {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
api.use((req, res, next) => { freshSite().then(() => next(), next); });
// Maintenance (src/admin/maintenance.js): every API answer says so, so the pages show the banner at once.
api.use(async (req, res, next) => { const M = await import('./src/admin/maintenance.js'); if (M.inMaintenance()) res.set('X-Maintenance', '1'); next(); });
api.use(auth.csrfGuard);
// Only API calls look up the session; static files and pages skip the database round trip.
api.use(auth.sessionMiddleware);
// Site-wide "Require two-factor sign-in" (Admin → Security, off by default; src/core/mfa-policy.js).
// Error monitoring (ERR-01): browsers and the Android app report their errors here, signed in or not
// (before the sign-in checks that follow, so a broken sign-in can still be reported).
api.post('/client-errors', (req, res, next) => import('./src/core/clienterrors.js').then(m => m.clientErrorsHandler({ rateLimit: auth.rateLimit })(req, res), next));
api.use((req, res, next) => import('./src/core/mfa-policy.js').then(P => P.mfaGate()(req, res, next), next));
api.use((req, res, next) => import('./src/core/email-confirm.js').then(E => E.emailGate(req, res, next), next)); // EMAIL-01: after sign-up, nothing changes until the emailed code is entered
// A session flagged by the behavior check confirms itself before trading or moving money.
api.use(['/orders', '/alpaca/orders', '/alpaca/positions', '/alpaca/broker/transfers', '/fleet/inbox', '/ai/live-order', '/positions/close-all', '/positions/close-symbol', '/staging/send'], stepUpGuard);
api.use(syncNotices); // A-10: a member's other open screens hear about a change that was saved
api.use('/auth/google-app', googleAppRouter);
api.use('/auth', auth.router);
api.use('/alpaca', alpacaRouter);
api.use('/open-assistant', (await import('./src/alpaca/assistant.js')).router); // ACCT-03
api.use('/signals', signalsRouter);
api.use('/library', strategiesRouter);
api.use('/playbooks', auth.requireUser, playbooksRouter());
api.use('/apikeys', apiKeysRouter);
api.use('/pairslive', livePairsRouter);
api.use('/pairs', pairsRouter);
api.use('/statarb', statArbRouter);
api.use('/statement', statementRouter);
api.use('/events', eventsRouter);
api.use('/credits', CR.creditsRouter({ checkout: async (user, pack, { onPage } = {}) => {
  if (!N.stripeEnabled()) throw Object.assign(new Error('Payments are not set up yet (STRIPE_SECRET_KEY)'), { status: 503 });
  const s = await N.checkoutCredits({ pack, email: user.email, userId: user.id, baseUrl: PUBLIC_URL, onPage });
  return payAnswer(s);
} }));
api.use('/sp500', sp500Router);
api.use('/brokerages', extRouter);
api.use('/insights', insightsRouter({ summarize: accountSummary }));
api.use('/pnlwhy', (await import('./src/wealth/pnlwhy.js')).pnlWhyRouter);
api.use('/shortdesk', (await import('./src/trading/shortdesk.js')).shortRouter);
api.use('/optdesk', (await import('./src/trading/optionsdesk.js')).optionsDeskRouter);
api.use('/a', (await import('./src/admin/analytics.js')).analyticsRouter);
api.use('/aitools', (await import('./src/ai/aitools.js')).aiToolsRouter);
api.use('/ml', mlRouter);
api.use('/scanners', scannerRouter);
api.use('/baskets', basketsRouter);
api.use('/fleet', fleetRouter);
api.use('/market', marketRouter);
api.use('/options', optionsRouter);
api.use('/news', sentimentRouter);
api.use('/newsfeed', newsFeedRouter);
api.use('/values', valuesRouter);
api.use('/alts', altsRouter);
api.use('/money', moneyRouter);
api.use('/akoya', akoyaRouter); // AKO-01
api.use('/snaptrade', snapRouter); // SNAP-01
api.use('/debit-card', cardRouter); // CARD-01
api.use('/broker-tools', brokerToolsRouter); // BTOOL-01
api.use('/broker-hub', brokerHubRouter); // BROK-01
api.use('/broker-guide', brokerGuideRouter); // BROK-02
api.use('/creators', creatorsRouter); // GROW-08
api.use('/order-plans', planRouter);
api.use('/auto-journal', journalRouter);
api.use('/account-watch', watchRouter); // WATCH-01
api.use('/market-replay', replayRouter); // REPLAY-01
api.use('/verified', verifiedRouter);
api.use('/telegram', telegramRouter);
api.use('/public', trustPublicRouter);
// Everything under /api/admin is for admins only: one gate in front of it all, so a page or route
// added later can never be reached by a regular user. (The business books have their own gate:
// only the currency converter there is for everyone.)
api.use('/admin', auth.requireUser, auth.requireAdmin);
// Admin → Security: "Require two-factor sign-in". Changing it needs a signed-in admin (isUnlocked)
// and goes to the audit log; the page shows who changed it and when.
api.get('/admin/security/mfa-policy', async (req, res) => {
  const P = await import('./src/core/mfa-policy.js');
  const log = await all("SELECT a.at, a.event, a.detail, u.email FROM audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE a.event = 'mfa_policy_changed' ORDER BY a.id DESC LIMIT 20").catch(() => []);
  res.json({ policy: P.mfaPolicy(), scopes: P.SCOPES, admins: await P.adminsWithFactor(), unlocked: (await import('./src/admin/server-admin.js')).isUnlocked(req), log });
});
api.put('/admin/security/mfa-policy', async (req, res) => {
  if (!(await import('./src/admin/server-admin.js')).isUnlocked(req)) return res.status(403).json({ error: 'Confirm your password to change sign-in security.', adminUnlock: true });
  const P = await import('./src/core/mfa-policy.js');
  try {
    const p = await P.setMfaPolicy(req.user, req.body || {});
    await audit(req.user.id, 'mfa_policy_changed', { required: p.required, scope: p.scope, graceDays: p.graceDays }, req.ip);
    res.json({ policy: p });
  } catch (e) { res.status(e.status || 400).json({ error: e.message, lockout: !!e.lockout }); }
});
// Admin → Security → Legal gates (src/core/legal-gates.js): off until the owner turns one on (no sign-off step).
// Turning one on or off needs a signed-in admin and is written to the audit log.
// Admin → Prices (src/billing/prices.js): every plan and credit price, its currency and effective date, entered
// by the owner. A change needs a signed-in admin and goes to the audit log.
const packIds = async () => (await import('./src/billing/credits.js')).config().packs.map(p => p.id);
api.get('/admin/prices', async (req, res) => {
  const P = await import('./src/billing/prices.js');
  res.json({ prices: await P.priceBoard(await packIds()), currencies: P.CURRENCIES, suggested: P.SUGGESTED, stripeLive: (await import('./src/billing/stripe-client.js')).stripeLiveOn(), unlocked: (await import('./src/admin/server-admin.js')).isUnlocked(req) });
});
api.put('/admin/prices/stripe-live', async (req, res) => {
  if (!(await import('./src/admin/server-admin.js')).isUnlocked(req)) return res.status(403).json({ error: 'Confirm your password to change Stripe live mode.', adminUnlock: true });
  const on = req.body?.on === true;
  await (await import('./src/admin/site.js')).siteSet('stripeLive', on);
  await audit(req.user.id, 'stripe_live_changed', { on }, req.ip);
  res.json({ stripeLive: on });
});
api.post('/admin/prices', async (req, res) => {
  if (!(await import('./src/admin/server-admin.js')).isUnlocked(req)) return res.status(403).json({ error: 'Confirm your password to change a price.', adminUnlock: true });
  const P = await import('./src/billing/prices.js');
  try {
    if (String(req.body?.item || '').startsWith('credits:') && !(await packIds()).includes(String(req.body.item).slice(8))) throw Object.assign(new Error('Unknown credit pack'), { status: 400 });
    const r = await P.setPrice(req.user, req.body || {});
    await audit(req.user.id, 'price_set', r, req.ip);
    res.json({ price: r, prices: await P.priceBoard(await packIds()) });
  } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});
// Admin → Giving (src/wealth/daffy.js): the owner's Daffy fund with the key in Admin → Keys. Reading is open to admins; a
// donation also needs the "Giving through Daffy" switch, the Admin unlock and confirm: true, and is audited.
api.get('/admin/daffy', async (req, res) => {
  const D = await import('./src/wealth/daffy.js'), G = await import('./src/core/legal-gates.js');
  res.json({ ...(await D.summary()), givingOn: G.legalGate('daffyGiving'), unlocked: (await import('./src/admin/server-admin.js')).isUnlocked(req), min: D.MIN_DONATION });
});
api.get('/admin/broker-tools', async (req, res) => res.json(toolsAdmin())); // BTOOL-01
api.put('/admin/broker-tools/:id', async (req, res) => res.json(await setTool(req.user, req.params.id, req.body?.on, req.ip)));
api.get('/admin/creators', async (req, res) => res.json(await creatorsAdmin())); // GROW-08
api.put('/admin/creators/:kind/:id', async (req, res) => res.json(await decideCreator(req.user, req.params.kind, req.params.id, req.body, req.ip)));
api.get('/admin/broker-perks', async (req, res) => res.json((await import('./src/ext/perks.js')).perksAdmin())); // BRK-01
api.put('/admin/broker-perks/:id', async (req, res) => res.json(await (await import('./src/ext/perks.js')).setPerk(req.user, req.params.id, req.body, req.ip)));
api.get('/admin/debit-card', async (req, res) => res.json(await cardAdmin())); // CARD-01
api.post('/admin/debit-card/test', async (req, res) => res.json(await cardAdmin({ test: true })));
api.use('/admin/email', MAIL.mailAdminRouter, (await import('./src/messaging/email-write.js')).mailWriteRouter); // MAIL-01, MAIL-02
api.use('/email-choices', MAIL.mailPrefsRouter);
api.get('/admin/email-confirm', async (req, res) => res.json(await (await import('./src/core/email-confirm.js')).confirmAdmin())); // EMAIL-01
api.put('/admin/email-confirm', async (req, res) => res.json(await (await import('./src/core/email-confirm.js')).setConfirm(req.body?.on, req.user)));
api.get('/admin/snaptrade', async (req, res) => res.json(await snapAdmin())); // SNAP-01
api.post('/admin/snaptrade/test', async (req, res) => res.json(await snapAdmin({ test: true })));
api.get('/admin/daffy/charities', async (req, res) => res.json(await (await import('./src/wealth/daffy.js')).searchCharities(req.query.q)));
api.get('/admin/daffy/charities/:ein', async (req, res) => res.json(await (await import('./src/wealth/daffy.js')).charity(req.params.ein)));
api.post('/admin/daffy/donations', async (req, res) => {
  const D = await import('./src/wealth/daffy.js'), G = await import('./src/core/legal-gates.js');
  if (!G.legalGate('daffyGiving')) return res.status(403).json({ error: 'Giving from the site is off. Turn on "Giving through Daffy from the site" in Admin → Security → Legal gates.' });
  if (!(await import('./src/admin/server-admin.js')).isUnlocked(req)) return res.status(403).json({ error: 'Confirm your password to give.', adminUnlock: true });
  if (req.body?.confirm !== true) return res.status(400).json({ error: 'Confirm the donation first.' });
  try {
    const r = await D.donate(req.body);
    await audit(req.user.id, 'daffy_donation', { ein: String(req.body.ein || '').replace(/\D/g, ''), amount: +req.body.amount, ok: r.ok }, req.ip);
    res.status(r.ok ? 200 : 502).json(r);
  } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});
api.get('/admin/security/legal-gates', async (req, res) => {
  const G = await import('./src/core/legal-gates.js');
  const log = await all("SELECT a.at, a.detail, u.email FROM audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE a.event = 'legal_gate_changed' ORDER BY a.id DESC LIMIT 20").catch(() => []);
  res.json({ gates: G.legalGates(), adviser: (await import('./src/admin/site.js')).adviserMode(), unlocked: (await import('./src/admin/server-admin.js')).isUnlocked(req), log });
});
api.get('/admin/security/play-check', async (req, res) => { if (!auth.rateLimit('playcheck:' + req.user.id, 20, 10 * 60e3)) return res.status(429).json({ error: 'Too many checks; try again in a few minutes' }); res.json(await (await import('./src/billing/play.js')).playCheck()); });
api.put('/admin/security/legal-gates/:id', async (req, res) => {
  if (!(await import('./src/admin/server-admin.js')).isUnlocked(req)) return res.status(403).json({ error: 'Confirm your password to change a legal gate.', adminUnlock: true });
  const G = await import('./src/core/legal-gates.js');
  try {
    const g = await G.setLegalGate(req.user, req.params.id, req.body?.on);
    await audit(req.user.id, 'legal_gate_changed', { gate: g.id, review: g.review, on: g.on }, req.ip);
    res.json({ gate: g });
  } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});
// Database read statistics (DB_READ_STATS=1): the top 30 statements by estimated rows read.
api.get('/admin/dbstats', (req, res) => res.json(dbStats(Math.min(100, +req.query.limit || 30))));
api.post('/admin/dbstats/reset', (req, res) => { resetDbStats(); res.json({ ok: true }); });
api.use('/admin/trust', trustAdminRouter);
// The owner's growth plan (GROW-01): where Brightolio is on its six steps, from the site's own numbers.
api.use('/admin/plan-progress', (req, res, next) => import('./src/admin/billion-plan.js').then(m => m.planRouter(req, res, next), next));
api.use('/luach', luachRouter);
api.use('/desk', deskRouter);
api.use('/fundamentals', fundamentalsRouter);
api.use('/instruments', instrumentsRouter);
api.use('/taxrates', taxRatesRouter);
api.use('/admin/comms', commsAdminRouter);
api.use('/admin/brokerage', (await import('./src/admin/brokerage.js')).brokerageRouter); // ACCT-01
api.use('/admin/sms-voice', smsVoiceAdminRouter);
const { betaNotice } = await import('./src/admin/beta.js'); // BETA-01
api.use('/admin/secret-questions', (await import('./src/admin/adminquestions.js')).adminQuestionsRouter); // SEC-27
api.use('/admin/sections', (await import('./src/admin/sections.js')).sectionsAdminRouter); // SECT-01
api.use('/admin/paytexts', PT.payTextsAdmin); // PAY-04
api.use('/admin/vonage', vonageAdminRouter); // the owner's updates by text and picture (VON-01)
api.use('/admin/telegram', telegramAdminRouter); // the owner's updates in Telegram (TG-01), off by default
api.use('/comms', commsRouter);
api.use('/admin/tools', toolsAdminRouter); // trading tools: AI kill switches and compliance log
api.use('/tools', toolsRouter);          // planning tools and the AI explainers (the AI ones have kill switches)
api.use('/statscan', statScanRouter);
api.use('/search', searchRouter);
api.use('/paper/orders', paperOrdersRouter);
api.use('/paper/conditional', conditionalRouter); // E-08
api.use('/brackets', bracketsRouter);
api.use('/staging', stagingRouter); // order lists: several orders, one review (STAGE-01)
api.use('/addons', addonsRouter);
api.use('/altlive', altLiveRouter);
api.use('/brief', briefRouter);
// Your holdings today (AITOOLS-05, src/wealth/mybrief.js): free, the member's own practice holdings and watchlist.
api.use('/mybrief', myBriefRouter);
api.use('/taxpilot', taxPilotRouter);
api.use('/levtrio-own', trioOwnRouter);
api.use('/rules', rulesRouter);
api.use('/exports', exportsRouter); // EXPORT-01
api.use('/combined', combinedRouter);
api.use('/equalize', equalizeRouter);
// Momentum Breakout (MB-01 to MB-05): paper only.
api.use('/breakout', (req, res, next) => import('./src/trading/breakout.js').then(m => m.breakoutRouter(req, res, next), next));
api.use('/levorb', (req, res, next) => import('./src/trading/levorb.js').then(m => m.levorbRouter(req, res, next), next));
// Positions grouped by strategy (POS-03).
api.use('/why', (req, res, next) => import('./src/trading/why.js').then(m => m.whyRouter(req, res, next), next));
api.use('/posstrategy', (req, res, next) => import('./src/trading/posstrategy.js').then(m => m.posStrategyRouter(req, res, next), next));
// Optional features each user switches on in Settings (src/core/extras.js).
api.use('/extras', (req, res, next) => import('./src/core/extras.js').then(m => m.extrasRouter(req, res, next), next));
api.use('/biz/owner', (req, res, next) => import('./src/business/ownerbooks.js').then(m => m.ownerBooksRouter(req, res, next), next)); // BOOKS-01, owner only
api.use('/books', (req, res, next) => import('./src/business/bankbooks.js').then(m => m.bankBooksRouter(req, res, next), next)); // BOOKS-02, the owner and the people they named
api.use('/biz', bizRouter);
api.use('/scripts', scriptsRouter);
api.use('/profiles', profilesRouter);
api.use('/sponsored', sponsoredRouter);
api.use('/invest', investRouter);
api.use('/stock', stockRouter);
api.use('/rates', ratesRouter);
api.use('/diversify', diversifyRouter);
// What a fund mix could return: an estimate behind the "Return estimates" legal gate (INVEST-01).
api.use('/fundpicker', (req, res, next) => import('./src/wealth/fundpicker.js').then(m => m.fundPickerRouter(req, res, next), next));
// The member's in-app inbox (INBOX-01): every alert and receipt, read or unread.
api.use('/client-perf', (req, res, next) => import('./src/core/client-perf.js').then(m => m.clientPerfRouter(req, res, next), next));
// Dividends received from Alpaca (DIV-01): the table, the totals and "Refresh now".
api.use('/divtrack', (req, res, next) => import('./src/wealth/divtrack.js').then(m => m.divtrackRouter(req, res, next), next));
// GROW-05: the review packet for the owner's lawyer (src/admin/legal-packet.js), admin only.
api.use('/admin/legal-packet', (req, res, next) => import('./src/admin/legal-packet.js').then(m => m.legalPacketRouter(req, res, next), next));
// The leveraged ETF trio (LEV-08): three funds a day, 7% trailing stops, closed at 15:30.
api.use('/levtrio', (req, res, next) => import('./src/trading/levtrio.js').then(m => m.levTrioRouter(req, res, next), next));
let dayCoach = null;
// The day trading hub (DAY-01): tilt meter, day plan, PDT counter, review, achievements.
api.use('/daycoach', (req, res, next) => import('./src/trading/daycoach.js').then(m => (dayCoach ||= m.dayCoachRouter())(req, res, next), next));
// Share cards (GROW-06): paper results and scanner lists as a picture and a link; public at /s/<id>.
let shareCards = null;
api.use('/share', (req, res, next) => import('./src/billing/sharecards.js').then(m => (shareCards ||= m.shareRouter({ summarize: accountSummary }))(req, res, next), next));
// DATA-01: the non-professional attestation and the monthly usage report (src/market/datalicense.js).
api.use('/datalicense', (req, res, next) => import('./src/market/datalicense.js').then(m => m.dataLicenseRouter(req, res, next), next));
api.use('/inbox', (req, res, next) => import('./src/messaging/inbox.js').then(m => m.inboxRouter(req, res, next), next));
// What a fund holds, from its latest SEC N-PORT report (M-10).
api.use('/fundholdings', (req, res, next) => import('./src/market/fundholdings.js').then(m => m.fundHoldingsRouter(req, res, next), next));
api.use('/estimate', (req, res, next) => import('./src/wealth/estimate.js').then(m => m.estimateRouter(req, res, next), next));
api.use('/newspicks', newspicksRouter);
api.use('/intraday', intradayRouter);
api.use('/income', incomeRouter);
api.use('/divscan', divscanRouter);
api.use('/highdiv', (req, res, next) => import('./src/trading/highdiv.js').then(m => m.highdivRouter(req, res, next), next));
api.use('/regime', regimeRouter);
api.use('/momentum', momentumRouter);
api.use('/active', activeRouter);
api.use('/hfofi', hfofiRouter);
// AI trading: agents and API, AI bots, AI signals, market intelligence, the chart co-pilot.
api.use('/agent', agentRouter(agentDeps));
api.use('/aibots', aiBotsRouter);
api.use('/aisignals', aiSignalsRouter);
api.use('/intel', intelRouter);
api.use('/chartai', chartCopilotRouter);
api.use('/chart/drawings', chartDrawingsRouter);
api.use('/sync', syncRouter); // A-10
api.get('/aiplans', (req, res) => res.json(aiPlanTable()));
api.use('/aifunds', aiFundsRouter);
api.use('/admin/aim', (req, res, next) => import('./src/aim/routes.js').then(m => m.aimAdminRouter(req, res, next), next)); // AIM-02
api.use('/ai-keys', (req, res, next) => import('./src/ai/memberkeys.js').then(m => m.aiKeysRouter(req, res, next), next)); // AIM-02
api.use('/aimanager', (req, res, next) => import('./src/aim/routes.js').then(m => m.aimRouter(req, res, next), next)); // AIM-01
api.use('/admin/aiteam', aiTeamRouter);
api.use('/admin/aichat', aiChatRouter); // AI team Chat job (flag ai_team_chat, off by default)
api.use('/quickbooks', quickbooksRouter);
api.use('/institutions', institutionsRouter);
api.use('/roundups', roundupRouter);
api.use('/code', codeRouter);
api.use('/ai', chatRouter({ extraTools: user => ({
  forecast: { description: "AI model forecast: chance the symbol is higher after N days, from a model trained on its history and tested walk-forward. Mention it is a probability, not a promise.", schema: { symbol: { type: 'string' }, horizon: { type: 'number' } }, required: ['symbol'],
    run: async ({ symbol, horizon }) => { const r = await forecastSymbol(user.id, String(symbol).toUpperCase(), { horizon: horizon || 5 }); return { symbol: r.symbol, ...r.forecast, outOfSample: r.metrics, topFeatures: r.importance.slice(0, 4) }; } },
}) }));
const cancelAlpaca = async id => { const t = await tradingFor(id); return t ? t.cancelAllOrders() : null; };
api.use('/admin/agents', agentsRouter());
api.use('/market/overview', overviewRouter);
api.use('/watchlists', watchlistsRouter);
api.use('/portfolio-risk', portfolioRiskRouter);
api.use('/admin/users', adminUsersRouter);
api.use('/retirement', retirementRouter);
api.use('/admin/hosting', hostingRouter);
api.use('/admin/android', androidAdminRouter);
api.use('/admin/server', (await import('./src/admin/server-admin.js')).serverAdminRouter);
api.use('/admin/keys', (await import('./src/core/keystore.js')).keysRouter);
api.use('/plain-research', plainResearchRouter);
// Live market-data stream (Admin → Market data → Live stream).
api.get('/admin/streams', auth.requireUser, auth.requireAdmin, async (req, res) => { const S = await import('./src/market/streams.js'); res.json(S.hub.status()); });
api.put('/admin/streams', auth.requireUser, auth.requireAdmin, async (req, res) => { const S = await import('./src/market/streams.js'); await S.saveSettings(req.body || {}); await audit(req.user.id, 'stream_settings', { provider: req.body?.provider }, req.ip); res.json(S.hub.status()); });
// Open questions from the audit: the owner records each answer and its status (Admin → SEO).
api.get('/admin/questions', async (req, res) => { const Q = await import('./src/admin/questions.js'); res.json(Q.questionList()); });
api.put('/admin/questions/:id', async (req, res) => { const Q = await import('./src/admin/questions.js'); const q = await Q.saveQuestion(req.params.id, req.body || {}); q ? res.json(q) : res.status(404).json({ error: 'Unknown question' }); });
api.use('/admin/seo', SEO.seoAdminRouter({ onChange: () => { htmlCache.clear(); import('./src/market/stockpage.js').then(m => m.clearCache()).catch(() => {}); } }));
api.use('/admin/site', adminSiteRouter);
api.get('/admin/issues', (req, res) => res.json({ issues: listIssues() }));
api.delete('/admin/issues', async (req, res) => { await clearIssues(); res.json({ ok: true }); });
api.get('/admin/client-errors', async (req, res) => res.json({ errors: await (await import('./src/core/clienterrors.js')).listClientErrors() }));
api.delete('/admin/client-errors', async (req, res) => { await (await import('./src/core/clienterrors.js')).clearClientErrors(); res.json({ ok: true }); });
api.use('/admin/phone-accounts', (req, res, next) => import('./src/messaging/phoneaccounts.js').then(m => m.phoneAccountsRouter(req, res, next), next));
api.use('/tokens', tokensRouter);
api.use('/wealth', wealthRouter);
api.use('/security', securityRouter({ cancelAlpaca }));
api.use('/auth/passkey', passkeyLoginRouter());
api.use('/learn', lessonsRouter);
api.use('/margin', marginRouter);
api.use('/prefs', prefsRouter);
api.use('/longterm', longtermRouter);
api.use('/exec', execRouter({ accounts: accountsFor }));
api.use('/risk', riskRouter({ summarize: accountSummary, cancelAlpaca: async id => { const t = await tradingFor(id); return t ? t.cancelAllOrders() : null; } }));
const U = auth.requireUser;
api.get('/admin/system', U, auth.requireAdmin, async (req, res) => res.json({ ...relStats(), capacity: recommendedReplicas(), queue: await queueStats(), replicaId: process.env.HOSTNAME || null }));
// "View as plan" for the owner: menus, limits and upgrade prompts as a user on that plan sees them.
// Also "view as" the other business mode (display only). Any preview needs the password (or email
// for Google/GitHub sign-ins) and a confirmation; going back to the owner view does not.
api.put('/admin/preview-plan', U, auth.requireAdmin, async (req, res) => {
  const b = req.body || {};
  const plan = Object.hasOwn(PLANS, b.plan) ? b.plan : null, adviser = typeof b.adviser === 'boolean' ? b.adviser : null;
  if (plan || adviser !== null) {
    if (b.confirmed !== true) throw Object.assign(new Error('Confirm the preview first'), { status: 400 });
    if (!await auth.confirmsAdmin(req, b)) throw Object.assign(new Error(req.user.password_set === 0 ? 'Type your email address to confirm' : 'Wrong password'), { status: 401 });
  }
  for (const [k, v] of [['previewPlan', plan], ['previewAdviser', adviser]]) {
    if (v !== null) await setSetting(req.user.id, k, v); else await run('DELETE FROM user_settings WHERE user_id = ? AND k = ?', req.user.id, k);
  }
  await audit(req.user.id, 'view_as', { plan, adviser }, req.ip);
  res.json({ previewPlan: plan, previewAdviser: adviser });
});
api.get('/queue', U, async (req, res) => res.json(await userQueue(req.user.id)));
api.get('/accounts', U, async (req, res) => res.json(await accountsFor(req.user.id, { manual: req.query.all === '1' })));
const wrap = fn => async (req, res) => Promise.resolve(fn(req, res)).catch(e => (e.name === 'StripeError' && logStripe(e.status >= 500 ? 'error' : 'warn', 'request_failed', { rid: req.id, method: req.method, path: req.path, status: e.stripeStatus, type: e.type, code: e.code, declineCode: e.declineCode, requestId: e.requestId }), res.status(e.status || 400).json({ error: e.message, ...(e.upgrade ? { upgrade: true, feature: e.feature } : {}), ...(e.snapReview ? { snapReview: e.snapReview } : {}), ...(e.needsConfirm ? { needsConfirm: e.needsConfirm } : {}), ...(e.needsAck ? { needsAck: e.needsAck } : {}), ...(e.needsLesson ? { needsLesson: e.needsLesson } : {}), ...(e.locked ? { locked: true } : {}) })));
const acct = req => { const a = req.query.account || req.body?.account; return ACCOUNT_IDS.includes(a) || (a === 'smart' && req.method === 'POST' && req.path === '/orders') ? a : 'paper'; };
// 402 with upgrade: true makes the app show the upgrade window instead of a plain error.
const upgrade = feature => Object.assign(new Error(`${feature} is part of the Pro plan`), { status: 402, upgrade: true, feature });
const needPlan = feature => (req, res, next) => (isPaid(req.user) ? next() : next(upgrade(feature)));

const publicPlans = () => Object.fromEntries(Object.entries(PLANS).map(([k, { perfFee, ...p }]) => [k, p]));
api.get('/config', async (req, res) => res.json({
  // Performance-fee rates are private: only admins receive them (Admin → Upgrades, Money & fees).
  plans: shownPlans(req.user?.role === 'admin' ? PLANS : publicPlans(), req.user?.plan), compare: COMPARE, growthCompare: GROWTH_COMPARE, tiers: TIERS, institutional: ONE_PLAN ? null : INSTITUTIONAL, trialDays: TRIAL_DAYS, presets: PRESETS, twilio: N.twilioEnabled(), stripe: N.stripeEnabled(), ai: llmEnabled(), aiModel: llmInfo(), email: N.emailEnabled(),
  marketData: dataEnabled(), hotline: process.env.TWILIO_FROM || null, ...(await import('./src/messaging/textline.js').then(TL => ({ textLine: TL.shownNumber(), textLineLive: TL.liveByText() }))), broker: brokerEnabled(), oauth: oauthEnabled(), google: googleEnabled(), github: githubEnabled(), assistant: aiEnabled(), adviser: adviserFor(req.user), version: version(),
  // The Google Play listing, once the app is published there (ANDROID_PLAY_URL, or ANDROID_PLAY=1 for the standard address).
  androidPlay: playUrl(),
  // ALP-SIGNUP: "Open a brokerage account" sends people to Alpaca's sign-up, then Connect.
  alpacaSignup: (await import('./src/alpaca/signup.js')).settings().web,
  beta: betaNotice(), // BETA-01: the beta notice, or null
  openAssistant: (await import('./src/alpaca/signup.js')).settings().assistant,
}));

// Lets the landing page (also the GitHub Pages copy) show only sign-up options that work.
api.get('/public/features', (req, res) => res.json({ version: version(), google: googleEnabled(), github: githubEnabled(), adviser: adviserFor(req.user), phone: N.twilioEnabled() ? process.env.TWILIO_FROM : null, ai: aiEnabled(), beta: betaNotice() }));
// Public, rate-limited demo backtest used by the landing page (also from the GitHub Pages copy).
api.post('/public/backtest', async (req, res) => {
  if (!auth.rateLimit('pub:' + req.ip, 20, 600e3)) return res.status(429).json({ error: 'Demo limit reached - create a free account for unlimited backtests' });
  const b = req.body || {}, symbol = String(b.symbol || 'SPY').toUpperCase().slice(0, 8);
  const preset = Object.hasOwn(PRESETS, b.preset) ? PRESETS[b.preset] : PRESETS['SMA cross'];
  const bars = await getBars(symbol, '2015-01-01', null);
  const cfg = { ...preset, capital: 10000 }, warm = warmupFor(cfg);
  res.json({ symbol, source: bars.source, ...(await cpu('cpu-tasks', 'demoBacktest', [bars.closes, cfg, warm, bars.dates])) });
});
api.post('/public/contact', async (req, res) => {
  const { name, email, subject, body } = req.body || {};
  if (!auth.rateLimit('contact:' + req.ip, 5, 3600e3)) return res.status(429).json({ error: 'Too many messages, try later' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email)) || !String(body || '').trim()) return res.status(400).json({ error: 'Email and message are required' });
  // SUP-02: which kind of device and which of our pages, so a report can be traced. No address, no exact browser version.
  const ua = String(req.get('user-agent') || ''), device = ua ? `${/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile|Brightolio/.test(ua)) ? 'Tablet' : /Mobi|iPhone|Android/.test(ua) ? 'Phone' : 'Computer'}, ${(await import('./src/messaging/email.js')).uaName(ua)}` : null, page = /^\/[\w./#-]{0,80}$/.test(String(req.body.page || '')) ? req.body.page : null;
  await run('INSERT INTO messages (user_id, name, email, subject, body, at, device, page) VALUES (?,?,?,?,?,?,?,?)', req.user?.id ?? null, String(name || '').slice(0, 100), String(email).slice(0, 200), String(subject || '').slice(0, 200), String(body).slice(0, 5000), now(), device, page);
  if (process.env.ADMIN_EMAIL) N.sendEmail(process.env.ADMIN_EMAIL, `[Brightolio] ${subject || 'New message'}`, `From: ${name} <${email}>\n\n${body}`).catch(() => {});
  res.json({ ok: true });
});

api.post('/backtest', U, wrap(async (req, res) => {
  const b = req.body, start = b.start || '2016-01-01';
  if (!auth.rateLimit('bt:' + req.user.id, 60, 60e3)) throw new Error('Slow down - too many backtests');
  const bars = await getBars(String(b.symbol || 'SPY'), start, req.user.id);
  const cfg = { entry: b.entry, exit: b.exit, sl: b.sl, tp: b.tp, ts: b.ts, size: b.size, cost: b.cost, capital: b.capital || 10000 };
  const warm = warmupFor(cfg);
  if (/\{/.test(cfg.entry + cfg.exit)) {
    // Every plan may optimize (PAPER-02): it runs on price history, no account; the credits pay for the work.
    await CR.spend(req.user, 'optimize', { memo: String(req.body.symbol || '').slice(0, 10) });
    // The optimizer and the backtest run in the CPU pool (src/core/cpu.js): never on the request thread.
    return res.json({ optimize: await cpu('cpu-tasks', 'optimizeRun', [bars.closes, cfg, warm, bars.dates]), source: bars.source });
  }
  const r = await cpu('cpu-tasks', 'fullBacktest', [bars.closes, cfg, warm, bars.dates]);
  res.json({ source: bars.source, symbol: String(b.symbol).toUpperCase(), ...r });
}));

api.post('/ai/strategy', U, wrap(async (req, res) => {
  if (!auth.rateLimit('ai:' + req.user.id, 20, 3600e3)) throw new Error('AI builder limit reached for this hour');
  res.json(await buildStrategy(req.body.prompt));
}));

api.get('/strategies', U, async (req, res) => res.json(await all('SELECT * FROM strategies WHERE user_id = ? ORDER BY id DESC', req.user.id)));
api.post('/strategies', U, wrap(async (req, res) => {
  const b = req.body;
  if (!b.name || !b.symbol || !b.entry) throw new Error('Name, symbol and entry rules are required');
  if (/\{/.test(b.entry + (b.exit || ''))) throw new Error('Pick one setting from the optimizer before saving (remove the { } choices)');
  compile(b.entry, [1, 2, 3]); compile(b.exit || '', [1, 2, 3]); // throws a readable error for bad rules
  const r = await run('INSERT INTO strategies (user_id, name, symbol, entry, exit, sl, tp, ts, size, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    req.user.id, String(b.name).slice(0, 80), String(b.symbol).toUpperCase(), b.entry, b.exit || '', +b.sl || 0, +b.tp || 0, +b.ts || 0, +b.size || 100, now());
  res.json({ id: Number(r.lastInsertRowid) });
}));
api.delete('/strategies/:id', U, async (req, res) => { await run('DELETE FROM strategies WHERE id = ? AND user_id = ?', +req.params.id, req.user.id); res.json({ ok: true }); });
api.post('/strategies/:id/deploy', U, wrap(async (req, res) => {
  const target = ACCOUNT_IDS.includes(req.body.account) ? req.body.account : null;
  if (target && target !== 'paper' && !isPaid(req.user)) throw upgrade('Running bots on your brokerage account');
  if (target === 'alpaca' && !(await tradingFor(req.user.id))) throw new Error('Connect Alpaca first');
  // How often the bot checks its rules: once a day near the close, hourly, or every 15 minutes
  // (intraday runs need the market-data source; crypto bots run around the clock).
  const freq = ['1Hour', '15Min'].includes(req.body.freq) ? req.body.freq : 'daily';
  if (freq !== 'daily' && !dataEnabled()) throw new Error('Hourly and 15-minute bots need the market-data source (ALPACA_KEY_ID / ALPACA_SECRET)');
  await run('UPDATE strategies SET deployed = ?, freq = ?, last_run = NULL, last_run_at = NULL WHERE id = ? AND user_id = ?', target, freq, +req.params.id, req.user.id);
  await audit(req.user.id, target ? 'bot_deployed' : 'bot_stopped', { id: +req.params.id, target }, req.ip);
  res.json({ ok: true });
}));

// Asset and company profiles (ASSET-01, src/market/asset-profiles.js): the drawer behind every ticker. Editorial data, no
// prices; leveraged funds carry the site's one risk note. Without a profile, the stock card's name if there is one.
api.get('/asset-profile/:sym', U, wrap(async (req, res) => {
  const sym = String(req.params.sym || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.\-]{0,11}$/.test(sym)) return res.status(400).json({ error: 'Not a ticker' });
  const A = await import('./src/market/asset-profiles.js'), p = A.profileFor(sym);
  const L = await import('./src/trading/leveraged.js'), risk = p?.assetType === 'Leveraged ETF' || L.ALL.some(x => x[0] === sym) ? L.RISK_NOTE : null;
  if (p) return res.json({ profile: p, risk, reviewed: A.REVIEWED });
  const card = await (await import('./src/market/stock.js')).cardFor(sym, req.user.id).catch(() => null);
  res.json({ profile: null, ...(risk ? { risk } : {}), fallback: { ticker: sym, name: card?.name && card.name !== sym ? String(card.name).slice(0, 120) : null } });
}));
api.get('/account', U, wrap(async (req, res) => {
  const a = acct(req), s = a === 'paper' ? await snapshotEquity(req.user.id) : await accountSummary(req.user.id, a);
  // Today's change of each holding (last price against the previous close), for Home's positions
  // table. Only with market data on; without it the column shows "-".
  if (s?.positions?.length && dataEnabled()) {
    const snaps = await dataSnapshots(s.positions.map(p => p.symbol)).catch(() => ({}));
    for (const p of s.positions) { const prev = snaps[p.symbol]?.prevDailyBar?.c; p.dayPl = prev && p.price ? +(p.qty * (p.price - prev)).toFixed(2) : null; }
  }
  // light=1 (the header's P&L chip): no history, which is the heavy part.
  res.json({ ...s, priceInfo: priceInfo(a, true, (s?.positions || []).map(p => p.symbol)), history: req.query.light ? [] : await portfolioHistory(req.user.id, a).catch(() => []) });
}));
// One order with its steps, the chart's orders, every fill, cancel by symbol, close one symbol (src/trading/ordercenter.js).
// What each account still holds: the positions lists ask it every few seconds while on screen (POS-08).
api.use('/positions', heldRouter);
api.use(orderCenter({ accountOf: acct, manualAccount: async (id, a) => !!(await (await import('./src/ext/routes.js')).accountsFor(id, { manual: true })).find(x => x.id === a)?.manual }));
api.get('/orders', U, wrap(async (req, res) => res.json(await listOrders(req.user.id, acct(req)))));
api.post('/orders', U, wrap(async (req, res) => {
  const a = acct(req);
  // Paper limit, stop and stop-limit orders wait for their price (src/trading/paperorders.js).
  if (a === 'paper' && PAPER_TYPES.includes(req.body?.type) && req.body.order_class !== 'bracket') {
    if (req.body.type === 'limit') await (await import('./src/trading/protect.js')).protectOrder(req.user.id, a, { symbol: req.body.symbol, side: req.body.side === 'sell' ? 'sell' : 'buy', type: 'limit', limit: req.body.limit_price, confirmed: req.body.confirmPrice === true }, 'web', { last: await lastPrice(String(req.body.symbol || '').trim().toUpperCase(), req.user.id).catch(() => null) });
    const o = await placePaperOrder(req.user.id, { ...req.body, source: 'web' }); await audit(req.user.id, 'paper_order', { id: o.id, type: o.type, status: o.status }, req.ip); return res.json({ ...o, status: o.status === 'filled' ? 'filled' : 'open (waiting for its price)' }); }
  const r = await placeOrder(req.user.id, a, req.body, 'web');
  await audit(req.user.id, 'order', { ...r }, req.ip);
  res.json(r);
}));
// "Close all positions" (the header button): sells everything in one account at the market price,
// after cancelling its open orders. Needs the word CLOSE, and the password for real money.
api.post('/positions/close-all', U, wrap(async (req, res) => {
  const a = String(req.body?.account || 'paper');
  if (!ACCOUNT_IDS.includes(a) && !/^alpaca/.test(a)) throw Object.assign(new Error('Pick an account'), { status: 400 });
  if (String(req.body?.confirmWord || '').trim().toUpperCase() !== 'CLOSE') throw Object.assign(new Error('Type CLOSE to confirm'), { status: 400 });
  const { accountsFor } = await import('./src/ext/routes.js');
  const acct = (await accountsFor(req.user.id, { manual: true })).find(x => x.id === a);
  if (acct?.manual) throw Object.assign(new Error('You confirm every order in this account yourself, so its positions are closed one at a time from the Positions page.'), { status: 409 });
  if (!acct?.connected) throw Object.assign(new Error('That account is not connected'), { status: 409 });
  if (acct.live && !await auth.confirmsIdentity(req.user, req.body || {})) throw Object.assign(new Error(req.user.password_set === 0 ? 'Type your email address to confirm' : 'Wrong password'), { status: 401 });
  const results = [];
  if (/^alpaca/.test(a)) {
    const { tradingForAccount } = await import('./src/alpaca/connections.js');
    const t = await tradingForAccount(req.user.id, a);
    if (!t) throw Object.assign(new Error('That Alpaca account is not connected'), { status: 409 });
    const r = await t.closeAllPositions(true);
    for (const x of Array.isArray(r) ? r : []) results.push({ symbol: x.symbol || x.body?.symbol, ok: !x.status || x.status < 300 });
  } else {
    if (a === 'paper') await cancelPaperOrders(req.user.id);
    const s = await accountSummary(req.user.id, a);
    for (const p of s.positions || []) {
      if (!p.qty) continue;
      // Longs are sold; shorts are bought back.
      try { await placeOrder(req.user.id, a, { symbol: p.symbol, side: p.qty > 0 ? 'sell' : 'buy', qty: Math.abs(p.qty) }, 'close-all'); results.push({ symbol: p.symbol, ok: true }); }
      catch (e) { results.push({ symbol: p.symbol, ok: false, error: e.message }); }
    }
  }
  await audit(req.user.id, 'positions_closed_all', { account: a, count: results.length }, req.ip);
  res.json({ account: acct.name, closed: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok), results });
}));
api.get('/quote/:symbol', U, wrap(async (req, res) => res.json({ symbol: req.params.symbol.toUpperCase(), price: await lastPrice(req.params.symbol, req.user.id) })));
api.post('/paper/reset', U, async (req, res) => {
  await cancelPaperOrders(req.user.id); // an order from before the reset must not trade the new balance
  await run("DELETE FROM positions WHERE user_id = ? AND account = 'paper'", req.user.id);
  await run("DELETE FROM fills WHERE user_id = ? AND account = 'paper'", req.user.id);
  await run("DELETE FROM equity_history WHERE user_id = ? AND account = 'paper'", req.user.id);
  await run('UPDATE paper_accounts SET cash = 100000, start_cash = 100000 WHERE user_id = ?', req.user.id);
  await run("UPDATE fee_state SET high_water = 100000, net_contrib = 100000 WHERE user_id = ? AND account = 'paper'", req.user.id);
  res.json({ ok: true });
});

api.get('/schedule', U, async (req, res) => res.json((await all('SELECT * FROM scheduled_orders WHERE user_id = ? ORDER BY active DESC, next_run', req.user.id)).map(o => { let runs = []; try { runs = JSON.parse(o.history || '[]'); } catch { runs = []; } const { history, ...rest } = o; return { ...rest, runs }; })));
// A scheduled trade. "When": a New York date and time (once or repeating: every trading day, chosen
// weekdays, monthly), at the close or N minutes before it, at the next open, or after a delay. Market or
// limit order (limit orders may run in extended hours on Alpaca). The plan (src/trading/schedule-plan.js) gives
// the start time, the grace window (missed by more and the order expires, never sent late), Alpaca's
// own auction order for the open and the close, and how precise the timing is.
function schedulePlan(req, { preview = false } = {}) {
  const b = req.body || {};
  const w = b.when && typeof b.when === 'object' ? b.when : { kind: 'at', date: b.date, time: b.time };
  if (!['at', 'close', 'open', 'delay'].includes(w.kind)) throw Object.assign(new Error('Pick when it should run'), { status: 400 });
  const repeat = w.kind === 'at' ? (b.repeat || 'once') : 'once';
  if (!['once', 'daily', 'weekly', 'monthly'].includes(repeat)) throw new Error('Bad repeat');
  const close = b.close && ['all', 'qty', 'pct', 'steps'].includes(b.close.mode) ? { mode: b.close.mode, pct: b.close.mode === 'pct' ? Math.min(100, Math.max(0, +b.close.pct || 0)) : null } : null;
  if (close?.mode === 'pct' && !(close.pct > 0)) throw Object.assign(new Error('Enter the percentage to close'), { status: 400 });
  // Scale out: 2 to 10 equal parts of what is held at each run, at least 5 minutes apart.
  if (close?.mode === 'steps') {
    close.steps = Math.round(+b.close.steps); close.everyMin = Math.round(+b.close.everyMin);
    if (!(close.steps >= 2 && close.steps <= 10)) throw Object.assign(new Error('Scale out in 2 to 10 steps'), { status: 400 });
    if (!(close.everyMin >= 5 && close.everyMin <= 1440)) throw Object.assign(new Error('Put 5 minutes to 1 day between the steps'), { status: 400 });
  }
  // A price condition checked when the order runs.
  let cond = null;
  if (b.condition && b.condition.op) {
    if (!['above', 'below'].includes(b.condition.op) || !(+b.condition.price > 0)) throw Object.assign(new Error('Enter the price for the condition'), { status: 400 });
    cond = { op: b.condition.op, price: +b.condition.price };
  }
  // A close of the whole position or a percentage needs no amount: it is worked out at run time.
  const needsAmount = !close || close.mode === 'qty';
  if (close?.mode === 'steps' && (b.repeat || 'once') !== 'once') throw Object.assign(new Error('A scale-out runs once, in steps'), { status: 400 });
  if (!preview && needsAmount && !(+b.qty > 0) && !(+b.notional > 0)) throw new Error('Give a quantity or dollar amount');
  if (close && +b.notional > 0) throw Object.assign(new Error('A scheduled close is in shares, not dollars'), { status: 400 });
  const symbol = String(b.symbol || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.\/-]{0,14}$/.test(symbol)) throw new Error('Enter a valid symbol');
  const account = acct(req);
  let plan, at, minutes = null, weekdays = null, monthDay = null;
  if (w.kind === 'at' && !(w.date && w.time) && b.at) { at = Date.parse(b.at); plan = { kind: 'at', nextRun: at, tif: null, graceMin: 15, precision: '' }; }
  else {
    plan = planWhen(w, { account, qty: +b.qty, notional: +b.notional, t: now() });
    at = plan.nextRun;
    if (w.kind === 'at') {
      minutes = plan.minutes;
      weekdays = repeat === 'weekly' ? [...new Set((Array.isArray(b.weekdays) ? b.weekdays : String(b.weekdays || '').split(',')).map(Number).filter(d => d >= 1 && d <= 5))].sort().join(',') || null : null;
      monthDay = +w.date.slice(8);
      // A repeating order whose first chosen day is not a run day starts on the next one.
      if (repeat !== 'once') { const first = nextRunOf({ repeat, run_minutes: minutes, weekdays, month_day: monthDay }, at - 1); if (first) at = first; }
    }
  }
  if (!(at > now() - 60e3)) throw new Error('Pick a time in the future');
  // A scale-out's later parts run at intervals, so it is never an auction order (those run only at the open or close).
  if (close?.mode === 'steps' && plan.tif) plan = { ...plan, tif: null, precision: plan.precision + ' A scale-out uses timed market orders, not the closing auction.' };
  // An end date (repeating schedules only): no run after the end of that New York day.
  let endAt = null;
  if (b.endDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.endDate)) throw Object.assign(new Error('Pick a valid end date'), { status: 400 });
    if (repeat === 'once') throw Object.assign(new Error('An end date is for repeating schedules'), { status: 400 });
    endAt = nyAt(b.endDate, 24 * 60) - 1;
    if (endAt < at) throw Object.assign(new Error('The end date is before the first run'), { status: 400 });
  }
  const type = ['limit', 'stop', 'stop_limit', 'trailing_stop'].includes(b.orderType) ? b.orderType : 'market', limit = ['limit', 'stop_limit'].includes(type) ? +b.limitPrice : null;
  if (!preview && type === 'limit' && !(limit > 0)) throw new Error('Enter the limit price');
  // Stop, stop-limit, trailing-stop and bracket orders: the same checks placeOrder makes, done now so a
  // mistake shows on the form instead of failing at run time.
  const bracket = !!b.bracket;
  const adv = { stop: +b.stopPrice || null, trailPct: +b.trailPercent || null, trailPrice: +b.trailPrice || null, tp: +b.takeProfit || null, sl: +b.stopLoss || null, slLimit: +b.stopLossLimit || null, bracket };
  if (!preview && (type !== 'market' && type !== 'limit' || bracket)) {
    if (close) throw Object.assign(new Error('A scheduled close is a market order'), { status: 400 });
    advancedOf({ type, side: b.side === 'sell' ? 'sell' : 'buy', qty: +b.qty, limit_price: limit, stop_price: adv.stop, trail_percent: adv.trailPct, trail_price: adv.trailPrice, ...(bracket ? { order_class: 'bracket', take_profit: { limit_price: adv.tp }, stop_loss: { stop_price: adv.sl, limit_price: adv.slLimit } } : {}) });
    if (account !== 'paper' && !String(account).startsWith('alpaca')) throw Object.assign(new Error('Stop, trailing-stop and bracket orders can be scheduled on Alpaca and practice accounts'), { status: 400 });
    if (account === 'paper' && type === 'trailing_stop') throw Object.assign(new Error('Trailing-stop orders are available on Alpaca accounts; the practice account takes limit, stop, stop-limit and bracket orders'), { status: 400 });
  }
  const extended = type === 'limit' && !b.bracket && !!b.extended && !plan.tif ? 1 : 0;
  if ((type !== 'market' || bracket) && plan.tif) plan = { ...plan, tif: null, precision: plan.precision + ' Sent as a timed order, not an auction order (auction orders are market orders).' };
  return { b, w, repeat, symbol, account, plan: { ...plan, nextRun: at }, at, minutes, weekdays, monthDay, type, limit, extended, close, endAt, cond, adv };
}
// What the review screen shows before a schedule is saved: when it runs (New York and the user's time),
// how precise that is, and the reminder that the price at run time may differ from the price now.
api.post('/schedule/preview', U, wrap(async (req, res) => {
  // An incomplete or past choice is shown on the form as a message, not as a failed request.
  let p; try { p = schedulePlan(req, { preview: true }); } catch (e) { if (e.status && e.status !== 400) throw e; return res.json({ error: e.message }); }
  res.json({ nextRun: p.at, kind: p.plan.kind, auction: p.plan.tif || null, graceMin: p.plan.graceMin, precision: p.plan.precision, repeat: p.repeat,
    priceNote: 'The price when the order runs may differ from the price now.', account: p.account, endAt: p.endAt,
    condition: p.cond ? `Only if ${p.symbol} is ${p.cond.op} ${p.cond.price.toFixed(2)} when it runs; otherwise nothing is sent.` : null,
    steps: p.close?.mode === 'steps' ? `In ${p.close.steps} equal parts of what is held then, ${p.close.everyMin} minutes apart; each part never exceeds the position.` : null });
}));
// Schedules on a real-money account need the same step-up confirmation as a live order.
const scheduleStepUp = (req, res, next) => (acct(req) === 'paper' ? next() : stepUpGuard(req, res, next));
// The columns a schedule's form sets (create and edit share them).
const scheduleCols = (p, userId) => {
  const { b, w, repeat, symbol, account, plan, at, minutes, weekdays, monthDay, type, limit, extended, close, endAt, cond, adv } = p;
  return {
    user_id: userId, account, symbol, side: b.side === 'sell' ? 'sell' : 'buy', qty: +b.qty || null, notional: +b.notional || null, repeat, next_run: at,
    run_minutes: minutes, weekdays, month_day: monthDay, order_type: type, limit_price: limit, extended,
    when_kind: w.kind, close_offset: w.kind === 'close' ? plan.offsetMin ?? 0 : null, grace_min: plan.graceMin ?? null, tif: plan.tif || null,
    close_mode: close?.mode || null, close_pct: close?.pct ?? null, end_at: endAt,
    cond_op: cond?.op || null, cond_price: cond?.price ?? null, close_steps: close?.steps ?? null, step_every_min: close?.everyMin ?? null, steps_done: 0,
    stop_price: ['stop', 'stop_limit'].includes(type) ? adv.stop : null, trail_percent: type === 'trailing_stop' ? adv.trailPct : null, trail_price: type === 'trailing_stop' ? adv.trailPrice : null,
    bracket: adv.bracket ? 1 : 0, tp_price: adv.bracket ? adv.tp : null, sl_price: adv.bracket ? adv.sl : null, sl_limit: adv.bracket ? adv.slLimit : null,
  };
};
const whenText = at => new Date(at).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' New York time';
api.post('/schedule', U, needPlan('Scheduled trades'), scheduleStepUp, wrap(async (req, res) => {
  const p = schedulePlan(req), c = { ...scheduleCols(p, req.user.id), created_at: now() };
  const r = await run(`INSERT INTO scheduled_orders (${Object.keys(c).join(', ')}) VALUES (${Object.keys(c).map(() => '?').join(',')})`, ...Object.values(c));
  const id = Number(r.lastInsertRowid);
  await recordRun(id, 'created', `first run ${whenText(p.at)}`);
  await notifyAgentUser(req.user.id, `Scheduled: ${c.close_mode ? 'close of' : c.side} ${c.symbol}, first run ${whenText(p.at)}. You can edit, pause or cancel it under Scheduled trades.`).catch(() => {});
  res.json({ id, nextRun: p.at, auction: p.plan.tif || null, graceMin: p.plan.graceMin, precision: p.plan.precision });
}));
// Editing or resuming a schedule that touches a real-money account (before or after the change)
// needs the same step-up confirmation as creating one.
const ownSchedule = async req => {
  const o = await one('SELECT * FROM scheduled_orders WHERE id = ? AND user_id = ?', +req.params.id, req.user.id);
  if (!o) throw Object.assign(new Error('No such scheduled order'), { status: 404 });
  return o;
};
const scheduleEditStepUp = (req, res, next) => ownSchedule(req).then(o => {
  const live = o.account !== 'paper' || (req.body?.account !== undefined && acct(req) !== 'paper');
  return live ? stepUpGuard(req, res, next) : next();
}, e => res.status(e.status || 400).json({ error: e.message }));
api.put('/schedule/:id', U, needPlan('Scheduled trades'), scheduleEditStepUp, wrap(async (req, res) => {
  const o = await ownSchedule(req);
  if (!o.active) throw Object.assign(new Error('This scheduled order has finished or was cancelled; create a new one'), { status: 409 });
  const p = schedulePlan(req), c = scheduleCols(p, req.user.id);
  delete c.user_id;
  // Conditional on the run time it was read with, so an edit can never collide with a run in progress.
  const u = await run(`UPDATE scheduled_orders SET ${Object.keys(c).map(k => k + ' = ?').join(', ')} WHERE id = ? AND user_id = ? AND active = 1 AND next_run = ?`, ...Object.values(c), o.id, req.user.id, o.next_run);
  if (!u.changes) throw Object.assign(new Error('This scheduled order just ran or changed; reload and try again'), { status: 409 });
  await recordRun(o.id, 'edited', `next run ${whenText(p.at)}`);
  await notifyAgentUser(req.user.id, `Scheduled ${c.close_mode ? 'close of' : c.side} ${c.symbol} was changed: next run ${whenText(p.at)}.`).catch(() => {});
  res.json({ id: o.id, nextRun: p.at, auction: p.plan.tif || null, graceMin: p.plan.graceMin, precision: p.plan.precision });
}));
// Pause and resume. Resuming a real-money schedule needs step-up; a paused order does not run, and on
// resume a time that has passed by more than its window expires (never sent late).
api.post('/schedule/:id/pause', U, (req, res, next) => ownSchedule(req).then(o => (req.body?.paused === false && o.account !== 'paper' ? stepUpGuard(req, res, next) : next()),
  e => res.status(e.status || 400).json({ error: e.message })), wrap(async (req, res) => {
  const o = await ownSchedule(req), paused = req.body?.paused !== false;
  if (!o.active) throw Object.assign(new Error('This scheduled order has finished or was cancelled'), { status: 409 });
  if (!paused && !isPaid(req.user)) throw upgrade('Scheduled trades');
  await run('UPDATE scheduled_orders SET paused = ? WHERE id = ? AND user_id = ?', paused ? 1 : 0, o.id, req.user.id);
  await recordRun(o.id, paused ? 'paused' : 'resumed');
  res.json({ ok: true, paused });
}));
// The market calendar for the date picker: closed days (holidays) and early closes between two dates.
api.get('/trading-calendar', async (req, res) => {
  const ok = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
  const from = ok(req.query.from) ? req.query.from : nyTime(now()).day;
  const to = ok(req.query.to) && req.query.to >= from && req.query.to <= addDays(from, 400) ? req.query.to : addDays(from, 120);
  res.set('Cache-Control', 'public, max-age=3600').json({ from, to, days: closedDays(from, to), session: { open: '09:30', close: '16:00', earlyClose: '13:00' }, now: now(), ny: nyTime(now()) });
});
api.delete('/schedule/:id', U, wrap(async (req, res) => {
  const c = await run('UPDATE scheduled_orders SET active = 0 WHERE id = ? AND user_id = ? AND active = 1', +req.params.id, req.user.id);
  if (c.changes) await recordRun(+req.params.id, 'cancelled');
  res.json({ ok: true });
}));

api.get('/alerts', U, async (req, res) => res.json(await all('SELECT * FROM alerts WHERE user_id = ? ORDER BY id DESC', req.user.id)));
api.post('/alerts', U, wrap(async (req, res) => {
  const a = (await import('./src/market/price-alerts.js')).parseAlert(req.body || {});
  if (Number((await one('SELECT COUNT(*) AS n FROM alerts WHERE user_id = ? AND active = 1', req.user.id))?.n || 0) >= 200) throw Object.assign(new Error('You have 200 active alerts; delete some first.'), { status: 400 });
  if (a.kind === 'ind' && Number((await one("SELECT COUNT(*) AS n FROM alerts WHERE user_id = ? AND active = 1 AND kind = 'ind'", req.user.id))?.n || 0) >= 50) throw Object.assign(new Error('You have 50 active indicator alerts; delete some first.'), { status: 400 });
  await run('INSERT INTO alerts (user_id, symbol, op, price, kind, repeat, quiet_min, line, created_at) VALUES (?,?,?,?,?,?,?,?,?)', req.user.id, a.symbol, a.op, a.price, a.kind, a.repeat, a.quiet_min, a.line ?? null, now());
  (await import('./src/market/streams.js')).resetAlertCache?.();
  res.json({ ok: true });
}));
api.put('/alerts/:id', U, wrap(async (req, res) => { if (req.body?.price != null) { const r = await (await import('./src/market/price-alerts.js')).moveAlert(req.user.id, +req.params.id, req.body); (await import('./src/market/streams.js')).resetAlertCache?.(); return res.json(r); } await run('UPDATE alerts SET active = ? WHERE id = ? AND user_id = ?', req.body?.active === true ? 1 : 0, +req.params.id, req.user.id); (await import('./src/market/streams.js')).resetAlertCache?.(); res.json({ ok: true }); }));
api.delete('/alerts/:id', U, async (req, res) => { await run('DELETE FROM alerts WHERE id = ? AND user_id = ?', +req.params.id, req.user.id); res.json({ ok: true }); });

// --- integrations: Alpaca + QuantConnect keys are encrypted at rest ---
api.get('/integrations', U, async (req, res) => {
  const a = await getCred(req.user.id, 'alpaca'), q = await getCred(req.user.id, 'quantconnect');
  res.json({ alpaca: a ? { connected: true, live: !!a.live, keyHint: a.k.slice(0, 4) + '…' } : { connected: false }, quantconnect: q ? { connected: true, userId: q.userId } : { connected: false } });
});
api.post('/integrations/alpaca', U, wrap(async (req, res) => {
  const { keyId, secret, live } = req.body;
  if (!keyId || !secret) throw new Error('Key id and secret are required');
  const c = { k: String(keyId).trim(), s: String(secret).trim(), live: !!live };
  const r = await fetch((c.live ? 'https://api.alpaca.markets' : 'https://paper-api.alpaca.markets') + '/v2/account', { headers: { 'APCA-API-KEY-ID': c.k, 'APCA-API-SECRET-KEY': c.s } });
  if (!r.ok) throw new Error('Alpaca rejected these keys (' + r.status + ')');
  const a = await r.json();
  await run('INSERT INTO credentials (user_id, provider, blob) VALUES (?,?,?) ON CONFLICT DO UPDATE SET blob = excluded.blob', req.user.id, 'alpaca', encrypt(c));
  if (!(await one("SELECT 1 FROM fee_state WHERE user_id = ? AND account = 'alpaca'", req.user.id))) await adjustForCashflow(req.user.id, 'alpaca', +a.equity);
  await audit(req.user.id, 'alpaca_connected', { live: c.live }, req.ip);
  res.json({ ok: true, equity: +a.equity });
}));
api.post('/integrations/quantconnect', U, needPlan('Connecting QuantConnect'), wrap(async (req, res) => {
  const c = { userId: String(req.body.userId).trim(), token: String(req.body.token).trim() };
  await QC.qc(c, '/authenticate');
  await run('INSERT INTO credentials (user_id, provider, blob) VALUES (?,?,?) ON CONFLICT DO UPDATE SET blob = excluded.blob', req.user.id, 'quantconnect', encrypt(c));
  res.json({ ok: true });
}));
api.delete('/integrations/:p', U, async (req, res) => { await run('DELETE FROM credentials WHERE user_id = ? AND provider = ?', req.user.id, req.params.p); res.json({ ok: true }); });

const qcCred = async req => { const c = await getCred(req.user.id, 'quantconnect'); if (!c) throw new Error('Connect QuantConnect in Settings first'); return c; };
api.get('/qc/templates', U, async (req, res) => res.json(Object.keys(QC.TEMPLATES)));
api.get('/qc/projects', U, wrap(async (req, res) => res.json(await QC.listProjects(await qcCred(req)))));
api.post('/qc/projects', U, needPlan('QuantConnect cloud projects'), wrap(async (req, res) => {
  const code = (Object.hasOwn(QC.TEMPLATES, req.body.template) && QC.TEMPLATES[req.body.template]) || req.body.code;
  if (!code) throw new Error('Pick a template or paste code');
  res.json({ id: await QC.createProject(await qcCred(req), String(req.body.name || req.body.template).slice(0, 60), code) });
}));
api.post('/qc/projects/:id/backtest', U, needPlan('QuantConnect cloud backtests'), wrap(async (req, res) => res.json({ backtestId: await QC.startBacktest(await qcCred(req), +req.params.id, req.body.name) })));
api.get('/qc/projects/:id/backtests', U, wrap(async (req, res) => res.json(await QC.listBacktests(await qcCred(req), +req.params.id))));
api.get('/qc/projects/:id/backtests/:bt', U, wrap(async (req, res) => res.json(await QC.readBacktest(await qcCred(req), +req.params.id, req.params.bt))));
api.get('/qc/live', U, wrap(async (req, res) => res.json(await QC.listLive(await qcCred(req)))));

// --- phone + PIN for SMS / hotline ---
api.post('/phone', U, wrap(async (req, res) => {
  const phone = normalizePhone(req.body.phone);
  if (!/^\+\d{10,15}$/.test(phone)) throw new Error('Enter your phone number, e.g. 718 555 1234 or +17185551234');
  if (await one('SELECT id FROM users WHERE phone = ? AND id != ?', phone, req.user.id)) throw new Error('Number already linked to another account');
  if (!auth.rateLimit('phone:' + req.user.id, 5, 3600e3)) throw new Error('Too many codes requested');
  const code = String(crypto.randomInt(100000, 1000000));
  await run('UPDATE users SET phone = ?, phone_verified = 0, phone_code = ?, phone_code_expires = ? WHERE id = ?', phone, await hashSecret(code), now() + 10 * 60e3, req.user.id);
  const sent = await N.sendSms(phone, `Brightolio code: ${code}`);
  res.json({ ok: true, devCode: sent.simulated && process.env.NODE_ENV !== 'production' ? code : undefined });
}));
api.post('/phone/verify', U, wrap(async (req, res) => {
  if (!auth.rateLimit('phonev:' + req.user.id, 5, 15 * 60e3)) throw new Error('Too many attempts. Request a new code in 15 minutes.');
  if (!req.user.phone_code || req.user.phone_code_expires < now()) throw new Error('This code expired. Request a new one.');
  if (!await verifySecret(String(req.body.code || ''), req.user.phone_code)) throw new Error('Wrong code');
  // Only for the number this code went to: it may have been changed while the code was checked.
  if (!(await run('UPDATE users SET phone_verified = 1, phone_code = NULL WHERE id = ? AND phone = ? AND phone_code = ?', req.user.id, req.user.phone, req.user.phone_code)).changes) throw new Error('This code expired. Request a new one.');
  await audit(req.user.id, 'phone_verified', null, req.ip);
  res.json({ ok: true });
}));
api.post('/pin', U, needPlan('Trading by text and phone'), wrap(async (req, res) => {
  if (!await verifySecret(String(req.body.password || ''), req.user.pass_hash)) throw new Error('Wrong password');
  if (!/^\d{4,8}$/.test(String(req.body.pin))) throw new Error('PIN must be 4-8 digits');
  await run('UPDATE users SET pin_hash = ? WHERE id = ?', await hashSecret(String(req.body.pin)), req.user.id);
  res.json({ ok: true });
}));
api.post('/command', U, wrap(async (req, res) => res.json({ reply: await smsReply(req.user, String(req.body.text || '')) })));
// Without the Twilio number, the help shown is the text line's (practice orders unless the owner's gate is on).
api.get('/command/help', U, async (req, res) => {
  const TL = await import('./src/messaging/textline.js');
  res.json({ help: N.twilioEnabled() ? HELP : helpText({ live: TL.liveByText(), line: !!TL.shownNumber() }) });
});

// Push notifications on this device (src/messaging/webpush.js; Settings → Notifications). Opt-in, free, per device.
api.get('/push', U, wrap(async (req, res) => {
  const W = await import('./src/messaging/webpush.js');
  res.json({ publicKey: (await W.vapidKeys()).publicKey, kinds: W.KINDS, devices: await W.devices(req.user.id) });
}));
api.post('/push/subscribe', U, wrap(async (req, res) => {
  const W = await import('./src/messaging/webpush.js');
  res.json({ devices: await W.subscribe(req.user.id, req.body?.subscription, req.body?.kinds, req.get('user-agent')?.replace(/\(.*?\)/g, '').trim()) });
}));
api.post('/push/unsubscribe', U, wrap(async (req, res) => {
  const W = await import('./src/messaging/webpush.js');
  await W.unsubscribe(req.user.id, req.body?.endpoint); res.json({ devices: await W.devices(req.user.id) });
}));
api.post('/push/test', U, wrap(async (req, res) => {
  const W = await import('./src/messaging/webpush.js');
  res.json(await W.pushToUser(req.user.id, { title: 'Brightolio', body: 'Notifications work on this device.', url: '/app#/settings', kind: 'alerts', save: false }));
}));
// Event alerts (src/market/event-alerts.js): news and volume spikes on watched symbols; one tap turns one off.
api.get('/event-alerts', U, wrap(async (req, res) => { const E = await import('./src/market/event-alerts.js'); res.json({ alerts: await E.listAlerts(req.user.id), kinds: E.KINDS }); }));
api.post('/event-alerts', U, wrap(async (req, res) => res.json({ alerts: await (await import('./src/market/event-alerts.js')).addAlert(req.user.id, req.body || {}) })));
api.put('/event-alerts/:id', U, wrap(async (req, res) => { const E = await import('./src/market/event-alerts.js'); await E.setActive(req.user.id, req.params.id, req.body?.active === true); res.json({ alerts: await E.listAlerts(req.user.id) }); }));
// Insider trades from SEC Form 4 (src/market/insiders.js): the market list and one stock's filings. Public, delayed data.
api.get('/insiders', U, wrap(async (req, res) => {
  const I = await import('./src/market/insiders.js'), q = req.query;
  res.json(await I.marketList({ code: q.code || 'P', minValue: +q.minValue || 0, role: String(q.role || '').slice(0, 30), cluster: q.cluster === '1', days: Math.min(90, Math.max(1, +q.days || 30)) }));
}));
api.get('/insiders/:symbol', U, wrap(async (req, res) => res.json(await (await import('./src/market/insiders.js')).forSymbol(req.params.symbol))));
// Congressional trades from House and Senate PTRs (src/market/congress.js, I-03). Public, delayed data.
api.get('/congress', U, wrap(async (req, res) => { const q = req.query; res.json(await (await import('./src/market/congress.js')).list({ symbol: q.symbol, member: q.member, tx: q.tx, days: q.days, minAmount: q.minAmount, chamber: q.chamber })); }));
// The owner's "Ask AI" box (src/ai/ai-requests.js, ASK-01): Admin saves requests; the ai-requests workflow
// publishes them to ai/requests.md with CRON_SECRET and sends back the statuses the assistants set there.
api.get('/admin/ai-requests', wrap(async (req, res) => { const Q = await import('./src/ai/ai-requests.js'); res.json({ requests: await Q.listRequests(), statuses: Q.STATUSES }); }));
api.post('/admin/ai-requests', wrap(async (req, res) => { const Q = await import('./src/ai/ai-requests.js'); res.json({ request: await Q.addRequest(req.body?.text), requests: await Q.listRequests() }); }));

// Why the market moved today (src/market/index-movers.js, MOVE-01): the large companies whose market value changed most,
// and their news. The same for everyone, so it is worked out at most every 10 minutes.
let whyCache = null;
api.get('/market/why', U, wrap(async (req, res) => {
  if (whyCache && Date.now() - whyCache.at < 10 * 60e3) return res.json(whyCache);
  const D = await import('./src/alpaca/data.js'), F = await import('./src/market/fundamentals.js'), M = await import('./src/market/index-movers.js');
  if (!D.dataEnabled()) return res.json({ off: true, note: 'Needs market data, which is not set up on this server.' });
  const deps = {
    snapshots: syms => D.snapshots(syms),
    news: syms => D.news({ symbols: syms, limit: 20, start: new Date(Date.now() - 36 * 3600e3).toISOString() }),
    companies: async syms => { const [t, f] = await Promise.all([F.tickerCiks(), F.frames()]); return Object.fromEntries(syms.map(s => { const c = t[s.replace('.', '-')] || t[s]; return [s, { name: c?.name, shares: c ? f.sh?.[c.cik] : null }]; })); },
  };
  whyCache = await M.whyMoved(deps, F.UNIVERSE);
  res.json(whyCache);
}));

// Companies by category (src/market/categories.js, UX-01): the large companies by sector, with today's moves. The same
// for everyone, so it is worked out at most every 5 minutes.
let catCache = null;
api.get('/market/categories', U, wrap(async (req, res) => {
  if (catCache && Date.now() - catCache.at < 5 * 60e3) return res.json(catCache);
  const [C, F, P, O, D] = await Promise.all([import('./src/market/categories.js'), import('./src/market/fundamentals.js'), import('./src/wealth/portfoliorisk.js'), import('./src/market/overview.js'), import('./src/alpaca/data.js')]);
  const etfs = O.SECTORS, syms = [...F.UNIVERSE, ...etfs.map(([e]) => e)];
  const [snaps, tick, fr] = await Promise.all([D.dataEnabled() ? D.snapshots(syms).catch(() => ({})) : {}, F.tickerCiks().catch(() => ({})), F.frames().catch(() => ({}))]);
  const cik = s => tick[s.replace('.', '-')] || tick[s];
  const names = Object.fromEntries(F.UNIVERSE.map(s => [s, cik(s)?.name]).filter(([, n]) => n));
  // Shares outstanding from SEC filings, for each company's market value on the treemap (UX-03).
  const shares = Object.fromEntries(F.UNIVERSE.map(s => [s, cik(s) ? fr?.sh?.[cik(s).cik] : null]).filter(([, n]) => n > 0));
  catCache = { at: Date.now(), categories: C.groupCompanies({ universe: F.UNIVERSE, sectorOf: P.sectorOf, snaps, names, etfs, shares }), live: D.dataEnabled(), note: 'Grouped by each company\'s usual sector. Prices from the market-data source; information, not advice.' };
  res.json(catCache);
}));

// Portfolio fundamentals (src/market/portfolio-fundamentals.js, VAL-02): the holdings' P/E, growth, margin and sector mix
// beside the 125 largest US companies, from SEC filings and today's prices. Information, not advice.
api.get('/portfolio/fundamentals', U, wrap(async (req, res) => {
  const account = ['paper', 'all'].includes(req.query.account) || /^alpaca(:\d{1,3})?$/.test(req.query.account || '') ? req.query.account : 'paper';
  const [{ positionsOf }, F, P, PF] = await Promise.all([import('./src/wealth/pnlwhy.js'), import('./src/market/fundamentals.js'), import('./src/wealth/portfoliorisk.js'), import('./src/market/portfolio-fundamentals.js')]);
  const [{ positions }, s] = await Promise.all([positionsOf(req.user.id, account), F.screen(req.user.id).catch(() => null)]);
  if (!s?.all?.length) return res.json({ off: true, note: 'Company figures from SEC filings are not available right now.' });
  res.json({ account, year: s.year, ...PF.portfolioFundamentals(positions.filter(p => !p.symbol.includes('/')), s.all, P.sectorOf),
    note: `From the companies' ${s.year} annual filings with the SEC and today's prices; the market is the 125 largest US companies weighted by market value (a stand-in for the S&P 500). Dividend yield is not covered here yet. Information, not advice.` });
}));

// --- billing, funding, fees ---
api.post('/billing/checkout', U, wrap(async (req, res) => res.json(await startCheckout(req.user, { plan: req.body.plan, interval: req.body.interval, ip: req.ip, onPage: req.body.onPage === true })))); // src/billing/checkout.js
api.use('/billing/texts', PT.payTextsRouter); // PAY-04
api.use('/billing/manage', manageRouter()); // PAY-06
api.use('/billing/play', (await import('./src/billing/play.js')).playRouter); // OWN-23
// PAY-01: back from Stripe. Asks Stripe about this member's own checkout, so the plan is on even when the webhook is late.
api.post('/billing/confirm', U, wrap(async (req, res) => res.json(await (await import('./src/billing/confirm.js')).confirmCheckout(req.user.id))));
// Self-service: change card, switch or cancel plan, download invoices (Stripe Billing Portal).
// Trial-end reminders by email (src/billing/trial-notice.js): off unless the member turns them on.
api.put('/billing/trial-emails', U, wrap(async (req, res) => {
  await (await import('./src/billing/trial-notice.js')).setTrialEmails(req.user.id, req.body?.on === true);
  res.json({ on: req.body?.on === true });
}));
// GROW-07: the optional cancel question, pause and resume (src/billing/retention.js).
let retention = null;
api.use('/billing/retention', (req, res, next) => Promise.all([import('./src/billing/retention.js'), import('./src/billing/stripe-client.js')])
  .then(([m, sc]) => (retention ||= m.retentionRouter({ stripeGet: sc.stripeGet, stripePost: sc.stripePost, idemKey: sc.idemKey }))(req, res, next), next));
api.get('/admin/churn', U, auth.requireAdmin, wrap(async (req, res) => res.json(await (await import('./src/billing/retention.js')).adminChurn({ months: Math.min(24, Math.max(3, +req.query.months || 12)) }))));
api.post('/billing/portal', U, wrap(async (req, res) => {
  if (!req.user.stripe_customer) throw new Error('No billing account yet - choose a plan first');
  res.json({ url: (await N.billingPortal({ customer: req.user.stripe_customer, baseUrl: PUBLIC_URL })).url });
}));

// ---------- referrals ----------
api.get('/referrals', U, wrap(async (req, res) => {
  let code = req.user.ref_code;
  if (!code) { code = crypto.randomBytes(6).toString('hex').slice(0, 8); await run('UPDATE users SET ref_code = ? WHERE id = ?', code, req.user.id); }
  const invited = await one('SELECT COUNT(*) n, SUM(CASE WHEN referral_rewarded = 1 THEN 1 ELSE 0 END) paid FROM users WHERE referred_by = ?', req.user.id);
  const credit = await one("SELECT COALESCE(SUM(amount), 0) total FROM ledger WHERE user_id = ? AND kind = 'referral_credit'", req.user.id);
  const m = moneySettings();
  res.json({ code, link: `${PUBLIC_URL}/?ref=${code}`, invited: invited.n || 0, paying: invited.paid || 0, credit: credit.total, reward: m.referralCredit, friendDays: TRIAL_DAYS + m.friendTrialBonusDays, milestones: m.milestones, next: nextMilestone(invited.paid || 0), creators: (await import('./src/core/legal-gates.js')).legalGate('creatorProgram') });
}));
api.post('/funding/deposit', U, wrap(async (req, res) => {
  const amount = +req.body.amount, a = acct(req);
  if (!(amount >= 10 && amount <= 10000)) throw new Error('Deposits are $10 - $10,000');
  if (a === 'paper') {
    await run('UPDATE paper_accounts SET cash = cash + ?, start_cash = start_cash + ? WHERE user_id = ?', amount, amount, req.user.id);
    await adjustForCashflow(req.user.id, 'paper', amount);
    await run('INSERT INTO ledger (user_id, kind, amount, status, memo, at) VALUES (?,?,?,?,?,?)', req.user.id, 'deposit', amount, 'simulated', 'Paper deposit', now());
    return res.json({ ok: true, simulated: true });
  }
  // Real deposits start only while the owner's switch is on (Admin → Security → Legal gates → Member deposits; DEP-01).
  const G = await import('./src/core/legal-gates.js');
  if (!G.depositsAllowed()) return res.status(403).json({ error: G.DEPOSITS_OFF, depositsOff: true });
  // Real deposits: the cheapest enabled method unless the user picked one; the owner's service fee is added on top.
  const avail = PAY.methods();
  if (!avail.length) throw new Error('Deposits are not configured yet (Stripe, Helcim, Square or Authorize.net keys in Admin → Keys)');
  const method = avail.find(m => m.id === req.body.method)?.id || avail[0].id, fee = PAY.serviceFee(amount);
  const l = await run('INSERT INTO ledger (user_id, kind, amount, status, memo, at) VALUES (?,?,?,?,?,?)', req.user.id, 'deposit', amount, 'pending', `${PAY.PROVIDERS[method].name} deposit (${PAY.PROVIDERS[method].via})`, now());
  const ledgerId = Number(l.lastInsertRowid);
  if (fee > 0) await run('INSERT INTO ledger (user_id, kind, amount, status, ref, memo, at) VALUES (?,?,?,?,?,?,?)', req.user.id, 'deposit_fee', fee, 'pending', `fee:${ledgerId}`, `Service fee for deposit #${ledgerId}`, now());
  if (method === 'square') {
    const q = await PAY.squareStart({ total: amount + fee, ledgerId, baseUrl: PUBLIC_URL });
    await run('INSERT INTO payment_sessions (ledger_id, provider, secret, total, created_at) VALUES (?,?,?,?,?)', ledgerId, 'square', q.orderId, amount + fee, now());
    return res.json({ url: q.url, fee });
  }
  if (method === 'authorizenet') {
    const a = await PAY.anetStart({ total: amount + fee, ledgerId, baseUrl: PUBLIC_URL });
    await run('INSERT INTO payment_sessions (ledger_id, provider, secret, total, created_at) VALUES (?,?,?,?,?)', ledgerId, 'authorizenet', a.token, amount + fee, now());
    return res.json({ url: `/api/funding/authorizenet/${ledgerId}`, fee });
  }
  if (method === 'helcim') {
    const h = await PAY.helcimStart({ total: amount + fee, ledgerId });
    await run('INSERT INTO payment_sessions (ledger_id, provider, secret, total, created_at) VALUES (?,?,?,?,?)', ledgerId, 'helcim', h.secretToken, amount + fee, now());
    return res.json({ helcim: { checkoutToken: h.checkoutToken }, ledgerId, fee });
  }
  const s = await PAY.stripeDeposit({ method, amount, fee, email: req.user.email, userId: req.user.id, ledgerId, baseUrl: PUBLIC_URL, onPage: req.body.onPage === true });
  res.json({ ...payAnswer(s), fee });
}));
// Authorize.net's payment page takes the token by form POST; this page carries it there.
api.get('/funding/authorizenet/:id', U, wrap(async (req, res) => {
  const sess = await one("SELECT p.secret, p.total, l.user_id, l.status FROM payment_sessions p JOIN ledger l ON l.id = p.ledger_id WHERE p.ledger_id = ? AND p.provider = 'authorizenet'", +req.params.id);
  if (!sess || sess.user_id !== req.user.id || sess.status !== 'pending') return res.redirect('/app#/funding');
  // The switch went off after the deposit was started: no payment page (DEP-01).
  if (!(await import('./src/core/legal-gates.js')).depositsAllowed()) return res.redirect('/app#/funding');
  res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Secure payment</title><link rel="stylesheet" href="/theme.css"></head>
<body style="display:grid;place-items:center;min-height:100vh;margin:0;padding:16px"><form class="card" method="post" action="${PAY.anetPayUrl()}" style="max-width:420px;text-align:center"><h2>Pay $${sess.total.toFixed(2)}</h2>
<p class="mu">You will enter your card on Authorize.net's secure page.</p><input type="hidden" name="token" value="${N.xml(sess.secret)}"><button>Continue to secure payment</button> <a href="/app#/funding">Cancel</a></form></body></html>`);
}));
// With the deposits switch off, no method is offered and the page hides the deposit form (DEP-01).
api.get('/funding/methods', U, wrap(async (req, res) => {
  const on = (await import('./src/core/legal-gates.js')).depositsAllowed();
  res.json({ methods: on ? PAY.methods() : [], fee: PAY.feeTerms(), depositsOn: on });
}));
// HelcimPay.js result, checked against the secret token Helcim gave this session. It is still accepted
// with the deposits switch off: the member has already paid, so the deposit is credited.
api.post('/funding/helcim/confirm', U, wrap(async (req, res) => {
  const id = +req.body.ledgerId, sess = await one('SELECT p.*, l.user_id, l.status FROM payment_sessions p JOIN ledger l ON l.id = p.ledger_id WHERE p.ledger_id = ?', id);
  if (!sess || sess.user_id !== req.user.id) throw new Error('Payment not found');
  if (sess.status !== 'pending') return res.json({ ok: true, status: sess.status });
  const d = req.body.data || {};
  if (!PAY.helcimValid(d, req.body.hash, sess.secret)) throw new Error('The payment response could not be verified');
  if (String(d.status).toUpperCase() !== 'APPROVED' || Math.abs(+d.amount - sess.total) > 0.005) throw new Error('The payment was not approved');
  await depositReceived(id, `helcim:${d.transactionId}`);
  res.json({ ok: true, status: 'received' });
}));
api.get('/ledger', U, async (req, res) => res.json(await all('SELECT * FROM ledger WHERE user_id = ? ORDER BY id DESC LIMIT 100', req.user.id)));
api.get('/fees', U, wrap(async (req, res) => {
  const rows = await all('SELECT * FROM fee_state WHERE user_id = ?', req.user.id);
  const plan = PLANS[req.user.plan];
  res.json({ plan: req.user.plan, rate: adviserFor(req.user) ? plan.perfFee : 0, adviser: adviserFor(req.user), monthly: plan.monthly, accounts: rows });
}));

// --- tax ---
api.get('/tax', U, wrap(async (req, res) => {
  const a = acct(req), year = +req.query.year || new Date().getUTCFullYear();
  const fills = await all('SELECT * FROM fills WHERE user_id = ? AND account = ?', req.user.id, a);
  const s = taxSummary(fills, { year, bracket: req.user.tax_bracket, stateRate: req.user.state_tax });
  const pos = await accountSummary(req.user.id, a).then(x => x.positions).catch(() => []);
  if (req.query.format === 'csv') return res.type('text/csv').attachment(`form8949-${a}-${year}.csv`).send(form8949Csv(s.rows));
  const d = scheduleD(s);
  if (req.query.format === 'scheduled') return res.type('text/csv').attachment(`schedule-d-${a}-${year}.csv`).send(scheduleDCsv(d));
  const mtm = markToMarket(fills, year === new Date().getUTCFullYear() ? pos : [], { year, bracket: req.user.tax_bracket, stateRate: req.user.state_tax });
  // An account marked as an IRA (Retirement & IRAs) is tax-sheltered: no capital-gains tax on trades.
  const accountType = (await getSetting(req.user.id, 'accountTax', {}))?.[a] || 'taxable';
  const ira = isIra(accountType) ? { type: accountType, name: ACCOUNT_TYPES[accountType], note: accountType === 'roth_ira' ? 'Trades inside a Roth IRA are not taxed, and qualified withdrawals (after age 59½ and 5 years) are tax-free. Nothing here goes on Schedule D.' : 'Trades inside a Traditional IRA are not taxed when you make them; withdrawals are taxed as ordinary income later. Nothing here goes on Schedule D.' } : null;
  res.json({ ...s, harvest: ira ? [] : harvestCandidates(pos), scheduleD: d, mtmElection: !!req.user.mtm_election, markToMarket: mtm, accountType, ira, ...(ira ? { estimatedTax: 0 } : {}) });
}));
// Monthly bookkeeping: month-by-month totals, estimated-tax periods and a journal CSV.
api.get('/tax/books', U, wrap(async (req, res) => {
  const a = acct(req), year = +req.query.year || new Date().getUTCFullYear();
  const b = await booksFor(req.user, a, year);
  if (req.query.format === 'csv') return res.type('text/csv').attachment(`books-${a}-${year}.csv`).send(booksCsv(b));
  res.json({ ...b, journal: b.journal.slice(-200), email: !!(await getSetting(req.user.id, 'booksMonthly', false)) });
}));
api.put('/tax/books/email', U, wrap(async (req, res) => { await setSetting(req.user.id, 'booksMonthly', !!req.body.on); res.json({ ok: true }); }));
api.post('/tax/settings', U, wrap(async (req, res) => {
  const b = +req.body.bracket, st = +req.body.stateTax;
  if (!(b >= 0 && b <= 0.5 && st >= 0 && st <= 0.15)) throw new Error('Out of range');
  // The mark-to-market election changes only when sent (the Settings form leaves it alone).
  await run('UPDATE users SET tax_bracket = ?, state_tax = ?, mtm_election = COALESCE(?, mtm_election) WHERE id = ?', b, st, req.body.mtm === undefined ? null : req.body.mtm ? 1 : 0, req.user.id);
  res.json({ ok: true });
}));

// --- admin (platform owner) ---
api.get('/admin/summary', U, auth.requireAdmin, async (req, res) => res.json({
  ...(await revenueSummary()),
  funnel: await funnel(),
  pendingTransfers: await all("SELECT l.*, u.email FROM ledger l JOIN users u ON u.id = l.user_id WHERE l.kind = 'deposit' AND l.status = 'received' ORDER BY l.id DESC"),
  feesDue: await all("SELECT l.*, u.email FROM ledger l JOIN users u ON u.id = l.user_id WHERE l.kind = 'performance_fee' AND l.status = 'due' ORDER BY l.id DESC"),
  users: (await all('SELECT id, email, plan, plan_status, role, totp_enabled, phone_verified, google_sub IS NOT NULL AS google, github_id IS NOT NULL AS github, phone, created_at FROM users ORDER BY id DESC LIMIT 500')).map(u => ({ ...u, nickname: publicName(u.id) })),
  payments: Object.values(PAY.PROVIDERS).map(p => ({ id: p.id, name: p.name, via: p.via, cost: p.cost, enabled: p.enabled(), on500: +p.costOf(500).toFixed(2) })),
  depositFee: { ...PAY.feeTerms(), collected: (await one("SELECT COALESCE(SUM(amount), 0) n FROM ledger WHERE kind = 'deposit_fee' AND status = 'collected' AND COALESCE(livemode, 1) = 1")).n },
}));
api.get('/admin/messages', U, auth.requireAdmin, async (req, res) => res.json(await all('SELECT * FROM messages ORDER BY id DESC LIMIT 100')));
api.post('/admin/messages/:id', U, auth.requireAdmin, async (req, res) => { await run('UPDATE messages SET status = ? WHERE id = ?', req.body?.open === true ? 'open' : 'closed', +req.params.id); res.json({ ok: true }); }); // { open: true } puts it back
api.post('/admin/assess-fees', U, auth.requireAdmin, wrap(async (req, res) => res.json(await assessAllFees())));
// Which services are set up in the environment (names only, never the values).
api.get('/admin/setup', U, auth.requireAdmin, async (req, res) => {
  const has = (...k) => k.every(x => !!process.env[x]);
  const body = { admins: auth.allAdminEmails(), emailError: siteGet('emailError'), googleRedirects: ownHosts().filter(h => !/^(localhost|127\.)/.test(h)).map(h => `https://${h}/auth/google/callback`), githubRedirect: publicUrl() + '/auth/github/callback', items: [
    ['Admin email', 'ADMIN_EMAIL', auth.allAdminEmails().length > 0],
    [`Node.js ${runtime.version} (patched: ${runtime.min} or later)`, 'NODE_VERSION / .node-version', runtime.ok],
    ['Database (a lasting file on this server, or a shared server)', 'PERSISTENT_DISK or DATABASE_URL', persistentDb],
    ['Encryption key', 'ENCRYPTION_KEY', has('ENCRYPTION_KEY')],
    ['Alpaca Broker API (account opening)', 'BROKER_API_KEY, BROKER_API_SECRET', brokerEnabled()],
    ['Alpaca market data', 'ALPACA_KEY_ID, ALPACA_SECRET', dataEnabled()],
    ['Connect existing Alpaca accounts (OAuth)', 'ALPACA_OAUTH_CLIENT_ID, ALPACA_OAUTH_CLIENT_SECRET', oauthEnabled()],
    ['Sign in with Google', 'GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET', googleEnabled()],
    ['Sign in with GitHub', 'GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET', githubEnabled()],
    ['Plans and card payments (Stripe)', 'STRIPE_SECRET_KEY', N.stripeEnabled()],
    ['Stripe webhook', 'STRIPE_WEBHOOK_SECRET', has('STRIPE_WEBHOOK_SECRET')],
    ['Text messages and hotline (Twilio)', 'TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM', N.twilioEnabled()],
    ['Emails (Resend): password resets, welcome emails', 'RESEND_API_KEY', N.emailEnabled()],
    ['Email sender on your own verified domain', 'EMAIL_FROM', has('EMAIL_FROM')],
    ['AI assistant, free (Groq or Gemini)', 'GROQ_API_KEY / GEMINI_API_KEY', !!(process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY || process.env.OPENROUTER_API_KEY || process.env.AI_BASE_URL)],
    ['AI assistant upgrade (Claude)', 'ANTHROPIC_API_KEY', !!process.env.ANTHROPIC_API_KEY],
    ...Object.values(PAY.PROVIDERS).map(p => [`Deposits: ${p.name} (${p.via})`, ({ stripe_ach: 'STRIPE_SECRET_KEY', stripe_card: 'STRIPE_SECRET_KEY', helcim: 'HELCIM_API_TOKEN', square: 'SQUARE_ACCESS_TOKEN, SQUARE_LOCATION_ID, SQUARE_WEBHOOK_SIGNATURE_KEY', authorizenet: 'ANET_LOGIN_ID, ANET_TRANSACTION_KEY, ANET_SIGNATURE_KEY' })[p.id] || '', p.enabled()]),
  ].map(([name, env, on]) => ({ name, env, on: !!on })) };
  res.json({ ...body, ranked: rankTasks(body.items) }); // the ranked task list (src/admin/setup-tasks.js)
});
// Admin → AI → Test the chat: each provider with a key, probed as the chat uses it (no key, no message text).
api.post('/admin/ai/diagnose', U, auth.requireAdmin, wrap(async (req, res) => {
  const D = await import('./src/aichat/diagnose.js');
  const d = await D.diagnose();
  res.json({ ...d, lines: d.providers.map(D.plainLine) });
}));
// Admin → AI: the active provider, the key warnings and the OpenAI webhook status (names and states only).
api.get('/admin/ai/status', U, auth.requireAdmin, wrap(async (req, res) => {
  const W = await import('./src/ai/openai-webhook.js'), K = await import('./src/core/keystore.js'), L = await import('./src/ai/llm.js');
  const webhook = await W.webhookStatus(publicUrl(), K.has('OPENAI_WEBHOOK_SECRET'));
  res.json({ active: { setting: L.activeId() || 'auto', inUse: L.llmInfo(), providers: L.providers().map(p => ({ id: p.id, name: p.name, model: p.model || null })) }, warnings: K.report().warnings, webhook });
}));
// Admin → AI & privacy → AI usage and caps (AI-01, src/ai/usage.js): calls, tokens and estimated spend per
// provider today and this month. A cap or rate change can let the app spend money, so it needs a
// signed-in admin (isUnlocked) and is written to the audit log.
api.get('/admin/ai/usage', U, auth.requireAdmin, wrap(async (req, res) => {
  const Us = await import('./src/ai/usage.js');
  res.json({ ...(await Us.summary()), unlocked: (await import('./src/admin/server-admin.js')).isUnlocked(req) });
}));
api.put('/admin/ai/usage', U, auth.requireAdmin, wrap(async (req, res) => {
  if (!(await import('./src/admin/server-admin.js')).isUnlocked(req)) return res.status(403).json({ error: 'Confirm your password to change what the AI may spend.', adminUnlock: true });
  const Us = await import('./src/ai/usage.js'), s = await Us.setSettings(req.body || {}, req.user);
  await audit(req.user.id, 'ai_usage_caps', { caps: s.caps, rates: Object.fromEntries(Object.entries(s.rates).map(([k, r]) => [k, [r.in, r.out]])) }, req.ip);
  res.json(await Us.summary());
}));
// Admin → AI: the active provider ("auto" clears it). Saved in the key store as AI_PROVIDER: it applies at once, no restart.
api.post('/admin/ai/active', U, auth.requireAdmin, wrap(async (req, res) => {
  const v = String(req.body?.value || 'auto').trim().toLowerCase();
  const L = await import('./src/ai/llm.js'), K = await import('./src/core/keystore.js');
  const allowed = ['auto', 'openai', 'anthropic', 'gemini', 'groq', 'openrouter', 'custom'];
  if (!allowed.includes(v)) return res.status(400).json({ error: 'Choose a provider from the list.' });
  if (v !== 'auto' && !L.providers().some(p => p.id === v)) return res.status(400).json({ error: 'That provider has no key yet. Add its key in Admin → Keys first.' });
  if (v === 'auto') await K.removeSecret('AI_PROVIDER'); else await K.setSecret('AI_PROVIDER', v, req.user);
  await audit(req.user.id, 'ai_active_provider', { value: v }, req.ip);
  res.json({ active: v });
}));
// Admin → AI → Routing: the recent router decisions, which models answered and how often they finished, and the catalog.
api.get('/admin/ai/routing', U, auth.requireAdmin, wrap(async (req, res) => {
  const R = await import('./src/ai/router.js');
  const answered = await all("SELECT model, status, COUNT(*) AS n, AVG(output_tokens) AS avgOut FROM ai_chat_messages WHERE role = 'assistant' AND model IS NOT NULL AND model != 'auto' GROUP BY model, status ORDER BY n DESC LIMIT 200");
  res.json({ decisions: await R.recentDecisions(100), answered, catalog: R.catalogSummary() });
}));
// Sends a test email to the signed-in owner and reports exactly what the email service answered.
api.post('/admin/test-email', U, auth.requireAdmin, wrap(async (req, res) => {
  if (!N.emailEnabled()) throw new Error('RESEND_API_KEY is not set (Admin → Keys).');
  try { await N.sendEmail(req.user.email, 'Brightolio test email', 'Emails from Brightolio work. Password resets will arrive.'); }
  catch (e) { await siteSet('emailError', { msg: e.message.slice(0, 300), at: now() }); throw new Error(`The email service refused it: ${e.message}`); }
  await siteSet('emailError', null);
  res.json({ ok: true, to: req.user.email });
}));
// Admin → Analytics → Business (MEAS-01, src/admin/measures.js): conversion, AI-credit attach, churn and
// support messages about surprise charges, from the app's own tables.
api.get('/admin/measures', U, auth.requireAdmin, wrap(async (req, res) => {
  const days = [7, 30, 90, 365].includes(+req.query.days) ? +req.query.days : 30;
  res.json(await (await import('./src/admin/measures.js')).measures(days));
}));
// Change a user's plan (e.g. a free Pro account for a friend) or admin role.
api.post('/admin/users/:id', U, auth.requireAdmin, wrap(async (req, res) => {
  const u = await one('SELECT id, email, role, email_verified, google_sub, phone, phone_verified FROM users WHERE id = ?', +req.params.id);
  if (!u) throw Object.assign(new Error('No such user'), { status: 404 });
  const { plan, role } = req.body || {};
  if (plan !== undefined) {
    if (!Object.keys(PLANS).includes(plan)) throw new Error('Unknown plan');
    const M = await import('./src/admin/measures.js'); // recorded as 'admin': left out of churn (MEAS-01)
    await M.trackPlans('id = ?', [u.id], () => run("UPDATE users SET plan = ?, plan_status = CASE WHEN ? = 'free' THEN NULL ELSE 'active' END WHERE id = ?", plan, plan, u.id), 'admin');
  }
  if (role !== undefined) {
    if (!['user', 'admin'].includes(role)) throw new Error('Unknown role');
    if (role === 'user') await auth.removeAdmin(req.user, u); // every admin list too, so the next visit can't bring it back
    else { await markRemoved(auth.canonicalEmail(u.email), false); await run('UPDATE users SET role = ? WHERE id = ?', role, u.id); }
  }
  await audit(req.user.id, 'admin_user_update', { user: u.id, plan, role }, req.ip);
  res.json({ ok: true });
}));
api.post('/admin/ledger/:id', U, auth.requireAdmin, wrap(async (req, res) => {
  if (!['transferred', 'collected', 'waived'].includes(req.body.status)) throw new Error('Bad status');
  await run('UPDATE ledger SET status = ? WHERE id = ?', req.body.status, +req.params.id);
  await audit(req.user.id, 'ledger_update', { id: +req.params.id, status: req.body.status }, req.ip);
  res.json({ ok: true });
}));

api.use((req, res) => res.status(404).json({ error: 'Not found' }));
api.use((err, req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  // Payment errors are logged as one safe line (request ids, codes, no bodies); the customer sees err.message, which is plain language.
  if (err.name === 'StripeError') logStripe(err.status >= 500 ? 'error' : 'warn', 'request_failed', { rid: req.id, method: req.method, path: req.path, status: err.stripeStatus, type: err.type, code: err.code, declineCode: err.declineCode, requestId: err.requestId });
  else if (!err.status || (err.status >= 500 && err.status !== 503)) console.error(`[${req.id}] ${req.method} ${req.path}`, err);
  else if (err.status === 503) console.warn(`[${req.id}] 503 ${req.method} ${req.path}: ${err.message}`);
  res.status(err.status || 400).json({ error: err.expose === false ? 'Something went wrong' : err.message, ...(err.upgrade ? { upgrade: true, feature: err.feature } : {}), ...(err.attest ? { attest: true } : {}), ...(err.dataPro ? { dataPro: true } : {}), ...(err.needsConfirm ? { needsConfirm: err.needsConfirm } : {}), ...(err.needsAck ? { needsAck: err.needsAck } : {}), ...(err.needsLesson ? { needsLesson: err.needsLesson } : {}), ...(err.locked ? { locked: true } : {}), ...(err.shed ? { shed: true } : {}), ...(err.snapReview ? { snapReview: err.snapReview } : {}) });
});
// The developer API (personal API keys, no cookies, so no CSRF header): before the session API.
app.use('/api/v1', v1Router({ accountsFor, accountSummary }));
app.get('/developers', (req, res) => res.redirect(302, '/app#/developers'));
app.use('/api', api);
const pub = path.join(here, 'public');
// Marketing pages get absolute social-preview image URLs (crawlers ignore relative ones).
const htmlCache = new Map();
// Public pages: the owner's SEO settings (titles, descriptions, canonical, structured data) applied.
const page = base => async (req, res) => {
  const file = base;
  // Read again every 5 minutes: a change in Admin may have been saved by the other server process.
  if (!(Date.now() - htmlCache.get(file)?.at < 3e5) || process.env.NODE_ENV !== 'production') {
    const raw = (await fs.readFile(path.join(pub, file), 'utf8')).replace('content="og-brightolio.png"', `content="${PUBLIC_URL}/og-brightolio.png"`);
    htmlCache.set(file, { at: Date.now(), html: SEO.transform(raw, base.replace(/\.html$/, ''), SEO.settings(), PUBLIC_URL) });
  }
  res.type('html').set('X-QP-Build', BUILD).send(htmlCache.get(file).html);
};
// The app page lists every module it imports (modulepreload), so the browser downloads them all at
// once instead of one import level after another.
let appHtml = null;
// The version of the app's files: a hash of their contents, so every server running the same code
// gives the same version, and a change gives a new one at once.
const ASSET_V = await (async () => {
  const h = crypto.createHash('sha1');
  const walk = async d => { for (const e of (await fs.readdir(d, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) { const f = path.join(d, e.name); if (e.isDirectory()) await walk(f); else if (/\.(js|css)$/.test(e.name)) h.update(e.name).update(await fs.readFile(f)); } };
  await walk(pub).catch(() => {}); return h.digest('hex').slice(0, 10);
})();
// The commit this image was built from (GIT_COMMIT, set at docker build time by deploy/vm/update.sh).
const BUILD = process.env.GIT_COMMIT || ASSET_V;
// Every import inside the app's code carries the version (app.js?v=…, ./pages/x.js?v=…). Those
// addresses never change their content, so the browser, the offline cache and the Cloudflare edge
// keep them without asking again: repeat visits open at once, and a new version is never mixed with
// an old one (the cause of pages looking like the previous version after an update).
const versioned = new Map();
const withVersion = src => src
  .replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"?]+\.js)\2/g, (m, pre, q, spec) => `${pre}${q}${spec}?v=${ASSET_V}${q}`);
app.get(/\.(js|css)$/, async (req, res, next) => {
  if (req.path === '/sw.js' || req.path === '/config.js' || req.path === '/engine.js') return next();
  const file = path.join(pub, path.posix.normalize(req.path));
  if (!file.startsWith(pub + path.sep)) return next();
  let body = process.env.NODE_ENV === 'production' ? versioned.get(file) : null;
  if (!body) { try { body = await fs.readFile(file, 'utf8'); } catch { return next(); } if (file.endsWith('.js')) body = withVersion(body); versioned.set(file, body); }
  res.type(file.endsWith('.css') ? 'css' : 'application/javascript');
  res.set('Cache-Control', req.query.v === ASSET_V ? 'public, max-age=31536000, immutable' : 'no-cache');
  res.send(body);
});
// The app as one file: every page module bundled and minified (esbuild, at start, in memory), with
// the Yiddish translations and other on-demand parts in their own chunks. One download instead of
// dozens; the file names carry a content hash, so browsers and the edge keep them forever. If the
// bundler is missing, the separate files above are used as before.
const BUNDLE = await (async () => {
  if (process.env.NO_BUNDLE === '1') return null;
  try {
    const esbuild = await import('esbuild');
    const r = await esbuild.build({ entryPoints: [path.join(pub, 'app.js')], bundle: true, splitting: true, format: 'esm', outdir: '/bundle', write: false, minify: true, target: 'es2022', chunkNames: 'c-[hash]', entryNames: '[name]-[hash]', logLevel: 'silent', legalComments: 'none' });
    const files = new Map(r.outputFiles.map(f => [path.basename(f.path), f.text]));
    // The app's three style sheets as one minified file: one render-blocking request instead of three
    // (a phone's first paint waits for them). Font paths are made absolute for the /bundle/ address.
    let css = null;
    try {
      const src = (await Promise.all(['styles', 'theme', 'layout'].map(n => fs.readFile(path.join(pub, n + '.css'), 'utf8')))).join('\n')
        .replace(/url\((['"]?)(?!data:|\/|https?:)/g, 'url($1/');
      const out = (await esbuild.transform(src, { loader: 'css', minify: true, logLevel: 'silent' })).code;
      css = `app-${crypto.createHash('sha256').update(out).digest('hex').slice(0, 10)}.css`; files.set(css, out);
    } catch (e) { console.warn('bundle: separate style sheets,', e.message); }
    return { files, css, entry: [...files.keys()].find(k => k.startsWith('app-') && k.endsWith('.js')) };
  } catch (e) { console.warn('bundle: using separate files,', e.message); return null; }
})();
// Each app file is also kept compressed at the strongest Brotli level (done once, in the background
// after start), about a fifth smaller than the on-the-fly compression; browsers that cannot take
// Brotli get the usual gzip.
const BUNDLE_BR = new Map();
if (BUNDLE) setTimeout(async () => {
  const { brotliCompress, constants } = await import('node:zlib');
  for (const [name, text] of BUNDLE.files) {
    const buf = Buffer.from(text);
    await new Promise(r => brotliCompress(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: buf.length } }, (e, out) => { if (!e) BUNDLE_BR.set(name, out); r(); }));
  }
}, 500).unref?.();
app.get('/bundle/:file', (req, res, next) => {
  const body = BUNDLE?.files.get(req.params.file); if (!body) return next();
  res.type(req.params.file.endsWith('.css') ? 'text/css' : 'application/javascript').set({ 'Cache-Control': 'public, max-age=31536000, immutable', Vary: 'Accept-Encoding' });
  const br = BUNDLE_BR.get(req.params.file);
  if (br && /\bbr\b/.test(String(req.headers['accept-encoding'] || ''))) return res.set('Content-Encoding', 'br').send(br);
  res.send(body);
});
async function appPage() {
  const html = await fs.readFile(path.join(pub, 'app.html'), 'utf8');
  if (BUNDLE) return html.replace('src="/app.js"', `src="/bundle/${BUNDLE.entry}"`)
    .replace(/(\s*<link rel="stylesheet" href="\/(styles|theme|layout)\.css">)+/, m => BUNDLE.css ? `\n  <link rel="stylesheet" href="/bundle/${BUNDLE.css}">` : m.replace(/href="\/(styles|theme|layout)\.css"/g, `href="/$1.css?v=${ASSET_V}"`)).replace('src="/layout.js"', `src="/layout.js?v=${ASSET_V}"`)
    .replace('</head>', `  <link rel="modulepreload" href="/bundle/${BUNDLE.entry}">\n</head>`);
  // Every module the app imports, followed through public/pages/ and back (static imports only).
  const mods = new Set(), todo = ['app.js'];
  while (todo.length) {
    const f = todo.shift(); if (mods.has(f)) continue; mods.add(f);
    const src = await fs.readFile(path.join(pub, f), 'utf8').catch(() => '');
    for (const m of src.matchAll(/from '(\.\.?\/[\w./-]+\.js)'/g)) {
      const dep = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1]));
      if (!dep.startsWith('..') && !dep.startsWith('i18n/')) todo.push(dep);
    }
  }
  return html.replace('src="/app.js"', `src="/app.js?v=${ASSET_V}"`).replace(/href="\/(styles|theme|layout)\.css"/g, `href="/$1.css?v=${ASSET_V}"`).replace('src="/layout.js"', `src="/layout.js?v=${ASSET_V}"`)
    .replace('</head>', [...mods].map(m => `  <link rel="modulepreload" href="/${m}?v=${ASSET_V}">`).join('\n') + '\n</head>');
}
app.get('/app', async (req, res) => {
  if (!appHtml || process.env.NODE_ENV !== 'production') appHtml = await appPage();
  // The background loader (the app's own hidden, read-only copy) may be framed by the app itself;
  // every other page still refuses to be framed by anyone.
  if ('prefetch' in req.query) res.set({ 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': String(res.getHeader('Content-Security-Policy') || '').replace("frame-ancestors 'none'", "frame-ancestors 'self'") });
  // A request with a session cookie (most likely signed in): the header and side menu hold their
  // place from the first paint (layout.css, html.was-in), so the page does not jump when the app shows
  // them. Only the cookie's presence is read here; the session itself is checked by the API as always.
  const was = /(?:^|;\s*)qp_sid=[^;]/.test(String(req.headers.cookie || ''));
  res.type('html').set({ 'Cache-Control': 'no-cache', 'X-QP-Build': BUILD, Vary: 'Cookie' }).send(was ? appHtml.replace('<html lang="en" class="lv2">', '<html lang="en" class="lv2 was-in">') : appHtml);
});
// Admin → Analytics: page views and visitors of the public pages (counted privately, see src/admin/analytics.js).
{ const A = await import('./src/admin/analytics.js'); app.use(A.webMiddleware); A.start(); }
// FREEZE-02: browser freeze reports and API route times saved per day, so a week of them survives deploys.
if (process.env.NODE_ENV !== 'test') import('./src/core/client-perf.js').then(m => m.start()).catch(() => {});
app.get(['/', '/index.html', '/pricing'], page('index.html'));
app.get(['/yi', '/yi.html'], page('yi.html'));
for (const p of ['terms', 'privacy', 'risk', 'contact', 'status', 'security', 'insurance', 'features', 'about']) app.get(['/' + p, `/${p}.html`], page(p + '.html'));
// Public ticker pages (SEO-02): /stocks and /stock/<TICKER> for a fixed list of tickers, from public filings only.
{ const SP = await import('./src/market/stockpage.js'); const h = SP.stockPages({ base: () => PUBLIC_URL, off: () => !!SEO.settings().pages?.stocks?.noindex, custom: () => SEO.settings().pages?.stocks || {}, chart: () => SEO.settings().stockChart === true });
  app.get('/stocks', h.index); app.get('/stock/:sym', (req, res, next) => h.stock(req, res, next).catch(next)); }
// Shared cards (GROW-06): the public page and its picture.
{ const SC = await import('./src/billing/sharecards.js'); const h = SC.sharePages({ base: () => PUBLIC_URL });
  app.get('/s/:id', (req, res, next) => h.page(req, res).catch(next)); app.get('/s/:id/card.svg', (req, res, next) => h.svg(req, res).catch(next)); }
// Code and pages revalidate on every load (cheap 304s via ETag) so a deploy reaches users at once;
// images rarely change and are cached for a week.
app.use(express.static(pub, {
  index: 'index.html', extensions: ['html'],
  // Font files never change under the same name: kept for a year.
  setHeaders: (res, file) => res.setHeader('Cache-Control', /\.woff2$/.test(file) ? 'public, max-age=31536000, immutable' : /\.(png|svg|webmanifest|mp4|webm|jpg)$/.test(file) ? 'public, max-age=604800' : 'no-cache'),
}));
app.use(async (req, res) => res.status(404).sendFile(path.join(pub, '404.html')));

// Started directly (node server.js) or by cluster.js (QP_START=1): listen and start the background work.
const isMain = process.argv[1] === fileURLToPath(import.meta.url) || process.env.QP_START === '1';
if (isMain) {
  // A promise somebody forgot to catch (a background job, a fire-and-forget email) is logged and
  // counted, instead of stopping the whole server as Node.js does by default.
  process.on('unhandledRejection', e => { countUnhandled(); console.error('Unhandled promise rejection (server keeps running):', e?.stack || e); });
  await import('./src/billing/prices.js').then(P => P.applyOwnerOrder()).catch(e => console.warn('price order:', e.message));
  const port = +process.env.PORT || 3000;
  const server = app.listen(port, () => console.log(`Brightolio on http://localhost:${port}`));
  // Startup check: the same as GET /healthz/full, written to the log so a missing hosted database,
  // a failed migration or wrong paper/live servers are visible right after every deploy.
  setTimeout(async () => {
    try {
      const { routingReport } = await import('./src/trading/routingcheck.js');
      const r = routingReport(), sch = await schemaReport();
      for (const p of r.problems) console.error('STARTUP CHECK (routing):', p);
      if (sch.missingColumns.length) console.error('STARTUP CHECK (database): missing columns', sch.missingColumns.join(', '));
      if (!persistentDb && needsHostedDb()) console.error('STARTUP CHECK (database): no DATABASE_URL; data is lost on restart.');
      if (r.ok && sch.ok && (persistentDb || !needsHostedDb())) console.log(`Startup check OK: ${persistentDb ? 'hosted' : 'local'} database, ${sch.checkedColumns} migrated columns present, paper and live routing correct.`);
    } catch (e) { console.error('STARTUP CHECK could not run:', e.message); }
  }, 1500).unref();
  // Background work runs in exactly one process: the leader (src/core/bus.js, cluster.js). Helpers only
  // answer requests, so no job, backup or stream ever runs twice.
  const { isLeader } = await import('./src/core/bus.js');
  let timer = null, stopKyc = null, stopStockCardWarmup = null, stopDivStream = null;
  if (isLeader()) {
  startHostingSync();
  // Checked before the jobs start, so a server coming back after a failover sees at once that the site
  // moved to the other server and runs nothing (at most 20 seconds).
  await checkMain().then(ok => console.log('One address (' + (process.env.PUBLIC_URL || '-') + '):', ok ? 'reaches this server, other addresses redirect there' : 'does not reach this server yet, no redirect')); setInterval(checkMain, 5 * 60e3).unref();
  timer = startScheduler(isActiveHost);
  stopStockCardWarmup = startStockCardWarmup(isActiveHost);
  if (!replica()) (await import('./src/admin/backup.js')).startBackups(); // the backup server's copy is replaced every 30 minutes
  startKeepWarm();
  setInterval(() => { if (isActiveHost()) import('./src/business/textbooks.js').then(m => m.sweep()).catch(() => {}); }, 5 * 60e3).unref(); // receipts a restart left unread (QBO-01)
  stopKyc = startKycEvents();
  // Dividends (DIV-01): one sync a minute after start, and the optional live activity stream.
  setTimeout(() => { if (isActiveHost()) import('./src/wealth/divtrack.js').then(m => m.syncAll({ via: 'startup' })).catch(e => console.warn('[dividends] startup sync', e.message)); }, 60e3).unref();
  import('./src/wealth/divtrack.js').then(m => { stopDivStream = m.startActivityStream({ active: isActiveHost }); }).catch(() => {});
  // Each deploy brings the private README's generated overview up to date (a few seconds after start).
  setTimeout(() => import('./src/admin/admin-site.js').then(m => m.refreshReadme()).catch(() => {}), 5000).unref();
  } else { checkMain().catch(() => {}); }
  const stop = () => { if (timer) clearInterval(timer); stopKyc?.(); stopDivStream?.(); import('./src/market/datalicense.js').then(m => m.flush()).catch(() => {}); import('./src/core/client-perf.js').then(m => m.flush()).catch(() => {}); stopStockCardWarmup?.(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 8000).unref(); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
