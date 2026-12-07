// Finds credited pictures for articles already published without enough of them.
//   node automation/add-photos.mjs [article-id ...]     (no ids: every article with no photo)
// Same rules as the newsroom: each picture is checked by eye (fits the story, no watermark,
// logo, text, collage or AI look) and must have a named owner. Order:
//   1. the people's own posts embedded in the article (Instagram / X);
//   2. freely licensed Wikimedia Commons photos of them (Wikidata's photo, then a file search);
//   3. TalkGlitz's own library (saved @talkglitz Instagram posts, the old site's photos);
//   4. photos in the source articles whose caption names the person and the owner (not agencies).
// Saves to media-out/news/<id>[-n].webp (the workflow uploads them) and updates the article.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { articlePage, checkImage, log } from './feeds.mjs';
import { commonsSearch, findPhoto, officialAccounts, postMedia } from './photos.mjs';
import { libraryPhotos } from './library.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const ARTICLES = join(ROOT, 'content/articles');
const OUT = join(resolve(ROOT, process.env.MEDIA_DIR || 'media-out'), 'news');
const IMG = 'https://img.talkglitz.media';
const AGENCY = /getty|afp|reuters|associated press|\bap\b|shutterstock|alamy|istock|depositphotos|dreamstime|pexels|unsplash|pixabay|freepik/i;
const flat = (v) => String(v ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
mkdirSync(OUT, { recursive: true });

/** "File:X_(cropped).jpg" and "File:X.jpg" are the same photo. */
const photoKey = (o) => String(o ?? '').replace(/^.*File:/, '').replace(/[_ ]?\((cropped|crop)[^)]*\)/i, '').replace(/\.\w+$/, '').toLowerCase();


const all = readdirSync(ARTICLES).filter((f) => f.endsWith('.json')).map((f) => ({ f, a: JSON.parse(readFileSync(join(ARTICLES, f), 'utf8')) }));
// "id" finds pictures; "id=https://…" tries that picture first (e.g. one the editor found).
// Ids start each entry; a credit after "|" may contain spaces.
const args = [...process.argv.slice(2), process.env.IDS ?? ''].join(' ').trim().split(/\s+(?=\d{8}-[0-9a-f]{6}\b)/).filter(Boolean);
const ids = args.map((x) => x.split('=')[0]);
// Several pictures for one story: repeat the id ("id=url1|Credit id=url2|Credit").
const given = {};
for (const x of args.filter((y) => y.includes('='))) (given[x.slice(0, x.indexOf('='))] ??= []).push(x.slice(x.indexOf('=') + 1));
const todo = ids.length ? all.filter(({ a }) => ids.includes(a.id)) : all.filter(({ a }) => !a.photo);
const used = new Set(all.flatMap(({ a }) => [a.photo, ...(a.gallery ?? [])].filter(Boolean).map((p) => p.origin ?? p.page)));

/** A 16×16 greyscale fingerprint: the same photo saved under two names (or resized) gives near-identical prints. */
async function fingerprint(bytes) {
  const sharp = (await import('sharp')).default;
  const px = await sharp(bytes).rotate().resize(16, 16, { fit: 'fill' }).greyscale().raw().toBuffer();
  const mean = px.reduce((a, b) => a + b, 0) / px.length;
  return [...px].map((v) => (v > mean ? 1 : 0));
}
const samePhoto = (a, b) => a.filter((v, i) => v !== b[i]).length <= 20; // of 256 bits

async function save(bytes, name) {
  const sharp = (await import('sharp')).default;
  const img = sharp(bytes).rotate();
  const w = (await img.metadata()).width ?? 0;
  if (w < 450) { log(`   too narrow (${w}px)`); return null; }
  const out = await img.resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
  writeFileSync(join(OUT, `${name}.webp`), out.data);
  return { src: `${IMG}/news/${name}.webp`, width: out.info.width, height: out.info.height };
}

