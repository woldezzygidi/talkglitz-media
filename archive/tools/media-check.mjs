/**
 * Checks which videos and social posts linked from archived stories still
 * exist, and who posted them, so build.mjs can turn the links back into
 * players and credited embeds. Writes data/media.json.
 *
 *   node tools/media-check.mjs            check anything not checked yet
 *   node tools/media-check.mjs --recheck  check everything again
 *
 * Uses the public oEmbed endpoints (no keys needed):
 *   YouTube   youtube.com/oembed          title, channel name, channel link
 *   X         publish.twitter.com/oembed  author and the post's text
 *   Instagram the post's /embed/ page     only to spot deleted posts
 *
 * Answers that mean "gone" (404, 401 embedding turned off, 403 private)
 * are saved as 0. Network trouble and rate limits are not saved, so the
 * next run tries those again.
 */
import { gunzipSync } from 'node:zlib';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { youtubeId, tweetKey, instagramKey } from '../src/media.mjs';

const FILE = 'data/media.json';
const recheck = process.argv.includes('--recheck');
const limit = Number(process.argv.find((a) => a.startsWith('--limit='))?.slice(8) ?? Infinity);

const media = existsSync(FILE) && !recheck ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
media.yt ??= {};
media.tw ??= {};
media.ig ??= {};

const LINK = /<p class="out"><a href="([^"]+)"[^>]*>(Watch on YouTube|View on X|View on Instagram)<\/a><\/p>/g;
const want = { yt: new Set(), tw: new Set(), ig: new Set() };
for (const f of readdirSync('data').filter((n) => /^posts-\d+\.json\.gz$/.test(n))) {
  for (const p of JSON.parse(gunzipSync(readFileSync(`data/${f}`)))) {
    for (const [, href, label] of (p.h ?? '').matchAll(LINK)) {
      if (label === 'Watch on YouTube') { const id = youtubeId(href); if (id) want.yt.add(id); }
      else if (label === 'View on X') { const k = tweetKey(href); if (k) want.tw.add(k); }
      else { const k = instagramKey(href); if (k) want.ig.add(k.url); }
    }
  }
}

const UA = 'Mozilla/5.0 (compatible; TalkGlitzArchive/1.0; +https://archive.talkglitz.media)';
const GONE = new Set([400, 401, 403, 404, 410]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, accept = 'application/json') {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: accept }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
      if (r.status === 429 || r.status >= 500) { await sleep(2000 * 2 ** attempt); continue; }
      return r;
    } catch {
      await sleep(1000 * 2 ** attempt);
    }
  }
  return null;
}

const decode = (s) =>
  s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&mdash;/g, '—').trim();

async function checkYt(id) {
  const r = await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`);
  if (!r) return undefined;
  if (GONE.has(r.status)) return 0;
  if (!r.ok) return undefined;
  const j = await r.json();
  return { t: j.title ?? '', a: j.author_name ?? '', au: j.author_url ?? '' };
}

async function checkTw(key) {
  const r = await get(`https://publish.twitter.com/oembed?omit_script=1&dnt=true&url=${encodeURIComponent(key)}`);
  if (!r) return undefined;
  if (GONE.has(r.status)) return 0;
  if (!r.ok) return undefined;
  const j = await r.json();
  const text = decode((j.html ?? '').match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '');
  const handle = (j.author_url ?? '').match(/(?:twitter|x)\.com\/(\w+)/)?.[1] ?? '';
  return { a: j.author_name ?? '', h: handle, x: text.slice(0, 600) };
}

async function checkIg(url) {
  const r = await get(`${url}embed/`, 'text/html');
  if (!r) return undefined;
  if (r.status === 404 || r.status === 410) return 0;
  if (!r.ok) return undefined;
  const html = await r.text();
  // Instagram answers 200 with a notice for removed or private posts.
  if (/isn['’]t available|may have been removed|EmbedIsBroken|EmbedBrokenMedia/i.test(html)) return 0;
  return 1;
}

async function run(kind, keys, fn, concurrency) {
  const todo = [...keys].filter((k) => !(k in media[kind])).slice(0, limit);
  let done = 0, ok = 0, gone = 0, failed = 0;
  const queue = todo.slice();
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (queue.length) {
      const k = queue.shift();
      const v = await fn(k);
      if (v === undefined) failed++;
      else { media[kind][k] = v; v ? ok++ : gone++; }
      if (++done % 200 === 0) {
        console.log(`  ${kind} ${done}/${todo.length}`);
        writeFileSync(FILE, JSON.stringify(media));
      }
      await sleep(kind === 'ig' ? 400 : 100);
    }
  }));
  console.log(`${kind}: ${keys.size} linked, ${todo.length} checked now: ${ok} available, ${gone} gone, ${failed} to retry next time`);
}

console.log(`Found ${want.yt.size} videos, ${want.tw.size} X posts, ${want.ig.size} Instagram posts`);
await run('yt', want.yt, checkYt, 8);
await run('tw', want.tw, checkTw, 4);
await run('ig', want.ig, checkIg, 2);
media.checked = new Date().toISOString().slice(0, 10);
writeFileSync(FILE, JSON.stringify(media));
