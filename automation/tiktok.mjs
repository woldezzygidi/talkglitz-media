// Daily TikTok video for @talkglitz, made from the day's best TalkGlitz story.
// Runs on GitHub Actions (.github/workflows/tiktok.yml) before the 7–8pm peak.
//
// 1. Gemini picks the most TikTok-worthy story of the last 30 hours (with a credited
//    photo when possible) and writes a hook, 3–4 short caption beats, a TikTok caption
//    and search-friendly hashtags, using ONLY facts already in the verified article.
// 2. Renders a 1080×1920 video (~18s): blurred backdrop, the credited photo, captions
//    that change beat by beat, a slow zoom, and an end card. Nothing is placed where
//    TikTok's buttons and caption sit. No music: add a trending sound in TikTok.
// 3. Writes content/tiktok/<date>.json and the video to media-out/tiktok/ (uploaded to
//    img.talkglitz.media/tiktok/ by the workflow); talkglitz.media/tiktok-queue/ lists them.
//
//   GEMINI_API_KEY=… node automation/tiktok.mjs [article-id]     (TIKTOK_LOCAL=1 skips Gemini)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gemini, log } from './feeds.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const ARTICLES = join(ROOT, 'content/articles');
const QUEUE = join(ROOT, 'content/tiktok');
const OUT = join(resolve(ROOT, process.env.MEDIA_DIR || 'media-out'), 'tiktok');
const WORK = join(ROOT, '.tiktok-work');
const IMG = 'https://img.talkglitz.media';
const W = 1080;
const H = 1920;
const FPS = 30;

mkdirSync(QUEUE, { recursive: true });
mkdirSync(OUT, { recursive: true });
mkdirSync(WORK, { recursive: true });

/* ── Pick the story ─────────────────────────────────────────────────────── */
const now = Date.now();
const made = new Set(readdirSync(QUEUE).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(QUEUE, f), 'utf8')).article));
const all = readdirSync(ARTICLES)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(ARTICLES, f), 'utf8')))
  .filter((a) => !a.unpublished)
  .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
const wanted = process.argv[2];
let pool = wanted ? all.filter((a) => a.id === wanted) : all.filter((a) => !made.has(a.id) && now - Date.parse(a.publishedAt) < 30 * 3600_000);
// Only photos we may adapt: the person's own official post or a free licence. Press photos stay on the site.
const usable = (a) => (a.photo && ['commons', 'instagram', 'x'].includes(a.photo.kind ?? 'commons')) || a.clips?.length;
if (!wanted && pool.some(usable)) pool = pool.filter(usable);
// Stories with the people's own photos/videos make the best videos: put them first.
if (!wanted) pool.sort((x, y) => ((y.clips?.length ?? 0) * 2 + (y.gallery?.length ?? 0)) - ((x.clips?.length ?? 0) * 2 + (x.gallery?.length ?? 0)));
if (!pool.length) {
  log('No new story for a TikTok today.');
  process.exit(0);
}
pool = pool.slice(0, 8);

const plain = (a) => a.body.map((b) => (typeof b === 'string' ? b : `## ${b.h}`)).join('\n');
const SCRIPT = `You run the TikTok for TalkGlitz (@talkglitz), a Nigerian/African entertainment page. You write the on-screen
text for a short news video the way a sharp Naija pop-culture page admin would: casual, warm, quick, a little cheeky,
never stiff. Our viewers are 18–34 and pan-African (Nigeria, Ghana, Ivory Coast, Kenya, Senegal, South Africa...), and
96% find us through TikTok SEARCH, so the names people search (the star, the song/film/show/challenge) must appear.

Pick the ONE story below that will do best on TikTok (a famous face, a feeling, a moment people will talk about), then write:
- "hook": the first on-screen line, 3–8 words, stops the scroll, has the star's name. True, no bait-and-switch.
- "beats": 3 or 4 on-screen lines, 6–14 words each, telling it in order like you'd tell a friend.
- "caption": the TikTok caption, max 150 characters, how a real page admin types: relaxed, can use light pidgin or
  one emoji, names in it, ends with a question that gets people commenting.
- "hashtags": 4–6 hashtags people actually search (the names, the show/song, one of #Afrobeats #Nollywood #BBNaija
  #NaijaGist, and #TalkGlitz). No hashtag stuffing.
- "searchTerms": 3 phrases people would type into TikTok search to find this.

Sound human, not like a press release or a bot: no "heartfelt", "testament", "legacy" clichés, "in a touching tribute",
"took to social media", "sparks reactions", "fans can't get enough", "delve", "unveil", "navigate", "amidst", no em dashes,
no rhetorical triplets, no exclamation marks in every line. Vary sentence length. Contractions are good.
STRICT: only facts stated in the story text. No new numbers, quotes, dates or claims. No emojis in hook/beats.
Return JSON only: {"index":0,"hook":"","beats":[""],"caption":"","hashtags":["#"],"searchTerms":[""]}`;

