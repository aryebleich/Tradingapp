// The OFI lab's number crunching off the main thread (PERF-03): parsing an uploaded file and the
// analysis can take a few hundred milliseconds on a phone, which would freeze the page.
import * as O from '../hfofi.js';

self.onmessage = e => {
  const { id, kind, text, bytes, ticks, opts } = e.data || {};
  try {
    const out = kind === 'parse' ? O.parseTicks(text, { bytes }) : O.analyze(ticks, opts);
    self.postMessage({ id, ok: true, out });
  } catch (x) { self.postMessage({ id, ok: false, error: x?.message || 'Could not analyze the data' }); }
};
