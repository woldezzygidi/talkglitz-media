// Shared pieces for the newsroom (newsroom.mjs): reading news feeds and article
// pages, buzz signals, and calling Google Gemini. Copied from the Studio's
// collect.mjs (the Instagram drafting job), which still has its own copy.

export const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

/* ── Reading feeds (RSS 2.0 and Atom, no dependencies) ─────────────────── */

export const decode = (s = '') =>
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
export const tag = (xml, name) => xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'))?.[1] ?? '';

export function parseFeed(xml, fallbackSource) {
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
export function articleFromHtml(html = '') {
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

/** "Brand Icon Image - Latest Brand, Tech and Business News" → "Brand Icon Image". */
export const shortSite = (name = '') => {
  const n = name.split(/\s+[-|–—:]\s+/)[0].trim().slice(0, 60);
  return /\b(icon|logo|image|favicon|home ?page)\b/i.test(n) ? '' : n;
};

/** The owner named in a photo caption ("Photo: X", "Credit: X", "Image: X / Getty", "© X", "(Instagram/davido)"). */
export function photoCredit(caption = '') {
  const m =
    caption.match(/(?:photo|image|picture|pic|credit|courtesy|source)s?\s*(?:credit)?\s*[:\-–]\s*([^|\n]{2,80})/i) ||
    caption.match(/©\s*([^|\n]{2,80})/) ||
    caption.match(/\(((?:instagram|x|twitter|facebook)\s*\/\s*@?[\w.]{2,40})\)/i);
  return m ? m[1].replace(/[.)\s]+$/, '').trim() : '';
}

/** From the article page: its social-preview picture, site name, any video it embeds, and the article text. */
export async function articlePage(url) {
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
    // Posts the article embeds from Instagram, X, YouTube and TikTok: the people's own posts,
    // which the newsroom can embed (officially, with credit) instead of copying photos.
    const embeds = [
      ...new Set(
        [
          ...[...html.matchAll(/https:\/\/(?:www\.)?instagram\.com\/(?:p|reel|tv)\/[\w-]{5,}/gi)].map((m) => `${m[0].replace('instagram.com', 'www.instagram.com').replace('www.www.', 'www.')}/`),
          ...[...html.matchAll(/https:\/\/(?:www\.|mobile\.)?(?:twitter|x)\.com\/\w{1,15}\/status\/\d{5,25}/gi)].map((m) => m[0].replace(/(?:www\.|mobile\.)?(?:twitter|x)\.com/, 'x.com')),
          ...[...html.matchAll(/(?:youtube\.com\/embed\/|youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})/gi)].map((m) => `https://www.youtube.com/watch?v=${m[1]}`),
          ...[...html.matchAll(/https:\/\/www\.tiktok\.com\/@[\w.]+\/video\/\d+/gi)].map((m) => m[0]),
        ].filter((u) => !/instagram\.com\/(?:p|reel)\/(?:embed|explore)/i.test(u)),
      ),
    ].slice(0, 6);
    // Photos in the article with the credit printed under them (figcaption / "Photo: …").
    // A photo whose owner isn't stated is never used: it can't be credited.
    const photos = [];
    for (const f of html.matchAll(/<figure[\s\S]*?<\/figure>/gi)) {
      const src = (f[0].match(/<img[^>]+(?:data-src|data-lazy-src|src)=["'](https:[^"']+)["']/i)?.[1] ?? '').replace(/&amp;/g, '&');
      const cap = decode(f[0].match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/i)?.[1] ?? '');
      const credit = photoCredit(cap);
      if (src && credit && !/logo|icon|avatar|gravatar|banner|ads?\//i.test(src)) photos.push({ src, caption: cap.slice(0, 300), credit });
    }
    return { url, title: decode(meta('og:title') || ''), image: /^https:\/\//.test(image) ? image : '', site: shortSite(site), video, embeds, photos: photos.slice(0, 6), text: articleFromHtml(html) };
  } catch {
    return {};
  }
}

