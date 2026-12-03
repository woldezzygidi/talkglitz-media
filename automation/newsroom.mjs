// The TalkGlitz newsroom. Runs hourly on GitHub Actions (.github/workflows/newsroom.yml).
//
// 1. Reads Nigerian entertainment feeds, Google News and Google Trends (sources.json).
// 2. Gemini picks the strongest new stories (buzz across outlets, trending searches).
// 3. For each, reads every outlet's article on it and writes an ORIGINAL TalkGlitz
//    article from those facts, credited to them, with links.
// 4. Checks before publishing, and drops the story if any fails:
//      - a second Gemini pass confirms every claim is in the sources;
//      - no copied passages (8-word overlap with the sources, outside quotes);
//      - not about crimes/allegations against private people, deaths, minors or health claims;
//      - long enough to be worth reading.
// 5. Adds a freely licensed Commons photo of the person (credited) and the
//    people's own Instagram / X / YouTube posts found in the sources, to embed.
// 6. Saves it as content/articles/<id>.json. The workflow commits it and rebuilds the site.
//
// At most MAX_PER_DAY articles a day and MAX_PER_RUN an hour.
// Needs GEMINI_API_KEY. DRY_RUN=1 writes nothing.

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { addSignals, articlePage, gather, gemini, log, words } from './feeds.mjs';
import { findPhoto } from './photos.mjs';

const ROOT = new URL('../content/', import.meta.url);
const ARTICLES = new URL('articles/', ROOT);
const SEEN = new URL('seen.json', ROOT);
const MAX_PER_DAY = Number(process.env.MAX_PER_DAY || 6);
const MAX_PER_RUN = Number(process.env.MAX_PER_RUN || 2);
const MIN_SCORE = Number(process.env.MIN_SCORE || 8);
const DRY = process.env.DRY_RUN === '1';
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
const allowed = Math.min(MAX_PER_RUN, MAX_PER_DAY - lastDay.length);
const recent = published
  .filter((a) => now - Date.parse(a.publishedAt) < 3 * 86400_000)
  .map((a) => a.title);

/* ── Prompts ──────────────────────────────────────────────────────────── */

const PICK = `You are the news editor of TalkGlitz (talkglitz.media), a Nigerian entertainment and pop culture news site.
From the fresh headlines, pick the stories most worth a full TalkGlitz article right now.

Score each candidate 1–10 for how much Nigerian readers will want it, using the evidence given:
strong: several outlets covering it, a trending Google search, a top-tier name (Davido, Wizkid, Burna Boy, Tiwa Savage,
Rema, Asake, Tems, Ayra Starr, Funke Akindele, BBNaija stars and the like), a first/record/big number, a real development.
weak: one outlet, minor names, routine announcements, press releases, events listings, lifestyle tips, listicles.

Never pick: hard politics; crime, arrests or allegations involving private people; deaths of private people;
anything about minors; medical or health claims; rumours from unnamed sources; sponsored content.

Return JSON only: {"picks":[{"index": <item number>, "score": <1-10>, "why": "one line of evidence"}]}
At most {{MAX}} picks with score {{MIN}} or more. Returning {"picks":[]} is a good outcome when nothing is strong.`;