let script;
if (process.env.TIKTOK_LOCAL === '1') {
  const a = pool[0];
  script = { index: 0, hook: a.title.split(' ').slice(0, 7).join(' '), beats: a.body.filter((b) => typeof b === 'string').slice(0, 3).map((p) => p.split(/(?<=\.)\s/)[0].split(' ').slice(0, 14).join(' ')), caption: a.dek, hashtags: ['#TalkGlitz'], searchTerms: [] };
} else {
  const list = pool.map((a, i) => `STORY ${i}: ${a.title}\n${a.dek}\n${plain(a).slice(0, 2500)}`).join('\n\n');
  script = await gemini(SCRIPT, list, { temperature: 0.7 });
}
const a = pool[script.index] ?? pool[0];
const beats = (script.beats ?? []).filter(Boolean).slice(0, 4);
if (!script.hook || beats.length < 2) throw new Error('No usable script.');
log(`TikTok: "${a.title}"\n  hook: ${script.hook}\n  ${beats.map((b) => `- ${b}`).join('\n  ')}`);

/* ── Frames ─────────────────────────────────────────────────────────────── */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const dataUri = (buf, type) => `data:${type};base64,${Buffer.from(buf).toString('base64')}`;
const font = dataUri(readFileSync(join(ROOT, 'automation/assets/bricolage.woff2')), 'font/woff2');
const logo = dataUri(readFileSync(join(ROOT, 'public/logo.webp')), 'image/webp');
const base = `<style>
@font-face { font-family: B; src: url('${font}') format('woff2'); font-weight: 200 800; }
* { margin: 0; box-sizing: border-box; }
html, body { width: ${W}px; height: ${H}px; font-family: B, sans-serif; }
</style>`;

// The pictures: the main photo plus the extra ones (mostly from the people's own posts).
const creditOf = (p) => (!p ? '' : (p.kind ?? 'commons') === 'commons' ? `Photo: ${p.by} / Wikimedia Commons${p.licence ? ` (${p.licence})` : ''}` : `Photo: ${p.by}`);
async function load(url, fallbackFile) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(String(r.status));
    return dataUri(await r.arrayBuffer(), r.headers.get('content-type') || 'image/webp');
  } catch {
    return fallbackFile && existsSync(fallbackFile) ? dataUri(readFileSync(fallbackFile), 'image/webp') : null;
  }
}
const pics = [];
for (const [i, p] of [a.photo, ...(a.gallery ?? [])].filter(Boolean).entries()) {
  const uri = await load(p.src, join(ROOT, 'reports/newsroom-preview', `${i ? `${a.id}-${i}` : a.id}.webp`));
  if (uri) pics.push({ uri, credit: creditOf(p) });
}
// A video from their own post, played during the hook.
let clip = null;
for (const c of a.clips ?? []) {
  try {
    const r = await fetch(c.src, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) continue;
    const f = join(WORK, 'clip.mp4');
    writeFileSync(f, Buffer.from(await r.arrayBuffer()));
    const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim());
    if (dur >= 2) { clip = { file: f, dur, credit: `Video: ${c.by}`, poster: c.poster }; break; }
  } catch {
    /* try the next */
  }
}
if (!pics.length && clip?.poster) { const uri = await load(clip.poster); if (uri) pics.push({ uri, credit: clip.credit }); }
log(`  ${pics.length} picture(s)${clip ? ', 1 video clip' : ''}`);

