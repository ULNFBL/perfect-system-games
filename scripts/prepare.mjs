// Runs before every build: reads content/, finds missing pictures, sizes them and picks the colours.
// It never stops the build because of an empty field or a page that does not answer.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, normalize } from 'node:path';
import sharp from 'sharp';
import { gameColors } from '../src/lib/color.mjs';
import { download, findImage } from '../src/lib/remote.mjs';
import { fontLink, look } from '../src/lib/fonts.mjs';
import { clean } from '../src/lib/sizes.mjs';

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
// A logo with a light outline would be lost on a white page, so it gets a second version for the light mode: only its
// whites and light grays turn dark, and its colors stay. Logos with their own glow or shadow keep it and only get a soft shade behind.
async function dayLogo(data) {
  if (!data) return null;
  try {
    const { data: px, info: { width: w, height: h } } = await sharp(data, /<svg[\s>]/i.test(data.subarray(0, 3000).toString('utf8')) ? { density: 300 } : {})
      .resize({ width: 760, height: 420, fit: 'inside', withoutEnlargement: true }).ensureAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
    const alpha = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : px[(y * w + x) * 4 + 3]);
    let outline = 0, light = 0, soft = 0, solid = 0;
    for (let i = 3; i < px.length; i += 4) { if (px[i] > 12 && px[i] < 200) soft++; else if (px[i] >= 200) solid++; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (alpha(x, y) < 160 || Math.min(alpha(x - 2, y), alpha(x + 2, y), alpha(x, y - 2), alpha(x, y + 2)) > 60) continue;
      const i = (y * w + x) * 4;
      outline++;
      if (Math.max(px[i], px[i + 1], px[i + 2]) > 120 && Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]) < 90) light++;
    }
    if (soft > solid * 0.32) return { shade: true };
    if (!outline || light / outline < 0.3) return null;
    for (let i = 0; i < px.length; i += 4) {
      const max = Math.max(px[i], px[i + 1], px[i + 2]), min = Math.min(px[i], px[i + 1], px[i + 2]);
      const k = Math.min(1, Math.max(0, (max - min - 40) / 50)), color = k * k * (3 - 2 * k), l = (max + min) / 2, dark = Math.min(l, 255 - l) * 0.8 + 8;
      for (let c = 0; c < 3; c++) px[i + c] = Math.round(px[i + c] * color + Math.min(255, dark + (px[i + c] - l) * 0.3) * (1 - color));
    }
    return await save(await sharp(px, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer(), { width: 760, height: 420, fit: 'inside' }, 90);
  } catch (e) { warn(`light logo skipped: ${e.message}`); return null; }
}
// The bar needs logos that can be read while they are off. Turned to grey, dark reds disappear and shadows stay, so
// these are drawn in one colour: the brighter the original, the more solid. Both versions share the same tight crop.
async function barLogo(data, how) {
  if (!data) return null;
  try {
    const { data: px, info } = await sharp(data, /<svg[\s>]/i.test(data.subarray(0, 3000).toString('utf8')) ? { density: 300 } : {}).resize({ width: 480, height: 200, fit: 'inside' }).ensureAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
    const n = info.width * info.height, v = new Float32Array(n), seen = [];
    for (let i = 0; i < n; i++) {
      const [r, g, b, a] = px.subarray(i * 4, i * 4 + 4);
      if (a > 128) seen.push(v[i] = how === 'invert' ? 1 - Math.min(r, g, b) / 255 : how === 'white' ? 1 : Math.min(1, Math.max(r, g, b) / 255 * (how === 'light' ? 2.4 : 1)));
      else v[i] = how === 'invert' ? 1 - Math.min(r, g, b) / 255 : how === 'white' ? 1 : Math.max(r, g, b) / 255;
    }
    const top = seen.sort((a, b) => a - b)[Math.floor(seen.length * 0.95)] || 1;
    // A logo with a wide glow turns into a stain this small, so it is traced with a harder edge
    let soft = 0, full = 0;
    for (let i = 3; i < px.length; i += 4) { if (px[i] >= 200) full++; else if (px[i] > 12) soft++; }
    const glow = soft > full * 0.8 && how !== 'invert' && how !== 'white';
    const edge = (x) => { const k = Math.min(1, Math.max(0, (x - 0.36) / 0.34)); return k * k * (3 - 2 * k); };
    const one = Buffer.alloc(n * 4, 255);
    let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
    for (let i = 0; i < n; i++) {
      const solid = glow ? edge((v[i] / top) * (px[i * 4 + 3] / 255)) * 255 : Math.min(1, Math.max(0, (v[i] / top - 0.14) / 0.86)) ** 0.6 * px[i * 4 + 3];
      one[i * 4 + 3] = Math.round(solid);
      if (solid > 90) { const x = i % info.width, y = Math.floor(i / info.width); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
    if (x1 < 0) return null;
    const raw = { width: info.width, height: info.height, channels: 4 }, box = { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
    const cut = (b) => sharp(b, { raw }).extract(box).png().toBuffer();
    const [off, on] = await Promise.all([cut(one).then((b) => save(b, {}, 88)), cut(px).then((b) => save(b, {}, 90))]);
    return off && on && { off: off.src, on: on.src, w: box.width, h: box.height };
  } catch (e) { warn(`bar logo skipped: ${e.message}`); return null; }
}
// An empty field takes the value of the series, and then the one of its style. Zero means no border.
const amount = (v, min, max) => (text(v) === '' || Number.isNaN(Number(v)) ? null : Math.min(max, Math.max(min, Number(v))));
function border(own, parent = {}) {
  own = own && typeof own === 'object' ? own : {};
  const color = hexColor(own.color);
  return { width: amount(own.width, 0, 12) ?? parent.width ?? null, color: color || parent.color || '', opacity: amount(own.opacity, 0, 100) ?? (color ? null : parent.opacity) ?? null };
}
const tone = (v) => (['gray', 'light', 'white', 'invert', 'original'].includes(v) ? v : '');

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
    return { name: text(m.name), text: text(m.text), url, icon: text(m.icon), category: text(m.category),
      settings: list(m.settings).map((x) => ({ name: text(x.name), value: text(x.value), url: safeUrl(x.url) })).filter((x) => x.name || x.value), comment: text(m.comment),
      links: list(m.settings).some((x) => safeUrl(x.url)), image: await save(data, size) };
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
// Steam keeps its pictures by language. Newer games also hide them behind a code that only its catalogue knows.
const seriesFiles = readAll('series');
const languageOf = (slug) => (seriesFiles.find((s) => s.slug === slug)?.steamLanguage === 'japanese' ? 'japanese' : '');
const covers = {}, wides = {};
async function askSteam(ids, language) {
  const query = { ids: ids.map((appid) => ({ appid: Number(appid) })), context: { language: language || 'english', country_code: 'US' }, data_request: { include_assets: true } };
  try {
    const res = await fetch('https://api.steampowered.com/IStoreBrowseService/GetItems/v1?input_json=' + encodeURIComponent(JSON.stringify(query)), { signal: AbortSignal.timeout(12000) });
    for (const item of (await res.json()).response?.store_items || []) {
      const a = item.assets, at = (name) => name && 'https://shared.steamstatic.com/store_item_assets/' + a.asset_url_format.replace('${FILENAME}', name).split('?')[0];
      covers[`${item.appid}${language}`] = at(a?.library_capsule_2x || a?.library_capsule);
      wides[`${item.appid}${language}`] = at(a?.main_capsule);
    }
  } catch (e) { warn(`Steam covers: ${e.message}`); }
}
const steamId = (v) => text(v).match(/\d+/)?.[0];
async function first(urls) { for (const u of urls.filter(Boolean)) { const d = await download(u); if (d) return d; } return null; }
const steamCover = (id, language) => first([covers[id + language], language && `${STEAM}/${id}/library_600x900_${language}_2x.jpg`, `${STEAM}/${id}/library_600x900_2x.jpg`]);
// The official landscape picture, which already carries the logo
const steamWide = (id, language) => first([wides[id + language], language && `${STEAM}/${id}/capsule_616x353_${language}.jpg`, `${STEAM}/${id}/capsule_616x353.jpg`]);
const steamLogo = (id, language) => first([language && `${STEAM}/${id}/logo_${language}_2x.png`, language && `${STEAM}/${id}/logo_${language}.png`, `${STEAM}/${id}/logo_2x.png`, `${STEAM}/${id}/logo.png`]);

const guideFiles = readAll('guides');
{
  const wanted = { '': new Set(), japanese: new Set() };
  for (const g of readAll('games')) if (steamId(g.steam)) wanted[languageOf(text(g.series))].add(steamId(g.steam));
  const dig = (o, set) => { if (o && typeof o === 'object') { if (steamId(o.steam)) set.add(steamId(o.steam)); Object.values(o).forEach((x) => dig(x, set)); } };
  for (const g of guideFiles) dig(g, wanted[languageOf(text(g.series))]);
  for (const [language, ids] of Object.entries(wanted)) if (ids.size) await askSteam([...ids], language);
}

const byOrder = (a, b) => (Number(a.order) || 999) - (Number(b.order) || 999) || a.slug.localeCompare(b.slug);

const games = [];
for (const g of readAll('games').sort(byOrder)) {
  if (!text(g.title) || g.draft === true) continue;
  console.log(g.title);
  const id = steamId(g.steam), language = languageOf(text(g.series));
  const pick = async (own, name) => (await load(text(own))) || (id ? download(`${STEAM}/${id}/${name}`) : null);
  const [hero, logo, cover] = await Promise.all([pick(g.hero, 'library_hero.jpg'), (async () => (await load(text(g.logo))) || (id ? steamLogo(id, language) : null))(), (async () => (await load(text(g.cover))) || (id ? steamCover(id, language) : null))()]);
  const wide = (await load(text(g.wide))) || (id ? await steamWide(id, language) : null) || hero;
  let auto = { ground: '#0d0d0d', tile: '#1f1f1f', accent: '#e6b319' };
  try { auto = await gameColors(cover, hero); } catch (e) { warn(`colours: ${e.message}`); }
  const own = g.colors || {};
  games.push({
    slug: g.slug, title: text(g.title), series: text(g.series), version: text(g.version), intro: text(g.intro),
    cover: await save(cover, { width: 400, height: 600, fit: 'cover' }), wide: await save(wide, { width: 924, height: 530, fit: 'cover' }, 86),
    hero: await save(hero, { width: 1920 }), logo: await saveLogo(logo, { width: 760, height: 420, fit: 'inside' }), tone: tone(g.logoTone), bar: null, raw: logo,
    day: tone(g.logoTone) ? null : await dayLogo(logo), logoWidth: Number(g.logoWidth) || 0, look: g.look, border: g.border,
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
  for (const g of s.games) { g.tone ||= tone(own.gamesTone); g.bar = await barLogo(g.raw, g.tone); delete g.raw; }
}
// What a game leaves empty comes from its series
for (const s of series) for (const g of s.games) { g.look = look(g.look, s.look); g.border = border(g.border, s.border); }
const fonts = await fontLink(series.flatMap((s) => [s.look, ...s.games.map((g) => g.look)]), warn);
for (const g of games) if (!series.some((s) => s.slug === g.series)) warn(`${g.title} has no series, so it is not shown`);

// The page that opens first, and the guide of each series
const sections = (v) => Promise.all(list(v).map(async (x) => ({
  title: text(x.title), subtitle: text(x.subtitle), text: text(x.text), image: await save(await load(text(x.image)), { width: 1800 }), caption: text(x.caption), icon: text(x.icon),
  links: list(x.links).map((l) => ({ name: text(l.name), url: safeUrl(l.url) })).filter((l) => l.name && l.url),
}))).then((all) => all.filter((x) => x.title || x.text));
// The opening pictures take turns, so they share the same amount of light and none of them has glaring whites.
// That keeps the title readable and the change gentle on the eyes.
const linear = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const encoded = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
async function opening(x) {
  const data = await load(text(x.image));
  if (!data) return null;
  try {
    const { data: px, info } = await sharp(data).rotate().resize({ width: 2560, height: 1240, fit: 'outside', withoutEnlargement: true }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info, light = (i, g = 1) => g * (0.2126 * linear[px[i]] + 0.7152 * linear[px[i + 1]] + 0.0722 * linear[px[i + 2]]);
    let sum = 0;
    for (let i = 0; i < px.length; i += channels) sum += light(i);
    const gain = Math.min(1.7, Math.max(0.2, 0.085 / (sum / (width * height))));
    for (let i = 0; i < px.length; i += channels) {
      const y = light(i, gain), k = gain * (y > 0.3 ? (0.3 + (y - 0.3) * 0.35) / y : 1);
      for (let c = 0; c < 3; c++) px[i + c] = encoded[Math.min(4096, Math.round(linear[px[i + c]] * k * 4096))];
    }
    const even = await sharp(px, { raw: { width, height, channels } }).png({ compressionLevel: 1 }).toBuffer();
    const focus = x.focus == null || x.focus === '' || !Number.isFinite(Number(x.focus)) ? 50 : Math.min(100, Math.max(0, Number(x.focus)));
    // Upright screens get only the part they show
    const part = Math.min(width, Math.round(height * 0.75));
    const tall = await sharp(even).extract({ left: Math.round((width - part) * focus / 100), top: 0, width: part, height }).png({ compressionLevel: 1 }).toBuffer();
    const pair = { wide: await save(even, {}, 80), tall: await save(tall, {}, 80), focus };
    return pair.wide && pair.tall ? pair : null;
  } catch (e) { warn(`opening picture skipped: ${e.message}`); return null; }
}

let aboutFile = {};
try { aboutFile = JSON.parse(readFileSync('content/about.json', 'utf8')); } catch (e) { warn(`about.json could not be read: ${e.message}`); }
const about = {
  title: text(aboutFile.title) || 'Perfect System', tagline: text(aboutFile.tagline), button: text(aboutFile.button), gamesTitle: text(aboutFile.gamesTitle), gamesText: text(aboutFile.gamesText), footer: text(aboutFile.footer),
  covers: (await Promise.all(list(aboutFile.covers).map(opening))).filter(Boolean),
  lists: await Promise.all(list(aboutFile.lists).map(async (x) => ({ title: text(x.title), text: text(x.text),
    mods: await Promise.all(list(x.mods).map(async (m) => ({ name: text(m.name), text: text(m.text), image: await save(await load(text(m.image)), { width: 900 }) }))) }))),
  questionsTitle: text(aboutFile.questionsTitle), questions: list(aboutFile.questions).map((q) => ({ title: text(q.title), text: text(q.text) })).filter((q) => q.title),
  before: { title: text(aboutFile.beforeTitle) || 'Before you start', items: await sections(aboutFile.before) },
};
for (const s of series) {
  const g = guideFiles.find((x) => text(x.series) === s.slug && x.draft !== true);
  if (!g) continue;
  const language = languageOf(s.slug);
  const step = async (x) => {
    const game = s.games.find((y) => y.slug === text(x.game)), id = steamId(x.steam);
    const own = await load(text(x.image));
    return {
      title: text(x.title) || game?.title || '', year: text(x.year), href: game ? `/${s.slug}/${game.slug}/` : '',
      image: own ? await save(own, { width: 400 }) : game?.cover || (id ? await save(await steamCover(id, language), { width: 400, height: 600, fit: 'cover' }) : null),
      branch: list(x.branch).length ? { title: text(x.branchTitle), text: text(x.branchText), after: text(x.branchAfter), items: await Promise.all(list(x.branch).map(step)) } : null,
    };
  };
  const st = g.start || {};
  s.guide = {
    title: text(g.title) || s.name, logo: await save(await load(text(g.logo)), { width: 1280 }), intro: text(g.intro), sections: await sections(g.sections), extraTitle: text(g.extraTitle) || 'Extra configuration', extra: await sections(g.extra),
    start: { title: text(st.title), subtitle: text(st.subtitle), text: text(st.text), path: await Promise.all(list(st.path).map(step)), spinTitle: text(st.spinTitle), spinText: text(st.spinText), spin: await Promise.all(list(st.spin).map(step)) },
    end: { text: text(g.endText), image: await save(await load(text(g.endImage)), { width: 700 }) },
  };
}
let sizes = {};
try { if (existsSync('content/sizes.json')) sizes = clean(JSON.parse(readFileSync('content/sizes.json', 'utf8'))); } catch (e) { warn(`sizes.json could not be read: ${e.message}`); }
writeFileSync('src/generated/site.json', JSON.stringify({ about, series, fonts, sizes }, null, 1));
console.log(`Ready: ${games.length} games, ${readdirSync(OUT).length} pictures`);
