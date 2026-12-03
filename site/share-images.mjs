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

const xml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** 1200×630 card: brand stripe, section, headline wrapped to at most four lines. */
function headlineCard(title, label = 'News') {
  const words = String(title).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > 30 && line) { lines.push(line); line = w; } else line = `${line} ${w}`.trim();
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 4);
  if (lines.length > 4) shown[3] = `${shown[3].replace(/[\s,.;:]+$/, '')}…`;
  const text = shown.map((l, i) => `<text x="80" y="${250 + i * 82}" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="68" fill="#ffffff">${xml(l)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<rect width="100%" height="100%" fill="#131313"/>
<rect x="0" y="0" width="300" height="14" fill="#1faa59"/><rect x="300" y="0" width="300" height="14" fill="#f5c400"/><rect x="600" y="0" width="300" height="14" fill="#e63946"/><rect x="900" y="0" width="300" height="14" fill="#3a86ff"/>
<text x="80" y="120" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="40" fill="#ffffff">TalkGlitz</text>
<rect x="80" y="150" rx="18" width="${Math.max(140, xml(label).length * 22 + 48)}" height="44" fill="#f5c400"/>
<text x="104" y="181" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="26" fill="#131313">${xml(label)}</text>
${text}
<text x="80" y="590" font-family="DejaVu Sans, Arial, sans-serif" font-size="28" fill="#bbbbbb">talkglitz.media</text>
</svg>`;
}
let made = 0, reused = 0, failed = 0;

const queue = index.posts.map((p) => ({ id: p.id, title: p.title, label: p.label, article: String(p.href ?? '').startsWith('/news/') }));
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const { id, title, label, article } = queue.shift();
    const cached = join(cacheDir, `${id}.jpg`);
    const target = join(out, 'api/share', id);
    if (existsSync(cached)) { copyFileSync(cached, target); reused++; continue; }
    // Articles get a TalkGlitz headline card: their photos are other people's,
    // credited on the page, so they are not reworked into share pictures.
    if (article) {
      try {
        const jpeg = await sharp(Buffer.from(headlineCard(title, label))).jpeg({ quality: 88 }).toBuffer();
        writeFileSync(cached, jpeg);
        writeFileSync(target, jpeg);
        made++;
      } catch {
        copyFileSync(join(out, 'og.png'), target);
        failed++;
      }
      continue;
    }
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
