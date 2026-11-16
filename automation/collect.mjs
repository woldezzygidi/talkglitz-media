// The hourly story finder. Runs on GitHub Actions (see .github/workflows/studio.yml).
//
// 1. Reads Nigerian entertainment news feeds, Google News searches and Google Trends.
// 2. Asks talkglitz.media which links are new.
// 3. Has Google Gemini (free tier, key in the GEMINI_API_KEY secret) pick the most
//    buzzworthy few and write TalkGlitz-style drafts using only the facts given.
// 4. Sends the drafts to the Studio for a person to review, and asks the site to
//    post anything approved whose time has come.
//
// Needs: STUDIO_SECRET, SITE_URL, GEMINI_API_KEY.

import { readFileSync } from 'node:fs';

const SITE = (process.env.SITE_URL || 'https://talkglitz.media').replace(/\/+$/, '');
const SECRET = process.env.STUDIO_SECRET;
const GEMINI_KEY = process.env.GEMINI_API_KEY;
const MODELS = (process.env.STUDIO_MODELS || 'gemini-3.5-flash,gemini-3.8-flash,gemini-3.5-flash-lite').split(',').map((s) => s.trim());
const DRAFTS_PER_RUN = Number(process.env.DRAFTS_PER_RUN || 3);
// Minimum viral-potential score (1-10) a story needs before it becomes a draft.
const MIN_VIRAL = Number(process.env.STUDIO_MIN_VIRAL || 8);
const MAX_AGE_H = 18;

if (!SECRET) throw new Error('STUDIO_SECRET is not set.');
if (!GEMINI_KEY) throw new Error('GEMINI_API_KEY is not set.');
const cfg = JSON.parse(readFileSync(new URL('./sources.json', import.meta.url)));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

/* ── Reading feeds (RSS 2.0 and Atom, no dependencies) ─────────────────── */

const decode = (s = '') =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;|&#8217;|&rsquo;/g, '’')
    .replace(/&#8216;|&lsquo;/g, '‘')
    .replace(/&#8220;|&ldquo;/g, '“')
    .replace(/&#8221;|&rdquo;/g, '”')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
const tag = (xml, name) => xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'))?.[1] ?? '';

function parseFeed(xml, fallbackSource) {
  const items = [];
  for (const block of xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) ?? []) {
    const source0 = decode(tag(block, 'source'));
    // Google News appends " - Publisher" to every headline; drop it so the same story from the publisher's own feed matches.
    let title = decode(tag(block, 'title'));
    if (source0 && title.endsWith(` - ${source0}`)) title = title.slice(0, -(source0.length + 3)).trim();
    let link = decode(tag(block, 'link'));
    if (!link) link = block.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? '';
    const date = Date.parse(decode(tag(block, 'pubDate') || tag(block, 'published') || tag(block, 'updated') || tag(block, 'dc:date')));
    const summary = decode(tag(block, 'description') || tag(block, 'summary') || tag(block, 'content:encoded')).slice(0, 600);
    const source = decode(tag(block, 'source')) || fallbackSource;
    const image = feedImage(block);
    // WordPress feeds (BellaNaija, NotJustOk…) often carry the whole article here.
    const content = articleFromHtml(tag(block, 'content:encoded').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
    if (title && /^https?:\/\//.test(link))
      items.push({ title, link, date: Number.isFinite(date) ? date : Date.now(), summary, source, image, content });
  }
  return items;
}

/** A picture the feed itself attaches to the item, if any. */
function feedImage(block) {
  const pick = (re) => block.match(re)?.[1]?.replace(/&amp;/g, '&');
  const url =
    pick(/<media:content[^>]+url="([^"]+)"[^>]*(?:medium="image"|type="image)/i) ||
    pick(/<media:content[^>]+url="([^"]+\.(?:jpe?g|png|webp)[^"]*)"/i) ||
    pick(/<media:thumbnail[^>]+url="([^"]+)"/i) ||
    pick(/<enclosure[^>]+url="([^"]+)"[^>]*type="image/i) ||
    pick(/<img[^>]+src=["']([^"']+\.(?:jpe?g|png|webp)[^"']*)["']/i) ||
    pick(/&lt;img[^&]+src=&quot;([^&]+\.(?:jpe?g|png|webp)[^&]*)&quot;/i);
  return url && /^https:\/\//.test(url) && !/gravatar|emoji|logo|avatar|1x1|pixel/i.test(url) ? url : '';
}

