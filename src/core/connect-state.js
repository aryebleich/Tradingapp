// Sign-ins under way at a brokerage (Alpaca, Schwab, TradeStation), kept in connect_states so any server
// process can finish one. Only a hash of the state is stored; it works once, for 10 minutes, for one kind of
// connection, and only in a browser signed in to Brightolio as the member who started it. Otherwise someone
// could send their own sign-in link to another person and get that person's account.
import { one, run, now } from './db.js';
import { sha256, randomToken } from './crypto.js';

const STATE_MS = 10 * 60e3, LONG = { snap: 30 * 60e3 }; // SnapTrade: the member still signs in at the broker, often with a code by text
const lives = env => LONG[env] || STATE_MS;

// env: what is being connected (live, paper, schwab, tradestation, tradestation:sim). Returns the state for the address.
export async function startState(userId, env) {
  const state = randomToken(24);
  await run('DELETE FROM connect_states WHERE created_at < ?', now() - Math.max(STATE_MS, ...Object.values(LONG)));
  await run('INSERT INTO connect_states (state_hash, user_id, env, created_at) VALUES (?,?,?,?)', sha256(state), userId, env, now());
  return state;
}

// { userId, env }, or { why: 'expired' | 'signin' | 'other' }. A wrong browser doesn't use the state up.
export async function finishState(state, sessionUserId, kinds, { peek = false } = {}) { // peek: only looks, the state stays usable
  const hash = sha256(String(state || '')), s = await one('SELECT * FROM connect_states WHERE state_hash = ?', hash);
  if (!s || !kinds.includes(s.env) || now() - s.created_at > lives(s.env)) return { why: 'expired' };
  if (!sessionUserId) return { why: 'signin' };
  if (s.user_id !== sessionUserId) return { why: 'other' };
  if (peek) return { userId: s.user_id, env: s.env };
  if (!(await run('DELETE FROM connect_states WHERE state_hash = ?', hash)).changes) return { why: 'expired' }; // used once
  return { userId: s.user_id, env: s.env };
}
