// A plain line chart as a PNG, drawn here with no library or outside service (TG-01): the picture that goes
// with a Telegram price alert. No words in the image; the message under it carries the numbers.
import zlib from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]), end = Buffer.alloc(4); len.writeUInt32BE(data.length); end.writeUInt32BE(crc(body)); return Buffer.concat([len, body, end]); };
// Colors by number: background, grid, up line, down line, the fill under each, the start line.
const PALETTE = [[255, 255, 255], [229, 233, 240], [21, 128, 61], [200, 40, 40], [226, 243, 232], [251, 230, 230], [148, 158, 175]];

function encode(px, width, height, palette) {
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 3;
  const raw = Buffer.alloc((width + 1) * height); for (let r = 0; r < height; r++) px.copy(raw, r * (width + 1) + 1, r * width, (r + 1) * width);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', Buffer.from(palette.flat())), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// A payment card for a picture text (PAY-04): a coloured bar with a title, the amount, and a few short lines. The
// letters are a plain 5x7 pixel font, five columns each, from the space to Z; anything else is drawn as a space.
const FONT = Buffer.from('0000000000' + '00005f0000' + '0007000700' + '147f147f14' + '242a7f2a12' + '2313086462' + '3649562050' + '0008070300' + '001c224100' + '0041221c00' + '2a1c7f1c2a' + '08083e0808' + '0050300000' + '0808080808' + '0060600000' + '2010080402'
  + '3e5149453e' + '00427f4000' + '4261514946' + '2141454b31' + '1814127f10' + '2745454539' + '3c4a494930' + '0171090503' + '3649494936' + '064949291e' + '0036360000' + '0056360000' + '0814224100' + '1414141414' + '0041221408' + '0201510906' + '324979413e'
  + '7e1111117e' + '7f49494936' + '3e41414122' + '7f4141221c' + '7f49494941' + '7f09090901' + '3e4149497a' + '7f0808087f' + '00417f4100' + '2040413f01' + '7f08142241' + '7f40404040' + '7f020c027f' + '7f0408107f' + '3e4141413e' + '7f09090906' + '3e4151215e' + '7f09192946'
  + '4649494931' + '01017f0101' + '3f4040403f' + '1f2040201f' + '3f4038403f' + '6314081463' + '0708700807' + '6151494543', 'hex');
const TONES = { green: [21, 128, 61], amber: [180, 95, 6], red: [185, 28, 28] };
export function cardPng({ title, tone = 'green', big, lines = [] }, { width = 800, height = 420 } = {}) {
  const px = Buffer.alloc(width * height), rect = (x, y, w, h, c) => { for (let b = Math.max(0, y); b < Math.min(height, y + h); b++) px.fill(c, b * width + Math.max(0, x), b * width + Math.min(width, x + w)); };
  // The largest size up to `max` that still fits between the margins.
  const write = (t, y, max, c) => {
    const chars = [...String(t).toUpperCase()], k = Math.max(2, Math.min(max, Math.floor((width - 96) / (chars.length * 6 || 1))));
    chars.forEach((ch, i) => { const at = (ch.codePointAt(0) - 32) * 5; if (at < 0 || at >= FONT.length) return; for (let col = 0; col < 5; col++) for (let row = 0; row < 7; row++) if (FONT[at + col] >> row & 1) rect(48 + (i * 6 + col) * k, y + row * k, k, k, c); });
  };
  rect(0, 0, width, 100, 1); write(title, 32, 5, 0); write(big, 146, 13, 2);
  lines.slice(0, 3).forEach((l, i) => write(l, 276 + i * 44, 4, 3));
  return encode(px, width, height, [[255, 255, 255], TONES[tone] || TONES.green, [17, 24, 39], [75, 85, 99]]);
}

export function linePng(values, { width = 800, height = 420 } = {}) {
  const v = (values || []).map(Number).filter(Number.isFinite); if (v.length < 2) return null;
  const px = Buffer.alloc(width * height), pad = 24, lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || Math.abs(hi) || 1;
  const y = x => Math.round(height - pad - (hi === lo ? 0.5 : (x - lo) / span) * (height - 2 * pad)), set = (a, b, c) => { if (a >= 0 && a < width && b >= 0 && b < height) px[b * width + a] = c; };
  const up = v.at(-1) >= v[0], line = up ? 2 : 3, fill = up ? 4 : 5;
  for (let g = 0; g <= 4; g++) { const gy = Math.round(pad + g * (height - 2 * pad) / 4); for (let a = pad; a < width - pad; a++) set(a, gy, 1); }
  let prev = null; const pts = [];
  for (let a = pad; a < width - pad; a++) { const t = (a - pad) / (width - 2 * pad - 1) * (v.length - 1), i = Math.min(Math.floor(t), v.length - 2); pts.push([a, y(v[i] + (v[i + 1] - v[i]) * (t - i))]); }
  for (const [a, b] of pts) for (let c = b; c < height - pad; c++) set(a, c, fill);
  const base = y(v[0]); for (let a = pad; a < width - pad; a++) if (a % 12 < 6) set(a, base, 6);
  for (const [a, b] of pts) { for (let c = Math.min(b, prev ?? b) - 2; c <= Math.max(b, prev ?? b) + 2; c++) { set(a, c, line); set(a + 1, c, line); } prev = b; }
  return encode(px, width, height, PALETTE);
}
