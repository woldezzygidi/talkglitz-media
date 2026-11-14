// The hourly story finder. Runs on GitHub Actions (see .github/workflows/studio.yml).
//
// 1. Reads Nigerian entertainment news feeds, Google News searches and Google Trends.
// 2. Asks talkglitz.media which links are new.
// 3. Has an AI model (GitHub Models, free with the repo's own token) pick the most
//    buzzworthy few and write TalkGlitz-style drafts using only the facts given.
// 4. Sends the drafts to the Studio for a person to review, and asks the site to
//    post anything approved whose time has come.
//
// Needs: STUDIO_SECRET, SITE_URL, GITHUB_TOKEN (with models: read).

import { readFileSync } from 'node:fs';

const SITE = (process.env.SITE_URL || 'https://talkglitz.media').replace(/\/+$/, '');
const SECRET = process.env.STUDIO_SECRET;
const GH_TOKEN = process.env.GITHUB_TOKEN;
const MODELS = (process.env.STUDIO_MODELS || 'openai/gpt-4.1-mini,openai/gpt-4o-mini').split(',').map((s) => s.trim());
const DRAFTS_PER_RUN = Number(process.env.DRAFTS_PER_RUN || 3);
const MAX_AGE_H = 18;

if (!SECRET) throw new Error('STUDIO_SECRET is not set.');
const cfg = JSON.parse(readFileSync(new URL('./sources.json', import.meta.url)));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

/* ── Reading feeds (RSS 2.0 and Atom, no dependencies) ─────────────────── */

const decode = (s = '') =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#8217;|&rsquo;/g, '’').replace(/&#8216;|&lsquo;/g, '‘')
    .replace(/&#8220;|&ldquo;/g, '“').replace(/&#8221;|&rdquo;/g, '”').replace(/&#8211;|&ndash;/g, '–').replace(/&#8212;|&mdash;/g, '—')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ').trim();
const tag = (xml, name) => xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'))?.[1] ?? '';

function parseFeed(xml, fallbackSource) {
  const items = [];
  for (const block of xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) ?? []) {
    const title = decode(tag(block, 'title'));
    let link = decode(tag(block, 'link'));
    if (!link) link = block.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? '';
    const date = Date.parse(decode(tag(block, 'pubDate') || tag(block, 'published') || tag(block, 'updated') || tag(block, 'dc:date')));
    const summary = decode(tag(block, 'description') || tag(block, 'summary') || tag(block, 'content:encoded')).slice(0, 600);
    const source = decode(tag(block, 'source')) || fallbackSource;
    if (title && /^https?:\/\//.test(link)) items.push({ title, link, date: Number.isFinite(date) ? date : Date.now(), summary, source });
  }
  return items;
}

async function get(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TalkGlitzStudio/1.0; +https://talkglitz.media/about)' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.text();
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
    trends = (xml.match(/<item>[\s\S]*?<\/item>/g) ?? []).map((b) => decode(tag(b, 'title'))).filter(Boolean).slice(0, 25);
    log(`  Google Trends          ${trends.length} searches`);
  } catch (e) {
    log(`  Google Trends          skipped (${e.message})`);
  }

  const cutoff = Date.now() - MAX_AGE_H * 3600_000;
  const seen = new Set();
  const fresh = items
    .filter((it) => it.date >= cutoff)
    .filter((it) => {
      const k = it.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').slice(0, 70);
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

const SYSTEM = `You are the social desk editor at TalkGlitz, a Nigerian entertainment and pop culture brand on Instagram (@talkglitz).
You pick the most buzzworthy stories from a list of fresh headlines and write Instagram posts for them.

Choose stories Nigerian Instagram audiences will talk about: celebrities, Afrobeats and music releases, Nollywood and box office,
reality TV (BBNaija), skits and viral moments, fashion and owambe culture, Nigerian sport stars. Prefer stories several outlets cover,
or that match what Nigeria is searching for. Skip hard politics, crime with private victims, deaths of private people, medical claims,
and anything that is only a rumour from an unnamed source.

Accuracy rules, no exceptions:
- Use ONLY facts stated in the item's title and summary. Never add names, numbers, dates, quotes or details that are not there.
- Attribute: say who reported it ("according to Pulse Nigeria", "X said on Instagram").
- Allegations stay allegations ("reportedly", "alleged"). Never state as fact that a named person did something wrong.
- No insults, body shaming, or mocking anyone's appearance, religion, ethnicity or family.

Style: lively, warm, Naija-flavoured but clear English (light pidgin is fine, e.g. "e choke"), 2–4 short paragraphs,
60–140 words, a few fitting emojis, and end with a question that invites comments.

Return JSON only: {"drafts":[{
  "index": <number of the item you used>,
  "cardText": "headline for the image, max 70 characters, punchy, factual, no hashtags or emojis",
  "caption": "the Instagram caption (no hashtags in it)",
  "hashtags": ["6 to 10 relevant hashtags without #, mixing specific names and broad tags like NaijaEntertainment"],
  "category": "one or two words, e.g. Music, Celebrity, Nollywood, Reality TV, Style, Sport, Viral",
  "whyHot": "one sentence for the editor on why this will do well"
}]}
Write at most ${DRAFTS_PER_RUN} drafts. If nothing is worth posting, return {"drafts":[]}.`;

async function write(items, trends) {
  const list = items.slice(0, 30).map((it, i) => `[${i}] ${it.title}\n    source: ${it.source}\n    ${it.summary.slice(0, 350)}`).join('\n');
  const user = `What Nigeria is searching for right now: ${trends.join(', ') || 'unknown'}\n\nFresh headlines:\n${list}`;
  let lastErr;
  for (const model of MODELS) {
    try {
      const res = await fetch('https://models.github.ai/inference/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${GH_TOKEN}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0.6,
          response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }],
        }),
        signal: AbortSignal.timeout(90_000),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`${model}: ${res.status} ${json.error?.message ?? JSON.stringify(json).slice(0, 200)}`);
      const content = json.choices?.[0]?.message?.content ?? '{}';
      const parsed = JSON.parse(content.replace(/^```(?:json)?|```$/g, '').trim());
      log(`Wrote ${parsed.drafts?.length ?? 0} drafts with ${model}`);
      return parsed.drafts ?? [];
    } catch (e) {
      lastErr = e;
      log(`  model ${model} failed: ${e.message}`);
    }
  }
  throw lastErr;
}

/* ── Run ──────────────────────────────────────────────────────────────── */

log('Gathering stories');
const { items, trends } = await gather();
log(`${items.length} fresh items`);

let added = 0;
if (items.length) {
  const { unseen } = await site('/api/studio/filter', { urls: items.map((i) => i.link) });
  const fresh = items.filter((i) => unseen.includes(i.link));
  log(`${fresh.length} not seen before`);
  if (fresh.length) {
    const raw = await write(fresh, trends);
    const drafts = raw
      .filter((d) => Number.isInteger(d.index) && fresh[d.index])
      .map((d) => ({
        cardText: d.cardText,
        caption: d.caption,
        hashtags: d.hashtags,
        category: d.category,
        whyHot: d.whyHot,
        sources: [{ name: fresh[d.index].source, url: fresh[d.index].link }],
      }));
    const res = await site('/api/studio/ingest', { drafts, seen: fresh.slice(0, 30).map((i) => i.link) });
    added = res.added;
  }
}
log(`Sent ${added} drafts to the Studio`);

const due = await site('/api/studio/publish-due');
for (const r of due.results ?? []) log(r.ok ? `Posted ${r.id}` : `Could not post ${r.id}: ${r.error}`);
log('Done');
