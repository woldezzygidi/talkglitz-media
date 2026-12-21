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
import { createHash } from 'node:crypto';
import sharp from 'sharp';

const [out, cacheDir] = process.argv.slice(2);
const index = JSON.parse(readFileSync(join(out, 'api/site-index.json'), 'utf8'));
mkdirSync(join(out, 'api/share'), { recursive: true });
mkdirSync(cacheDir, { recursive: true });
const W = 1200, H = 630;
// Each article's lead photo, read from its JSON (content/articles/{id}.json).
const ARTICLES = new URL('../content/articles/', import.meta.url).pathname;
const articlePhoto = (id) => {
  try { return JSON.parse(readFileSync(join(ARTICLES, `${id}.json`), 'utf8')).photo ?? null; } catch { return null; }
};

const xml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** 1200×630 card: brand stripe, section, headline wrapped to at most four lines. */
function headlineCard(title, label = 'News') {
  const words = String(title).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > 26 && line) { lines.push(line); line = w; } else line = `${line} ${w}`.trim();
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 4);
  if (lines.length > 4) shown[3] = `${shown[3].replace(/[\s,.;:]+$/, '')}…`;
  const text = shown.map((l, i) => `<text x="80" y="${260 + i * 74}" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="60" fill="#ffffff">${xml(l)}</text>`).join('');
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

// True when a picture already carries the TalkGlitz four-colour stripe along its top
// edge (signature collages, branded posters): those get no second stripe or pill.
async function hasStripe(buf) {
  try {
    const { data, info } = await sharp(buf).rotate().removeAlpha().extract({ left: 0, top: 0, width: (await sharp(buf).rotate().metadata()).width, height: 6 }).raw().toBuffer({ resolveWithObject: true });
    const want = [[0x1f, 0xaa, 0x59], [0xf5, 0xc4, 0x00], [0xe6, 0x39, 0x46], [0x3a, 0x86, 0xff]];
    let hits = 0;
    want.forEach((c, i) => {
      const x = Math.floor(info.width * (i + 0.5) / 4), o = (3 * info.width + x) * info.channels;
      if (Math.abs(data[o] - c[0]) + Math.abs(data[o + 1] - c[1]) + Math.abs(data[o + 2] - c[2]) < 60) hits++;
    });
    return hits >= 3;
  } catch { return false; }
}

const queue = index.posts.map((p) => ({ id: p.id, title: p.title, label: p.label, article: String(p.href ?? '').startsWith('/news/') }));
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const { id, title, label, article } = queue.shift();
    const photo = article ? articlePhoto(id) : null;
    // The cache key includes the article's photo, so a new photo makes a new share picture.
    const key = article ? `${id}-a4-${createHash('sha1').update(String(photo?.src ?? '')).digest('hex').slice(0, 8)}` : id;
    const cached = join(cacheDir, `${key}.jpg`);
    const target = join(out, 'api/share', id);
    if (existsSync(cached)) { copyFileSync(cached, target); reused++; continue; }
    // Articles: their credited lead photo, whole (no faces cut) over a blurred copy,
    // with the TalkGlitz stripe and address. No photo: a TalkGlitz headline card.
    if (article) {
      try {
        let jpeg;
        if (photo?.src) {
          // Site photos are paths like /news/media/x.webp: read them from the build
          // output (or public/) rather than fetching, which needs a full URL.
          let src;
          if (photo.src.startsWith('/')) {
            const local = [join(out, photo.src), new URL(`../public${photo.src}`, import.meta.url).pathname].find((f) => existsSync(f));
            if (!local) throw new Error(`missing ${photo.src}`);
            src = readFileSync(local);
          } else {
            const res = await fetch(photo.src, { signal: AbortSignal.timeout(20000) });
            if (!res.ok) throw new Error(String(res.status));
            src = Buffer.from(await res.arrayBuffer());
          }
          const background = await sharp(src).rotate().resize(W, H, { fit: 'cover' }).blur(30).modulate({ brightness: 0.4 }).toBuffer();
          // Signature collages (names ending -tg.webp / -tg2.webp) already carry the stripe and
          // the talkglitz.media pill: place them at the top, whole, and add nothing on top.
          const signed = /-tg\d*\.(webp|jpe?g|png)$/i.test(String(photo.src).split('?')[0]) || await hasStripe(src);
          if (signed) {
            const whole = await sharp(src).rotate().resize(W, H, { fit: 'inside' }).toBuffer({ resolveWithObject: true });
            jpeg = await sharp(background)
              .composite([{ input: whole.data, left: Math.round((W - whole.info.width) / 2), top: 0 }])
              .jpeg({ quality: 86, mozjpeg: true })
              .toBuffer();
          } else {
          const front = await sharp(src).rotate().resize(W, H - 14, { fit: 'inside' }).toBuffer({ resolveWithObject: true });
          const stripe = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect x="0" y="0" width="300" height="14" fill="#1faa59"/><rect x="300" y="0" width="300" height="14" fill="#f5c400"/><rect x="600" y="0" width="300" height="14" fill="#e63946"/><rect x="900" y="0" width="300" height="14" fill="#3a86ff"/><rect x="${W - 262}" y="${H - 58}" rx="10" width="242" height="40" fill="#131313" fill-opacity="0.75"/><text x="${W - 141}" y="${H - 30}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="22" fill="#ffffff">talkglitz.media</text></svg>`);
          jpeg = await sharp(background)
            .composite([{ input: front.data, left: Math.round((W - front.info.width) / 2), top: 14 + Math.round((H - 14 - front.info.height) / 2) }, { input: stripe, left: 0, top: 0 }])
            .jpeg({ quality: 86, mozjpeg: true })
            .toBuffer();
          }
        } else {
          jpeg = await sharp(Buffer.from(headlineCard(title, label))).jpeg({ quality: 88 }).toBuffer();
        }
        writeFileSync(cached, jpeg);
        writeFileSync(target, jpeg);
        made++;
      } catch {
        // The photo could not be fetched: the headline card, not cached, so the next build tries the photo again.
        try { writeFileSync(target, await sharp(Buffer.from(headlineCard(title, label))).jpeg({ quality: 88 }).toBuffer()); } catch { copyFileSync(join(out, 'og.png'), target); }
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
