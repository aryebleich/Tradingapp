// AIM-01: who can open the AI Portfolio Manager. Members only while its Admin switch is on; admins always, to try it.
import { legalGate } from '../core/legal-gates.js';
export const aimFor = user => user?.role === 'admin' || legalGate('aiManager');
