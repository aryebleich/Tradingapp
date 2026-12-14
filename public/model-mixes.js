// The five model mixes of index funds (the robo-advisor on #/robo and the DCA bots that buy a whole mix),
// from the most conservative to the most aggressive. Percent of the money in each fund. General model
// portfolios, not personal advice. Shared by the page and the server.
export const MODELS = {
  1: { name: 'Conservative', mix: { VTI: 15, VXUS: 5, BND: 40, VGSH: 20, BNDX: 10, SGOV: 10 } },
  2: { name: 'Moderately conservative', mix: { VTI: 28, VXUS: 12, BND: 35, VGSH: 10, BNDX: 10, SGOV: 5 } },
  3: { name: 'Balanced', mix: { VTI: 42, VXUS: 18, BND: 32, BNDX: 8 } },
  4: { name: 'Growth', mix: { VTI: 56, VXUS: 24, BND: 16, BNDX: 4 } },
  5: { name: 'Aggressive growth', mix: { VTI: 66, VXUS: 29, BND: 5 } },
};
export const NAMES = { VTI: 'US total stock market', VXUS: 'International stocks', BND: 'US bonds', BNDX: 'International bonds', VGSH: 'Short-term US Treasury bonds (1–3 years)', SGOV: '0–3 month Treasury bills' };