const strip = `<div style="position:absolute;left:0;right:0;top:0;height:14px;display:flex"><i style="flex:1;background:#1aa72c"></i><i style="flex:1;background:#efc41c"></i><i style="flex:1;background:#c22020"></i><i style="flex:1;background:#08b0d0"></i></div>
<div style="position:absolute;top:120px;left:70px;display:flex;align-items:center;gap:22px">
  <img src="${logo}" style="width:96px;height:96px;border-radius:50%;background:#fff"/>
  <div style="color:#fff;font-size:44px;font-weight:800;letter-spacing:-.5px">TalkGlitz</div>
  <div style="background:#efc41c;color:#131313;font-size:32px;font-weight:800;padding:6px 18px;border-radius:10px;text-transform:uppercase">${esc(a.category)}</div>
</div>`;
// Background for one picture: blurred fill, the picture, its credit. `hole` leaves the box empty for a video.
const BOX = { top: 270, left: 60, w: W - 120, h: 820 };
const bgHtml = (pic, { hole = false, credit = '' } = {}) => `${base}<body style="background:#131313;overflow:hidden">
${pic ? `<div style="position:absolute;inset:-60px;background:url('${pic.uri}') center/cover;filter:blur(40px) brightness(.45)"></div>`
      : `<div style="position:absolute;inset:0;background:radial-gradient(circle at 20% 15%,rgba(239,196,28,.35),transparent 45%),radial-gradient(circle at 85% 60%,rgba(8,176,208,.3),transparent 45%),radial-gradient(circle at 30% 90%,rgba(194,32,32,.35),transparent 50%),#131313"></div>`}
${strip}
${pic && !hole ? `<div style="position:absolute;top:${BOX.top}px;left:${BOX.left}px;width:${BOX.w}px;height:${BOX.h}px;display:flex;align-items:center;justify-content:center">
  <img src="${pic.uri}" style="max-width:100%;max-height:100%;border-radius:28px;box-shadow:0 30px 80px rgba(0,0,0,.6);object-fit:contain"/></div>` : ''}
${credit || pic ? `<div style="position:absolute;top:1105px;left:60px;right:60px;text-align:center;color:rgba(255,255,255,.8);font-size:24px">${esc(credit || pic.credit)}</div>` : ''}
</body>`;
const textTop = pics.length || clip ? 1170 : 620;

// A caption card (transparent PNG over the background).
const card = (text, { big = false, kicker = '' } = {}) => `${base}<body style="background:transparent">
<div style="position:absolute;top:${textTop}px;left:70px;right:170px">
  ${kicker ? `<div style="display:inline-block;background:#c22020;color:#fff;font-size:34px;font-weight:800;padding:8px 20px;border-radius:10px;margin-bottom:22px;text-transform:uppercase">${esc(kicker)}</div>` : ''}
  <div style="color:#fff;font-size:${big ? 84 : 64}px;line-height:1.12;font-weight:800;letter-spacing:-1px;text-shadow:0 4px 24px rgba(0,0,0,.7)">
    <span style="background:linear-gradient(transparent 62%,rgba(239,196,28,.85) 62%);box-decoration-break:clone;-webkit-box-decoration-break:clone;padding:0 6px">${esc(text)}</span>
  </div>
</div></body>`;
const endHtml = `${base}<body style="background:transparent">
<div style="position:absolute;top:${textTop}px;left:70px;right:170px;color:#fff">
  <div style="font-size:66px;font-weight:800;line-height:1.1">Full story on<br><span style="color:#efc41c">talkglitz.media</span></div>
  <div style="margin-top:28px;font-size:42px;font-weight:600;opacity:.9">Follow @talkglitz for more</div>
</div></body>`;

const { createRequire } = await import('node:module');
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
async function shot(html, file, transparent) {
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, omitBackground: transparent });
}
const lines = [{ text: script.hook, big: true, kicker: 'News' }, ...beats.map((b) => ({ text: b })), { end: true }];
// Each line gets its own background: the video for the hook (if any), then the pictures in turn.
const segs = [];
for (const [i, l] of lines.entries()) {
  const useClip = clip && i === 0;
  const pic = pics.length ? pics[(clip ? i - 1 : i) >= 0 ? (clip ? i - 1 : i) % pics.length : 0] : null;
  const bg = join(WORK, `bg${i}.png`);
  await shot(bgHtml(useClip ? pics[0] ?? null : pic, useClip ? { hole: true, credit: clip.credit } : {}), bg, false);
  const cardFile = join(WORK, `card${i}.png`);
  await shot(l.end ? endHtml : card(l.text, l), cardFile, true);
  segs.push({ bg, card: cardFile, clip: useClip });
}
await browser.close();

