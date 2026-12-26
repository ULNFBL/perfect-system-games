// Finds a picture for a mod from its page. Any failure returns null, so the site always builds.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Cloudflare keeps this folder between builds
const CACHE = 'node_modules/.astro/perfect-system';
const HEAD = { 'user-agent': 'Mozilla/5.0 (compatible; PerfectSystem/1.0)', accept: '*/*' };
const get = (url) => fetch(url, { headers: HEAD, signal: AbortSignal.timeout(12000) });
const unescape = (s) => s.replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"');

export async function download(url) {
  const file = join(CACHE, createHash('sha1').update(url).digest('hex'));
  if (existsSync(file)) return readFileSync(file);
  try {
    const res = await get(url);
    if (!res.ok || !(res.headers.get('content-type') || '').startsWith('image/')) return null;
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length > 20e6) return null;
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(file, data);
    return data;
  } catch { return null; }
}

export async function findImage(page) {
  try {
    const u = new URL(page);
    if (!/^https?:$/.test(u.protocol)) return null;
    const gb = u.hostname.endsWith('gamebanana.com') && u.pathname.match(/^\/(mods|tools|sounds|wips)\/(\d+)/);
    if (gb) {
      const kind = { mods: 'Mod', tools: 'Tool', sounds: 'Sound', wips: 'Wip' }[gb[1]];
      const res = await get(`https://gamebanana.com/apiv11/${kind}/${gb[2]}/ProfilePage`);
      const first = (await res.json())?._aPreviewMedia?._aImages?.[0];
      return first ? `${first._sBaseUrl}/${first._sFile}` : null;
    }
    const res = await get(page);
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 400000);
    for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
      if (!/(?:property|name)\s*=\s*["'](?:og:image(?::url)?|twitter:image)["']/i.test(tag)) continue;
      const src = tag.match(/content\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
      if (!src) continue;
      const found = new URL(unescape(src[1] || src[2]), page);
      // The hosting site's own logo says nothing about the mod
      if (/gitlab/i.test(found.hostname) && found.pathname.startsWith('/assets/')) continue;
      // GitHub draws a white card with text when the project has no picture
      if (found.hostname === 'opengraph.githubassets.com') continue;
      return found.href;
    }
  } catch { /* offline, blocked or malformed */ }
  return null;
}
