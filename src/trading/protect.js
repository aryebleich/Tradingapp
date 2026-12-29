// Protection against a wrong price and a halted stock (X-07). Members set their own limits in Risk controls; the
// defaults are on. Called for every order, by hand or automated, just before it leaves:
//  - a limit far through the market (a buy above it, a sell below it) asks a person to confirm, or is refused when the
//    member chose "Refuse"; an automation is always refused, because nobody is there to look;
//  - an automation opens nothing in a stock whose trading is halted. Sells still go out.
// Without a price or the halt list nothing is held back.
import { throughMarket, usd } from '../../public/order-core.js';
import { byPerson } from './pausedays.js';
import { noticeBlocked } from './blocked.js';
import { getRisk } from './risk.js';
import { haltOf } from '../market/halts.js';
const risk = (msg, rule, extra) => Object.assign(new Error(msg), { status: 409, risk: true, rule, ...extra });
export async function protectOrder(userId, account, { symbol, side, type, limit, confirmed = false, byHand }, source, quote, deps = {}) {
  const s = await getRisk(userId), person = byPerson({ byHand }, source), sym = String(symbol || '').toUpperCase();
  const stop = async e => { await noticeBlocked(userId, { account, symbol: sym, side, source, byHand }, e).catch(x => console.warn('block notice', x.message)); throw e; };
  if (!person && s.haltPause && side !== 'sell') {
    const { halted } = await (deps.haltOf || haltOf)(sym).catch(() => ({}));
    if (halted) await stop(risk(`Trading in ${sym} is halted${halted.reason ? ` (${halted.reason})` : ''}. Automation opens nothing in it until trading starts again.`, 'halt'));
  }
  if (type !== 'limit' || !s.bandPct || /\d{6}[CP]\d{8}$/.test(sym)) return;
  const ref = quote?.bid > 0 && quote?.ask > 0 ? (quote.bid + quote.ask) / 2 : +quote?.last || null, far = throughMarket({ side, limit: +limit }, ref);
  if (far == null || far < s.bandPct || (person && confirmed && s.bandMode !== 'block')) return;
  const text = `Your limit of ${usd(+limit)} is ${far.toFixed(1)}% ${side === 'sell' ? 'below' : 'above'} the last price (${usd(ref)}).`;
  if (person && s.bandMode !== 'block') throw risk(`${text} Nothing was sent. Check the price, or confirm that you mean it.`, 'band', { needsConfirm: 'price' });
  await stop(risk(`${text} Your price protection stops orders ${s.bandPct}% or more through the market. Change it under Risk controls.`, 'band'));
}
