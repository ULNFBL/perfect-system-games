// Every letter size of the site that can be changed, with its original value in pixels for computers and phones.
// Only what differs from the original is written, on top of site.css.
const text = 25 / 17, small = 4 / 3;
const box = (h, at) => (v) => `height:${h * Math.max(1, v / at)}px`;
export const sizes = [
  { group: 'About', url: '/', items: [
    { id: 'coverTitle', label: '“Perfect System” de la portada', on: '.landing .opening h1', pc: 176, phone: 88, note: 'Se ajusta a la pantalla', size: { pc: (v) => `min(${v * 13 / 176}rem,${v / 14.4}vw,30svh)`, phone: (v) => `min(${v / 16}rem,${v / 3.9}vw,30svh)` } },
    { id: 'lead', label: 'Textos de introducción', on: '.landing .opening>.prose,.landing #games>.prose', pc: 20, phone: 18 },
    { id: 'aboutTitles', label: 'Títulos de sección', on: '.landing h2:not(.minor)', pc: 72, phone: 40 },
    { id: 'aboutSubtitles', label: 'Essentials, Optional y requisitos', on: '.landing .minor', pc: 24, phone: 21 },
    { id: 'questions', label: 'Preguntas', on: '.landing .asks h3', pc: 24, phone: 19 },
    { id: 'aboutText', label: 'Párrafos y nombres de mods', on: '.landing .kind>.prose,.landing .needs .prose,.landing .asks .prose,.landing .needs .links,.landing .kind li b', pc: 17, phone: 17, line: text },
    { id: 'aboutSmall', label: 'Descripción de los mods', on: '.landing .kind li span', pc: 15, phone: 15, line: small },
  ] },
  { group: 'Guide de Resident Evil', url: '/resident-evil/', items: [
    { id: 'guideName', label: '“Perfect System” bajo el logo', on: '.case-top h1>span', pc: 38, phone: 22, from: 860, size: { phone: (v) => `min(${v / 16}rem,${v / 3.9}vw)` } },
    { id: 'guideSubtitles', label: 'Subtítulo bajo cada título', on: '.case .case-head p', pc: 15, phone: 15, from: 860, line: small },
    { id: 'guideText', label: 'Párrafos, listas y nombres de juegos', on: '.case .prose,.case .prose li,.case .map .named,.case .case-spin ul', also: '.case .label h3,.case .case-links a', pc: 17, phone: 17, from: 860, line: text },
    { id: 'guideTags', label: 'Etiquetas (Start, Classics, Spin-offs)', on: '.case .tag:not(.file .tag,.love .tag)', pc: 17, phone: 17, from: 860, extra: box(32, 17) },
    { id: 'guideMap', label: 'Años y notas del mapa', on: '.case .love,.case .map .goto,.case .love .tag,.case .file .tag', pc: 15, phone: 15, from: 860 },
    { id: 'guideCaption', label: 'Pie de foto', on: '.case figcaption', pc: 15, phone: 15, from: 860, line: small },
    { id: 'guideEnd', label: '“See you next game.”', on: '.case .case-end p', pc: 38, phone: 30, from: 860 },
  ] },
  { group: 'Resident Evil', url: '/resident-evil/biohazard-4/', items: [
    { id: 'reTitles', label: 'Essentials, Optional y títulos de la Guide', on: 'body.typewriter', show: 'main h2', pc: 46, phone: 34, titles: true },
    { id: 'reMods', label: 'Nombre de cada mod', on: 'body.typewriter .caption .mod,body.typewriter .row .mod', pc: 17, phone: 17, scale: true },
  ] },
  { group: 'Sonic y Devil May Cry', url: '/sonic/sonic-adventure/', items: [
    { id: 'cleanTitles', label: 'Essentials y Optional', on: 'body.clean', show: 'main h2', pc: 24, phone: 22, titles: true },
    { id: 'cleanMods', label: 'Nombre de cada mod', on: 'body.clean .caption .mod,body.clean .row .mod', pc: 17, phone: 17, scale: true },
  ] },
  { group: 'Todos los juegos', url: '/resident-evil/biohazard-4/', items: [
    { id: 'gameText', label: 'Versión y descripción del juego', on: '.hero .about p', pc: 17, phone: 17, line: text },
    { id: 'modText', label: 'Descripción de cada mod', on: '.caption p,.row p', pc: 15, phone: 15, line: small, extra: () => 'min-height:0' },
    { id: 'groups', label: 'Grupos (Characters, Gameplay Tweaks)', on: '.group h3', pc: 15, phone: 15, line: small },
    { id: 'notesButton', label: 'Botón Notes', on: '.set', pc: 13, phone: 13 },
    { id: 'notesText', label: 'Texto de las notas', on: '.pop .inside :is(p,dt,dd),.note p', pc: 15, phone: 15, line: small },
    { id: 'gameTitle', label: 'Nombre del juego sin logo', on: '.hero .about h1', pc: 44, phone: 44, url: '/devil-may-cry/devil-may-cry-5/' },
  ] },
  { group: 'En todas las páginas', url: '/', items: [
    { id: 'brand', label: '“Perfect System” de la barra', on: '.top .brand', pc: 18, phone: null },
    { id: 'bar', label: 'Opciones de la barra', on: '.strip a', pc: 13, phone: 14 },
    { id: 'footer', label: 'Aviso al pie', on: 'body>footer', pc: 13, phone: 13, line: 18 / 13 },
  ] },
];
export const each = sizes.flatMap((g) => g.items.map((x) => ({ ...x, group: g.group, url: x.url || g.url })));

// Nothing outside of 8–300, and nothing that repeats the original
export function clean(values) {
  const out = {};
  for (const x of each) for (const d of ['pc', 'phone']) {
    const raw = values?.[x.id]?.[d], v = Number(raw);
    if (x[d] && raw !== '' && raw != null && v >= 8 && v <= 300 && v !== x[d]) (out[x.id] ||= {})[d] = v;
  }
  return out;
}
export function css(values) {
  const out = [];
  for (const x of each) for (const d of ['pc', 'phone']) {
    const v = values?.[x.id]?.[d];
    if (!v) continue;
    const from = x.from || 640, rem = `${v / 16}rem`, on = (s) => `:root:root :is(${s})`;
    let rule;
    if (x.titles) rule = `:root ${x.on}{--h2:var(--h2-${d},${rem})}`;
    else {
      const size = `font-size:${x.size?.[d]?.(v) ?? (x.scale ? `calc(${rem}*var(--scale))` : rem)}`;
      rule = `${on(x.on)}{${[size, x.line && `line-height:${+x.line.toFixed(4)}`, x.extra?.(v)].filter(Boolean).join(';')}}` + (x.also ? `${on(x.also)}{${size}}` : '');
    }
    out.push(`@media (${d === 'pc' ? `min-width:${from + 1}px` : `max-width:${from}px`}){${rule}}`);
  }
  return out.join('\n');
}