/** The readable body of an article: its paragraphs, minus menus, ads and "read also" links. */
const BOILERPLATE =
  /^(read (also|more)|also read|related|recommended|advertisement|sponsored|subscribe|sign up|follow us|click here|join our|download our|share this|source:|photo:|image:|credit:|watch the video|see (more|photos)|©)/i;
function articleFromHtml(html = '') {
  if (!html) return '';
  let body = html.replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|figure|iframe)[\s\S]*?<\/\1>/gi, ' ');
  const main =
    body.match(/<article[\s\S]*?<\/article>/i)?.[0] ||
    body.match(/<div[^>]+(?:entry-content|article-body|post-content|story-body|article-content|td-post-content)[^>]*>[\s\S]*$/i)?.[0];
  if (main && main.length > 500) body = main;
  const paras = [];
  const seen = new Set();
  for (const m of body.matchAll(/<(p|h2|h3|li|blockquote)[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const text = decode(m[2]);
    if (text.length < 35 || BOILERPLATE.test(text) || seen.has(text)) continue;
    if (/cookie|javascript|newsletter|all rights reserved/i.test(text) && text.length < 160) continue;
    seen.add(text);
    paras.push(text);
  }
  return paras.join('\n').slice(0, 9000);
}

/** From the article page: its social-preview picture, site name, any video it embeds, and the article text. */
async function articlePage(url) {
  if (/news\.google\.com/.test(new URL(url).host)) {
    const real = await resolveGoogleNews(url);
    if (!real) return {};
    url = real;
  }
  try {
    const html = await get(url, { browser: true });
    const meta = (prop) =>
      html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i'))?.[1] ||
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i'))?.[1];
    const image = (meta('og:image') || meta('og:image:url') || meta('twitter:image') || '').replace(/&amp;/g, '&');
    const site = decode(meta('og:site_name') || '');
    const yt = html.match(/(?:youtube\.com\/embed\/|youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})/i)?.[1];
    const ig = html.match(/https:\/\/www\.instagram\.com\/(?:p|reel|tv)\/[\w-]+/i)?.[0];
    const tt = html.match(/https:\/\/www\.tiktok\.com\/@[\w.]+\/video\/\d+/i)?.[0];
    const video = yt ? `https://www.youtube.com/watch?v=${yt}` : ig ? `${ig}/` : tt || '';
    return { url, image: /^https:\/\//.test(image) ? image : '', site, video, text: articleFromHtml(html) };
  } catch {
    return {};
  }
}

const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

async function get(url, { browser = false } = {}) {
  const res = await fetch(url, {
    headers: browser
      ? { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'en-NG,en;q=0.9' }
      : { 'User-Agent': 'Mozilla/5.0 (compatible; TalkGlitzStudio/1.0; +https://talkglitz.media/about)' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.text();
}

/**
 * Google News links point at news.google.com, not the article. This asks
 * Google for the publisher's own address (the same call its web page makes),
 * so we can read the real article. Returns null if Google won't say.
 */
async function resolveGoogleNews(url) {
  const id = url.match(/\/(?:rss\/)?articles\/([^/?#]+)/)?.[1];
  if (!id) return null;
  // Older links carry the address inside the id itself.
  try {
    const raw = Buffer.from(id.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('latin1');
    const direct = raw.match(/https?:\/\/[\x21-\x7e]+/)?.[0];
    if (direct && !/news\.google\.com/.test(direct)) return direct.replace(/[\x00-\x20]+$/, '');
  } catch {}
  try {
    const page = await get(`https://news.google.com/articles/${id}?hl=en-NG&gl=NG&ceid=NG:en`, { browser: true });
    const sig = page.match(/data-n-a-sg="([^"]+)"/)?.[1];
    const ts = page.match(/data-n-a-ts="([^"]+)"/)?.[1];
    if (!sig || !ts) return null;
    const req = [
      [
        [
          'Fbv4je',
          `["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${id}",${ts},"${sig}"]`,
          null,
          'generic',
        ],
      ],
    ];
    const res = await fetch('https://news.google.com/_/DotsSplashUi/data/batchexecute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', 'User-Agent': BROWSER_UA },
      body: `f.req=${encodeURIComponent(JSON.stringify(req))}`,
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    const found = text.match(/\[\\"garturlres\\",\\"(https?:[^\\"]+)\\"/)?.[1];
    return found ? found.replace(/\\u003d/g, '=').replace(/\\u0026/g, '&') : null;
  } catch {
    return null;
  }
}

async function gather() {
  const jobs = [
    ...cfg.feeds.map((f) => ({ name: f.name, url: f.url })),
    ...cfg.googleNews.map((q) => ({
      name: 'Google News',
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:1d`)}&hl=en-NG&gl=NG&ceid=NG:en`,
    })),
  ];
  const results = await Promise.allSettled(jobs.map(async (j) => parseFeed(await get(j.url), j.name)));
  const items = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      log(`  ${jobs[i].name.padEnd(22)} ${r.value.length} items`);
      items.push(...r.value);
    } else log(`  ${jobs[i].name.padEnd(22)} skipped (${r.reason?.message ?? r.reason})`);
  });

  // Google Trends: what Nigeria is searching for right now (used as a signal, not a source).
  let trends = [];
  try {
    const xml = await get(`https://trends.google.com/trending/rss?geo=${cfg.googleTrendsGeo}`);
    trends = (xml.match(/<item>[\s\S]*?<\/item>/g) ?? [])
      .map((b) => decode(tag(b, 'title')))
      .filter(Boolean)
      .slice(0, 25);
    log(`  Google Trends          ${trends.length} searches`);
  } catch (e) {
    log(`  Google Trends          skipped (${e.message})`);
  }

  const cutoff = Date.now() - MAX_AGE_H * 3600_000;
  const seen = new Set();
  // When several feeds carry the same story, keep the copy from the publisher's own feed
  // (it has the real link and often the full text) rather than the Google News one.
  const rank = (it) => (it.content ? 0 : /news\.google\.com/.test(it.link) ? 2 : 1);
  const fresh = items
    .filter((it) => it.date >= cutoff)
    .sort((a, b) => rank(a) - rank(b))
    .filter((it) => {
      const k = it.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .slice(0, 70);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => b.date - a.date);
  return { items: fresh, trends };
}

/* ── Talking to the site ──────────────────────────────────────────────── */

async function site(path, body) {
  const res = await fetch(`${SITE}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(60_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${res.status} ${json.message ?? ''}`);
  return json;
}

/* ── Writing ──────────────────────────────────────────────────────────── */

const RULES = `Accuracy rules, no exceptions:
- Use ONLY facts stated in the material you are given. Never add names, numbers, dates, quotes or details that are not there.
- Attribute: say who reported it ("according to Pulse Nigeria", "X said on Instagram").
- Allegations stay allegations ("reportedly", "alleged"). Never state as fact that a named person did something wrong.
- No insults, body shaming, or mocking anyone's appearance, religion, ethnicity or family.

Caption structure (the first paragraph also becomes the headline of the post on talkglitz.media):
- First paragraph: ONE short headline sentence, 50–90 characters, that says the news on its own (who + what).
  No emojis, hashtags or quotes in it. Then a blank line.
- Then short paragraphs with the details and attribution.
- Style: lively, warm, Naija-flavoured but clear English (light pidgin is fine, e.g. "e choke"),
  a few fitting emojis after the first paragraph.
- Do NOT ask readers to comment, share, tag friends, like or follow, and do not end with a question to the audience
  ("What do you think?", "Drop your thoughts", "Let us know in the comments"). End on a fact or a punchy line.`;

const SYSTEM = `You are the social desk editor at TalkGlitz, a Nigerian entertainment and pop culture brand on Instagram (@talkglitz).
You pick the most buzzworthy stories from a list of fresh headlines and write Instagram posts for them.

ONLY pick stories with high viral potential: the kind Nigerian Instagram will share, argue about in the comments and screenshot.
Topics: celebrities and their relationships, beefs and clap-backs, Afrobeats releases and milestones, Nollywood and box office,
reality TV (BBNaija), viral skits and videos, fashion and owambe moments, Nigerian sport stars.

Score each candidate's viral potential from 1 to 10 using the evidence given:
- strong signals: covered by several outlets, matches a trending Google search, a top-tier celebrity (Davido, Wizkid, Burna Boy,
  Tiwa Savage, Rema, Asake, Funke Akindele, BBNaija stars and the like), a surprising twist, drama or a big number,
  a first/record, a moment people will want to react to.
- weak signals: one outlet only, minor names, routine announcements, press releases, events listings, generic lifestyle tips.
Only stories that score 8 or more are worth writing up. Most hours, nothing will qualify, and that is expected.

Skip hard politics, crime with private victims, deaths of private people, medical claims,
and anything that is only a rumour from an unnamed source.

${RULES}
- Length here: 60–140 words. (A fuller version is written afterwards from the whole article.)

Return JSON only: {"drafts":[{
  "index": <number of the item you used>,
  "cardText": "headline for the image, max 70 characters, punchy, factual, no hashtags or emojis",
  "caption": "the Instagram caption (no hashtags in it)",
  "hashtags": ["6 to 10 relevant hashtags without #, mixing specific names and broad tags like NaijaEntertainment"],
  "category": "one or two words, e.g. Music, Celebrity, Nollywood, Reality TV, Style, Sport, Viral",
  "whyHot": "one sentence for the editor citing the evidence (outlets, trend, star power) for why this will spread",
  "viralScore": <whole number 1-10>,
  "isVideo": true if the story is mainly about a video, clip, music video, trailer or viral skit, otherwise false
}]}
When two stories are equally good, prefer one marked (has picture), then one marked (full article).
Write at most {{MAX}} drafts. Be selective: the page posts at most 8 stories a day, often fewer, so only pick a story that is genuinely strong and new.
If nothing is clearly worth posting, return {"drafts":[]}. Returning nothing is a good outcome.`;

const FULL = `You are the social desk editor at TalkGlitz, a Nigerian entertainment and pop culture brand on Instagram (@talkglitz).
You get one news article. Write the Instagram post that fully summarises it, so a follower knows the whole story
without opening the link.

Coverage: include EVERY material fact in the article: who, what, when, where, how and why; names and roles; numbers, prices,
dates, titles of songs, films, shows and features; the direct quotes that matter (short, in quotation marks, attributed);
what happened before and what happens next; reactions the article reports. Leave out only navigation text, adverts,
unrelated "read also" links and repetition. Do not pad.

${RULES}
- Length: as long as the article needs, usually 120–260 words, never more than 1,500 characters.

Return JSON only: {
  "cardText": "headline for the image, max 70 characters, punchy, factual, no hashtags or emojis",
  "caption": "the Instagram caption (no hashtags in it)",
  "hashtags": ["6 to 10 relevant hashtags without #"],
  "category": "one or two words",
  "isVideo": true or false
}`;

// Safety net for the rules above: drop a closing "comment below"-style line, and make
// sure the first paragraph is short enough to be the website headline.
const ENGAGEMENT =
  /\b(comment|comments|let us know|tell us|drop (your|a)|share (your|this)|tag (a|your)|sound off|thoughts\??|what do you think|who else|are you (excited|ready)|would you|do you)\b/i;
function tidyCaption(caption = '') {
  let paras = String(caption)
    .replace(/\r/g, '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  while (paras.length > 1) {
    const last = paras[paras.length - 1];
    const lines = last.split('\n');
    const tail = lines[lines.length - 1];
    if (ENGAGEMENT.test(tail) && (/\?\s*\S{0,6}$/u.test(tail) || /comment|let us know|drop|tag|share/i.test(tail))) {
      lines.pop();
      if (lines.length) paras[paras.length - 1] = lines.join('\n');
      else paras.pop();
    } else break;
  }
  if (paras[0] && paras[0].length > 100) {
    const m = paras[0].match(/^(.{30,100}?[.!?…])\s+(.+)$/su);
    if (m) paras.splice(0, 1, m[1], m[2]);
  }
  return paras.join('\n\n');
}

// ── Buzz signals ─────────────────────────────────────────────────────────
// How many different outlets are running the same story, and whether it matches
// what Nigeria is searching for on Google right now. Used to rank candidates and
// shown to the model, so it judges virality from evidence, not just the headline.
const STOP = new Set(
  'the and for with from that this has have had his her its their they them she him are was were will been into over after about says said new just more than then what when who how why not but you your our out off all can one two three ago year years week day days time today reveals reacts shares'.split(
    ' ',
  ),
);
const words = (t) =>
  new Set(
    String(t)
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOP.has(w)),
  );
function addSignals(fresh, all, trends) {
  const keys = all.map((it) => ({ src: it.source, w: words(it.title) }));
  const trendWords = trends.map((t) => words(t));
  for (const it of fresh) {
    const w = words(it.title);
    const outlets = new Set([it.source]);
    for (const k of keys) {
      let shared = 0;
      for (const x of w) if (k.w.has(x)) shared++;
      if (shared >= 3 && shared / Math.max(1, Math.min(w.size, k.w.size)) >= 0.5) outlets.add(k.src);
    }
    it.outlets = outlets.size;
    it.trend = trends.find((t, i) => [...trendWords[i]].length && [...trendWords[i]].every((x) => w.has(x))) || '';
    it.buzz = (it.outlets - 1) * 2 + (it.trend ? 4 : 0) + (it.image ? 1 : 0);
  }
  // Strongest signals first; newest breaks ties.
  return fresh.sort((a, b) => b.buzz - a.buzz || b.date - a.date);
}

async function write(items, trends, covered = []) {
  const list = items
    .slice(0, 30)
    .map((it, i) => {
      const full = !/news\.google\.com/.test(it.link) || it.content ? ' (full article)' : '';
      const buzz = [
        it.outlets > 1 ? `covered by ${it.outlets} outlets` : 'one outlet',
        it.trend ? `matches trending search "${it.trend}"` : '',
      ]
        .filter(Boolean)
        .join(', ');
      return `[${i}] ${it.title}${it.image ? ' (has picture)' : ''}${full}\n    source: ${it.source} · signals: ${buzz}\n    ${it.summary.slice(0, 350)}`;
    })
    .join('\n');
  const done = covered.length
    ? `\n\nAlready covered in the last two days (do NOT pick these stories again, even from another outlet, unless there is a genuinely new development):\n${covered.map((c) => `- ${c}`).join('\n')}`
    : '';
  const user = `What Nigeria is searching for right now: ${trends.join(', ') || 'unknown'}${done}\n\nFresh headlines:\n${list}`;
  const parsed = await gemini(SYSTEM.replace('{{MAX}}', String(maxDrafts)), user);
  return Array.isArray(parsed) ? parsed : (parsed.drafts ?? parsed.posts ?? []);
}

/** Rewrites one picked draft from the whole article, so nothing in the story is left out. */
async function writeFull(item, text) {
  const user = `Source: ${item.source}\nLink: ${item.link}\nHeadline: ${item.title}\n\nArticle:\n${text}`;
  const out = await gemini(FULL, user);
  return out && typeof out.caption === 'string' && out.caption.length > 80 ? out : null;
}

async function gemini(system, user) {
  let lastErr;
  for (const model of MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': GEMINI_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.6 },
        }),
        signal: AbortSignal.timeout(50_000),
      });
      const text = await res.text();
      let json = {};
      try {
        json = JSON.parse(text);
      } catch {}
      const content = (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
      if (!res.ok || !content) {
        throw new Error(`${res.status} ${(json.error?.message ?? text).slice(0, 300).replace(/\s+/g, ' ')}`);
      }
      let parsed = {};
      try {
        parsed = JSON.parse(content.replace(/^```(?:json)?|```$/g, '').trim());
      } catch {
        log(`  ${model} returned text that isn't JSON: ${content.slice(0, 300)}`);
      }
      log(`  answered by ${model}`);
      return parsed;
    } catch (e) {
      lastErr = e;
      log(`  ${model} failed: ${e.message}`);
    }
  }
  throw lastErr;
}

