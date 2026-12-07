// AITOOLS-06 (registry A-18, docs/research/ai-tools.md rank 6): watch agents in plain words. A standing
// instruction ("tell me if NVDA closes under its 50-day average") becomes either a price alert or a
// one-symbol saved scanner that only alerts, both of which already exist and run on the server. The page
// shows what was understood before anything is saved; nothing here ever places an order.
const STOP = new Set(['I', 'A', 'IF', 'ME', 'MY', 'ITS', 'IT', 'THE', 'ON', 'AT', 'OR', 'AND', 'TO', 'OF', 'DAY', 'RSI', 'SMA', 'EMA', 'USD', 'US', 'UP', 'BY', 'IN', 'ALL', 'NEW', 'HIGH', 'LOW', 'WEEK']);

// The symbol: "$nvda" in any case, else the first word written in capitals that is not a common word.
export function symbolIn(text) {
  const t = String(text || ''), d = t.match(/\$([A-Za-z]{1,5}(?:\.[A-Za-z])?)\b/);
  if (d) return d[1].toUpperCase();
  for (const m of t.matchAll(/\b([A-Z]{1,5}(?:\.[A-Z])?)\b/g)) if (!STOP.has(m[1])) return m[1];
  return null;
}

const NUM = '\\$?(\\d+(?:\\.\\d+)?)';
// { kind: 'price', symbol, op, price, label } | { kind: 'rule', symbol, rules, label } | { error }
export function parseWatch(text) {
  const t = ` ${String(text || '').toLowerCase().replace(/\s+/g, ' ')} `, symbol = symbolIn(text);
  if (!symbol) return { error: 'Name the stock: write its symbol in capitals or with a $, for example NVDA or $nvda.' };
  const under = '(?:under|below|beneath)', over = '(?:over|above)';
  let m;
  // Moving averages: "closes under its 50-day average", "crosses above the 200 day moving average".
  if ((m = t.match(new RegExp(`(cross(?:es)?|close[sd]?|goes|is|trades?|falls?|drops?|rises?|moves?)?\\s*${'(' + under.slice(3, -1) + '|' + over.slice(3, -1) + ')'}\\s*(?:its |the )?(\\d{1,3})[- ]?day(?: (?:simple |exponential )?moving)?(?: average| ma| sma| ema)?`)))) {
    const n = +m[3]; if (n < 2 || n > 400) return { error: 'Pick an average between 2 and 400 days.' };
    const below = /under|below|beneath/.test(m[2]), cross = /^cross/.test(m[1] || '');
    const rules = cross ? `CLOSE ${below ? 'CROSSES_BELOW' : 'CROSSES_ABOVE'} SMA(${n})` : `CLOSE ${below ? '<' : '>'} SMA(${n})`;
    return { kind: 'rule', symbol, rules, label: `${symbol} ${cross ? 'crosses' : 'closes'} ${below ? 'under' : 'over'} its ${n}-day average` };
  }
  // RSI: "RSI above 70", "RSI under 30".
  if ((m = t.match(new RegExp(`rsi(?:\\s*\\(?(\\d{1,2})\\)?)?\\s*(?:is |goes |gets )?(${under.slice(3, -1)}|${over.slice(3, -1)})\\s*(\\d{1,2})`)))) {
    const n = +(m[1] || 14), below = /under|below|beneath/.test(m[2]), lvl = +m[3];
    return { kind: 'rule', symbol, rules: `RSI(${n}) ${below ? '<' : '>'} ${lvl}`, label: `${symbol}'s RSI(${n}) goes ${below ? 'under' : 'over'} ${lvl}` };
  }
  // 52-week high or low (closing).
  if (/52[- ]?week high|year'?s? high|new high/.test(t)) return { kind: 'rule', symbol, rules: 'CLOSE > HIGH(252)', label: `${symbol} closes at a new 52-week high` };
  if (/52[- ]?week low|year'?s? low|new low/.test(t)) return { kind: 'rule', symbol, rules: 'CLOSE < LOW(252)', label: `${symbol} closes at a new 52-week low` };
  // A day's move: "moves 5% in a day", "drops 3%", "jumps 4%".
  if ((m = t.match(/(drops?|falls?|down|sinks?|loses?|jumps?|rises?|up|gains?|moves?)\s*(?:more than |at least |over |by )?(\d{1,2}(?:\.\d+)?)\s*%/))) {
    const pct = +m[2], down = /drop|fall|down|sink|lose/.test(m[1]), any = /move/.test(m[1]);
    if (!(pct > 0)) return { error: 'Give the size of the move in percent, for example 5%.' };
    if (any) return { kind: 'rule', symbol, rules: `ROC(1) >= ${pct}`, label: `${symbol} rises ${pct}% or more in a day (for falls, say "drops ${pct}%")` };
    return { kind: 'rule', symbol, rules: down ? `ROC(1) <= -${pct}` : `ROC(1) >= ${pct}`, label: `${symbol} ${down ? 'falls' : 'rises'} ${pct}% or more in a day` };
  }
  // A price: "goes above 200", "drops below $150".
  if ((m = t.match(new RegExp(`(${under.slice(3, -1)}|${over.slice(3, -1)}|hits|reaches)\\s*${NUM}`)))) {
    const price = +m[2]; if (!(price > 0 && price < 1e7)) return { error: 'That price does not look right.' };
    const below = /under|below|beneath/.test(m[1]);
    return { kind: 'price', symbol, op: below ? 'below' : 'above', price, label: `${symbol} trades ${below ? 'at or under' : 'at or over'} $${price}` };
  }
  return { error: 'Not understood. Try a price ("NVDA goes above 200"), an average ("NVDA closes under its 50-day average"), RSI ("RSI above 70"), a 52-week high or low, or a day\'s move ("drops 5%").' };
}
