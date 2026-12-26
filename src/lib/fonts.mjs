// Typography chosen in the form. Any family from fonts.google.com works by its name.
const text = (v) => (v == null ? '' : String(v).trim());
const family = (v) => text(v).replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ');
const between = (v, min, max) => (Number(v) ? Math.min(max, Math.max(min, Number(v))) : 0);

export function look(own, parent = {}) {
  own = own && typeof own === 'object' ? own : {};
  const font = family(own.font);
  return {
    font: font || parent.font || '',
    // A new font does not inherit the weight and size that were tuned for another one
    weight: between(own.weight, 100, 900) || (font ? 0 : parent.weight || 0),
    size: between(own.size, 50, 200) || (font ? 0 : parent.size || 0),
    // The section titles have a size of their own, in pixels
    head: between(own.head, 14, 90) || (font ? 0 : parent.head || 0),
    body: family(own.body) || parent.body || '',
    caps: own.caps === 'yes' ? true : own.caps === 'no' ? false : !!parent.caps,
  };
}

const own = ['Inter', 'Special Elite'];
const css = (name, axis) => `https://fonts.googleapis.com/css2?family=${encodeURIComponent(name).replace(/%20/g, '+')}${axis}&display=swap`;
const ok = async (url) => {
  try { return (await fetch(url, { signal: AbortSignal.timeout(12000) })).ok; } catch { return null; }
};

// Returns the style sheets to load. Google refuses a weight that a family lacks, so each one is asked first.
export async function fontLink(looks, warn) {
  const wanted = new Map();
  const add = (name, ...weights) => {
    if (!name || own.includes(name)) return;
    if (!wanted.has(name)) wanted.set(name, new Set());
    weights.filter(Boolean).forEach((w) => wanted.get(name).add(w));
  };
  for (const l of looks) { add(l.font, l.weight || 700); add(l.body, 400, 700); }
  const links = [];
  for (const [name, set] of wanted) {
    const all = [...set].sort((a, b) => a - b);
    const plain = css(name, '');
    const found = await ok(plain);
    if (found === false) { warn(`font "${name}" is not on Google Fonts, check its name`); continue; }
    const each = found ? (await Promise.all(all.map(async (w) => [w, await ok(css(name, `:wght@${w}`))]))).filter(([, y]) => y).map(([w]) => w) : [];
    links.push(each.length ? css(name, `:wght@${each.join(';')}`) : plain);
  }
  return links;
}