/* ── Run ──────────────────────────────────────────────────────────────── */

// Ask the site how many drafts it will accept right now (paused / daily limit / spacing).
const { allowance = { allowed: DRAFTS_PER_RUN } } = await site('/api/studio/filter', { urls: [] });
const maxDrafts = Math.min(DRAFTS_PER_RUN, allowance.allowed ?? 0);
if (maxDrafts <= 0) {
  log(`No new drafts this run: ${allowance.reason ?? 'limit reached'}. Posting anything scheduled.`);
  const due = await site('/api/studio/publish-due');
  log(`Posted ${due.results?.filter((r) => r.ok).length ?? 0} scheduled drafts`);
  log('Done');
  process.exit(0);
}
log(`Allowed ${maxDrafts} new draft(s) this run (${allowance.usedLast24h ?? 0} in the last 24h)`);
log('Gathering stories');
const { items, trends } = await gather();
log(`${items.length} fresh items`);

let added = 0;
if (items.length) {
  const { unseen, covered = [] } = await site('/api/studio/filter', { urls: items.map((i) => i.link) });
  const fresh = addSignals(
    items.filter((i) => unseen.includes(i.link)),
    items,
    trends,
  );
  log(`${fresh.length} not seen before`);
  if (fresh.length) {
    // If the writer is down this hour, leave the links unseen so the next run can try them,
    // and still post anything already approved below.
    const raw = await write(fresh, trends, covered).catch((e) => {
      log(`Writer unavailable this run: ${e.message}`);
      return null;
    });
    if (raw) {
      const valid = raw.filter((d) => Number.isInteger(d.index) && fresh[d.index]);
      for (const d of valid) log(`  candidate ${d.viralScore ?? '?'}/10: ${fresh[d.index].title.slice(0, 70)}`);
      // Only clearly viral stories make it to the Studio.
      const picked = valid.filter((d) => Number(d.viralScore) >= MIN_VIRAL).slice(0, maxDrafts);
      if (valid.length && !picked.length) log(`Nothing scored ${MIN_VIRAL}+ this hour, so no draft.`);
      log(`Picked ${picked.length} stories`);
      const drafts = [];
      for (const d of picked) {
        const item = fresh[d.index];
        const page = await articlePage(item.link);
        const text = (page.text?.length ?? 0) > (item.content?.length ?? 0) ? page.text : item.content;
        let w = d;
        if (text && text.length > 400) {
          const full = await writeFull(item, text).catch((e) => {
            log(`  full write failed: ${e.message}`);
            return null;
          });
          if (full) w = { ...d, ...full, whyHot: d.whyHot };
          log(`  ${item.title.slice(0, 60)}: ${full ? `written from the full article (${text.length} chars)` : 'kept the short version'}`);
        } else
          log(
            `  ${item.title.slice(0, 60)}: no article text found${page.url ? '' : /news\.google/.test(item.link) ? ' (Google News link not resolved)' : ''}, kept the short version`,
          );
        const image = item.image || page.image || '';
        drafts.push({
          cardText: w.cardText,
          caption: tidyCaption(w.caption),
          hashtags: w.hashtags,
          category: w.category,
          whyHot: w.whyHot,
          sources: [{ name: item.source, url: page.url || item.link }],
          image: image || undefined,
          imageCredit: image ? page.site || item.source : undefined,
          videoUrl: w.isVideo && page.video ? page.video : undefined,
        });
      }
      log(
        `Pictures found for ${drafts.filter((d) => d.image).length} of ${drafts.length}; video links for ${drafts.filter((d) => d.videoUrl).length}`,
      );
      const res = await site('/api/studio/ingest', { drafts, seen: fresh.slice(0, 30).map((i) => i.link) });
      added = res.added;
      if (res.duplicates) log(`Dropped ${res.duplicates} as repeats of stories already drafted`);
      if (res.overLimit) log(`Site refused ${res.overLimit} over the limit: ${res.limitReason ?? ''}`);
    }
  }
}
log(`Sent ${added} drafts to the Studio`);

const due = await site('/api/studio/publish-due');
for (const r of due.results ?? []) log(r.ok ? `Posted ${r.id}` : `Could not post ${r.id}: ${r.error}`);
log('Done');
