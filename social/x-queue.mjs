// X (Twitter) posting without the paid API.
//
// The X API charges per post, so X is posted from the logged-in @talkglitz
// browser session during each newsroom run instead. This script lists the
// stories not yet on X and prints a ready-made x.com/intent/post link for
// each (same click-friendly copy as the other networks).
//
//   node social/x-queue.mjs            → list pending stories + intent links
//   node social/x-queue.mjs --mark ID  → record ID as posted (commit after)

import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const SITE = 'https://talkglitz.media';
const ARTICLES = 'content/articles';
// --net linkedin keeps a separate log for manual LinkedIn page posts.
const NET = process.argv.includes('--net') ? process.argv[process.argv.indexOf('--net') + 1] : 'x';
const LOG = `social/${NET}-posted.json`;
const WINDOW_H = 20;
const EMOJI = { Music: '🎶', Nollywood: '🎬', Celebrity: '✨', Sport: '⚽', Style: '👗', Business: '💼', Culture: '🌍', 'Reality TV': '📺' };

const log = existsSync(LOG) ? JSON.parse(readFileSync(LOG, 'utf8')) : {};
const i = process.argv.indexOf('--mark');
if (i > -1) {
  for (const id of process.argv.slice(i + 1).filter((v) => !/^--|^linkedin$|^x$/.test(v))) log[id] = new Date().toISOString();
  writeFileSync(LOG, JSON.stringify(log, null, 2) + '\n');
  console.log('marked', process.argv.slice(i + 1).join(' '));
  process.exit(0);
}

const tagsOf = (a, max = 2) =>
  (a.tags || [])
    .map((t) => (typeof t === 'string' ? t : t.label || ''))
    .map((t) => t.split(/[^\p{L}\p{N}]+/u).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(''))
    .filter((t) => t && t.length <= 24)
    .slice(0, max)
    .map((t) => `#${t}`)
    .join(' ');

const now = Date.now();
const pending = readdirSync(ARTICLES)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(ARTICLES, f), 'utf8')))
  .filter((a) => a.slug && a.publishedAt && !log[a.id])
  // Stories within the window (not cut off at midnight, so a day's queue can finish).
  .filter((a) => Date.parse(a.publishedAt) >= Math.max(now - WINDOW_H * 3_600_000, Date.parse('2026-12-14T00:00:00Z')) && Date.parse(a.publishedAt) <= now)
  .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

for (const a of pending) {
  // A per-network ?utm_source also makes X/LinkedIn fetch a fresh preview card.
  const url = `${SITE}/news/${a.slug}?utm_source=${NET}&utm_medium=social`;
  const tags = tagsOf(a);
  const fixed = 23 + 2 + (tags ? tags.length + 2 : 0);
  let head = a.social?.x || `${EMOJI[a.category] || '🔥'} ${a.title}`;
  if (head.length > 280 - fixed) head = head.slice(0, 280 - fixed - 1) + '…';
  if (!a.social?.x && a.dek && head.length + 2 + a.dek.length + fixed <= 280) head += `\n\n${a.dek}`;
  const text = `${head}\n\n${url}${tags ? `\n\n${tags}` : ''}`;
  if (NET === 'linkedin') console.log(`${a.id}\n${a.social?.linkedin || `${a.title}\n\n${a.dek || ''}`}\n\nRead the full story: ${url}\n`);
  else console.log(`${a.id}  ${a.title}\nhttps://x.com/intent/post?text=${encodeURIComponent(text)}\n`);
}
if (!pending.length) console.log(`nothing pending for ${NET}`);
