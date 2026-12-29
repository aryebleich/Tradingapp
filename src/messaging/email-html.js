// The look of every email (MAIL-01): turns the plain text a sender writes into the branded page, so no sender builds HTML itself.
// Everything is escaped here; the plain text always goes along for readers that don't show HTML. No tracking pixels or click tracking.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const URL_RE = /https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]/g;
const link = s => { let out = '', i = 0; for (const m of s.matchAll(URL_RE)) { out += esc(s.slice(i, m.index)) + `<a href="${esc(m[0])}" style="color:#1d4ed8;word-break:break-all">${esc(m[0])}</a>`; i = m.index + m[0].length; } return out + esc(s.slice(i)); };
const button = (url, label) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 20px"><tr><td style="border-radius:10px;background:#1d4ed8"><a href="${esc(url)}" style="display:inline-block;padding:13px 24px;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px">${esc(label)}</a></td></tr></table>`;
const own = (url, base) => { try { return new URL(url).origin === new URL(base).origin; } catch { return false; } };
/**
 * text: paragraphs parted by an empty line. A line that is only a link to this site, or "Label: link", becomes the button (the first
 * one; later ones stay links). code: shown large. table: [[label, value], …] under the text. o.why: why the person gets this.
 */
export function emailHtml({ subject, text, code = '', button: b = null, table = null, why = '', manage = '', unsub = '', address = '', base }) {
  let used = !!b; const P = 'margin:0 0 16px;font-size:16px;line-height:1.55';
  const blocks = String(text).replace(/\r/g, '').trim().split(/\n{2,}/).map(block => {
    const lines = block.split('\n'), out = []; let p = [];
    const flush = () => { if (p.length) out.push(`<p style="${P}">${p.map(link).join('<br>')}</p>`); p = []; };
    lines.forEach((l, i) => { const m = /^(?:(.{2,60}?):?\s+)?(https?:\/\/\S+)$/.exec(l.trim()); if (m && !used && own(m[2], base)) { used = true; let label = m[1] || ''; if (!label && p.length && i === lines.length - 1) { flush(); } flush(); out.push(button(m[2], label && label.length <= 30 ? label : 'Open Brightolio')); if (label.length > 30) out.splice(-1, 0, `<p style="${P}">${esc(label)}</p>`); } else p.push(l); });
    flush(); return out.join('');
  }).join('');
  const rows = table?.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-collapse:collapse">${table.map(([k, v]) => `<tr><td class="ln mu" style="padding:9px 8px 9px 0;border-bottom:1px solid #e2e8f0;font-size:14px;color:#526075">${esc(k)}</td><td class="ln" align="right" style="padding:9px 0;border-bottom:1px solid #e2e8f0;font-size:14px;font-weight:600">${esc(v)}</td></tr>`).join('')}</table>` : '';
  const preview = String(text).replace(URL_RE, '').replace(/\s+/g, ' ').trim().slice(0, 140);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(subject)}</title>
<style>@media (prefers-color-scheme: dark) { .bg { background: #0b1220 !important; } .card { background: #131c2e !important; border-color: #263349 !important; color: #e8edf6 !important; } .mu, .mu a { color: #a3b0c5 !important; } .ln { border-color: #263349 !important; } .code { background: #0b1220 !important; color: #ffffff !important; border-color: #263349 !important; } .card p a { color: #8fb4ff !important; } } @media (max-width: 480px) { .card { padding: 22px 18px !important; } }</style></head>
<body class="bg" style="margin:0;padding:0;background:#f1f5fb"><div style="display:none;max-height:0;overflow:hidden">${esc(preview)}</div>
<table role="presentation" class="bg" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5fb"><tr><td align="center" style="padding:28px 12px;font-family:Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td style="padding:0 4px 16px"><a href="${esc(base)}" style="text-decoration:none"><img src="${esc(base)}/icon-512.png" width="32" height="32" alt="" style="vertical-align:middle;border-radius:8px;border:0"> <span class="mu" style="vertical-align:middle;font-size:19px;font-weight:700;color:#0f172a">Brightolio</span></a></td></tr>
<tr><td class="card" style="background:#ffffff;border:1px solid #dfe6f1;border-radius:16px;padding:30px 32px;color:#0f172a"><h1 style="margin:0 0 16px;font-size:21px;line-height:1.3">${esc(subject.replace(/^Brightolio: /, ''))}</h1>${code ? `<p class="code" style="margin:0 0 18px;padding:14px;text-align:center;font-size:32px;font-weight:700;letter-spacing:8px;background:#f1f5fb;border:1px solid #dfe6f1;border-radius:12px">${esc(code)}</p>` : ''}${blocks}${rows}${b ? button(b.url, b.label) : ''}</td></tr>
<tr><td class="mu" style="padding:18px 6px;font-size:12px;line-height:1.6;color:#526075">${why ? esc(why) + '<br>' : ''}${manage ? `<a class="mu" href="${esc(manage)}" style="color:#526075">Choose which emails you get</a>` : ''}${unsub ? ` &nbsp; <a class="mu" href="${esc(unsub)}" style="color:#526075">Stop these emails</a>` : ''}${manage || unsub ? '<br>' : ''}Brightolio is software, not a broker or investment adviser. Trading involves risk of loss.${address ? '<br>' + esc(address) : ''}</td></tr></table></td></tr></table></body></html>`;
}