for (const { f, a } of todo) {
  log(`== ${a.title}`);
  const story = `${a.title}. ${a.dek}`;
  // Their best-known names too (Wikidata label): "Ayodeji Ibrahim Balogun" is searched as "Wizkid".
  const people = [];
  for (const n of a.people ?? []) {
    const acc = await officialAccounts(n).catch(() => null);
    for (const x of [acc?.name, n]) if (x && !people.includes(x)) people.push(x);
  }
  const got = [];
  const tryOne = async (c) => {
    if (got.length >= 4 || used.has(c.origin) || got.some((g) => photoKey(g.origin) === photoKey(c.origin) && !/(x|twitter|instagram)\.com\//.test(c.origin)) || got.some((g) => g.url === c.url)) return;
    const v = await checkImage(c.url, story, c.label);
    log(`   ${c.kind} ${c.url.slice(0, 90)}: ${v.reason}`);
    if (!v.ok) return;
    // Don't show the same photo twice (archives keep copies under different file names).
    const print = await fingerprint(v.bytes).catch(() => null);
    if (print && got.some((g) => g.print && samePhoto(g.print, print))) { log('   same photo as one already chosen, skipped'); return; }
    const saved = await save(v.bytes, got.length ? `${a.id}-${got.length}` : a.id).catch((e) => { log(`   could not save: ${e.message}`); return null; });
    if (!saved) return;
    if (!/(x|twitter|instagram)\.com\//.test(c.origin)) used.add(c.origin);
    got.push({ print, url: c.url, ...saved, who: c.who, by: v.signedBy || c.by, kind: c.kind, licence: c.licence ?? '', origin: c.origin, shows: v.verdict?.who ?? '' });
  };
  // 0. A picture the editor found. A YouTube thumbnail is credited to its channel.
  for (const entry of given[a.id] ?? []) {
    // "url|Credit name" sets the credit for that picture.
    let [url, credit] = entry.split('|');
    let by = credit || process.env.PHOTO_BY || new URL(url).hostname.replace(/^www\./, '');
    const yt = url.match(/ytimg\.com\/vi\/([\w-]{11})\//);
    const origin = yt ? `https://www.youtube.com/watch?v=${yt[1]}` : url;
    if (yt) {
      const o = await (await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(origin)}`)).json().catch(() => ({}));
      if (o.author_name && !credit) by = `${o.author_name} / YouTube`;
      // The full-size frame when there is one.
      for (const size of ['maxresdefault', 'sddefault']) {
        const r = await fetch(url.replace(/\/[\w]+default\.jpg/, `/${size}.jpg`)).catch(() => null);
        if (r?.ok && Number(r.headers.get('content-length') ?? 0) > 20000) { url = url.replace(/\/[\w]+default\.jpg/, `/${size}.jpg`); break; }
      }
    }
    // Who is in it: the credit when it names the people (e.g. "Rema & Selena Gomez"), else the main person.
    const who = credit && !/\/|boxing|news|tv|media|records|studios?/i.test(credit) ? credit : people[0] ?? '';
    await tryOne({ url, kind: 'press', who, by, origin, label: `${people[0] ?? ''}, picture chosen by the editor (${by}); sponsor logos on a backdrop or ring are part of the scene` });
  }
  // The editor chose the pictures: use only those.
  if (given[a.id]?.length) { /* fall through to saving */ } else {
  // 1. Their own posts in the article.
  for (const url of a.embeds ?? []) {
    const m = url.match(/(?:x|twitter)\.com\/(\w+)\//) ?? url.match(/instagram\.com\/([\w.]+)\/(?:p|reel)\//);
    const platform = /instagram/.test(url) ? 'Instagram' : 'X';
    const name = people[0] ?? m?.[1] ?? '';
    const media = await postMedia(url);
    for (const ph of media.photos.slice(0, 4)) await tryOne({ url: ph, kind: platform === 'X' ? 'x' : 'instagram', who: name, by: `${name} / ${platform}`, origin: url, label: `${name}, from their own ${platform} post` });
  }
  // 2–3. For each person in turn (the story's main person first): Commons, then TalkGlitz's library.
  // The lead picture must be of the main person; others only fill the gallery.
  for (const [i, name] of people.entries()) {
    if (i > 0 && !got.length) break; // no picture of the main person: don't lead with someone else
    const cands = [await findPhoto(name).catch(() => null), ...(await commonsSearch(name).catch(() => []))].filter(Boolean);
    for (const c of cands) await tryOne({ url: c.src, kind: 'commons', who: c.who, by: c.by, licence: c.licence, origin: c.page, label: `${c.who} (Wikimedia Commons, file: ${decodeURIComponent(c.page.split('File:').pop() ?? '')})` });
    for (const c of libraryPhotos(name, 10)) {
      if (got.length >= 3) break;
      await tryOne({ url: c.url, kind: 'library', who: name, by: c.by, origin: c.origin, label: c.label });
    }
    if (got.length >= 2) break;
  }
  // 4. Credited photos in the source articles.
  if (!got.length) {
    const names = people.flatMap((n) => [n.toLowerCase(), ...n.toLowerCase().split(' ').filter((w) => w.length > 3)]);
    for (const s of (a.sources ?? []).filter((s) => !/wikipedia/i.test(s.name)).slice(0, 6)) {
      const pg = await articlePage(s.url).catch(() => null);
      for (const ph of pg?.photos ?? []) {
        if (AGENCY.test(ph.credit) || !names.some((n) => ph.caption.toLowerCase().includes(n) || flat(ph.credit).includes(flat(n)))) continue;
        const credit = ph.credit.replace(/^(instagram|x|twitter)\s*\/\s*@?(.+)$/i, (_, p, h) => `${h} / ${/^(x|twitter)$/i.test(p) ? 'X' : 'Instagram'}`);
        await tryOne({ url: ph.src, kind: 'press', who: people[0] ?? '', by: credit, origin: s.url, label: `Caption in ${s.name}: ${ph.caption}` });
        if (got.length) break;
      }
      if (got.length) break;
    }
  }
  }
  if (!got.length) { log('   nothing passed'); continue; }
  for (const g of got) delete g.print;
  a.photo = got[0];
  a.gallery = got.slice(1);
  delete a.pin; // re-made with the new photo
  if (a.unpublished && a.unpublishedReason?.startsWith('No credited picture')) { delete a.unpublished; delete a.unpublishedReason; } // held only for want of a picture
  a.updatedAt = new Date().toISOString();
  writeFileSync(join(ARTICLES, f), `${JSON.stringify(a, null, 2)}\n`);
  log(`   saved ${got.length} picture(s): ${got.map((g) => g.by).join(' | ')}`);
}
