// SEC-31: is the connection safe from a future quantum computer? Traffic recorded today could be opened later if its
// key exchange can be broken, so this connects offering only the hybrid key exchange (X25519 with ML-KEM-768, NIST FIPS
// 203). If the site doesn't support it, no connection is made. Run weekly by .github/workflows/security.yml.
//   node scripts/pq-check.mjs [host[:port] …]      exits 1 when a host has no quantum-safe key exchange
import tls from 'node:tls';
import { pathToFileURL } from 'node:url';

export const GROUP = 'X25519MLKEM768';
export function connects(host, port = 443, opts = {}) {
  return new Promise(done => {
    const s = tls.connect({ host, port, servername: host, minVersion: 'TLSv1.3', timeout: 15000, ...opts }, () => { done({ ok: true, protocol: s.getProtocol() }); s.destroy(); });
    s.on('error', e => done({ ok: false, why: e.code || e.message })); s.on('timeout', () => { s.destroy(); done({ ok: false, why: 'timeout' }); });
  });
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  let bad = 0;
  for (const h of process.argv.length > 2 ? process.argv.slice(2) : ['app.brightolio.com']) {
    const [host, port] = h.split(':'), pq = await connects(host, +port || 443, { ecdhCurve: GROUP }), any = pq.ok || await connects(host, +port || 443);
    console.log(pq.ok ? `✓ ${host}: quantum-safe key exchange (${GROUP}, ${pq.protocol})` : any.ok ? `✗ ${host}: no quantum-safe key exchange (${pq.why})` : `✗ ${host}: no connection at all (${any.why})`); if (!pq.ok) bad++;
  }
  process.exit(bad ? 1 : 0);
}