/* ── Video ──────────────────────────────────────────────────────────────── */
// Time on screen grows with the words: ~0.32s a word, 2.4–4.2s a line (the video hook runs a bit longer).
const durs = lines.map((l, i) => (l.end ? 3 : Math.min(clip && i === 0 ? Math.min(6, clip.dur) : 4.2, Math.max(2.4, 1.2 + 0.32 * l.text.split(/\s+/).length))));
const XF = 0.35; // crossfade between lines
const enc = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS)];
const segFiles = [];
for (const [i, sg] of segs.entries()) {
  const d = durs[i] + (i < segs.length - 1 ? XF : 0);
  const frames = Math.round(d * FPS);
  const out = join(WORK, `seg${i}.mp4`);
  const zoom = `scale=${W * 2}:${H * 2},zoompan=z='1+0.035*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${FPS}`;
  const fade = `format=rgba,fade=t=in:st=0:d=0.3:alpha=1`;
  const args = ['-y', '-loglevel', 'error', '-loop', '1', '-framerate', String(FPS), '-t', d.toFixed(2), '-i', sg.bg, '-loop', '1', '-framerate', String(FPS), '-t', d.toFixed(2), '-i', sg.card];
  let graph;
  if (sg.clip) {
    args.push('-t', d.toFixed(2), '-i', clip.file);
    graph = `[0:v]${zoom}[b];[2:v]scale=${BOX.w}:${BOX.h}:force_original_aspect_ratio=decrease,setsar=1,fps=${FPS}[v];[b][v]overlay=(W-w)/2:${BOX.top}+(${BOX.h}-h)/2:shortest=0[bv];[1:v]${fade}[c];[bv][c]overlay=0:0,trim=duration=${d.toFixed(2)}[o]`;
  } else {
    graph = `[0:v]${zoom}[b];[1:v]${fade}[c];[b][c]overlay=0:0,trim=duration=${d.toFixed(2)}[o]`;
  }
  execFileSync('ffmpeg', [...args, '-filter_complex', graph, '-map', '[o]', '-an', ...enc, out], { stdio: 'inherit' });
  segFiles.push({ file: out, d });
}
// Join the lines with short crossfades, plus a silent track (add a trending sound in TikTok).
const day = new Date().toISOString().slice(0, 10);
// A new name for every render: the files are cached for a year, so a re-made video must not reuse a name.
const name = `${day}-${a.id.slice(-6)}-${new Date().toISOString().slice(11, 16).replace(':', '')}.mp4`;
const video = join(OUT, name);
const inputs = segFiles.flatMap((x) => ['-i', x.file]);
let chain = '';
let lastLabel = '0:v';
let offset = 0;
for (let i = 1; i < segFiles.length; i++) {
  offset += segFiles[i - 1].d - XF;
  chain += `[${lastLabel}][${i}:v]xfade=transition=fade:duration=${XF}:offset=${offset.toFixed(2)}[x${i}];`;
  lastLabel = `x${i}`;
}
const total = durs.reduce((x, y) => x + y, 0);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-f', 'lavfi', '-t', total.toFixed(2), '-i', 'anullsrc=r=44100:cl=stereo',
  '-filter_complex', chain.replace(/;$/, ''), '-map', `[${lastLabel}]`, '-map', `${segFiles.length}:a`, '-shortest',
  ...enc, '-c:a', 'aac', '-movflags', '+faststart', video], { stdio: 'inherit' });

/* ── Queue entry ────────────────────────────────────────────────────────── */
const tags = [...new Set((script.hashtags ?? []).map((t) => `#${String(t).replace(/^#+/, '').replace(/\s+/g, '')}`).filter((t) => t.length > 2))];
if (!tags.includes('#TalkGlitz')) tags.push('#TalkGlitz');
const entry = {
  day,
  article: a.id,
  title: a.title,
  url: `https://talkglitz.media/news/${a.slug}`,
  video: `${IMG}/tiktok/${name}`,
  seconds: Math.round(total),
  hook: script.hook,
  beats,
  caption: `${script.caption ?? ''} ${tags.join(' ')}`.trim(),
  searchTerms: script.searchTerms ?? [],
  credit: [...new Set([...pics.map((p) => p.credit), clip?.credit].filter(Boolean))].join(' · '),
  postAt: '7–8pm (when your followers are most active)',
  createdAt: new Date().toISOString(),
};
writeFileSync(join(QUEUE, `${day}-${a.id.slice(-6)}.json`), `${JSON.stringify(entry, null, 2)}\n`);
log(`Made ${name} (${Math.round(total)}s).`);
if (!existsSync(video)) process.exit(1);
