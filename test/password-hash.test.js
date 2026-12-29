// SEC-33: the stronger password hash, off the main thread, with older hashes still working and renewed at sign-in.
// SEC-32: passkeys still sign in on the new Node.js, and quantum-safe ones (ML-DSA) work where it supports them.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isoCBOR } from '@simplewebauthn/server/helpers';
process.env.ENCRYPTION_KEY = 'test-only-key-0123456789-0123456789-abc';
const { serve } = await import('./client.js');
const { one, run } = await import('../src/core/db.js');
const { hashSecret, verifySecret, needsRehash, noPassword } = await import('../src/core/crypto.js');
const srv = await serve(); after(() => srv.close());
const PW = 'Str0ngPassword', user = email => one('SELECT * FROM users WHERE email = ?', email);
const oldHash = pw => { const s = crypto.randomBytes(16); return `scrypt$${s.toString('base64')}$${crypto.scryptSync(pw, s, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('base64')}`; };
const PQ = await crypto.subtle.generateKey({ name: 'ML-DSA-44' }, false, ['sign', 'verify']).then(() => true, () => false);
const wait = ms => new Promise(r => setTimeout(r, ms));

test('new hashes use the higher cost; old ones still work; damaged or missing ones never do', async () => {
  const h = await hashSecret(PW); assert.match(h, /^scrypt\$32768,8,3\$/); assert.equal(needsRehash(h), false);
  assert.equal(await verifySecret(PW, h), true); assert.equal(await verifySecret(PW + 'x', h), false);
  const o = oldHash(PW); assert.equal(needsRehash(o), true); assert.equal(await verifySecret(PW, o), true); assert.equal(await verifySecret('no', o), false);
  for (const x of [null, '', 'x', 'disabled:1', 'scrypt$', 'scrypt$a$', 'scrypt$1$2$3$4', noPassword()]) assert.equal(await verifySecret('', x), false, String(x));
});

test('hashing leaves the server free for other requests', async () => {
  let done = false, turns = 0;
  const p = hashSecret(PW).then(() => { done = true; });
  while (!done) { await wait(1); turns++; }
  await p; assert.ok(turns > 5, `${turns} turns`);
});

test('signing in with an old hash works and renews it; a wrong password changes nothing', async () => {
  const c = srv.client(), email = 'ph-old@example.com', o = oldHash(PW);
  await c.signup(email); await run('UPDATE users SET pass_hash = ? WHERE email = ?', o, email);
  assert.equal((await srv.client()('/auth/login', { email, password: 'Wr0ngPassword' })).status, 401); assert.equal((await user(email)).pass_hash, o);
  const both = await Promise.all([1, 2].map(() => srv.client()('/auth/login', { email, password: PW })));
  assert.deepEqual(both.map(r => r.status), [200, 200], 'two devices at once');
  const h = (await user(email)).pass_hash; assert.equal(needsRehash(h), false); assert.equal(await verifySecret(PW, h), true);
  assert.equal((await srv.client()('/auth/login', { email, password: PW })).status, 200); assert.equal((await user(email)).pass_hash, h);
});

test('a sign-in with the old password never outlives a password change made meanwhile', async () => {
  const c = srv.client(), email = 'ph-race@example.com'; await c.signup(email);
  const next = await hashSecret('Oth3rPassword'), inFlight = srv.client()('/auth/login', { email, password: PW });
  await wait(25); await run('UPDATE users SET pass_hash = ? WHERE email = ?', next, email);
  assert.equal((await inFlight).status, 401);
});

test('wrong passwords sent together all count', async () => {
  const c = srv.client(), email = 'ph-many@example.com'; await c.signup(email);
  await Promise.all([1, 2, 3].map(() => srv.client()('/auth/login', { email, password: 'Wr0ngPassword' })));
  assert.equal((await user(email)).failed_logins, 3);
});

test('the same sign-up sent twice makes one account', async () => {
  const r = await Promise.all([1, 2].map(() => srv.client()('/auth/register', { email: 'ph-twice@example.com', password: PW })));
  assert.deepEqual(r.map(x => x.status).sort(), [200, 409]);
});

test('a phone code confirms only the number it was sent to', async () => {
  const c = srv.client(), email = 'ph-phone@example.com'; await c.signup(email);
  const code = (await c('/phone', { phone: '+17185550147' })).body.devCode; assert.ok(code);
  const p = c('/phone/verify', { code });
  await wait(25); await run("UPDATE users SET phone = '+17185550148', phone_code = 'x' WHERE email = ?", email);
  assert.notEqual((await p).status, 200); assert.equal((await user(email)).phone_verified, 0);
});

