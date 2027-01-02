// The talkGlitz newsroom. Runs on GitHub Actions (.github/workflows/newsroom.yml).
//
// 1. Reads Nigerian entertainment feeds, Google News and Google Trends (sources.json).
// 2. Gemini picks the strongest new stories (buzz across outlets, trending searches).
// 3. Reports each one: finds every outlet covering it (Google News search), reads up
//    to 6 of them, and adds background on the people from Wikipedia.
//    A story needs at least 2 independent outlets, or it waits.
// 4. Writes an ORIGINAL talkGlitz article in its own voice. Only facts confirmed by
//    2+ outlets (or the person's own words, or the background) are stated plainly;
//    a single-outlet detail is left out or clearly attributed.
// 5. Checks before publishing, and drops the story if any fails:
//      - a fact-check pass maps every claim to the sources that support it;
//      - no copied passages (8-word overlap with the sources, outside quotes);
//      - not about crimes/allegations against private people, deaths, minors or health claims;
//      - long enough to be worth reading.
// 6. Picture, checked by eye (Gemini vision) for relevance, no watermark/logo/brand/
//    text, no collage, nothing AI-made, and always with a named owner:
//      a. the person's official Instagram (handle from Wikidata), credited to them;
//      b. a freely licensed Wikimedia Commons photo, credited to the photographer;
//      c. a photo in a source article whose caption names the owner (not agencies).
//    It is resized and saved to R2 (img.talkglitz.media/news/<id>.webp).
//    House rules: no children, nothing blurry/low-res (shortest side 600px+), no betting brands, never a
//    picture used on another story in the last 90 days (also caught by a perceptual hash, so re-uploads
//    and library copies don't slip through), and when the story has two or more people, a talkGlitz
//    signature collage (one panel each, stripe, name tags, talkglitz.media mark) with no duplicate gallery.
//    The people's own Instagram / X / YouTube / TikTok posts are embedded to play on the page.
// 7. Saves it as content/articles/<id>.json. The workflow commits it and rebuilds the site.
//
// At most MAX_PER_DAY articles a day and MAX_PER_RUN a run.
// Needs GEMINI_API_KEY (and IG_ACCESS_TOKEN for Instagram pictures). DRY_RUN=1 publishes nothing.

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { addSignals, articlePage, checkImage, coverage, gather, gemini, log, readImageText, shortSite, words, wikipedia } from './feeds.mjs';
import { findPhoto, instagramPosts, officialAccounts, postMedia, postText } from './photos.mjs';
import { libraryPhotos } from './library.mjs';

const ROOT = new URL('../content/', import.meta.url);
const ARTICLES = new URL('articles/', ROOT);
const SEEN = new URL('seen.json', ROOT);
const MAX_PER_DAY = Number(process.env.MAX_PER_DAY || 6);
const MAX_PER_RUN = Number(process.env.MAX_PER_RUN || 2);
const MIN_SCORE = Number(process.env.MIN_SCORE || 8);
const DRY = process.env.DRY_RUN === '1';
const FAIR_USE = process.env.FAIR_USE !== '0'; // press photos with a named owner (step 6c)
const MEDIA_DIR = process.env.MEDIA_DIR || 'media-out'; // uploaded to R2 by the workflow
const IMG = 'https://img.talkglitz.media';
if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set.');

const cfg = JSON.parse(readFileSync(new URL('./sources.json', import.meta.url)));
mkdirSync(ARTICLES, { recursive: true });

/* ── What's already published ─────────────────────────────────────────── */

const published = readdirSync(ARTICLES)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(new URL(f, ARTICLES), 'utf8')));
const seen = existsSync(SEEN) ? JSON.parse(readFileSync(SEEN, 'utf8')) : {};
const now = Date.now();
for (const [k, t] of Object.entries(seen)) if (now - t > 7 * 86400_000) delete seen[k];
const lastDay = published.filter((a) => now - Date.parse(a.publishedAt) < 86400_000);
// Stories added by hand count towards the daily limit, so a busy day used to lock the bot out just when
// the desk went quiet (2 Jan 2027: 16 hours with nothing new). After QUIET_HOURS with no new story, one
// more is always allowed.
const QUIET_HOURS = Number(process.env.QUIET_HOURS || 3);
const newest = Math.max(0, ...published.map((a) => Date.parse(a.publishedAt) || 0).filter((t) => t <= now));
const quiet = now - newest > QUIET_HOURS * 3600_000;
const allowed = Math.max(quiet ? 1 : 0, Math.min(MAX_PER_RUN, MAX_PER_DAY - lastDay.length));
const recent = published
  .filter((a) => now - Date.parse(a.publishedAt) < 3 * 86400_000)
  .map((a) => a.title);

/* ── Prompts ──────────────────────────────────────────────────────────── */

const PICK = `You are the news editor of talkGlitz (talkglitz.media), a Nigerian entertainment and pop culture news site.
From the fresh headlines, pick the stories most worth a full talkGlitz article right now.

Score each candidate 1–10 for how much our readers will want to read and share it.
Our audience (TikTok/Pinterest analytics, Dec 2026): mostly 18–34, pan-African — Nigeria and Ghana first, then
Ivory Coast, Kenya, Senegal, South Africa, Uganda, Cameroon. Nigerian stories lead, but big Ghanaian and wider African
pop-culture stories (and Nigerian stars' moments across Africa) count too.
What our readers engage with most (talkGlitz's own Pinterest and Instagram history):
- stars speaking for themselves: a celebrity revealing, explaining, responding, celebrating or clapping back,
  in their own words (posts, interviews) — "Omah Lay reveals why he dropped out of school" kind of story;
- personal milestones and life news of famous people: weddings, babies, birthdays, new homes, cars, gifts, new looks;
- BBNaija and reality TV stars; Nollywood actors and new films; skit makers; music stars;
- big moments: firsts, records, awards (Headies, AMVCA, Grammys), major releases, tours, Detty December shows;
- style: red carpets, runway, owambe and wedding fashion of famous people;
- viral moments: a trending sound, dance, skit or clip explained — who is behind it and where it came from.
strong: several outlets covering it, a trending Google search, a well-known name, a real development or a quote worth reading.
weak: one outlet, minor names, routine announcements (arrivals, sightings, "set to perform"), press releases,
event listings, lifestyle tips, listicles, chart round-ups when we already covered charts recently.

Variety: readers come for a mix. Prefer a different category and different people from the "Already published" list; do not pick a story about the same person or topic as one published in the last 2 days
unless it is a genuinely new, big development.

Never pick: hard politics; crime, arrests or allegations involving private people; deaths of private people;
anything about minors; medical or health claims; rumours from unnamed sources; sponsored content.

Return JSON only: {"picks":[{"index": <item number>, "score": <1-10>, "why": "one line of evidence"}]}
At most {{MAX}} picks with score {{MIN}} or more. Returning {"picks":[]} is a good outcome when nothing is strong.`;

