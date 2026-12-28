// CARD-01: who sees the test debit card (src/ext/debitcard.js). Only a Stripe TEST key ever opens it.
import { legalGate } from './legal-gates.js';
export const testKey = k => /^(sk|rk)_test_\w+/.test(k || '');
export const cardReady = () => testKey(String(process.env.STRIPE_ISSUING_TEST_KEY || '').trim());
export const cardFor = user => cardReady() && (user?.role === 'admin' || legalGate('debitCard'));
