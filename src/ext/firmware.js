// The firmware registry for the Brightolio device (DEV-CYD part 3): Admin → Devices → Flash writes these images to
// a board over USB from the browser (Web Serial and esptool-js, public/pages/devices-admin.js).
//  • One merged image per build (bootloader, partition table, boot_app0 and the app), flashed at address 0. The
//    "Device firmware" workflow builds it for both display revisions and prints its SHA-256.
//  • The server computes the SHA-256 on upload (and refuses the upload when the hash the admin pasted differs).
//    The browser checks the downloaded bytes against it before writing, and reads the board back afterwards and
//    checks again, so a corrupted download or a bad write is caught.
//  • Two channels: beta (new builds) and stable (what Recover writes). An image is never edited, only retired.
//  • Admins only; every upload, promotion, retirement and flash result goes to the audit log.
import crypto from 'node:crypto';
import express from 'express';
import { one, all, run, audit } from '../core/db.js';
import { requireUser, requireAdmin, rateLimit } from '../core/auth.js';

export const VARIANTS = { cyd: 'Original board (ILI9341, micro-USB)', cyd2usb: '2-USB board (ST7789, micro-USB and USB-C)' };
export const CHANNELS = ['beta', 'stable'];
export const MAX_BYTES = 4 * 1024 * 1024; // the board's 4 MB flash
const MIN_BYTES = 0x10000 + 0x8000;        // at least the bootloader area and a small app
const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}(-[A-Za-z0-9.]{1,16})?$/;
const HEX64 = /^[a-f0-9]{64}$/;
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
export const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');

// A merged ESP32 image: the bootloader at 0x1000 and the app at 0x10000 both start with the image magic 0xE9.
export function checkImage(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw bad('Choose the merged firmware file (.bin)');
  if (buf.length > MAX_BYTES) throw bad('The image is larger than the board\'s 4 MB flash');
  if (buf.length < MIN_BYTES) throw bad('This is not a merged image: it is too small to hold the bootloader and the app');
  if (buf[0x1000] !== 0xe9) throw bad('This is not a merged image: no bootloader at 0x1000. Use the *-merged.bin file from the build');
  if (buf[0x10000] !== 0xe9) throw bad('This is not a merged image: no app at 0x10000. Use the *-merged.bin file from the build');
  return true;
}