const WRITE = `You are a senior writer at talkGlitz (talkglitz.media), a Nigerian entertainment and pop culture news site.
Write an ORIGINAL talkGlitz news story. You are given several outlets' reports (SOURCE n) and BACKGROUND
on the people. Every talkGlitz story is our own reporting, in our own voice, and every claim must be verifiable.

What you may state:
- A fact reported by AT LEAST TWO different SOURCES: state it plainly in our voice, no attribution needed.
- The person's own words (what they posted or said, e.g. an Instagram caption or interview quote):
  attribute to them ("Davido wrote on Instagram", "she told ..."), quoted exactly if in quotation marks.
- BACKGROUND facts (career, earlier releases, awards, history): use them for backstory and context.
- A detail only ONE source reports: leave it out, unless it is essential, then attribute it to that outlet by name.
- Allegations, rumours and disputes: always attributed and framed as claims, never as fact.
- Never add anything that is in none of the materials: no guessed numbers, dates, places, reactions or quotes.
- Never quote song lyrics: not a line, a chorus, a hook, an artist explaining their lyrics, or fans singing lines.
  Name the song and describe it in your own words instead.
- Children: never describe, name or dwell on a celebrity's children beyond the bare fact in the materials
  (e.g. "their three sons"); no details about them, no pictures of them.
- Never name or identify a private person (a fan, an accuser, a staff member, a member of the public).
- An old clip or post shared again is "resurfaced": say so, and give its original date if the materials have it.

Originality:
- Your own angle, structure and sentences. Never copy or lightly reword a source's sentences.
- Add value: bring the reports together, give the backstory from BACKGROUND, explain why it matters to
  Nigerian readers, and what is confirmed to come next.

Be specific: names, numbers, chart positions, titles, dates, places. Every sentence must carry a fact or useful
context. No filler or hype: never write things like "making waves", "cements a historic year", "proving that",
"the sky is the limit", "breaking boundaries", "massive", "dominant force" unless a source literally supports it.
A shorter story full of checked facts beats a longer vague one.

Write like a good human entertainment reporter, not like AI: vary sentence length, use plain verbs ("said", "wrote",
"posted"), get to the point. Never use: "took to social media", "heartfelt", "testament to", "cements", "solidifies",
"sparks reactions", "netizens", "fans can't get enough", "delve", "unveil", "navigate", "amidst", "in a world where",
"it's worth noting", "not just X but Y", em dashes, or a neat moral at the end. No three-item lists for rhythm.

Style: clear, lively, warm British/Nigerian English. Light Naija flavour is fine; no slang overload, no emojis,
no hashtags, no clickbait, no questions to readers, no "stay tuned", no "in conclusion". Do not mention other
blogs or news sites unless attributing a single-source detail.

Shape:
- "title": 55–95 characters, says the news (who + what), sentence case, no clickbait, no quote marks around it.
  Most readers find us through search: start with the best-known name and use the words people would search
  (the song, film, show, challenge or event name).
- "dek": one sentence, 120–200 characters, adds the key detail the title can't.
- "body": 4–10 paragraphs, 300–700 words in total (shorter is fine when that is all that is verified). First paragraph: the news in brief. Include a backstory
  paragraph from BACKGROUND. Optional subheads as separate items like {"h": "The backstory"}.
- "tags": 3–8 short topics (names, shows, films, songs, "Afrobeats", "Nollywood"...).
- "people": the 1–3 people, bands or clubs the story is mainly about, full names as commonly written.
- "category": one of Music, Celebrity, Nollywood, Reality TV, Style, Sport, Viral, Culture, Business.
- "risky": true if the story centres on a crime or allegation, a death, a minor, a health claim, or private
  (non-famous) people; otherwise false.

Return JSON only: {"title":"","dek":"","body":["paragraph", {"h":"subhead"}, "paragraph"],"tags":[],"people":[],"category":"","risky":false}`;

const EDIT = `You are the copy editor at talkGlitz. Fix the DRAFT so every problem listed is gone (rephrase any copied
wording completely in fresh words and a different sentence order, keeping the facts), using the SOURCES and
BACKGROUND (B). For each problem: delete the sentence or phrase, or attribute it to the outlet or person by name, or
rewrite it to say only what two or more sources confirm. Remove hype and interpretation. Keep everything else as it is,
in the same JSON shape. Never add new facts. Return JSON only, the whole corrected article.`;

const CHECK = `You are the fact-checker at talkGlitz. Verify the ARTICLE against the SOURCES (independent outlets,
numbered) and the BACKGROUND (B).
Go through the article sentence by sentence and list every factual claim (names, numbers, dates, titles, places,
events, quotes, who-said-what). For each, give the ids of the materials that support it, e.g. [1,3] or ["B"], and say whether the article
attributes it ("attributed": true when the sentence names the outlet or person it comes from, e.g. "Punch reported",
"she wrote on Instagram", "Spotify said").
Then list as problems:
- any claim supported by nothing;
- any claim stated plainly (not attributed to an outlet or person) that only ONE source supports and that is not
  in BACKGROUND and not the person's own words;
- any quote that is not word-for-word in a source;
- any allegation stated as fact;
- anything about a different person, event or date than the sources describe;
- sweeping, promotional or interpretive claims the sources don't make ("historic", "proving that", "dominant",
  "record-breaking", "shifting landscape") — list them so they can be removed.
A SOURCE described as "the post itself" is enough evidence of what that post says and shows: a claim about who said
what in it needs only that source, as long as the article attributes it to the speaker ("X said", "X wrote").
Check carefully that the article names the right speaker (the account that shared a clip may not be the one speaking).
Ignore style and attribution wording.
Return JSON only: {"claims":[{"claim":"","support":[1,"B"],"attributed":false}],"problems":["..."]}. Empty problems means it is publishable.`;

