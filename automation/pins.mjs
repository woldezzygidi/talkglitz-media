// Pinterest pin images (1000×1500, the 2:3 shape Pinterest shows largest) for TalkGlitz
// articles that don't have one yet: the credited photo, the headline, the category and
// the site name. Saved to media-out/pins/<id>.jpg (uploaded to img.talkglitz.media/pins/)
// and recorded on the article as "pin", which talkglitz.media/pinterest.xml uses.
//
//   node automation/pins.mjs
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { log } from './feeds.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const ARTICLES = join(ROOT, 'content/articles');
const OUT = join(resolve(ROOT, process.env.MEDIA_DIR || 'media-out'), 'pins');
const IMG = 'https://img.talkglitz.media';
const W = 1000;
const H = 1500;
mkdirSync(OUT, { recursive: true });

const todo = readdirSync(ARTICLES)
  .filter((f) => f.endsWith('.json'))
  .map((f) => ({ f, a: JSON.parse(readFileSync(join(ARTICLES, f), 'utf8')) }))
  .filter(({ a }) => !a.pin && !a.unpublished);
if (!todo.length) {
  log('Pins: nothing new.');
  process.exit(0);
}

const dataUri = (buf, type) => `data:${type};base64,${Buffer.from(buf).toString('base64')}`;
const font = dataUri(readFileSync(join(ROOT, 'automation/assets/bricolage.woff2')), 'font/woff2');
const logo = dataUri(readFileSync(join(ROOT, 'public/logo.webp')), 'image/webp');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const creditOf = (p) => (!p ? '' : (p.kind ?? 'commons') === 'commons' ? `Photo: ${p.by} / Wikimedia Commons${p.licence ? ` (${p.licence})` : ''}` : `Photo: ${p.by}`);

async function photoData(a) {
  if (!a.photo?.src) return null;
  // A picture kept in the repo (/news/media/...): read it from public/.
  if (a.photo.src.startsWith('/')) {
    const file = join(ROOT, 'public', a.photo.src);
    if (existsSync(file)) return dataUri(readFileSync(file), a.photo.src.endsWith('.jpg') ? 'image/jpeg' : 'image/webp');
  }
  try {
    const r = await fetch(a.photo.src, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(String(r.status));
    return dataUri(await r.arrayBuffer(), r.headers.get('content-type') || 'image/webp');
  } catch {
    const local = join(ROOT, 'reports/newsroom-preview', `${a.id}.webp`);
    return existsSync(local) ? dataUri(readFileSync(local), 'image/webp') : null;
  }
}

const html = (a, photo) => {
  const size = a.title.length > 80 ? 62 : a.title.length > 60 ? 70 : 78;
  return `<style>
@font-face { font-family: B; src: url('${font}') format('woff2'); font-weight: 200 800; }
* { margin: 0; box-sizing: border-box; }
body { width: ${W}px; height: ${H}px; font-family: B, sans-serif; background: #131313; overflow: hidden; position: relative; }
</style><body>
${photo ? `<div style="position:absolute;inset:-50px;background:url('${photo}') center/cover;filter:blur(36px) brightness(.4)"></div>
<div style="position:absolute;top:0;left:0;right:0;height:880px;display:flex;align-items:center;justify-content:center;padding:70px 50px 20px">
  <img src="${photo}" style="max-width:100%;max-height:100%;border-radius:22px;box-shadow:0 24px 60px rgba(0,0,0,.55)"/></div>` : `<div style="position:absolute;inset:0;background:radial-gradient(circle at 30% 20%,#2c2c2c,#131313 70%)"></div>`}
<div style="position:absolute;top:0;left:0;right:0;height:12px;display:flex"><i style="flex:1;background:#1aa72c"></i><i style="flex:1;background:#efc41c"></i><i style="flex:1;background:#c22020"></i><i style="flex:1;background:#08b0d0"></i></div>
<div style="position:absolute;left:60px;right:60px;top:${photo ? 900 : 380}px">
  <div style="display:inline-block;background:#efc41c;color:#131313;font-size:30px;font-weight:800;padding:6px 16px;border-radius:8px;text-transform:uppercase">${esc(a.category)}</div>
  <div style="margin-top:22px;color:#fff;font-size:${size}px;line-height:1.08;font-weight:800;letter-spacing:-1px">${esc(a.title)}</div>
</div>
${photo ? `<div style="position:absolute;left:60px;right:60px;bottom:118px;color:rgba(255,255,255,.7);font-size:21px">${esc(creditOf(a.photo))}</div>` : ''}
<div style="position:absolute;left:60px;right:60px;bottom:40px;display:flex;align-items:center;gap:16px;color:#fff;font-size:32px;font-weight:700">
  <img src="${logo}" style="width:58px;height:58px;border-radius:50%;background:#fff"/>talkglitz.media</div>
</body>`;
};

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
for (const { f, a } of todo) {
  await page.setContent(html(a, await photoData(a)), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(OUT, `${a.id}.jpg`), type: 'jpeg', quality: 88 });
  a.pin = `${IMG}/pins/${a.id}.jpg`;
  writeFileSync(join(ARTICLES, f), `${JSON.stringify(a, null, 2)}\n`);
  log(`Pin made for ${a.slug}`);
}
await browser.close();
