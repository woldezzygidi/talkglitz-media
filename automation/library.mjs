// TalkGlitz's own photo library: the saved @talkglitz Instagram posts (content/instagram)
// and the old site's photos (archive/data), all served from img.talkglitz.media.
// Used when a story has no picture from the people's own posts or Commons.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const IMG = 'https://img.talkglitz.media';
const flat = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

/** The owner named in a caption ("📸: @x", "Photo: x", "Credit: x", "via @x"), else TalkGlitz. */
function ownerFrom(text = '') {
  const m =
    text.match(/(?:📸|📷)\s*[:\-–]?\s*@?([^\n]{2,60})/u) ||
    text.match(/(?:photo|image|pic|credit|courtesy)s?\s*(?:credit)?\s*[:\-–]\s*@?([^\n|,]{2,50})/i) ||
    text.match(/\bvia\s+@([\w.]{2,40})/i);
  return m ? m[1].split(/\s+[-|–—]\s+/)[0].trim().replace(/[.)\s]+$/, '') : 'TalkGlitz';
}

let ig = null;
let archive = null;
function load() {
  if (ig) return;
  const f = join(ROOT, 'content/instagram/media.json');
  ig = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : [];
  archive = [];
  const dir = join(ROOT, 'archive/data');
  if (!existsSync(join(dir, 'photos.json'))) return;
  const photos = JSON.parse(readFileSync(join(dir, 'photos.json'), 'utf8'));
  const live = new Set(readFileSync(join(dir, 'photos-live.txt'), 'utf8').split('\n'));
  for (const file of readdirSync(dir).filter((x) => /^posts-\d+\.json\.gz$/.test(x))) {
    for (const p of JSON.parse(gunzipSync(readFileSync(join(dir, file))).toString())) {
      const x = photos[p.s];
      if (x && live.has(`${x[0]}.webp`)) archive.push({ title: p.t, tags: p.g ?? [], date: p.d, src: `${IMG}/${x[0].split('/').map(encodeURIComponent).join('/')}.webp`, caption: x[1] ?? '', slug: p.s });
    }
  }
}

/**
 * Library pictures of `name`, newest first: [{url, by, label, origin}].
 * `by` is the owner named in the caption when there is one, otherwise TalkGlitz.
 */
export function libraryPhotos(name, limit = 12) {
  const found = search(name, limit);
  // Nothing under the full name: try a distinctive surname ("Odega"), which the old site often used alone.
  const last = String(name).trim().split(/\s+/).pop();
  if (!found.length && String(name).includes(' ') && last.length >= 5) {
    const bySurname = search(last, 10);
    // Only a rare surname is safe ("Odega"); a common one ("Ajayi") would bring in other people.
    if (bySurname.length <= 3) return bySurname.map((c) => ({ ...c, label: `${name} (matched by surname "${last}"): ${c.label}` }));
  }
  return found;
}

function search(name, limit) {
  load();
  const key = flat(name);
  if (key.length < 4) return [];
  const out = [];
  // Pictures already used on TalkGlitz stories about this person (including ones the editor supplied).
  const dir = join(ROOT, 'content/articles');
  if (existsSync(dir)) {
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
      const a = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      if (a.unpublished) continue;
      for (const p of [a.photo, ...(a.gallery ?? [])].filter(Boolean)) {
        if (flat(p.who) === key || (flat(p.who) === '' && (a.people ?? []).some((n) => flat(n) === key))) {
          out.push({ url: p.src, by: p.by, label: `${name}, picture from TalkGlitz's story "${a.title}" (${p.shows ?? ''})`, origin: `article:${a.id}:${p.src}` });
        }
      }
    }
  }
  // Whole words only: "Rema" must not match "remains" or "supreme"; "#BurnaBoy" matches "Burna Boy".
  const words = String(name).trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${words.join('\\s+')}|#?${words.join('')})(?=$|[^\\p{L}\\p{N}])`, 'iu');
  const named = (text) => re.test(String(text ?? ''));
  for (const m of [...ig].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))) {
    // The person must be the post's subject: named in its headline (first line), not just mentioned further down.
    if (!named(String(m.caption ?? '').split('\n')[0])) continue;
    const by = ownerFrom(m.caption);
    // In a carousel the later slides are usually the plain photos; the first is often a designed card.
    const kids = (m.children?.data ?? []).filter((c) => c.media_type === 'IMAGE' && c.media_url).map((c) => c.media_url);
    const imgs = [...kids.slice(1), ...kids.slice(0, 1), ...(m.media_type === 'IMAGE' && m.media_url ? [m.media_url] : []), ...(m.media_type === 'VIDEO' && m.thumbnail_url && m.thumbnail_url !== 'None' ? [m.thumbnail_url] : [])];
    for (const url of imgs.filter((u) => u && u.startsWith(IMG))) out.push({ url, by, label: `${name}, from TalkGlitz's own Instagram post: ${String(m.caption).slice(0, 160)}`, origin: m.permalink ?? url });
    if (out.length >= limit) return out.slice(0, limit);
  }
  for (const p of archive.filter((p) => named(p.title) || p.tags.some((t) => flat(t) === key)).sort((a, b) => Date.parse(b.date) - Date.parse(a.date))) {
    out.push({ url: p.src, by: ownerFrom(p.caption), label: `${name}, photo from TalkGlitz's story "${p.title}"${p.caption ? ` (caption: ${p.caption})` : ''}`, origin: `archive:${p.slug}` });
    if (out.length >= limit) break;
  }
  return out;
}