// The upload's fields, checked: a known board, a channel, a version like 0.2.1 or 0.3.0-beta.1, short notes.
export function cleanMeta(q = {}) {
  const variant = String(q.variant || ''), channel = String(q.channel || 'beta'), version = String(q.version || '').trim();
  if (!VARIANTS[variant]) throw bad('Choose the board revision');
  if (!CHANNELS.includes(channel)) throw bad('Choose beta or stable');
  if (!VERSION.test(version)) throw bad('The version looks like 0.2.1 or 0.3.0-beta.1');
  const notes = String(q.notes || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().slice(0, 200) || null;
  const expect = String(q.sha256 || '').trim().toLowerCase();
  if (expect && !HEX64.test(expect)) throw bad('The SHA-256 is 64 letters and digits (from SHA256SUMS)');
  return { variant, channel, version, notes, expect: expect || null };
}

const FIELDS = 'id, variant, channel, version, size, sha256, notes, created_at, retired_at';
export const listFirmware = () => all(`SELECT ${FIELDS} FROM device_firmware ORDER BY created_at DESC, id DESC LIMIT 100`);

export async function addFirmware(userId, meta, buf, ip = null) {
  const m = cleanMeta(meta); checkImage(buf);
  const hash = sha256(buf);
  if (m.expect && m.expect !== hash) throw bad(`The file's SHA-256 (${hash.slice(0, 12)}…) is not the one you pasted (${m.expect.slice(0, 12)}…). Download the build again`);
  if (await one('SELECT id FROM device_firmware WHERE variant = ? AND version = ?', m.variant, m.version)) throw bad(`Version ${m.version} for this board is already in the list. Give the new build a new version`, 409);
  const r = await run('INSERT INTO device_firmware (variant, channel, version, size, sha256, notes, image, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    m.variant, m.channel, m.version, buf.length, hash, m.notes, new Uint8Array(buf), userId, Date.now());
  await audit(userId, 'firmware_added', { firmware: r.lastInsertRowid, variant: m.variant, channel: m.channel, version: m.version, sha256: hash }, ip);
  return one(`SELECT ${FIELDS} FROM device_firmware WHERE id = ?`, r.lastInsertRowid);
}

export async function setChannel(userId, id, channel, ip = null) {
  if (!CHANNELS.includes(channel)) throw bad('Choose beta or stable');
  const r = await run('UPDATE device_firmware SET channel = ? WHERE id = ? AND retired_at IS NULL', channel, +id);
  if (!r.changes) throw bad('No such firmware', 404);
  await audit(userId, 'firmware_channel', { firmware: +id, channel }, ip);
  return { id: +id, channel };
}

export async function retireFirmware(userId, id, ip = null) {
  const r = await run('UPDATE device_firmware SET retired_at = ? WHERE id = ? AND retired_at IS NULL', Date.now(), +id);
  if (!r.changes) throw bad('No such firmware', 404);
  await audit(userId, 'firmware_retired', { firmware: +id }, ip);
  return { retired: true };
}

// The newest stable build for a board: what Recover writes.
export const latestStable = variant => one(`SELECT ${FIELDS} FROM device_firmware WHERE variant = ? AND channel = 'stable' AND retired_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 1`, String(variant));

export async function imageOf(id) {
  const r = await one('SELECT sha256, size, version, variant, image FROM device_firmware WHERE id = ? AND retired_at IS NULL', +id);
  if (!r) throw bad('No such firmware', 404);
  const buf = Buffer.from(r.image instanceof ArrayBuffer ? new Uint8Array(r.image) : r.image);
  if (sha256(buf) !== r.sha256) throw bad('The stored image does not match its SHA-256. Upload the build again', 500); // never hand out a damaged image
  return { ...r, image: buf };
}

// What the browser reports after a flash: kept in the audit log (the board's chip and MAC, never anything secret).
export function cleanResult(b = {}) {
  const result = ['verified', 'failed', 'cancelled'].includes(b.result) ? b.result : 'failed';
  const s = (v, n) => String(v ?? '').replace(/[^\w .:,()\-/]/g, '').slice(0, n) || null;
  return { firmware: Number.isInteger(+b.firmware) ? +b.firmware : null, result, recover: b.recover === true, chip: s(b.chip, 60), mac: /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(String(b.mac || '')) ? String(b.mac).toLowerCase() : null, error: s(b.error, 200), seconds: Math.max(0, Math.min(3600, Math.round(+b.seconds || 0))) };
}

const wrap = fn => (req, res) => fn(req, res).catch(e => res.status(e.status || 500).json({ error: e.status ? e.message : 'Could not finish that' }));

// Mounted at /api/device-firmware.
export function firmwareRouter() {
  const r = express.Router();
  r.use(requireUser, requireAdmin);
  r.get('/', wrap(async (req, res) => res.json({ variants: VARIANTS, channels: CHANNELS, firmware: await listFirmware() })));
  r.post('/', (req, res, next) => (rateLimit(`fw-up:${req.user.id}`, 10, 3600e3) ? next() : res.status(429).json({ error: 'Too many uploads. Try again in an hour' })),
    express.raw({ type: 'application/octet-stream', limit: MAX_BYTES }),
    wrap(async (req, res) => res.json(await addFirmware(req.user.id, req.query, req.body, req.ip))));
  r.get('/:id/image', wrap(async (req, res) => {
    const f = await imageOf(req.params.id);
    res.set({ 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Firmware-SHA256': f.sha256, 'Content-Disposition': `attachment; filename="brightolio-${f.variant}-${f.version}-merged.bin"` });
    res.send(f.image);
  }));
  r.post('/:id/channel', wrap(async (req, res) => res.json(await setChannel(req.user.id, req.params.id, String(req.body?.channel || ''), req.ip))));
  r.delete('/:id', wrap(async (req, res) => res.json(await retireFirmware(req.user.id, req.params.id, req.ip))));
  r.post('/flash-log', wrap(async (req, res) => {
    if (!rateLimit(`fw-log:${req.user.id}`, 30, 3600e3)) return res.status(429).json({ error: 'Slow down' });
    const x = cleanResult(req.body || {});
    await audit(req.user.id, x.result === 'verified' ? 'firmware_flashed' : 'firmware_flash_' + x.result, x, req.ip);
    res.json({ ok: true });
  }));
  return r;
}
