// Copies pictures that articles load from other sites (e.g. X's image servers) into our own
// storage (img.talkglitz.media/news/), so a deleted post never leaves a story without its picture.
//   node automation/mirror-photos.mjs      (the newsroom workflow runs it every hour)
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const ARTICLES = join(ROOT, 'content/articles');
const OUT = join(resolve(ROOT, process.env.MEDIA_DIR || 'media-out'), 'news');
const IMG = 'https://img.talkglitz.media';
mkdirSync(OUT, { recursive: true });
const sharp = (await import('sharp')).default;

let copied = 0;
for (const f of readdirSync(ARTICLES).filter((x) => x.endsWith('.json'))) {
  const a = JSON.parse(readFileSync(join(ARTICLES, f), 'utf8'));
  let changed = false;
  const pics = [a.photo, ...(a.gallery ?? [])].filter(Boolean);
  for (const [i, p] of pics.entries()) {
    if (!p.src || p.src.startsWith(IMG)) continue;
    try {
      const r = await fetch(p.src, { headers: { 'User-Agent': 'Mozilla/5.0 TalkGlitzNewsroom' }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(String(r.status));
      const out = await sharp(Buffer.from(await r.arrayBuffer())).rotate().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 84 }).toBuffer({ resolveWithObject: true });
      const name = `${a.id}-m${i}`;
      writeFileSync(join(OUT, `${name}.webp`), out.data);
      p.origin ??= p.src;
      p.src = `${IMG}/news/${name}.webp`;
      p.width = out.info.width;
      p.height = out.info.height;
      changed = true;
      copied++;
    } catch (e) {
      console.log(`could not copy ${p.src}: ${e.message}`);
    }
  }
  if (changed) {
    delete a.pin; // re-made from our copy
    writeFileSync(join(ARTICLES, f), `${JSON.stringify(a, null, 2)}\n`);
  }
}
console.log(`Copied ${copied} picture(s) to our storage.`);
