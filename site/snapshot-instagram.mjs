/**
 * Saves @talkglitz's Instagram posts once, so their pages on talkglitz.media
 * keep working without Instagram (Dec 2026: the site moves to original
 * articles). Writes:
 *   content/instagram/media.json    the posts as Instagram returned them,
 *                                   picture/video links pointing at our copies
 *   content/instagram/profile.json  name, bio, avatar
 *   <out>/ig/<post id>/<n>.<ext>    the pictures, videos and video covers,
 *                                   uploaded to the talkglitz-photos bucket
 *                                   (served at img.talkglitz.media/ig/...)
 *
 *   IG_ACCESS_TOKEN=… IG_USER_ID=… node site/snapshot-instagram.mjs <out dir>
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] ?? 'ig-files';
const TOKEN = process.env.IG_ACCESS_TOKEN?.trim();
const FB = TOKEN?.startsWith('EAA');
const BASE = FB ? 'https://graph.facebook.com/v22.0' : 'https://graph.instagram.com/v22.0';
const ACCOUNT = FB ? process.env.IG_USER_ID : 'me';
const IMG = 'https://img.talkglitz.media';
if (!TOKEN || !ACCOUNT) throw new Error('IG_ACCESS_TOKEN (and IG_USER_ID for an EAA token) needed.');

const CHILD = 'id,media_type,media_url,thumbnail_url';
const FIELDS = `id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,children{${CHILD}}`;

async function api(path, params) {
  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of Object.entries({ ...params, access_token: TOKEN })) url.searchParams.set(k, v);
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message ?? r.status);
  return j;
}

// Every post (Instagram pages through them 50 at a time).
const media = [];
let after;
do {
  const page = await api(`/${ACCOUNT}/media`, { fields: FIELDS, limit: '50', ...(after ? { after } : {}) });
  media.push(...page.data);
  after = page.paging?.next ? page.paging.cursors?.after : undefined;
} while (after && media.length < 2000);
console.log(`${media.length} posts`);

let profile = {};
try {
  profile = await api(`/${ACCOUNT}`, { fields: `${FB ? 'id' : 'user_id'},username,name,biography,profile_picture_url,followers_count,media_count` });
} catch (e) {
  profile = await api(`/${ACCOUNT}`, { fields: 'username,name,profile_picture_url,followers_count,media_count' });
}

const ext = (url, fallback) => (new URL(url).pathname.match(/\.(jpe?g|png|webp|mp4|mov|heic)$/i)?.[1]?.toLowerCase() ?? fallback);
let files = 0, bytes = 0, failed = 0;
async function keep(url, id, name, fallbackExt) {
  if (!url) return null;
  const file = `${name}.${ext(url, fallbackExt)}`;
  const path = join(OUT, 'ig', id, file);
  if (!existsSync(path)) {
    for (let i = 0; i < 3; i++) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(120000) });
        if (!r.ok) throw new Error(String(r.status));
        const buf = Buffer.from(await r.arrayBuffer());
        mkdirSync(join(OUT, 'ig', id), { recursive: true });
        writeFileSync(path, buf);
        files++; bytes += buf.length;
        break;
      } catch (e) {
        if (i === 2) { failed++; console.log(`  could not save ${id}/${name}: ${e.message}`); return null; }
      }
    }
  }
  return `${IMG}/ig/${id}/${file}`;
}

const queue = media.slice();
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const m = queue.shift();
    const video = m.media_type === 'VIDEO';
    m.media_url = await keep(m.media_url, m.id, '0', video ? 'mp4' : 'jpg');
    m.thumbnail_url = await keep(m.thumbnail_url, m.id, '0-cover', 'jpg');
    for (const [i, c] of (m.children?.data ?? []).entries()) {
      const cv = c.media_type === 'VIDEO';
      c.media_url = await keep(c.media_url, m.id, String(i + 1), cv ? 'mp4' : 'jpg');
      c.thumbnail_url = await keep(c.thumbnail_url, m.id, `${i + 1}-cover`, 'jpg');
    }
  }
}));
if (profile.profile_picture_url) profile.profile_picture_url = await keep(profile.profile_picture_url, 'profile', 'avatar', 'jpg');

mkdirSync('content/instagram', { recursive: true });
writeFileSync('content/instagram/media.json', `${JSON.stringify(media)}\n`);
writeFileSync('content/instagram/profile.json', `${JSON.stringify(profile, null, 2)}\n`);
console.log(`Saved ${files} files (${(bytes / 1e6).toFixed(0)} MB), ${failed} failed.`);
