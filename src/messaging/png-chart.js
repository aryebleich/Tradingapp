// A plain line chart as a PNG, drawn here with no library or outside service (TG-01): the picture that goes
// with a Telegram price alert. No words in the image; the message under it carries the numbers.
import zlib from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]), end = Buffer.alloc(4); len.writeUInt32BE(data.length); end.writeUInt32BE(crc(body)); return Buffer.concat([len, body, end]); };
// Colors by number: background, grid, up line, down line, the fill under each, the start line.
const PALETTE = [[255, 255, 255], [229, 233, 240], [21, 128, 61], [200, 40, 40], [226, 243, 232], [251, 230, 230], [148, 158, 175]];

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
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 3;
  const raw = Buffer.alloc((width + 1) * height); for (let r = 0; r < height; r++) px.copy(raw, r * (width + 1) + 1, r * width, (r + 1) * width);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', Buffer.from(PALETTE.flat())), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