const WRITE = `You are a staff writer at TalkGlitz (talkglitz.media), a Nigerian entertainment and pop culture news site.
Write an ORIGINAL news article from the source articles given. They are your only facts.

Accuracy, no exceptions:
- Use ONLY facts stated in the sources. Never add names, numbers, dates, places, quotes or details that are not there.
- Attribute claims: "according to Pulse Nigeria", "she wrote on Instagram", "BellaNaija reported".
- Allegations stay allegations ("reportedly", "alleged"). Never state as fact that a named person did wrong.
- Direct quotes: only short ones copied exactly from the sources, in quotation marks, with who said them.

Originality, no exceptions:
- Your own structure and your own sentences. Do not copy or lightly reword the sources' sentences.
- Add value: bring the outlets' facts together, give useful context that IS in the sources (earlier releases,
  what happened before, what happens next), and explain why it matters to Nigerian readers.

Style: clear, lively, warm British/Nigerian English. Light Naija flavour is fine; no slang overload, no emojis,
no hashtags, no clickbait, no questions to readers, no "stay tuned", no "in conclusion".

Shape:
- "title": 55–95 characters, says the news (who + what), sentence case, no clickbait, no quotes marks around it.
- "dek": one sentence, 120–200 characters, adds the key detail the title can't.
- "body": 4–9 paragraphs, 280–650 words in total. First paragraph: the news in brief. Optional subheads as
  separate items like {"h": "What happens next"} only if the article is long.
- "tags": 3–8 short topics (names, shows, films, songs, "Afrobeats", "Nollywood"...).
- "people": the 1–3 people, bands or clubs the story is mainly about, full names as commonly written.
- "category": one of Music, Celebrity, Nollywood, Reality TV, Style, Sport, Viral, Culture, Business.
- "risky": true if the story centres on a crime or allegation, a death, a minor, a health claim, or private
  (non-famous) people; otherwise false.

Return JSON only: {"title":"","dek":"","body":["paragraph", {"h":"subhead"}, "paragraph"],"tags":[],"people":[],"category":"","risky":false}`;

const CHECK = `You are the fact-checker at TalkGlitz. Compare the ARTICLE with the SOURCES.
List every claim in the article (names, numbers, dates, titles, quotes, events, who-said-what) that is NOT
supported by the sources, and every quote that is not word-for-word in the sources. Ignore style, opinion-free
context sentences that follow directly from the sources, and attributions like "according to X".
Return JSON only: {"problems":["..."]}. An empty list means the article is fully supported.`;

/* ── Helpers ──────────────────────────────────────────────────────────── */

const slugify = (t) =>
  t.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');

const plain = (body) => body.map((b) => (typeof b === 'string' ? b : b.h ?? '')).join('\n');

