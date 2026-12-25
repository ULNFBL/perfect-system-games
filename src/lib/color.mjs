// Reads the main colours of a game from its cover and header image.
import sharp from 'sharp';

const toHsv = (r, g, b) => {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return [h / 6, max ? d / max : 0, max];
};
const hls = (h, l, s) => {
  const m2 = l <= 0.5 ? l * (1 + s) : l + s - l * s, m1 = 2 * l - m2;
  const v = (x) => {
    x = ((x % 1) + 1) % 1;
    if (x < 1 / 6) return m1 + (m2 - m1) * x * 6;
    if (x < 0.5) return m2;
    if (x < 2 / 3) return m1 + (m2 - m1) * (2 / 3 - x) * 6;
    return m1;
  };
  return [v(h + 1 / 3), v(h), v(h - 1 / 3)];
};
const lum = (c) => {
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const hex = (c) => '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
const apart = (a, b) => { const d = Math.abs(a - b) % 1; return Math.min(d, 1 - d); };

export async function gameColors(cover, hero) {
  const bins = new Array(36).fill(0), sat = new Array(36).fill(0);
  let light = 0, seen = 0;
  for (const [img, w, h] of [[cover, 60, 90], [hero, 120, 39]]) {
    if (!img) continue;
    const raw = await sharp(img).removeAlpha().toColourspace('srgb').resize(w, h, { fit: 'fill' }).raw().toBuffer();
    const px = [];
    for (let i = 0; i < raw.length; i += 3) {
      const p = [raw[i] / 255, raw[i + 1] / 255, raw[i + 2] / 255];
      if (Math.max(...p) > 0.12) px.push(p);
    }
    for (const p of px) {
      const [hue, s, v] = toHsv(...p), weight = (s ** 1.5 * v) / px.length, k = Math.floor(hue * 36) % 36;
      bins[k] += weight; sat[k] += weight * s; light += v; seen++;
    }
  }
  if (!seen || !bins.some(Boolean)) return { ground: '#0d0d0d', tile: '#1f1f1f', accent: '#e6b319' };
  const sm = bins.map((b, i) => b + 0.6 * (bins[(i + 35) % 36] + bins[(i + 1) % 36]));
  const k = sm.indexOf(Math.max(...sm)), h = (k + 0.5) / 36;
  const s = Math.min(0.8, sat[k] / (bins[k] || 1)), bright = light / seen;
  let j = k, best = 0;
  sm.forEach((v, i) => { if (apart((i + 0.5) / 36, h) > 0.2 && v > best) { best = v; j = i; } });
  const h2 = best > 0.12 * sm[k] ? (j + 0.5) / 36 : h;
  const L = 0.04 + 0.13 * Math.max(0, bright - 0.35), S = s * (0.5 + bright * 1.5);
  const ground = hls(h, L, Math.min(0.8, S)), tile = hls(h, L + 0.055, Math.min(0.8, S * 0.85));
  let l = 0.5;
  while (l < 0.95 && contrast(hls(h2, l, 0.8), tile) < 6) l += 0.01;
  return { ground: hex(ground), tile: hex(tile), accent: hex(hls(h2, l, 0.8)) };
}
