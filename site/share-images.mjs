/**
 * Makes each post's 1200×630 share picture (what X, Facebook, WhatsApp show)
 * as a file: out/api/share/{post id}. Same look as the old /api/share route:
 * the picture whole and centred over a blurred, darkened copy of itself.
 * Pictures made by an earlier build are reused (kept in GitHub's cache).
 *
 *   node site/share-images.mjs <out dir> <cache dir>
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const [out, cacheDir] = process.argv.slice(2);
const index = JSON.parse(readFileSync(join(out, 'api/site-index.json'), 'utf8'));
mkdirSync(join(out, 'api/share'), { recursive: true });
mkdirSync(cacheDir, { recursive: true });
const W = 1200, H = 630;
let made = 0, reused = 0, failed = 0;

const queue = index.posts.map((p) => p.id);
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const id = queue.shift();
    const cached = join(cacheDir, `${id}.jpg`);
    const target = join(out, 'api/share', id);
    if (existsSync(cached)) { copyFileSync(cached, target); reused++; continue; }
    const m = index.media[id];
    const url = m?.poster?.[0] ?? m?.src?.[0];
    try {
      if (!url) throw new Error('no picture');
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(String(res.status));
      const src = Buffer.from(await res.arrayBuffer());
      const background = await sharp(src).rotate().resize(W, H, { fit: 'cover' }).blur(28).modulate({ brightness: 0.45 }).toBuffer();
      const front = await sharp(src).rotate().resize(W, H, { fit: 'inside' }).toBuffer({ resolveWithObject: true });
      const jpeg = await sharp(background)
        .composite([{ input: front.data, left: Math.round((W - front.info.width) / 2), top: Math.round((H - front.info.height) / 2) }])
        .jpeg({ quality: 84, mozjpeg: true })
        .toBuffer();
      writeFileSync(cached, jpeg);
      writeFileSync(target, jpeg);
      made++;
    } catch {
      copyFileSync(join(out, 'og.png'), target); // the site's own picture rather than nothing
      failed++;
    }
  }
}));
console.log(`Share pictures: ${made} made, ${reused} reused, ${failed} fell back to og.png`);
