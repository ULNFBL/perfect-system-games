// Runs before every build: reads content/, finds missing pictures, sizes them and picks the colours.
// It never stops the build because of an empty field or a page that does not answer.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, normalize } from 'node:path';
import sharp from 'sharp';
import { gameColors } from '../src/lib/color.mjs';
import { download, findImage } from '../src/lib/remote.mjs';
import { fontLink, look } from '../src/lib/fonts.mjs';

const OUT = 'public/img';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
mkdirSync('src/generated', { recursive: true });

const text = (v) => (v == null ? '' : String(v).trim());
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const warn = (m) => console.warn('  ! ' + m);
const safeUrl = (v) => (/^(https?:\/\/|\/(?!\/))/i.test(text(v)) ? text(v) : '');
const hexColor = (v) => (/^#[0-9a-f]{6}$/i.test(text(v)) ? text(v).toLowerCase() : '');

function readAll(dir) {
  const path = join('content', dir);
  if (!existsSync(path)) return [];
  return readdirSync(path).filter((f) => f.endsWith('.json')).map((f) => {
    try { return { ...JSON.parse(readFileSync(join(path, f), 'utf8')), slug: f.slice(0, -5) }; }
    catch (e) { warn(`${dir}/${f} could not be read: ${e.message}`); return null; }
  }).filter(Boolean);
}

// An uploaded picture (/uploads/...) or an address
async function load(src) {
  if (!src) return null;
  if (/^https?:/i.test(src)) return download(src);
  const file = join('public', normalize('/' + decodeURI(src)));
  if (existsSync(file)) return readFileSync(file);
  warn(`missing picture ${src}`);
  return null;
}
async function save(data, options, quality = 82) {
  if (!data) return null;
  try {
    const { data: out, info } = await sharp(data).rotate().resize({ withoutEnlargement: true, ...options }).webp({ quality }).toBuffer({ resolveWithObject: true });
    const name = createHash('sha1').update(out).digest('hex').slice(0, 14) + '.webp';
    writeFileSync(join(OUT, name), out);
    return { src: `/img/${name}`, w: info.width, h: info.height };
  } catch (e) { warn(`picture skipped: ${e.message}`); return null; }
}

// Vector logos stay sharp at any size. Heavy ones are turned into a large picture instead.
async function saveLogo(data, options) {
  const head = data ? data.subarray(0, 3000).toString('utf8') : '';
  if (!/<svg[\s>]/i.test(head)) return save(data, options, 90);
  try {
    const { width, height } = await sharp(data).metadata();
    if (data.length <= 100000) {
      const name = createHash('sha1').update(data).digest('hex').slice(0, 14) + '.svg';
      writeFileSync(join(OUT, name), data);
      return { src: `/img/${name}`, w: width, h: height };
    }
    const density = Math.min(2400, Math.max(72, Math.round((72 * 1200) / width)));
    return save(await sharp(data, { density }).png().toBuffer(), options, 90);
  } catch (e) { warn(`logo skipped: ${e.message}`); return null; }
}
// An empty field takes the value of the series, and then the one of its style. Zero means no border.
const amount = (v, min, max) => (text(v) === '' || Number.isNaN(Number(v)) ? null : Math.min(max, Math.max(min, Number(v))));
function border(own, parent = {}) {
  own = own && typeof own === 'object' ? own : {};
  const color = hexColor(own.color);
  return { width: amount(own.width, 0, 12) ?? parent.width ?? null, color: color || parent.color || '', opacity: amount(own.opacity, 0, 100) ?? (color ? null : parent.opacity) ?? null };
}
const tone = (v) => (['gray', 'white', 'invert', 'original'].includes(v) ? v : '');

const categories = Object.fromEntries(readAll('categories').map((c) => [c.slug, c]));

async function mods(items, size) {
  const groups = [];
  const done = await Promise.all(list(items).filter((m) => text(m.name)).map(async (m) => {
    const url = safeUrl(m.url) || safeUrl(m.file);
    let data = await load(text(m.image));
    if (!data && /^https?:/i.test(url)) {
      const found = await findImage(url);
      data = found && (await download(found));
      if (data) {
        // Small square pictures are avatars or site icons, not screenshots
        const { width = 0, height = 1 } = await sharp(data).metadata().catch(() => ({}));
        if (width / height < 1.2 && width <= 512) data = null;
      }
      if (!data) warn(`no automatic picture for ${m.name}`);
    }
    return { name: text(m.name), text: text(m.text), url, category: text(m.category),
      settings: list(m.settings).map((x) => ({ name: text(x.name), value: text(x.value) })).filter((x) => x.name || x.value), comment: text(m.comment), image: await save(data, size) };
  }));
  for (const m of done) {
    // A mod whose category was deleted joins the ones without a title
    const c = categories[m.category], key = c ? m.category : '';
    let group = groups.find((g) => g.key === key);
    if (!group) groups.push(group = { key, name: c ? text(c.name) : '', icon: text(c?.icon) || 'puzzle', items: [] });
    group.items.push(m);
  }
  return groups;
}

const STEAM = 'https://shared.steamstatic.com/store_item_assets/steam/apps';
const byOrder = (a, b) => (Number(a.order) || 999) - (Number(b.order) || 999) || a.slug.localeCompare(b.slug);

const games = [];
for (const g of readAll('games').sort(byOrder)) {
  if (!text(g.title) || g.draft === true) continue;
  console.log(g.title);
  const id = text(g.steam).match(/\d+/)?.[0];
  const pick = async (own, name) => (await load(text(own))) || (id ? download(`${STEAM}/${id}/${name}`) : null);
  const [hero, logo, cover] = await Promise.all([pick(g.hero, 'library_hero.jpg'), pick(g.logo, 'logo_2x.png'), pick(g.cover, 'library_600x900_2x.jpg')]);
  let auto = { ground: '#0d0d0d', tile: '#1f1f1f', accent: '#e6b319' };
  try { auto = await gameColors(cover, hero); } catch (e) { warn(`colours: ${e.message}`); }
  const own = g.colors || {};
  games.push({
    slug: g.slug, title: text(g.title), series: text(g.series), version: text(g.version), intro: text(g.intro),
    hero: await save(hero, { width: 1920 }), logo: await saveLogo(logo, { width: 760, height: 420, fit: 'inside' }), tone: tone(g.logoTone),
    logoWidth: Number(g.logoWidth) || 0, look: g.look, border: g.border,
    colors: { ground: hexColor(own.ground) || auto.ground, tile: hexColor(own.tile) || auto.tile, accent: hexColor(own.accent) || auto.accent },
    essentials: await mods(g.essentials, { width: 640, height: 390, fit: 'cover' }),
    optional: await mods(g.optional, { width: 248, height: 144, fit: 'cover' }),
    notes: list(g.notes).map((n) => ({ title: text(n.title), text: text(n.text), icon: text(n.icon) || 'info', url: safeUrl(n.url), link: text(n.link) || 'Open' })).filter((n) => n.title || n.text),
  });
}

// Empty transparent borders would make a series logo look smaller than the others
async function seriesLogo(src) {
  let data = await load(text(src));
  if (!data) return null;
  if (/<svg[\s>]/i.test(data.subarray(0, 3000).toString('utf8'))) return saveLogo(data, { width: 600, height: 160, fit: 'inside' });
  try { if ((await sharp(data).metadata()).hasAlpha) data = await sharp(data).trim().png().toBuffer(); } catch { /* keep the original */ }
  return save(data, { width: 600, height: 160, fit: 'inside' }, 90);
}

const series = readAll('series').sort(byOrder)
  .map((s) => ({ slug: s.slug, name: text(s.name) || s.slug, style: s.style === 'typewriter' ? 'typewriter' : 'clean', look: look(s.look), border: border(s.border), games: games.filter((g) => g.series === s.slug) }))
  .filter((s) => s.games.length);
for (const s of series) {
  const own = readAll('series').find((x) => x.slug === s.slug);
  s.logo = await seriesLogo(own.logo);
  s.logoWidth = Number(own.logoWidth) || 0;
  s.tone = tone(own.logoTone);
  for (const g of s.games) g.tone ||= tone(own.gamesTone);
}
// What a game leaves empty comes from its series
for (const s of series) for (const g of s.games) { g.look = look(g.look, s.look); g.border = border(g.border, s.border); }
const fonts = await fontLink(series.flatMap((s) => [s.look, ...s.games.map((g) => g.look)]), warn);
for (const g of games) if (!series.some((s) => s.slug === g.series)) warn(`${g.title} has no series, so it is not shown`);

writeFileSync('src/generated/site.json', JSON.stringify({ series, fonts }, null, 1));
console.log(`Ready: ${games.length} games, ${readdirSync(OUT).length} pictures`);