/* ── Helpers ──────────────────────────────────────────────────────────── */

const slugify = (t) =>
  t.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');

const plain = (body) => body.map((b) => (typeof b === 'string' ? b : b.h ?? '')).join('\n');

/** Share of the article's 8-word runs (outside quotes) also found in the sources, and the longest shared run. */
function overlap(article, sources) {
  // Quotes and lists of names (line-ups, cast lists) are the same in every report: they don't count as copying.
  const NAME = "[A-Z][\\w'’.-]*(?:\\s+[A-Z][\\w'’.-]*)*";
  const names = new RegExp(`(?:${NAME}\\s*(?:,|\\band\\b|&)\\s*){2,}${NAME}`, 'g');
  const toks = (s) => s.replace(names, ' ').toLowerCase().replace(/[“”"][^“”"]{0,400}[“”"]/g, ' ').split(/[^a-z0-9']+/).filter(Boolean);
  const src = toks(sources.join('\n'));
  const grams = new Set();
  for (let i = 0; i + 8 <= src.length; i++) grams.add(src.slice(i, i + 8).join(' '));
  const a = toks(article);
  let hits = 0, run = 0, longest = 0, start = -1;
  const spans = [];
  for (let i = 0; i + 8 <= a.length; i++) {
    if (grams.has(a.slice(i, i + 8).join(' '))) { if (!run) start = i; hits++; run++; longest = Math.max(longest, run + 7); }
    else { if (run) spans.push(a.slice(start, start + run + 7).join(' ')); run = 0; }
  }
  if (run) spans.push(a.slice(start, start + run + 7).join(' '));
  // The copied phrases, longest first, so the writer knows exactly what to rephrase.
  return { ratio: a.length > 8 ? hits / (a.length - 7) : 0, longest, copied: spans.sort((x, y) => y.length - x.length).slice(0, 4) };
}

/** Undo escapes the model sometimes leaves in its text ("\\u201c" → "“"). */
const clean = (s) => String(s ?? '').replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\n/g, ' ').trim();

const wordCount = (s) => s.split(/\s+/).filter(Boolean).length;

/** Other outlets' copies of the same story (same key words), to read and credit too. */
function sameStory(item, all) {
  const w = words(item.title);
  return all.filter((x) => {
    if (x === item || x.source === item.source) return false;
    let shared = 0;
    for (const k of words(x.title)) if (w.has(k)) shared++;
    return shared >= 3 && shared / Math.max(1, Math.min(w.size, words(x.title).size)) >= 0.5;
  });
}

const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

/* ── Run ──────────────────────────────────────────────────────────────── */

// A tip from the editor (TIP_URL: a star's own X or Instagram post, or a news link) skips the
// search and the pick: it is reported, written and checked the same way, and published whatever the daily count.
// Several links (space-separated) about the same story: the first leads, the rest are read as sources.
const TIP_ALL = (process.env.TIP_URL ?? '').trim().split(/\s+/).filter(Boolean);
const TIP = TIP_ALL[0];
// A sensitive tip the editor has approved (an accusation, a private person involved): written strictly as the
// named person's own account, the other person never identified, nothing embedded that could show them.
const SENSITIVE = process.env.TIP_SENSITIVE === '1';
const SENSITIVE_RULES = `\n\nSENSITIVE STORY (approved by the editor), extra rules:
- Tell it as the named public figure's own account: every claim about what happened is attributed to them ("Bassey said", "he recalled").
- Never state an accusation, a crime or anything supernatural as fact; never call the other person a criminal or "juju man" in our own voice (quote it only as the public figure's words).
- Never name, describe in identifying detail, or speculate about the private person involved.
- Say plainly when the clip or interview is old or resurfaced, and when it was first told, if the sources say so.
- Set "risky": false (the editor has approved it under these rules).`;
let items = [];
let trends = [];
let fresh = [];
let picks = [];
let tipPage = null;
if (TIP) {
  const isPost = /(?:x|twitter)\.com\/\w+\/status\/\d+|instagram\.com\/(?:[\w.]+\/)?(?:p|reel|tv)\//.test(TIP);
  if (isPost) {
    const post = await postText(TIP);
    if (!post) throw new Error(`Could not read ${TIP}`);
    // Text inside the post's pictures (charts, flyers, screenshots) is part of what they said.
    const seenText = [];
    for (const ph of post.photos.slice(0, 4)) { const t = await readImageText(ph); if (t) seenText.push(t); }
    const text = `${post.name} (@${post.handle}) posted on ${post.platform}${post.date ? ` on ${post.date}` : ''}: "${post.text}"${seenText.length ? `\nText shown in the post's pictures: ${seenText.join(' | ')}` : ''}${post.videos.length ? `\nThe post includes a video.` : ''}\nNote: the account that posted may be sharing someone else's words or clip; the post text says who is speaking (e.g. "X says").`;
    tipPage = { name: `a post on ${post.platform} by ${post.name} (@${post.handle})`, url: TIP, host: post.platform === 'X' ? 'x.com' : 'instagram.com', text, embeds: [TIP], photos: [], own: { url: TIP, who: post.handle, platform: post.platform } };
    const q = await gemini('Return JSON only: {"title":"a plain news headline for this post, 8-14 words, naming the person who is actually speaking or acting in it (not the account that shared it, unless it is them)","search":"4-7 words to search news coverage of it, with that person\'s name"}', text, { temperature: 0 }).catch(() => ({}));
    fresh = [{ title: q.title || `${post.name}: ${post.text}`.slice(0, 120), link: TIP, source: tipPage.name, summary: text.slice(0, 600), content: text, search: q.search }];
  } else {
    const pg = await articlePage(TIP);
    fresh = [{ title: pg.title || TIP, link: TIP, source: pg.site || host(TIP), summary: (pg.text ?? '').slice(0, 600), content: pg.text ?? '' }];
  }
  picks = [{ index: 0, score: 10 }];
  log(`Tip: ${fresh[0].title}`);
} else {
log(`Published in the last 24h: ${lastDay.length}/${MAX_PER_DAY}. This run may publish ${Math.max(0, allowed)}${quiet ? ` (nothing new for over ${QUIET_HOURS} hours)` : ''}.`);
if (allowed <= 0) process.exit(0);

({ items, trends } = await gather(cfg, 18));
fresh = addSignals(items.filter((i) => !seen[i.link]), items, trends);
log(`${items.length} fresh items, ${fresh.length} not seen before`);
if (!fresh.length) process.exit(0);

const list = fresh
  .slice(0, 35)
  .map((it, i) => `[${i}] ${it.title}\n    ${it.source} · ${it.outlets > 1 ? `${it.outlets} outlets` : 'one outlet'}${it.trend ? ` · trending: "${it.trend}"` : ''}\n    ${it.summary.slice(0, 300)}`)
  .join('\n');
const done = recent.length ? `\n\nAlready published in the last 3 days (do not pick these stories again unless there is a genuinely new development):\n${recent.map((t) => `- ${t}`).join('\n')}` : '';
const pickRes = await gemini(PICK.replace('{{MAX}}', String(allowed + 2)).replace('{{MIN}}', String(MIN_SCORE)), `Trending searches in Nigeria: ${trends.join(', ') || 'unknown'}${done}\n\nFresh headlines:\n${list}`, { temperature: 0.3 }).catch((e) => {
  log(`Editor unavailable: ${e.message}`);
  return null;
});
if (!pickRes) process.exit(0);
picks = (pickRes.picks ?? []).filter((p) => Number.isInteger(p.index) && fresh[p.index] && Number(p.score) >= MIN_SCORE);
for (const p of pickRes.picks ?? []) log(`  ${p.score}/10 ${fresh[p.index]?.title?.slice(0, 80) ?? '?'}`);
log(`${picks.length} picked`);

}
// Outlets owned by the same company count as ONE source; aggregators that republish others count as none.
const GROUPS = [
  ['legit', /(^|\.)(legit\.ng|tuko\.co\.ke|yen\.com\.gh|briefly\.co\.za|kami\.com\.ph)$/],
  ['pulse', /(^|\.)pulse\.(ng|com\.gh|co\.ke|ug)$|(^|\.)pulselive\./],
  ['punch', /(^|\.)punchng\.com$/],
  ['vanguard', /(^|\.)vanguardngr\.com$|(^|\.)vanguardallure\.com$/],
  ['guardian-ng', /(^|\.)guardian\.ng$/],
  ['nation-africa', /(^|\.)(nation\.africa|monitor\.co\.ug|thecitizen\.co\.tz)$/],
  ['multimedia-gh', /(^|\.)(myjoyonline\.com|adomonline\.com)$/],
];
const AGGREGATOR = /(^|\.)(headtopics\.com|msn\.com|yahoo\.com|newsbreak\.com|opera\.news|ground\.news|newsnow\.|flipboard\.com|nigerianbulletin\.com|naijanews\.com|allafrica\.com|newsnow\.co\.uk)$/;
const site = (h) => { const p = h.split('.'); return p.slice(/^(co|com|org|net|gov|edu|ac)$/.test(p.at(-2)) ? -3 : -2).join('.'); };
const owner = (h) => GROUPS.find(([, re]) => re.test(h))?.[0] ?? site(h);
const AGENCY = /getty|afp|reuters|associated press|\bap\b|shutterstock|alamy|istock|depositphotos|dreamstime|pexels|unsplash|pixabay|freepik/i;

/** "Instagram/davido" → "davido / Instagram"; "Photo by Kola Oshalusi" → "Kola Oshalusi". */
function creditName(c) {
  const m = c.match(/^(instagram|x|twitter|facebook|tiktok)\s*\/\s*@?(.+)$/i);
  if (m) return `${m[2].trim()} / ${m[1].toLowerCase() === 'twitter' || m[1].toLowerCase() === 'x' ? 'X' : m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()}`;
  return c.replace(/^(?:by|photo by)\s+/i, '').trim();
}

/** Resizes a checked picture and puts it where the workflow uploads it from. */
async function savePicture(bytes, id) {
  const sharp = (await import('sharp')).default;
  const img = sharp(bytes).rotate();
  const meta = await img.metadata();
  if (Math.min(meta.width ?? 0, meta.height ?? 0) < 600) return null; // no small, soft pictures
  const out = await img.resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
  const dir = DRY ? 'reports/newsroom-preview' : `${MEDIA_DIR}/news`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${id}.webp`, out.data);
  return { src: `${IMG}/news/${id}.webp`, width: out.info.width, height: out.info.height };
}

const flat = (v) => String(v ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

/** 64-bit difference hash of a picture (hex): near-identical pictures differ in only a few bits. */
async function dhash(bytes) {
  const sharp = (await import('sharp')).default;
  const px = await sharp(bytes).rotate().grayscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += px[y * 9 + x] > px[y * 9 + x + 1] ? '1' : '0';
  return BigInt(`0b${bits}`).toString(16).padStart(16, '0');
}
function hamming(a, b) {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}
/** Hashes of the pictures on recent articles (cached in content/photo-hashes.json; new ones fetched). */
async function recentHashes(list) {
  const file = new URL('photo-hashes.json', ROOT);
  const cache = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const out = new Set();
  for (const a of list) {
    for (const p of [a.photo, ...(a.gallery ?? []), ...(a.photo?.parts ?? [])]) {
      if (p?.hash) { out.add(p.hash); continue; }
      if (!p?.src) continue;
      if (!cache[p.src]) {
        try {
          const local = p.src.startsWith('/') ? new URL(`../public${p.src}`, import.meta.url) : null;
          const bytes = local && existsSync(local) ? readFileSync(local) : Buffer.from(await (await fetch(p.src, { signal: AbortSignal.timeout(15000) })).arrayBuffer());
          cache[p.src] = await dhash(bytes);
        } catch { continue; }
      }
      out.add(cache[p.src]);
    }
  }
  if (!DRY) writeFileSync(file, `${JSON.stringify(cache, null, 1)}\n`);
  return out;
}

/** The talkGlitz signature collage: 720x1000 panels, 8px gaps, the four-colour stripe on top,
 *  a name tag on each panel and the talkglitz.media mark top-right. */
async function savePictureCollage(parts, id) {
  const sharp = (await import('sharp')).default;
  const W = 720, H = 1000, G = 8, S = 14;
  const COLS = ['#1faa59', '#f5c400', '#e63946', '#3a86ff'];
  const n = parts.length;
  const TW = n * W + (n - 1) * G;
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const panels = await Promise.all(parts.map((p) => sharp(p._bytes).rotate().resize(W, H, { fit: 'cover', position: sharp.strategy.attention }).toBuffer()));
  const stripe = COLS.map((c, i) => `<rect x="${Math.floor((i * TW) / 4)}" y="0" width="${Math.ceil(TW / 4) + 1}" height="${S}" fill="${c}"/>`).join('');
  const tags = parts.map((p, i) => {
    const x = i * (W + G);
    const name = esc(String(p.who).toUpperCase());
    const tw = Math.round(name.length * 20) + 32;
    return `<rect x="${x + 20}" y="${S + H - 74}" width="${tw}" height="50" rx="10" fill="#131313" fill-opacity="0.8"/><rect x="${x + 20}" y="${S + H - 74}" width="7" height="50" fill="${COLS[i % 4]}"/><text x="${x + 38}" y="${S + H - 38}" font-family="DejaVu Sans, Arial, sans-serif" font-weight="bold" font-size="30" fill="#fff">${name}</text>`;
  }).join('');
  const pill = `<rect x="${TW - 280}" y="${S + 18}" width="260" height="44" rx="10" fill="#131313" fill-opacity="0.75"/><text x="${TW - 264}" y="${S + 49}" font-family="DejaVu Sans, Arial, sans-serif" font-weight="bold" font-size="26" fill="#fff">talkglitz.media</text>`;
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${TW}" height="${H + S}">${stripe}${tags}${pill}</svg>`);
  const out = await sharp({ create: { width: TW, height: H + S, channels: 3, background: '#ffffff' } })
    .composite([...panels.map((input, i) => ({ input, left: i * (W + G), top: S })), { input: svg, left: 0, top: 0 }])
    .webp({ quality: 85 })
    .toBuffer({ resolveWithObject: true });
  const dir = DRY ? 'reports/newsroom-preview' : `${MEDIA_DIR}/news`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${id}.webp`, out.data);
  return { src: `${IMG}/news/${id}.webp`, width: out.info.width, height: out.info.height };
}

/**
 * Only posts the people in the story made themselves, on their own official accounts.
 * Outlets' videos, live streams, fan pages and reposts are left out.
 */
async function ownEmbeds(urls, accounts) {
  const names = accounts.map((a) => flat(a.name)).filter((n) => n.length > 2);
  const handles = new Set(accounts.flatMap((a) => [a.x, a.instagram, a.tiktok]).filter(Boolean).map(flat));
  const ytChannels = new Set(accounts.map((a) => a.youtube).filter(Boolean));
  const keep = [];
  for (const url of urls) {
    const x = url.match(/(?:x|twitter)\.com\/(\w+)\/status\/\d+/);
    const tt = url.match(/tiktok\.com\/@([\w.]+)\/video\/\d+/);
    const ig = url.match(/instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]{5,})/);
    const yt = /youtube\.com|youtu\.be/.test(url);
    let who = '';
    try {
      if (x) who = x[1];
      else if (tt) who = tt[1];
      else if (ig) {
        const html = await (await fetch(`https://www.instagram.com/p/${ig[1]}/embed/`, { signal: AbortSignal.timeout(15000) })).text();
        who = html.match(/class="UsernameText"[^>]*>([^<]+)</)?.[1] ?? html.match(/"username":"([\w.]+)"/)?.[1] ?? '';
      } else if (yt) {
        const o = await (await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(15000) })).json();
        if (/\blive\b/i.test(o.title ?? '')) continue;
        const channel = o.author_url ?? '';
        if ([...ytChannels].some((c) => channel.includes(c)) || names.includes(flat(o.author_name)) || names.some((n) => flat(channel.split('/').pop()) === n)) keep.push({ url, who: o.author_name, platform: 'YouTube' });
        continue;
      }
    } catch {
      continue;
    }
    if (who && (handles.has(flat(who)) || names.includes(flat(who)))) keep.push({ url, who, platform: x ? 'X' : tt ? 'TikTok' : 'Instagram' });
  }
  return keep;
}

