/**
 * Pilot: can the original pictures of archived stories be recovered from
 * the Internet Archive's Wayback Machine (snapshots of the old WordPress site)?
 *
 *   node tools/wayback-pilot.mjs [count=50] [out=../reports/wayback-pilot.json]
 *
 * Picks stories spread over the years, finds a saved copy of each original
 * page, reads its pictures (the featured og:image plus wp-content uploads in
 * the article), and checks whether the Wayback Machine still holds each one.
 * Only writes a report; nothing in the archive changes.
 */
import { gunzipSync } from 'node:zlib';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const COUNT = Number(process.argv[2] ?? 50);
const OUT = process.argv[3] ?? '../reports/wayback-pilot.json';
const HOSTS = ['talkglitz.media', 'www.talkglitz.media', 'talkglitz.tv', 'www.talkglitz.tv', 'talkglitz.com'];
const UA = 'Mozilla/5.0 (compatible; TalkGlitzArchive/1.0; +https://archive.talkglitz.media)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, opts = {}) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(45000), ...opts });
      if (r.status === 429 || r.status >= 500) { await sleep(3000 * 2 ** i); continue; }
      return r;
    } catch { await sleep(2000 * 2 ** i); }
  }
  return null;
}

// Stories spread evenly over the years (same picks every run).
const all = readdirSync('data').filter((n) => /^posts-\d+\.json\.gz$/.test(n)).sort()
  .flatMap((f) => JSON.parse(gunzipSync(readFileSync(`data/${f}`))));
const byYear = new Map();
for (const p of all) { const y = p.d.slice(0, 4); if (!byYear.has(y)) byYear.set(y, []); byYear.get(y).push(p); }
const years = [...byYear.keys()].sort();
const per = Math.ceil(COUNT / years.length);
const picks = years.flatMap((y) => { const l = byYear.get(y); const step = Math.max(1, Math.floor(l.length / per)); return l.filter((_, i) => i % step === 0).slice(0, per); }).slice(0, COUNT);

async function snapshot(slug, date) {
  const ts = date.replace(/\D/g, '').slice(0, 8);
  for (const host of HOSTS) {
    const r = await get(`https://archive.org/wayback/available?url=${encodeURIComponent(`${host}/${slug}/`)}&timestamp=${ts}`);
    const s = r?.ok ? (await r.json())?.archived_snapshots?.closest : null;
    if (s?.available && String(s.status) === '200') return { ts: s.timestamp, url: s.url.replace(/^http:/, 'https:'), host };
    await sleep(300);
  }
  return null;
}

function pictures(html, base) {
  const found = new Map();
  const add = (src, kind) => {
    if (!src) return;
    let u;
    try { u = new URL(src.replace(/&amp;/g, '&'), base); } catch { return; }
    // Drop the Wayback prefix to get the address the picture had on the old site.
    const orig = u.href.replace(/^https?:\/\/web\.archive\.org\/web\/\d+(?:im_|id_)?\//, '');
    if (!/\.(jpe?g|png|webp|gif)(\?|$)/i.test(orig)) return;
    if (/gravatar|logo|icon|avatar|emoji|placeholder|\/plugins\//i.test(orig)) return;
    const key = orig.replace(/-\d{2,4}x\d{2,4}(?=\.\w+$)/, ''); // the full-size file, not a thumbnail
    if (!found.has(key)) found.set(key, { src: key, kind, credit: '' });
  };
  add(html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i)?.[1], 'featured');
  const body = html.match(/<(?:div|section)[^>]+class=["'][^"']*(?:entry-content|post-content|td-post-content|article-content)[^"']*["'][\s\S]*?(?=<(?:div|section|footer)[^>]+class=["'][^"']*(?:post-tags|td-post-source|comments|related|author-box|sharedaddy))/i)?.[0] ?? '';
  for (const m of body.matchAll(/<img[^>]+(?:data-src|src)=["']([^"']+)["'][^>]*>/gi)) add(m[1], 'in-story');
  // Theme not recognised: fall back to any uploaded picture on the page.
  if (!body) for (const m of html.matchAll(/<img[^>]+(?:data-src|src)=["']([^"']*\/wp-content\/uploads\/[^"']+)["']/gi)) add(m[1], 'on-page');
  // Captions often carry the photo credit ("Photo: ...", "Credit: ...").
  for (const m of body.matchAll(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/gi)) {
    const text = m[1].replace(/<[^>]+>/g, '').trim();
    const last = [...found.values()].at(-1);
    if (last && text) last.credit = text.slice(0, 200);
  }
  return [...found.values()];
}

async function stillThere(src, ts) {
  const r = await get(`https://web.archive.org/web/${ts}im_/${src}`, { method: 'HEAD' });
  return !!r && r.ok && /^image\//.test(r.headers.get('content-type') ?? '');
}

const results = [];
for (const [i, p] of picks.entries()) {
  const snap = await snapshot(p.s, p.d);
  const row = { slug: p.s, date: p.d.slice(0, 10), snapshot: snap?.url ?? null, pictures: [] };
  if (snap) {
    const r = await get(`https://web.archive.org/web/${snap.ts}id_/https://${snap.host}/${p.s}/`);
    const html = r?.ok ? await r.text() : '';
    for (const pic of pictures(html, `https://${snap.host}/${p.s}/`).slice(0, 8)) {
      pic.recovered = await stillThere(pic.src, snap.ts);
      row.pictures.push(pic);
      await sleep(300);
    }
  }
  results.push(row);
  console.log(`${i + 1}/${picks.length} ${p.s}: ${snap ? `${row.pictures.filter((x) => x.recovered).length}/${row.pictures.length} pictures` : 'no saved copy'}`);
  await sleep(500);
}

const withSnap = results.filter((r) => r.snapshot);
const withPic = results.filter((r) => r.pictures.some((x) => x.recovered));
const withFeatured = results.filter((r) => r.pictures.some((x) => x.kind === 'featured' && x.recovered));
const summary = {
  stories: results.length,
  savedCopyFound: withSnap.length,
  atLeastOnePictureRecovered: withPic.length,
  featuredPictureRecovered: withFeatured.length,
  picturesFound: results.reduce((n, r) => n + r.pictures.length, 0),
  picturesRecovered: results.reduce((n, r) => n + r.pictures.filter((x) => x.recovered).length, 0),
  withCredits: results.reduce((n, r) => n + r.pictures.filter((x) => x.credit).length, 0),
  byYear: Object.fromEntries(years.map((y) => {
    const rs = results.filter((r) => r.date.startsWith(y));
    return [y, `${rs.filter((r) => r.pictures.some((x) => x.recovered)).length}/${rs.length}`];
  })),
};
console.log(JSON.stringify(summary, null, 2));
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ summary, results }, null, 1));
