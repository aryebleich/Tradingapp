// ACH-02: bank links and transfers through the Broker API: idempotency keys and Alpaca's refusals in plain words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idemKey, bankError } from '../src/alpaca/broker.js';

test('idempotency key: a valid key from the browser is kept, anything else gets a fresh UUID of at most 36 characters', () => {
  assert.equal(idemKey('3f2b9c1e-1111-4a2b-9c3d-123456789abc'), '3f2b9c1e-1111-4a2b-9c3d-123456789abc');
  for (const k of [undefined, '', 'short', 'x'.repeat(37), 'bad key!']) { const v = idemKey(k); assert.match(v, /^[0-9a-f-]{36}$/); }
  assert.notEqual(idemKey(), idemKey());
});

test('bank errors: 403, 409, 422 and a name mismatch become plain messages; others pass through', () => {
  const e = (status, message) => Object.assign(new Error(message), { status });
  assert.match(bankError(e(403, 'Alpaca refused the request (403): forbidden')).message, /not allowed for this account/);
  assert.equal(bankError(e(422, 'amount too small')).status, 422);
  assert.match(bankError(e(422, 'amount too small')).message, /minimum.*\(amount too small\)/);
  assert.match(bankError(e(409, 'conflict'), 'bank').message, /already has a linked bank/);
  assert.match(bankError(e(400, 'account owner name does not match'), 'bank').message, /must match the name/);
  assert.match(bankError(e(422, 'entity accounts not supported'), 'bank').message, /business or trust/);
  const other = e(500, 'boom'); assert.equal(bankError(other), other);
});
