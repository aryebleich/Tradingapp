// ERR-02: errors in the browser are sent once to POST /api/client-errors, so a page that breaks for
// members gets fixed. Loaded before the app itself, so a start that fails is reported too.
// Sent: the error's own words, the file and line, the page's name, the version and the kind of browser.
// Never sent: what was typed, the symbol or account in the address, or who the member is.
const MAX = 8, CODE_ERRORS = /^(TypeError|ReferenceError|RangeError|SyntaxError)$/;
const NETWORK = /Failed to fetch$|Load failed$|NetworkError when attempting|network error/i;

/** The page's name only: '#/stock/AAPL?tab=x' is '#/stock', '/about?x=1' is '/about'. */
export const pageOf = loc => {
  const h = /^#\/([a-z0-9-]{1,40})/i.exec(loc.hash || '');
  return h ? '#/' + h[1].toLowerCase() : String(loc.pathname || '/').slice(0, 60);
};
/** 'Chrome 141 on Android': the browser and system, nothing more exact. */
export function browserOf(ua = '') {
  const b = /(Edg|OPR|SamsungBrowser|Firefox|FxiOS|CriOS|Chrome)\/(\d+)/.exec(ua) || /(Version)\/(\d+).*Safari/.exec(ua);
  const names = { Edg: 'Edge', OPR: 'Opera', SamsungBrowser: 'Samsung', FxiOS: 'Firefox', CriOS: 'Chrome', Version: 'Safari' };
  // Edge, Opera and Samsung also call themselves Chrome, first in the line.
  const real = /(Edg|OPR|SamsungBrowser)\/(\d+)/.exec(ua) || b;
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'other';
  return `${real ? `${names[real[1]] || real[1]} ${real[2]}` : 'Browser'} on ${os}`;
}
/** Site addresses become plain paths, so the file and line stay readable. */
export const shortStack = s => String(s || '').slice(0, 6000).replace(/https?:\/\/[^/\s)]+/g, '').replace(/\?[^\s:)]*/g, '').split('\n').slice(0, 12).join('\n');

/** A report for this error, or null when it isn't a mistake in the code (offline, a server answer, a plain message). */
export function reportFor(err, { uncaught = false, message = '' } = {}) {
  if (err?.status || err?.shed) return null;
  const name = err?.name || '', text = String(err?.message || message || '').slice(0, 400);
  if (/^ResizeObserver loop/.test(text)) return null; // the browser's own note: a size settles one frame later, nothing broke
  if (!text || NETWORK.test(text) || (!uncaught && !CODE_ERRORS.test(name))) return null;
  return { source: 'web', message: name && !text.startsWith(name) ? `${name}: ${text}` : text, stack: shortStack(err?.stack) };
}

const post = body => fetch(((window.QP && window.QP.api) ?? '') + '/api/client-errors', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify(body) });

export function install(win, send = post) {
  if (win.qpReport) return win.qpReport;
  const seen = new Set();
  const report = (err, opts) => {
    try {
      const r = reportFor(err, opts); if (!r || seen.size >= MAX) return;
      r.where = pageOf(win.location);
      const key = r.where + r.message; if (seen.has(key)) return; seen.add(key);
      r.version = win.document.getElementById('siteVer')?.textContent || '';
      r.device = browserOf(win.navigator.userAgent);
      Promise.resolve(send(r)).catch(() => {});
    } catch { /* reporting must never break the page */ }
  };
  win.qpReport = report;
  win.addEventListener('error', e => { if (e.error || e.message) report(e.error, { uncaught: true, message: e.message }); });
  win.addEventListener('unhandledrejection', e => report(e.reason));
  return report;
}
if (typeof window !== 'undefined' && window.addEventListener) install(window);