const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export async function get(url, { browser = false } = {}) {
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
export async function resolveGoogleNews(url) {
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

export async function gather(cfg, MAX_AGE_H = 18) {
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

// ── Buzz signals ─────────────────────────────────────────────────────────
// How many different outlets are running the same story, and whether it matches
// what Nigeria is searching for on Google right now. Used to rank candidates and
// shown to the model, so it judges virality from evidence, not just the headline.
const STOP = new Set(
  'the and for with from that this has have had his her its their they them she him are was were will been into over after about says said new just more than then what when who how why not but you your our out off all can one two three ago year years week day days time today reveals reacts shares'.split(
    ' ',
  ),
);
export const words = (t) =>
  new Set(
    String(t)
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOP.has(w)),
  );
export function addSignals(fresh, all, trends) {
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

export async function gemini(system, user, { key = process.env.GEMINI_API_KEY, models = (process.env.NEWSROOM_MODELS || 'gemini-3.5-flash,gemini-3.8-flash,gemini-3.5-flash-lite').split(',').map((s) => s.trim()), temperature = 0.6 } = {}) {
  let lastErr;
  for (const model of models) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { responseMimeType: 'application/json', temperature },
        }),
        signal: AbortSignal.timeout(120_000),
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


/** Every outlet Google News has on a story (last few days), as feed items. */
export async function coverage(title) {
  const key = [...words(title)].slice(0, 7).join(' ');
  if (!key) return [];
  try {
    const xml = await get(`https://news.google.com/rss/search?q=${encodeURIComponent(`${key} when:4d`)}&hl=en-NG&gl=NG&ceid=NG:en`);
    return parseFeed(xml, 'Google News').slice(0, 20);
  } catch {
    return [];
  }
}

/** Background on a person/band/club from Wikipedia (the article's intro), or null. */
export async function wikipedia(name) {
  try {
    const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name.replace(/ /g, '_'))}?redirect=true`, {
      headers: { 'User-Agent': 'TalkGlitzNewsroom/1.0 (https://talkglitz.media)' },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    if (j.type !== 'standard' || !j.extract) return null;
    return { name: `Wikipedia: ${j.title}`, url: j.content_urls?.desktop?.page ?? '', text: j.extract };
  } catch {
    return null;
  }
}

/**
 * Looks at a picture with Gemini and says whether it may illustrate the story:
 * shows what the story is about, has no watermark/logo/brand/text overlay,
 * isn't a collage or graphic, and doesn't look AI-made.
 */
export async function checkImage(url, story, label = '', { key = process.env.GEMINI_API_KEY, models = (process.env.VISION_MODELS || 'gemini-3.5-flash,gemini-3.8-flash,gemini-3.5-flash,gemini-3.8-flash,gemini-3.5-flash-lite').split(',').map((s) => s.trim()) } = {}) {
  let bytes, mime;
  if (Buffer.isBuffer(url)) { bytes = url; mime = 'image/jpeg'; } // a panel cut from a stacked picture
  else try {
    const r = await fetch(url, { headers: { 'User-Agent': BROWSER_UA }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) return { ok: false, reason: `download ${r.status}` };
    mime = (r.headers.get('content-type') || 'image/jpeg').split(';')[0];
    if (!/^image\/(jpeg|png|webp)$/.test(mime)) return { ok: false, reason: `not a photo (${mime})` };
    bytes = Buffer.from(await r.arrayBuffer());
    if (bytes.length < 8000) return { ok: false, reason: 'too small' };
  } catch (e) {
    return { ok: false, reason: `download failed: ${e.message}` };
  }
  let lastError = '';
  const prompt = `You check pictures for a news site. The story: "${story}".
This picture is labelled: "${label || 'unknown'}" (where it came from tells us who it shows; do not try to recognise faces).
Answer JSON only:
{"fits": true if it is a real photograph that fits the label and the story: the person/people, their performance, event,
 artwork or place. false if it plainly contradicts the label (e.g. label is one woman but it shows a group of men, or it is
 an object, a product, a generic scene, a meme),
"watermarkOrLogo": true if there is ANY watermark, logo, website or brand name, channel bug, or "©/credit" text burned into the picture
 (a brand on someone's clothing or a stage backdrop is fine),
"textOverlay": true if headline text, captions, quotes or graphics are overlaid,
"collageOrGraphic": true if it is a collage, side-by-side split, poster, flyer, album cover, screenshot or designed graphic rather than one photograph,
"aiGenerated": true if it looks AI-generated, illustrated or heavily filtered,
"markText": "the exact text of any watermark/logo/signature on the picture, or empty",
"markIsPersonName": true if the ONLY mark is a person's name or signature (a photographer crediting their work), not a brand, website, blog, channel or company,
"faceCut": true if the main person's face is cut off by the edge of the picture (forehead/eyes/mouth missing),
"showsChild": true if any child or baby (under about 16) is visible anywhere in the picture,
"blurryOrLowQuality": true if the picture is blurry, out of focus, pixelated, heavily compressed, a low-resolution screenshot or a soft video still,
"bettingBrand": true if any sports-betting, gambling or lottery brand or logo is visible (on a backdrop, shirt or banner),
"who": "what is shown, briefly",
"reason": "one short sentence"}`;
  for (const model of models) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mime, data: bytes.toString('base64') } }, { text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0 },
        }),
        signal: AbortSignal.timeout(60000),
      });
      const j = await res.json();
      const text = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
      if (!res.ok || !text) throw new Error(`${model} ${res.status} ${j.error?.message?.slice(0, 80) ?? j.candidates?.[0]?.finishReason ?? ''}`);
      const v = JSON.parse(text.replace(/^```(?:json)?|```$/g, '').trim());
      const ok = v.fits === true && !v.faceCut && !v.showsChild && !v.blurryOrLowQuality && !v.bettingBrand && (!v.watermarkOrLogo || (v.markIsPersonName === true && !!v.markText)) && !v.textOverlay && !v.collageOrGraphic && !v.aiGenerated;
      if (!ok && v.collageOrGraphic && !Buffer.isBuffer(url) && !v.watermarkOrLogo && !v.textOverlay) {
        // Stills stacked into one picture: check each panel on its own and keep the first good one.
        for (const panel of (await splitStack(bytes).catch(() => [])).slice(0, 3)) {
          const pv = await checkImage(panel, story, label, { key, models });
          if (pv.ok) return { ...pv, reason: 'passed (one panel of a stacked picture)' };
        }
      }
      const flags = ['watermarkOrLogo', 'textOverlay', 'collageOrGraphic', 'aiGenerated', 'faceCut', 'showsChild', 'blurryOrLowQuality', 'bettingBrand'].filter((k) => v[k]).join(', ');
      // A photographer's own signature on the picture: allowed, and they get the credit.
      const signedBy = v.watermarkOrLogo && v.markIsPersonName ? String(v.markText).replace(/^(©|photo:?|by)\s*/i, '').trim().replace(/\b\w/g, (c) => c.toUpperCase()) : '';
      return { ok, bytes, mime, verdict: v, signedBy, reason: ok ? `passed${signedBy ? ` (signed by ${signedBy})` : ''}` : `${v.reason || 'failed the picture rules'}${flags ? ` [${flags}]` : ''}` };
    } catch (e) {
      lastError = e.message;
      await new Promise((r) => setTimeout(r, 8000)); // busy: wait, then the next model
    }
  }
  return { ok: false, reason: `picture check unavailable (${lastError})` };
}

/** The words shown in a picture (a chart, flyer or screenshot), transcribed by Gemini, or ''. */
export async function readImageText(url, { key = process.env.GEMINI_API_KEY } = {}) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': BROWSER_UA }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) return '';
    const mime = (r.headers.get('content-type') || 'image/jpeg').split(';')[0];
    const data = Buffer.from(await r.arrayBuffer()).toString('base64');
    for (const model of ['gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite']) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mime, data } }, { text: 'Transcribe all readable text in this picture exactly, in reading order, as one line separated by " / ". Then, after " || ", one short sentence describing what the picture shows. No other words.' }] }], generationConfig: { temperature: 0 } }),
        signal: AbortSignal.timeout(60000),
      }).catch(() => null);
      const j = await res?.json().catch(() => null);
      const t = (j?.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
      if (t) return t.slice(0, 1200);
      await new Promise((r2) => setTimeout(r2, 5000));
    }
  } catch {
    /* none */
  }
  return '';
}

/**
 * A tall picture made of stills stacked on top of each other (common in film promo posts):
 * finds the hard horizontal seams and returns each panel as its own JPEG, or [] if it isn't one.
 */
export async function splitStack(bytes) {
  const sharp = (await import('sharp')).default;
  const img = sharp(bytes).rotate();
  const { width = 0, height = 0 } = await img.metadata();
  if (!width || height < width * 0.9) return [];
  const W = 200;
  const H = Math.round((height / width) * W);
  const { data } = await img.clone().resize(W, H).greyscale().raw().toBuffer({ resolveWithObject: true });
  const diff = [];
  for (let y = 1; y < H; y++) {
    let d = 0;
    for (let x = 0; x < W; x++) d += Math.abs(data[y * W + x] - data[(y - 1) * W + x]);
    diff.push({ y, d: d / W });
  }
  const sorted = diff.map((r) => r.d).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || 1;
  // Seams: rows far sharper than normal, at least 15% of the height apart.
  const seams = [];
  for (const r of [...diff].sort((a, b) => b.d - a.d)) {
    if (r.d < median * 6 || r.d < 20) break;
    if (r.y < H * 0.15 || r.y > H * 0.85 || seams.some((s) => Math.abs(s - r.y) < H * 0.15)) continue;
    seams.push(r.y);
    if (seams.length >= 3) break;
  }
  if (!seams.length) return [];
  const cuts = [0, ...seams.sort((a, b) => a - b).map((y) => Math.round((y / H) * height)), height];
  const panels = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const top = cuts[i] + 2;
    const h = cuts[i + 1] - cuts[i] - 4;
    if (h < width * 0.3) continue;
    panels.push(await sharp(bytes).rotate().extract({ left: 0, top, width, height: h }).jpeg({ quality: 90 }).toBuffer());
  }
  return panels.length >= 2 ? panels : [];
}
