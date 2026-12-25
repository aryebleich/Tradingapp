// The speed lab's math (HOME-02F, #/speedlab, docs/research/hft.md): a simple market maker on one stock,
// simulated day by day. It quotes to buy just below the fair price and to sell just above it. Everyday
// orders pay it half the spread; when news moves the fair price, a faster trader takes its old quote
// before it can cancel, and it loses the difference. Made-up prices only: nothing here places orders.
export const NOTE = 'A simulation with made-up prices and simple assumptions, not a forecast and not advice. It never places orders.';
export const DAY_MIN = 390;

/** name: [default, lowest, highest]. Money in cents a share, times in milliseconds. */
export const FIELDS = {
  latency: [200, 0.001, 5000], // your time to change a quote
  rival: [0.01, 0.001, 1000], // the fastest rivals' average time to hit an old quote
  half: [0.5, 0.1, 10], // half the spread you quote
  orders: [4, 0, 30], // everyday orders a minute
  share: [30, 0, 100], // the part of them that reaches your quote, %
  jumps: [1, 0, 10], // price jumps a minute
  jump: [1.5, 0.5, 20], // average jump
  fee: [0, -0.5, 2], // fee a share (below 0 is a rebate)
  size: [100, 1, 1000], // shares in each quote
  cap: [1000, 1, 100000], // most shares held, either way
  days: [60, 5, 120],
};
export function clean(input = {}) {
  const o = {};
  for (const [k, [dflt, lo, hi]] of Object.entries(FIELDS)) {
    const v = input[k] === '' || input[k] == null ? dflt : Number(input[k]);
    o[k] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
  }
  for (const k of ['size', 'cap', 'days']) o[k] = Math.round(o[k]);
  o.cap = Math.max(o.cap, o.size);
  o.seed = Number.isFinite(+input.seed) ? Math.abs(Math.trunc(+input.seed)) % 1e9 : 1;
  return o;
}

// mulberry32: the same seed always gives the same days, so only the speed differs between two runs.
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The chance that a rival reaches an old quote before you change it. */
export const raceLoss = (latency, rival) => 1 - Math.exp(-latency / rival);

/** One day, in dollars. total = spread + picked + held + fees + close. */
export function day(o, seed) {
  const r = rng(seed), rate = o.orders + o.jumps, lose = raceLoss(o.latency, o.rival);
  const d = { spread: 0, picked: 0, held: 0, fees: 0, close: 0, total: 0, fills: 0, races: 0, lost: 0, maxHeld: 0 };
  if (!rate) return d;
  let pos = 0;
  const fee = shares => { d.fees -= shares * o.fee / 100; };
  for (let t = -Math.log(1 - r()) / rate; t < DAY_MIN; t += -Math.log(1 - r()) / rate) {
    // Every event draws the same four numbers whatever the speed, so two speeds see the same day.
    const kind = r(), up = r() < 0.5, size = r(), luck = r();
    if (kind * rate < o.orders) { // an everyday order: it buys from you (up) or sells to you
      const next = pos + (up ? -o.size : o.size);
      if (luck * 100 >= o.share || Math.abs(next) > o.cap) continue;
      pos = next; d.fills++; d.spread += o.half * o.size / 100; fee(o.size);
    } else { // the fair price jumps; an old quote is worth taking when the jump is bigger than half the spread
      const move = -Math.log(1 - size) * o.jump;
      d.held += pos * (up ? move : -move) / 100;
      const next = pos + (up ? -o.size : o.size);
      if (move <= o.half || Math.abs(next) > o.cap) continue;
      d.races++;
      if (luck >= lose) continue;
      pos = next; d.lost++; d.picked -= (move - o.half) * o.size / 100; fee(o.size);
    }
    d.maxHeld = Math.max(d.maxHeld, Math.abs(pos));
  }
  // Nothing is held overnight: what is left is sold or bought back at the other side of the spread.
  if (pos) { d.close = -Math.abs(pos) * o.half / 100; fee(Math.abs(pos)); }
  d.total = d.spread + d.picked + d.held + d.fees + d.close;
  return d;
}

/** All the days with the averages a day. */
export function simulate(input) {
  const o = clean(input), days = Array.from({ length: o.days }, (_, i) => day(o, (o.seed * 7919 + i * 104729) >>> 0));
  const avg = k => days.reduce((s, d) => s + d[k], 0) / days.length;
  let sum = 0; const curve = [0, ...days.map(d => (sum += d.total))];
  return {
    o, days, curve, total: sum,
    avg: Object.fromEntries(['spread', 'picked', 'held', 'fees', 'close', 'total', 'fills', 'races', 'lost'].map(k => [k, avg(k)])),
    won: days.filter(d => d.total > 0).length, worst: Math.min(...days.map(d => d.total)), best: Math.max(...days.map(d => d.total)),
    maxHeld: Math.max(...days.map(d => d.maxHeld)),
  };
}

/** The same days at other speeds, yours included, fastest first. */
export const SPEEDS = [0.001, 0.01, 0.1, 1, 50, 200];
export const compare = input => { const o = clean(input); return [...new Set([...SPEEDS, o.latency])].sort((a, b) => a - b).map(latency => ({ latency, ...simulate({ ...o, latency }) })); };