// A promise counts as true: a check that isn't awaited would accept every password.
test('every password check in the code is awaited', () => {
  const files = ['server.js', 'cluster.js'];
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name.endsWith('.js')) files.push(f); } };
  walk('src');
  const CALL = /(?<!await (?:\w+\.)?)(?<!function )(?<!\w)(hashSecret|verifySecret|confirmsIdentity|confirmsAdmin|pinOk|pw)\(/g, miss = [];
  let seen = 0;
  for (const f of files) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
    seen += (l.match(/await (?:\w+\.)?(verifySecret|confirmsIdentity|confirmsAdmin)\(/g) || []).length;
    for (const m of l.matchAll(CALL)) if (m[1] !== 'pw' || f.endsWith('equalize.js')) miss.push(`${f}:${i + 1} ${m[1]}`);
  });
  assert.deepEqual(miss, []); assert.ok(seen >= 25, `${seen} found`);
});

// ---------- a software passkey ----------
const sha = b => crypto.createHash('sha256').update(b).digest(), b64 = b => Buffer.from(b).toString('base64url'), un = x => new Uint8Array(Buffer.from(x, 'base64url'));
async function softKey(alg) {
  if (alg === -7) {
    const k = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), j = k.publicKey.export({ format: 'jwk' });
    return { cose: new Map([[1, 2], [3, -7], [-1, 1], [-2, un(j.x)], [-3, un(j.y)]]), sign: d => crypto.sign('sha256', d, k.privateKey) };
  }
  const k = await crypto.subtle.generateKey({ name: 'ML-DSA-44' }, true, ['sign', 'verify']), j = await crypto.subtle.exportKey('jwk', k.publicKey);
  return { cose: new Map([[1, 7], [3, -48], [-1, un(j.pub)]]), sign: async d => Buffer.from(await crypto.subtle.sign({ name: 'ML-DSA-44' }, k.privateKey, d)) };
}
for (const [name, alg] of [['an ordinary passkey (ES256)', -7], ['a quantum-safe passkey (ML-DSA)', -48]]) test(`${name} can be added and signs in`, { skip: alg === -48 && !PQ && 'this Node.js has no ML-DSA' }, async () => {
  const c = srv.client(), email = `ph-key${alg}@example.com`; await c.signup(email);
  const k = await softKey(alg), id = crypto.randomBytes(16), o = (await c('/security/passkeys/options', {})).body, rp = sha(o.rp.id);
  const origin = new URL(process.env.PUBLIC_URL || srv.base).origin;
  if (PQ) assert.equal(o.pubKeyCredParams[0].alg, -48, 'offered first');
  assert.ok(o.pubKeyCredParams.some(x => x.alg === -7), 'older devices keep working');
  const client = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  const authData = Buffer.concat([rp, Buffer.from([0x45, 0, 0, 0, 1]), Buffer.alloc(16), Buffer.from([0, 16]), id, Buffer.from(isoCBOR.encode(k.cose))]);
  const att = isoCBOR.encode(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', new Uint8Array(authData)]]));
  const base = { id: b64(id), rawId: b64(id), type: 'public-key', clientExtensionResults: {} };
  const add = await c('/security/passkeys', { name: 'soft', response: { ...base, response: { clientDataJSON: b64(client('webauthn.create', o.challenge)), attestationObject: b64(att), transports: ['internal'] } } });
  assert.equal(add.status, 200, JSON.stringify(add.body));
  const login = async tamper => {
    const d = srv.client(), q = (await d('/auth/passkey/options', {})).body, cd = client('webauthn.get', q.challenge);
    const ad = Buffer.concat([rp, Buffer.from([0x05, 0, 0, 0, tamper ? 3 : 2])]), sig = Buffer.from(await k.sign(Buffer.concat([ad, sha(cd)])));
    if (tamper) sig[sig.length - 1] ^= 1;
    const r = await d('/auth/passkey/verify', { challengeId: q.challengeId, response: { ...base, response: { clientDataJSON: b64(cd), authenticatorData: b64(ad), signature: b64(sig) } } });
    return { status: r.status, me: (await d('/auth/me')).body?.user?.email };
  };
  assert.deepEqual(await login(false), { status: 200, me: email });
  const bad = await login(true); assert.notEqual(bad.status, 200); assert.equal(bad.me, undefined);
});
