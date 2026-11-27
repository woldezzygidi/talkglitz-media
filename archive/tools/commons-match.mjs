/**
 * Finds a freely licensed photo of the person (or band, club, company) a
 * story is about, for stories with no original photo left.
 *
 *   node tools/commons-match.mjs [out=../reports/commons-matches.json]
 *
 * How: each story's tags name who it is about (e.g. "wizkid", "linda-ikeji").
 * A tag counts only if its words appear in the story's title, so the photo
 * shows the story's main subject. The tag is looked up on Wikidata; it must
 * match a person/group/organisation's name exactly, and that entry must have
 * a main photo on Wikimedia Commons under a free licence (CC BY, CC BY-SA,
 * CC0 or public domain). The photographer and licence are recorded so the
 * page can credit them, as the licences require.
 *
 * Nothing here is stock or AI-made: Commons holds real photos, credited to
 * whoever took them.
 */
import { gunzipSync } from 'node:zlib';
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';

const OUT = process.argv[2] ?? '../reports/commons-matches.json';
const UA = 'TalkGlitzArchive/1.0 (https://archive.talkglitz.media; archive photo credits)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(url) {
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
      if (r.status === 429 || r.status >= 500) { await sleep(3000 * 2 ** i); continue; }
      if (!r.ok) return null;
      return await r.json();
    } catch { await sleep(2000 * 2 ** i); }
  }
  return null;
}

const photos = JSON.parse(readFileSync('data/photos.json', 'utf8'));
const stories = readdirSync('data').filter((n) => /^posts-\d+\.json\.gz$/.test(n))
  .flatMap((f) => JSON.parse(gunzipSync(readFileSync(`data/${f}`))))
  .filter((p) => !photos[p.s]);

const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// Tags whose words all appear in the title, most specific (longest) first.
function subjects(p) {
  const title = ` ${norm(p.t)} `;
  return [...new Set(p.g ?? [])]
    .map((g) => norm(g.replace(/-/g, ' ')))
    .filter((g) => g.length >= 4 && g.split(' ').length <= 4 && title.includes(` ${g} `))
    .sort((a, b) => b.length - a.length);
}

const KINDS = new Set([
  'Q5', // human
  'Q215380', 'Q2088357', 'Q5741069', // band, musical ensemble, rock band
  'Q43229', 'Q4830453', 'Q783794', 'Q891723', // organisation, business, company, public company
  'Q476028', 'Q847017', // football club, sports club
  'Q7278', 'Q2659904', // political party, government organisation
]);
const FREE = /^(cc[ -]by(-sa)?([ -][\d.]+)?|cc0|public domain|pd)/i;

const cache = existsSync('/tmp/commons-cache.json') ? JSON.parse(readFileSync('/tmp/commons-cache.json', 'utf8')) : {};

async function lookup(name) {
  if (name in cache) return cache[name];
  const s = await api(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=7&search=${encodeURIComponent(name)}`);
  const ids = (s?.search ?? []).map((x) => x.id);
  let found = null;
  if (ids.length) {
    const e = await api(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims|labels|aliases|descriptions&languages=en&ids=${ids.join('|')}`);
    const cands = ids.map((id) => e?.entities?.[id]).filter(Boolean).filter((x) => {
      const kinds = (x.claims?.P31 ?? []).map((c) => c.mainsnak?.datavalue?.value?.id);
      const names = [x.labels?.en?.value, ...(x.aliases?.en ?? []).map((a) => a.value)].filter(Boolean).map(norm);
      return kinds.some((k) => KINDS.has(k)) && x.claims?.P18 && names.includes(name);
    });
    // Several people with the same name: prefer one from Nigeria or elsewhere in West Africa.
    const local = (x) => (x.claims?.P27 ?? []).concat(x.claims?.P17 ?? []).some((c) => ['Q1033', 'Q117', 'Q1006', 'Q1044'].includes(c.mainsnak?.datavalue?.value?.id));
    const pick = cands.find(local) ?? (cands.length === 1 ? cands[0] : null);
    if (pick) {
      const file = pick.claims.P18[0].mainsnak.datavalue.value;
      const ii = await api(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata|size&iiurlwidth=1200&titles=${encodeURIComponent(`File:${file}`)}`);
      const info = Object.values(ii?.query?.pages ?? {})[0]?.imageinfo?.[0];
      const m = info?.extmetadata ?? {};
      const licence = m.LicenseShortName?.value ?? '';
      const strip = (h) => String(h ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      if (info && FREE.test(licence) && m.NonFree?.value !== 'true') {
        found = {
          who: pick.labels.en.value,
          about: pick.descriptions?.en?.value ?? '',
          wd: pick.id,
          src: info.thumburl ?? info.url,
          page: info.descriptionurl,
          by: strip(m.Artist?.value).slice(0, 120) || 'Unknown photographer',
          licence,
          licenceUrl: m.LicenseUrl?.value ?? '',
          w: info.thumbwidth ?? info.width,
          h: info.thumbheight ?? info.height,
        };
      }
    }
  }
  cache[name] = found;
  await sleep(150);
  return found;
}

const out = {};
let tried = 0;
for (const p of stories) {
  const subs = subjects(p);
  if (!subs.length) continue;
  tried++;
  for (const name of subs) {
    const hit = await lookup(name);
    if (hit) { out[p.s] = { ...hit, tag: name }; break; }
  }
  if (tried % 250 === 0) {
    console.log(`${tried} stories with a named subject, ${Object.keys(out).length} matched`);
    writeFileSync('/tmp/commons-cache.json', JSON.stringify(cache));
  }
}

const byYear = {};
for (const p of stories) { const y = p.d.slice(0, 4); byYear[y] ??= [0, 0]; byYear[y][1]++; if (out[p.s]) byYear[y][0]++; }
console.log(`Stories without a photo: ${stories.length}`);
console.log(`With a named subject in the title: ${tried}`);
console.log(`Matched to a freely licensed photo: ${Object.keys(out).length}`);
console.log(`Different people/groups: ${new Set(Object.values(out).map((x) => x.wd)).size}`);
console.log('By year (matched/without photo):', Object.entries(byYear).map(([y, [a, b]]) => `${y} ${a}/${b}`).join(', '));
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(out, null, 1));
