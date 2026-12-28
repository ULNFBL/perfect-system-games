// The colors of a page in both modes. The light ones keep the hue of the cover: a pale tint for the page, white cards,
// and the accent darkened until it can be read on them.
type Hsl = [number, number, number];
const toHsl = (hex: string): Hsl => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
};
const toHex = ([h, s, l]: Hsl) => '#' + [0, 8, 4].map((n) => {
  const k = (n + h / 30) % 12, v = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  return Math.round(v * 255).toString(16).padStart(2, '0');
}).join('');
const luminance = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
export const colorVars = ({ ground, tile, accent }: any, style: string, light: { page?: string; panel?: string } = {}) => {
  const [h, s] = toHsl(ground);
  const page = light.page || (style === 'typewriter' ? '#e6e3db' : toHex([h, Math.min(s, 0.5), 0.915]));
  const panel = light.panel || (style === 'typewriter' ? '#d9d5ca' : '#ffffff');
  let [ah, as, point] = toHsl(accent);
  while (point > 0.05 && (luminance(page) + 0.05) / (luminance(toHex([ah, as, point])) + 0.05) < 5) point -= 0.01;
  return `--ground:${ground};--tile:${tile};--accent:${accent};--page-l:${page};--panel-l:${panel};--point-l:${toHex([ah, as, point])}`;
};

// The typography chosen in the form, as style variables
const quote = (f: string) => `'${f === 'Inter' ? 'Inter Variable' : f}','Inter Variable',sans-serif`;
export const lookVars = ({ font, weight, size, head, caps, body }: any, style: string) => {
  // Special Elite only comes in one weight
  const w = weight || (font === 'Special Elite' ? 400 : 700);
  return [
    font && `--display:${quote(font)};--weight:${w};--title:${w};--track:0`,
    !font && weight && `--weight:${weight};--title:${weight}`,
    size && `--scale:${size / 100}`,
    // On a phone the big titles shrink and the small ones grow. The scale is undone: this size is final.
    head && `--h2-pc:${head / 16 / ((size || 100) / 100)}rem;--h2-phone:${(head * (style === 'typewriter' ? 34 / 46 : 22 / 24)) / 16 / ((size || 100) / 100)}rem`,
    caps && '--caps:uppercase',
    body && `--text:${quote(body)}`,
  ].filter(Boolean).join(';');
};
