// Is a photo of an ID sharp and well lit? Worked out on the device from the pixels; the photo is sent nowhere (ACCT-03).
export function photoCheck({ data, width: w, height: h }) {
  if (w < 300 || h < 180) return { ok: false, why: 'The photo is too small. Move closer.' };
  const g = new Float32Array(w * h); let sum = 0, glare = 0;
  for (let i = 0, p = 0; p < g.length; i += 4, p++) { const v = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]; g[p] = v; sum += v; if (v > 252) glare++; }
  const mean = sum / g.length;
  if (mean < 55) return { ok: false, why: 'Too dark. Find more light.' };
  if (glare / g.length > 0.35) return { ok: false, why: 'Too much glare. Tilt the ID or turn off the flash.' };
  let s = 0, s2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const p = y * w + x, l = 4 * g[p] - g[p - 1] - g[p + 1] - g[p - w] - g[p + w]; s += l; s2 += l * l; n++; }
  return s2 / n - (s / n) ** 2 < 60 ? { ok: false, why: 'Blurry. Hold still and tap to focus.' } : { ok: true, why: 'Looks sharp. Check that every corner and letter shows.' };
}
export async function checkFile(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 900 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, c.width, c.height); img.close();
  return photoCheck(x.getImageData(0, 0, c.width, c.height));
}