/**
 * The story's pictures (up to 4): first from the people's own posts (Instagram/X) in the story,
 * then their official Instagram, Commons, and last a press photo whose caption names its owner.
 * Also collects the videos in their own posts (used by the TikTok video).
 */
async function pickPicture(art, pages, accounts, id, own = []) {
  const story = `${art.title}. ${art.dek}`;
  const keys = words(`${art.title} ${(art.tags ?? []).join(' ')}`);
  const tried = [];
  const keyNames = accounts.flatMap((a) => [a.name.toLowerCase(), ...a.name.toLowerCase().split(' ').filter((w) => w.length > 3)]);
  const attempt = async (cand) => {
    if (!cand.url || tried.length >= 14) return null;
    if (usedPhotos.has(cand.origin) || usedPhotos.has(cand.url)) { tried.push(`${cand.kind}: already used on a recent story`); return null; }
    if (String(cand.origin ?? '').startsWith('article:')) { tried.push(`${cand.kind}: already used on an earlier talkGlitz story`); return null; }
    const key = (o) => String(o ?? '').replace(/^.*File:/, '').replace(/[_ ]?\((cropped|crop)[^)]*\)/i, '').replace(/\.\w+$/, '').toLowerCase();
    if (got.some((g) => key(g.origin) === key(cand.origin))) return null; // same photo, another crop
    const v = await checkImage(cand.url, story, cand.label);
    tried.push(`${cand.kind} ${cand.url.slice(0, 80)}: ${v.reason}`);
    if (!v.ok) return null;
    const hash = await dhash(v.bytes).catch(() => '');
    if (hash && [...usedHashes, ...got.map((g) => g.hash)].some((h) => h && hamming(h, hash) <= 10)) { tried.push('  same picture as one already used'); return null; }
    const saved = await savePicture(v.bytes, got.length ? `${id}-${got.length}` : id).catch(() => null);
    if (!saved) { tried.push('  too small or unreadable'); return null; }
    usedPhotos.add(cand.url);
    return { ...saved, hash, _bytes: v.bytes, who: cand.who, by: v.signedBy || cand.by, kind: cand.kind, licence: cand.licence ?? '', origin: cand.origin, shows: v.verdict?.who ?? '' };
  };
  const got = [];
  const clips = [];
  const done = async () => {
    // Two or more people in the story, each with their own picture: the talkGlitz signature collage
    // (one panel each, the four-colour stripe, name tags, the talkglitz.media mark) is the main picture.
    const byWho = [];
    for (const g of got) if (g.who && !byWho.some((b) => flat(b.who) === flat(g.who))) byWho.push(g);
    let photo = got[0] ?? null;
    let gallery = got.slice(1);
    if (byWho.length >= 2 && (art.people ?? []).length >= 2) {
      const parts = byWho.slice(0, 3);
      const c = await savePictureCollage(parts, id).catch((e) => { tried.push(`collage failed: ${e.message}`); return null; });
      if (c) {
        photo = { ...c, who: parts.map((p) => p.who).join(' and '), by: `${parts.map((p) => p.by).join('; ')}; talkGlitz collage`, kind: 'collage', licence: '', origin: parts[0].origin, parts: parts.map((p) => ({ who: p.who, by: p.by, origin: p.origin, hash: p.hash })), shows: parts.map((p) => p.who).join(', ') };
        gallery = []; // the panels are the gallery pictures: don't show them twice
        tried.push(`collage of ${parts.map((p) => p.who).join(', ')}`);
      }
    }
    const strip = (p) => { if (!p) return p; const { _bytes, ...rest } = p; return rest; };
    return { photo: strip(photo), gallery: gallery.map(strip), clips, embed, tried };
  };
  const add = async (cand) => {
    if (got.length >= 4) return;
    const p = await attempt(cand);
    if (p) got.push(p);
  };
  let embed = null;
  // 0. A picture the editor sent with the tip (TIP_PHOTO_FILE, credited to TIP_PHOTO_BY): still checked.
  for (const file of (process.env.TIP_PHOTO_FILE ?? '').split(',').map((x) => x.trim()).filter((x) => x && existsSync(x))) {
    const bytes = readFileSync(file);
    const v = await checkImage(bytes, story, `${(art.people ?? [])[0] ?? ''}, a photo supplied by the talkGlitz editor`);
    tried.push(`editor's photo: ${v.reason}`);
    if (v.ok) {
      const saved = await savePicture(bytes, got.length ? `${id}-${got.length}` : id).catch(() => null);
      if (saved) got.push({ ...saved, hash: await dhash(bytes).catch(() => ''), _bytes: bytes, who: (art.people ?? [])[0] ?? '', by: v.signedBy || process.env.TIP_PHOTO_BY || 'talkGlitz', kind: 'press', licence: '', origin: `editor:${file}`, shows: v.verdict?.who ?? '' });
    }
  }
  // a. The people's own posts that the story is about (found in the source articles).
  for (const post of own.filter((o) => o.platform === 'X' || o.platform === 'Instagram')) {
    const acc = accounts.find((a) => [a.x, a.instagram].filter(Boolean).map(flat).includes(flat(post.who)) || flat(a.name) === flat(post.who));
    const name = acc?.name ?? post.who;
    const media = await postMedia(post.url);
    tried.push(`${post.platform} post by @${post.who}: ${media.photos.length} photo(s), ${media.videos.length} video(s)`);
    for (const v of media.videos.slice(0, 2)) clips.push({ src: v.src, poster: v.poster, by: `${name} / ${post.platform}`, origin: post.url });
    for (const ph of media.photos.slice(0, 2)) {
      await add({ url: ph, label: `${name}, from their own ${post.platform} post (@${post.who})`, kind: post.platform === 'X' ? 'x' : 'instagram', who: name, by: `${name} / ${post.platform}`, origin: post.url });
    }
    if (!media.photos.length && media.videos[0]?.poster) {
      await add({ url: media.videos[0].poster, label: `${name}, a still from their own ${post.platform} video (@${post.who})`, kind: post.platform === 'X' ? 'x' : 'instagram', who: name, by: `${name} / ${post.platform}`, origin: post.url });
    }
  }
  // a. Their official Instagram: posts about this story first, then the newest.
  for (const acc of accounts) {
    if (!acc.instagram) { tried.push(`instagram: no official handle on record for ${acc.name}`); continue; }
    const all = await instagramPosts(acc.instagram);
    tried.push(`instagram @${acc.instagram}: ${all.length} recent posts`);
    const posts = all.filter((p) => p.image && now - Date.parse(p.timestamp) < 120 * 86400_000);
    const score = (p) => { let n = 0; const w = words(p.caption); for (const k of keys) if (w.has(k)) n++; return n; };
    const ranked = posts.map((p) => ({ p, n: score(p) })).sort((a, b) => b.n - a.n || Date.parse(b.p.timestamp) - Date.parse(a.p.timestamp));
    if (!embed && ranked[0]?.n >= 2) embed = ranked[0].p.permalink; // their own post about it
    for (const { p } of ranked.slice(0, 3)) {
      if (got.length >= 2) break;
      await add({ url: p.image, label: `${acc.name}, from their official Instagram @${acc.instagram}. Caption: ${p.caption.slice(0, 200)}`, kind: 'instagram', who: acc.name, by: `${acc.name} / Instagram`, origin: p.permalink });
    }
  }
  // b. Free photo on Wikimedia Commons.
  for (const acc of accounts) {
    if (got.length >= 2) break;
    const c = await findPhoto(acc.name).catch(() => null);
    if (!c) continue;
    await add({ url: c.src, label: `${c.who} (Wikimedia Commons photo linked to their Wikidata entry, file: ${decodeURIComponent(c.src.split('/').pop())})`, kind: 'commons', who: c.who, by: c.by, licence: c.licence, origin: c.page });
  }
  // c. talkGlitz's own library: the saved @talkglitz Instagram posts and the old site's photos.
  for (const name of [...new Set([...accounts.map((x) => x.name), ...(art.people ?? [])])]) {
    for (const c of libraryPhotos(name, 8)) {
      if (got.length >= 2) break;
      await add({ url: c.url, label: c.label, kind: 'library', who: name, by: c.by, origin: c.origin });
    }
  }
  // d. A photo printed in a source article with its owner named in the caption.
  if (FAIR_USE && !got.length) {
    for (const pg of pages) {
      for (const ph of pg.photos ?? []) {
        if (AGENCY.test(ph.credit) || ph.credit.toLowerCase().includes(pg.name.toLowerCase().split(' ')[0])) continue;
        if (!keyNames.some((n) => ph.caption.toLowerCase().includes(n) || flat(ph.credit).includes(flat(n)))) continue; // the caption or credit (e.g. Instagram/francisodega) must name who it shows
        if (got.length) break;
        await add({ url: ph.src, label: `Caption in ${pg.name}: ${ph.caption}`, kind: 'press', who: '', by: creditName(ph.credit), origin: pg.url });
      }
    }
  }
  return await done();
}

