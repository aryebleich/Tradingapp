// When the server is overloaded it may refuse an API call with 503 and { shed: true } (never a page,
// an order or sign-in; src/core/reliability.js). Such a call is tried again quietly, after the wait the
// server asks for (Retry-After, at most 8 seconds) and a little more each time, up to 3 times. Only
// then does the caller see an error, marked shed, which the app shows as a small note on the page.
export const SHED_TEXT = 'This is taking longer than usual. Trying again…';
const pause = ms => new Promise(r => setTimeout(r, ms));
// send() does one request and returns { status, retryAfter, data }; it is called again for a retry.
export async function withShedRetry(send, { tries = 3, sleep = pause, onWait } = {}) {
  for (let i = 0; ; i++) {
    const res = await send();
    if (!(res.status === 503 && res.data?.shed) || i >= tries) return res;
    const ra = Number(res.retryAfter) || 2;
    const wait = Math.min(8, ra) * 1000 * (1 + i * 0.5) + Math.floor(Math.random() * 400);
    onWait?.(i + 1, wait);
    await sleep(wait);
  }
}

// A request that never answers must not leave a page loading forever (PERF-03). Reads give up after
// 45 seconds; a change (an order, a save, a backtest) waits 2 minutes and says it may still have gone through,
// so nobody sends it twice by mistake.
export const READ_MS = 45e3, WRITE_MS = 120e3;
export const TIMEOUT_READ = 'The server did not answer in time. Check your connection and try again.';
export const TIMEOUT_WRITE = 'The server did not answer in time. It may still have gone through: check before trying again.';
export async function fetchWithin(url, init = {}, { ms, write = false, fetcher = fetch } = {}) {
  const limit = ms ?? (write ? WRITE_MS : READ_MS);
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => { ctl?.abort(); no(Object.assign(new Error(write ? TIMEOUT_WRITE : TIMEOUT_READ), { status: 0, timeout: true })); }, limit); });
  try { return await Promise.race([fetcher(url, ctl ? { ...init, signal: ctl.signal } : init), late]); }
  finally { clearTimeout(timer); }
}
