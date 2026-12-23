// The member's bracket templates (BRKT-01): stop %, target % and size by risk, filled into either ticket.
// Bracket orders themselves go through placeOrder; the practice account's are in src/trading/paperorders.js.
import express from 'express';
import { requireUser } from '../core/auth.js';
import { getSetting, setSetting } from '../core/settings.js';
import { cleanTemplates, EXAMPLES } from '../../public/bracket-core.js';

export const bracketsRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.get('/', async (req, res) => { const own = await getSetting(req.user.id, 'brackets', null); res.json({ templates: own || EXAMPLES, examples: !own }); });
  r.put('/', async (req, res) => res.json({ templates: await setSetting(req.user.id, 'brackets', cleanTemplates(req.body?.templates)), examples: false }));
  return r;
})();