let made = 0;
// Pictures used in the last 90 days (main photo and gallery): a new story gets a different one.
const recentArts = published.filter((a) => now - Date.parse(a.publishedAt) < 90 * 86400_000);
const usedPhotos = new Set(recentArts.flatMap((a) => [a.photo, ...(a.gallery ?? [])]).flatMap((p) => [p?.origin, p?.page, p?.src]).filter(Boolean));
// ...and the same picture under another address (a re-upload, a crop, the library copy): compared by a
// perceptual hash. Hashes of published pictures are cached in content/photo-hashes.json.
const usedHashes = await recentHashes(recentArts.filter((a) => now - Date.parse(a.publishedAt) < 30 * 86400_000));
const covered = published.filter((a) => now - Date.parse(a.publishedAt) < 3 * 86400_000).map((a) => new Set((a.sources ?? []).map((s) => s.url)));
for (const p of picks) {
  if (made >= allowed && !TIP) break;
  const item = fresh[p.index];
  // Report it: every outlet we already have on it, plus Google News coverage.
  const more = [...TIP_ALL.slice(1).map((link) => ({ title: item.title, link, source: host(link), content: '' })), ...(await coverage(item.search || item.title))];
  const copies = [item, ...(TIP ? more.slice(0, TIP_ALL.length - 1) : []), ...sameStory(item, items), ...sameStory(item, more), ...more.filter((m) => {
    const w = words(m.title); let n = 0; for (const k of words(item.title)) if (w.has(k)) n++; return n >= 3;
  })];
  const pages = tipPage ? [tipPage] : [];
  const hosts = new Set(tipPage ? ['own-post'] : []);
  for (const c of tipPage ? copies.slice(1) : copies) {
    if (pages.length >= 6) break;
    const page = await articlePage(c.link);
    const h = host(page.url || c.link);
    if (!h || h === 'news.google.com' || AGGREGATOR.test(h) || hosts.has(owner(h))) continue;
    const text = (page.text?.length ?? 0) > (c.content?.length ?? 0) ? page.text : c.content;
    if (!text || text.length < 400) continue;
    hosts.add(owner(h));
    pages.push({ name: page.site || shortSite(c.source) || h, url: page.url || c.link, host: h, text, embeds: page.embeds ?? [], photos: page.photos ?? [] });
  }
  // A star's own post is a primary source: with it, one outlet is enough (and anything only the post
  // says is attributed to them by the two-source rule below).
  if (pages.length < (tipPage ? 1 : 2)) {
    log(`  wait "${item.title.slice(0, 60)}": only ${pages.length} outlet(s) readable, need 2 independent ones`);
    continue; // not marked seen: tried again next run as more outlets report it
  }
  for (const c of copies) seen[c.link] = now;
  // Same story as one already written (this run or the last 3 days)? Shared reports give it away.
  const urls = new Set(pages.map((s) => s.url));
  const dup = !TIP && covered.find((set) => [...set].filter((u) => urls.has(u)).length >= 2);
  if (dup) { log(`  skip "${item.title.slice(0, 60)}": same story as an article already written`); continue; }

  // Background on the people in the headline (Wikipedia), and their official accounts.
  const guess = await gemini('Return JSON only: {"people":["full names of the 1-3 famous people, bands or clubs this news is about"]}', `${item.title}\n${item.summary ?? ''}\n${item.source ?? ''}`, { temperature: 0 }).catch(() => ({ people: [] }));
  const accounts = [];
  const background = [];
  for (const name of (guess.people ?? []).slice(0, 3)) {
    const acc = await officialAccounts(name).catch(() => null);
    if (acc) accounts.push(acc);
    const wp = await wikipedia(acc?.wikipedia ?? name);
    if (wp) background.push(wp);
  }

  const sourcesText = pages.map((s, i) => `SOURCE ${i + 1}: ${s.name} (${s.own ? 'the post itself: primary evidence of what it says and shows' : `${s.host}; independent owner`})\n${s.text.slice(0, 6000)}`).join('\n\n');
  const outlets = pages.filter((x) => !x.own);
  const single = outlets.length === 1
    ? `\n\nIMPORTANT: only ONE outlet (${outlets[0].name}) reports most of these details. Attribute every detail that comes only from it, in the sentence itself ("${outlets[0].name} reports that...", "according to ${outlets[0].name}..."), including in the title and dek if they carry such a detail. What the post itself shows can be stated as what the person posted. Lists of names (cast, crew) must be rewritten in your own order and wording, not copied.`
    : '';
  const bgText = background.length ? `\n\nBACKGROUND (B):\n${background.map((b) => `${b.name}: ${b.text}`).join('\n')}` : '\n\nBACKGROUND (B): none';
  let art = null;
  let problems = [];
  let claims = [];
  let last = null;
  let structural = false;
  for (let attempt = 0; attempt < (TIP ? 5 : 4) && !art; attempt++) {
    // Content problems (unsupported or hyped sentences) are fixed by an editor on the same draft;
    // a draft that is too short or too close to a source's wording is rewritten.
    const edit = last && problems.length && !structural;
    const draft = edit
      ? await gemini(EDIT, `${sourcesText}${bgText}${SENSITIVE ? SENSITIVE_RULES : ''}\n\nDRAFT:\n${JSON.stringify(last)}\n\nPROBLEMS:\n- ${problems.join('\n- ')}`, { temperature: 0.2 }).catch(() => null)
      : await gemini(WRITE, `${sourcesText}${bgText}${single}${SENSITIVE ? SENSITIVE_RULES : ''}${problems.length ? `\n\nA previous draft had these problems; avoid them:\n- ${problems.join('\n- ')}` : ''}`, { temperature: 0.6 }).catch(() => null);
    if (!draft?.title || !Array.isArray(draft.body)) { problems = ['The answer was not valid JSON in the required shape.']; continue; }
    if (draft.risky && !SENSITIVE) { log(`  skip "${draft.title}": sensitive story`); break; }
    const text = plain(draft.body);
    const n = wordCount(text);
    const ov = overlap(`${draft.title}\n${draft.dek}\n${text}`, [...pages.map((s) => s.text), ...background.map((b) => b.text)]);
    let check = null;
    for (let t = 0; t < 2 && !(check?.claims?.length); t++) {
      // An answer with no claims listed is a failed check, not a pass: ask again.
      check = await gemini(CHECK, `SOURCES:\n${sourcesText}${bgText}\n\nARTICLE:\n${draft.title}\n${draft.dek}\n${text}`, { temperature: 0 }).catch(() => ({ problems: ['fact-check unavailable'] }));
    }
    claims = check.claims ?? [];
    // The two-source rule, enforced here too: a plain statement needs 2+ outlets, or the background.
    const thin = claims.filter((c) => {
      const sup = (c.support ?? []).map(String);
      if (tipPage && sup.includes('1') && c.attributed) return false; // what the post says, attributed to the speaker
      return !sup.includes('B') && new Set(sup).size < 2 && !c.attributed;
    });
    problems = [
      ...(check.problems ?? []),
      ...thin.map((c) => `Only one source supports this, and it is stated as fact: "${String(c.claim).slice(0, 160)}". Drop it, or attribute it to the outlet/person by name.`),
      ...(!claims.length ? ['fact-check listed no claims'] : []),
      ...(n < (TIP ? 150 : 220) ? [`Too short (${n} words); write ${TIP ? '200' : '300'}–700 words.`] : []),
      ...(ov.ratio > 0.06 || ov.longest >= 15 ? [`Too close to the sources' wording (${Math.round(ov.ratio * 100)}% shared phrasing, longest copied run ${ov.longest} words). Rewrite in your own words, especially: ${ov.copied.map((c) => `"${c}"`).join('; ')}.`] : []),
    ];
    last = draft;
    structural = n < (TIP ? 150 : 220) || ov.ratio > 0.25;
    log(`  ${edit ? 'edit' : 'draft'} ${attempt + 1} "${draft.title}": ${n} words, ${pages.length} outlets, ${claims.length} claims, overlap ${Math.round(ov.ratio * 100)}%/${ov.longest}, ${problems.length} problem(s)`);
    for (const pr of problems) log(`      - ${pr}`);
    if (!problems.length) art = { ...draft, words: n, overlap: ov };
  }
  if (!art) { log(`  dropped "${item.title.slice(0, 60)}"`); continue; }

  const at = new Date();
  const id = `${at.toISOString().slice(0, 10).replace(/-/g, '')}-${createHash('sha1').update(art.title).digest('hex').slice(0, 6)}`;

  // Make sure every person in the final article is covered for pictures too.
  for (const name of art.people ?? []) {
    if (accounts.some((a) => a.name.toLowerCase() === name.toLowerCase())) continue;
    const acc = await officialAccounts(name).catch(() => null);
    if (acc) accounts.push(acc);
  }
  const found = [...new Set(pages.flatMap((s) => s.embeds))];
  const own = SENSITIVE ? [] : await ownEmbeds(found, accounts);
  // The tip's post is embedded only when it is the person's own (not a blog or fan account sharing it).
  const flatName = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const posterIsSubject = tipPage?.own && accounts.some((acc) => [acc.x, acc.instagram, acc.name].filter(Boolean).map(flatName).includes(flatName(tipPage.own.who)));
  if (posterIsSubject && !own.some((o) => o.url === tipPage.own.url)) own.unshift(tipPage.own);
  const pic = await pickPicture(art, pages, accounts, id, own);
  for (const t of pic.tried) log(`      picture: ${t}`);
  const embeds = SENSITIVE ? [] : [...new Set([...(pic.embed ? [pic.embed] : []), ...own.map((o) => o.url)])].slice(0, 3);
  if (!pic.photo) {
    // A story without a picture isn't published.
    log(`  held "${art.title}": no credited picture passed the checks`);
    mkdirSync('reports/newsroom-held', { recursive: true });
    writeFileSync(`reports/newsroom-held/${id}.json`, `${JSON.stringify({ ...art, sources: pages.map((x) => ({ name: x.name, url: x.url })), heldAt: new Date().toISOString(), pictureLog: pic.tried }, null, 2)}\n`);
    continue;
  }
  if (found.length) log(`      embeds: ${embeds.length} of ${found.length} are the people's own posts`);

  const article = {
    id,
    slug: `${slugify(art.title)}-${id.slice(-6)}`,
    title: clean(art.title),
    dek: clean(art.dek ?? ''),
    body: art.body.map((b) => (typeof b === 'string' ? clean(b.replace(/\*{1,2}([^*]+)\*{1,2}/g, '$1')) : { h: clean(b.h) })),
    category: art.category || 'Celebrity',
    tags: (art.tags ?? []).slice(0, 8),
    people: (art.people ?? []).slice(0, 3),
    sources: [...pages.map((s) => ({ name: s.name, url: s.url })), ...background.map((b) => ({ name: b.name, url: b.url }))],
    photo: pic.photo,
    gallery: pic.gallery,
    clips: pic.clips,
    embeds,
    publishedAt: at.toISOString(),
    words: art.words,
    checks: {
      factCheck: 'passed',
      outlets: pages.length,
      claims: claims.length,
      claimsWithTwoOrMoreSources: claims.filter((c) => (c.support ?? []).filter((x) => x !== 'B').length >= 2).length,
      overlap: Math.round(art.overlap.ratio * 1000) / 10,
      longestSharedRun: art.overlap.longest,
      picture: pic.photo ? `${pic.photo.kind}: ${pic.photo.shows}` : 'none passed',
    },
  };
  if (DRY) article.review = { claims, pictureLog: pic.tried };
  const dir = DRY ? new URL('../reports/newsroom-preview/', import.meta.url) : ARTICLES;
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL(`${id}.json`, dir), `${JSON.stringify(article, null, 2)}\n`);
  covered.push(urls);
  log(`${DRY ? 'PREVIEW' : 'PUBLISHED'} ${article.slug}${pic.photo ? ` (photo: ${pic.photo.by})` : ' (no photo)'}${embeds.length ? ` (${embeds.length} embeds)` : ''}`);
  made++;
}

if (!DRY) writeFileSync(SEEN, `${JSON.stringify(seen)}\n`);
log(`Done: ${made} article(s) published.`);