/** Share of the article's 8-word runs (outside quotes) also found in the sources, and the longest shared run. */
function overlap(article, sources) {
  const toks = (s) => s.toLowerCase().replace(/[“”"][^“”"]{0,400}[“”"]/g, ' ').split(/[^a-z0-9']+/).filter(Boolean);
  const src = toks(sources.join('\n'));
  const grams = new Set();
  for (let i = 0; i + 8 <= src.length; i++) grams.add(src.slice(i, i + 8).join(' '));
  const a = toks(article);
  let hits = 0, run = 0, longest = 0;
  for (let i = 0; i + 8 <= a.length; i++) {
    if (grams.has(a.slice(i, i + 8).join(' '))) { hits++; run++; longest = Math.max(longest, run + 7); } else run = 0;
  }
  return { ratio: a.length > 8 ? hits / (a.length - 7) : 0, longest };
}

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

/* ── Run ──────────────────────────────────────────────────────────────── */

log(`Published in the last 24h: ${lastDay.length}/${MAX_PER_DAY}. This run may publish ${Math.max(0, allowed)}.`);
if (allowed <= 0) process.exit(0);

const { items, trends } = await gather(cfg, 18);
const fresh = addSignals(items.filter((i) => !seen[i.link]), items, trends);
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
const picks = (pickRes.picks ?? []).filter((p) => Number.isInteger(p.index) && fresh[p.index] && Number(p.score) >= MIN_SCORE);
for (const p of pickRes.picks ?? []) log(`  ${p.score}/10 ${fresh[p.index]?.title?.slice(0, 80) ?? '?'}`);
log(`${picks.length} picked`);

let made = 0;
for (const p of picks) {
  if (made >= allowed) break;
  const item = fresh[p.index];
  // Read the story from every outlet that has it (up to 4), so the article draws on all of them.
  const copies = [item, ...sameStory(item, items)].slice(0, 4);
  const pages = [];
  for (const c of copies) {
    const page = await articlePage(c.link);
    const text = (page.text?.length ?? 0) > (c.content?.length ?? 0) ? page.text : c.content;
    if (text && text.length > 400) pages.push({ name: page.site || c.source, url: page.url || c.link, text, embeds: page.embeds ?? [] });
  }
  for (const c of copies) seen[c.link] = now;
  if (!pages.length) { log(`  skip "${item.title.slice(0, 60)}": couldn't read any source article`); continue; }

  const sourcesText = pages.map((s, i) => `SOURCE ${i + 1}: ${s.name} (${s.url})\n${s.text.slice(0, 7000)}`).join('\n\n');
  let art = null;
  let problems = [];
  for (let attempt = 0; attempt < 2 && !art; attempt++) {
    const fix = problems.length ? `\n\nA previous draft had these problems; avoid them:\n- ${problems.join('\n- ')}` : '';
    const draft = await gemini(WRITE, `${sourcesText}${fix}`, { temperature: 0.7 }).catch(() => null);
    if (!draft?.title || !Array.isArray(draft.body)) { problems = ['The answer was not valid JSON in the required shape.']; continue; }
    if (draft.risky) { log(`  skip "${draft.title}": sensitive story`); break; }
    const text = plain(draft.body);
    const n = wordCount(text);
    const ov = overlap(`${draft.title}\n${draft.dek}\n${text}`, pages.map((s) => s.text));
    const check = await gemini(CHECK, `SOURCES:\n${sourcesText}\n\nARTICLE:\n${draft.title}\n${draft.dek}\n${text}`, { temperature: 0 }).catch(() => ({ problems: ['fact-check unavailable'] }));
    problems = [
      ...(check.problems ?? []),
      ...(n < 250 ? [`Too short (${n} words); write 280–650 words.`] : []),
      ...(ov.ratio > 0.06 || ov.longest >= 15 ? [`Too close to the sources' wording (${Math.round(ov.ratio * 100)}% shared phrasing, longest copied run ${ov.longest} words). Rewrite in your own words.`] : []),
    ];
    log(`  draft ${attempt + 1} "${draft.title}": ${n} words, overlap ${Math.round(ov.ratio * 100)}%/${ov.longest}, ${problems.length} problem(s)`);
    for (const pr of problems) log(`      - ${pr}`);
    if (!problems.length) art = { ...draft, words: n, overlap: ov };
  }
  if (!art) { log(`  dropped "${item.title.slice(0, 60)}"`); continue; }

  // Pictures: a credited free photo of the main person; their own posts to embed.
  let photo = null;
  for (const name of art.people ?? []) {
    photo = await findPhoto(name).catch(() => null);
    if (photo) break;
  }
  const embeds = [...new Set(pages.flatMap((s) => s.embeds))].slice(0, 4);

  const at = new Date();
  const id = `${at.toISOString().slice(0, 10).replace(/-/g, '')}-${createHash('sha1').update(art.title).digest('hex').slice(0, 6)}`;
  const article = {
    id,
    slug: `${slugify(art.title)}-${id.slice(-6)}`,
    title: art.title.trim(),
    dek: String(art.dek ?? '').trim(),
    body: art.body,
    category: art.category || 'Celebrity',
    tags: (art.tags ?? []).slice(0, 8),
    people: (art.people ?? []).slice(0, 3),
    sources: pages.map((s) => ({ name: s.name, url: s.url })),
    photo,
    embeds,
    publishedAt: at.toISOString(),
    words: art.words,
    checks: { factCheck: 'passed', overlap: Math.round(art.overlap.ratio * 1000) / 10, longestSharedRun: art.overlap.longest },
  };
  if (!DRY) writeFileSync(new URL(`${id}.json`, ARTICLES), `${JSON.stringify(article, null, 2)}\n`);
  else {
    // Dry run: keep it for review in reports/newsroom-preview/ (not on the site).
    const dir = new URL('../reports/newsroom-preview/', import.meta.url);
    mkdirSync(dir, { recursive: true });
    writeFileSync(new URL(`${id}.json`, dir), `${JSON.stringify(article, null, 2)}\n`);
  }
  log(`PUBLISHED ${article.slug}${photo ? ` (photo: ${photo.who})` : ''}${embeds.length ? ` (${embeds.length} embeds)` : ''}`);
  made++;
}

if (!DRY) writeFileSync(SEEN, `${JSON.stringify(seen)}\n`);
log(`Done: ${made} article(s) published.`);
