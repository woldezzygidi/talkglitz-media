// Builds archive.talkglitz.media: every old WordPress article at its original
// address, plus the category, tag, author, date and page listings WordPress
// had. Plain Node, no dependencies. Run with `node build.mjs`; output in dist/.

import { gunzipSync } from 'node:zlib';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { enrich, MEDIA_SCRIPT } from './src/media.mjs';
import { adCard, adsFor, insertAfterParagraph } from './src/ads.mjs';

// MGID native ads (site 625925): in-article, under-article and smart (infinite scroll) widgets.
const MG = (id) => `<div class="mg-slot"><div data-type="_mgwidget" data-widget-id="${id}"></div>\n<script>(function(w,q){w[q]=w[q]||[];w[q].push(["_mgc.load"])})(window,"_mgq");</script></div>`;

const SITE = 'https://archive.talkglitz.media';
const MAIN = 'https://talkglitz.media';
const IG = 'https://www.instagram.com/talkglitz/';
const PER_PAGE = 20;
const OUT = 'dist';

const started = Date.now();
const meta = JSON.parse(readFileSync('data/meta.json', 'utf8'));
const posts = readdirSync('data')
  .filter((f) => /^posts-\d+\.json\.gz$/.test(f))
  .flatMap((f) => JSON.parse(gunzipSync(readFileSync(join('data', f))).toString('utf8')))
  .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0)); // newest first

// Safety net: a headline is plain text, never markup.
for (const p of posts) p.t = p.t.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// Videos and social posts still online (made by tools/media-check.mjs).
// Original lead photos from the WordPress uploads ([file, caption, alt]), served from
// img.talkglitz.media. Only photos listed in photos-live.txt (actually uploaded) are used.
const IMG = 'https://img.talkglitz.media';
const photoLive = existsSync('data/photos-live.txt') ? new Set(readFileSync('data/photos-live.txt', 'utf8').split('\n')) : new Set();
const photos = existsSync('data/photos.json') ? JSON.parse(readFileSync('data/photos.json', 'utf8')) : {};
const photoOf = (slug) => { const x = photos[slug]; return x && photoLive.has(`${x[0]}.webp`) ? { src: `${IMG}/${x[0].split('/').map(encodeURIComponent).join('/')}.webp`, caption: x[1], alt: x[2] } : null; };
// Freely licensed photos of a story's subject from Wikimedia Commons, for stories whose
// own photo is lost (made by tools/commons-match.mjs, only used once approved into data/).
const commons = existsSync('data/commons.json') ? JSON.parse(readFileSync('data/commons.json', 'utf8')) : {};
const commonsOf = (slug) => {
  const c = commons[slug];
  if (!c) return null;
  const licence = c.licenceUrl ? `<a href="${esc(c.licenceUrl)}" rel="noopener license" target="_blank">${esc(c.licence)}</a>` : esc(c.licence);
  return {
    src: c.src.split('?')[0],
    alt: c.who,
    credit: `${esc(c.who)}. Photo: <a href="${esc(c.page)}" rel="noopener" target="_blank">${esc(c.by)} / Wikimedia Commons</a>, ${licence}`,
  };
};
const media = existsSync('data/media.json') ? JSON.parse(readFileSync('data/media.json', 'utf8')) : null;
const index = new Map(posts.map((p, i) => [p.s, i]));
let files = 0;

/* ── Helpers ──────────────────────────────────────────────────────────── */

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// Dates are stored in UTC; readers are in Lagos (UTC+1, no daylight saving).
const lagos = (iso) => new Date(Date.parse(iso) + 3600_000);
const longDate = (iso) => {
  const d = lagos(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
const shortDate = (iso) => {
  const d = lagos(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`;
};
const ym = (iso) => {
  const d = lagos(iso);
  return [String(d.getUTCFullYear()), String(d.getUTCMonth() + 1).padStart(2, '0')];
};

function write(path, html) {
  // Some WordPress slugs are stored percent-encoded (emoji). The file on disk needs the real characters.
  let fsPath = path;
  try {
    fsPath = decodeURIComponent(path);
  } catch {}
  const dir = join(OUT, fsPath);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
  files++;
}

/* ── Sections ─────────────────────────────────────────────────────────── */

const cats = meta.categories;
// WordPress nests child categories in the URL: /category/parent/child/.
function catPath(slug, seen = new Set()) {
  const c = cats[slug];
  if (!c || !c.parent || !cats[c.parent] || seen.has(slug)) return slug;
  seen.add(slug);
  return `${catPath(c.parent, seen)}/${slug}`;
}
const catName = (slug) => cats[slug]?.name ?? slug;
const tagName = (slug) => meta.tags[slug] ?? slug.replace(/-/g, ' ');
const authorName = (login) => meta.authors[login] ?? login;

// One of the logo's four TV colours per section, so every story is colour-coded.
const TV = ['green', 'yellow', 'red', 'blue'];
const catCount = new Map();
for (const p of posts) for (const c of p.c) catCount.set(c, (catCount.get(c) ?? 0) + 1);
const topCats = [...catCount.entries()].filter(([s]) => s !== 'uncategorized').sort((a, b) => b[1] - a[1]);
const colourOf = new Map(topCats.map(([s], i) => [s, TV[i % 4]]));
const primaryCat = (p) => p.c.filter((c) => c !== 'uncategorized').sort((a, b) => (catCount.get(b) ?? 0) - (catCount.get(a) ?? 0))[0] ?? p.c[0];
const tone = (p) => colourOf.get(primaryCat(p)) ?? 'red';

/* ── Shell ────────────────────────────────────────────────────────────── */

const CSS = readFileSync('src/style.css', 'utf8');
// One shared stylesheet, named by its content so browsers can cache it forever.
const CSS_FILE = `/style.${createHash('sha256').update(CSS).digest('hex').slice(0, 10)}.css`;
const navCats = topCats.slice(0, 9).map(([s]) => s);

function page({ path, title, description, body, canonical, jsonLd, robots, ogType = 'website', bodyClass = '', image = `${SITE}/og.png` }) {
  const url = `${SITE}${canonical ?? path}`;
  const fullTitle = title ? `${title} | TalkGlitz Archive` : 'TalkGlitz Archive: Nigerian entertainment, 2015–2026';
  return `<!doctype html>
<html lang="en-NG">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
${robots ? `<meta name="robots" content="${robots}">` : ''}
<meta property="og:site_name" content="TalkGlitz Archive">
<meta property="og:type" content="${ogType}">
<meta property="og:title" content="${esc(title || 'TalkGlitz Archive')}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@talkglitz">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#131313" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/fonts/bricolage-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${CSS_FILE}">
<script src="/consent.js" defer></script>
<script src="https://jsc.mgid.com/site/625925.js" async></script>
<script>addEventListener("DOMContentLoaded",function(){if(!window.ResizeObserver)return;document.querySelectorAll(".mg-slot").forEach(function(el){new ResizeObserver(function(){if(el.offsetHeight>40)el.setAttribute("data-filled","1")}).observe(el)})});</script>
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body class="${bodyClass}">
<a class="skip" href="#main">Skip to content</a>
<header class="mast">
  <div class="mast__bar wrap">
    <a class="mast__home" href="/" aria-label="TalkGlitz Archive home">
      <img src="/logo.webp" alt="" width="48" height="48">
      <span class="mast__name">TalkGlitz <span class="mast__arch">Archive</span></span>
    </a>
    <a class="btn btn--solid" href="${MAIN}">Today’s stories</a>
  </div>
  <nav class="mast__nav" aria-label="Sections">
    <ul class="mast__list">
      <li><a href="/">Latest</a></li>
      ${navCats.map((s) => `<li><a class="tv-${colourOf.get(s)}" href="/category/${catPath(s)}/">${esc(catName(s))}</a></li>`).join('\n      ')}
      <li><a href="/years/">By year</a></li>
      <li><a href="/search/">Search</a></li>
    </ul>
  </nav>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
  <div class="foot__inner wrap">
    <div class="foot__brand">
      <span class="foot__name">TalkGlitz <span class="mast__arch">Archive</span></span>
      <p>${posts.length.toLocaleString('en')} stories on Nigerian celebrities, music, film, politics and pop culture, published on TalkGlitz between 2015 and 2026. New stories now appear on <a href="${MAIN}">talkglitz.media</a> and on Instagram.</p>
    </div>
    <ul class="foot__links">
      <li><a href="${MAIN}">talkglitz.media</a></li>
      <li><a href="${IG}" rel="noopener" target="_blank">Instagram</a></li>
      <li><a href="/years/">Browse by year</a></li>
      <li><a href="/search/">Search the archive</a></li>
      <li><a href="${MAIN}/contact">Contact us</a></li>
      <li><a href="${MAIN}/privacy">Privacy policy</a></li>
      <li><a href="${MAIN}/cookies">Cookie policy</a></li>
      <li><a href="#cookie-settings" data-cookie-settings>Cookie settings</a></li>
    </ul>
    <p class="foot__fine">© ${new Date().getUTCFullYear()} TalkGlitz Media.</p>
  </div>
</footer>
</body>
</html>`;
}

/* ── Pieces ───────────────────────────────────────────────────────────── */

const catLink = (s) => `<a class="kicker tv-${colourOf.get(s) ?? 'red'}" href="/category/${catPath(s)}/">${esc(catName(s))}</a>`;

function card(p, { lead = false } = {}) {
  const c = primaryCat(p);
  return `<article class="card tv-${tone(p)}${lead ? ' card--lead' : ''}">
  ${c ? catLink(c) : ''}
  <h${lead ? 2 : 3} class="card__title"><a href="/${p.s}/">${esc(p.t)}</a></h${lead ? 2 : 3}>
  ${p.e ? `<p class="card__excerpt">${esc(p.e)}</p>` : ''}
  <p class="card__meta"><time datetime="${p.d}">${shortDate(p.d)}</time></p>
</article>`;
}

function pager(base, n, total) {
  if (total <= 1) return '';
  const href = (k) => (k === 1 ? `${base}` : `${base}page/${k}/`);
  const nums = new Set([1, 2, n - 1, n, n + 1, total - 1, total].filter((k) => k >= 1 && k <= total));
  const list = [...nums].sort((a, b) => a - b);
  let last = 0;
  const items = [];
  for (const k of list) {
    if (k - last > 1) items.push('<li class="pager__gap" aria-hidden="true">…</li>');
    items.push(k === n ? `<li><span aria-current="page">${k}</span></li>` : `<li><a href="${href(k)}">${k}</a></li>`);
    last = k;
  }
  return `<nav class="pager" aria-label="Pages">
  ${n > 1 ? `<a class="pager__step" rel="prev" href="${href(n - 1)}">Newer</a>` : '<span></span>'}
  <ol>${items.join('')}</ol>
  ${n < total ? `<a class="pager__step" rel="next" href="${href(n + 1)}">Older</a>` : '<span></span>'}
</nav>`;
}

/** A WordPress-style list: /base/, /base/page/2/, ... */
function listing({ base, list, heading, intro, description, kicker = '', tone: tn = '' }) {
  const total = Math.max(1, Math.ceil(list.length / PER_PAGE));
  for (let n = 1; n <= total; n++) {
    const slice = list.slice((n - 1) * PER_PAGE, n * PER_PAGE);
    const path = n === 1 ? base : `${base}page/${n}/`;
    const body = `<section class="wrap list">
  <header class="list__head${tn ? ` tv-${tn}` : ''}">
    ${kicker ? `<p class="list__kicker">${kicker}</p>` : ''}
    <h1 class="list__title">${esc(heading)}</h1>
    ${intro ? `<p class="list__intro">${intro}</p>` : ''}
    ${n > 1 ? `<p class="list__page">Page ${n} of ${total}</p>` : ''}
  </header>
  <div class="grid">
${slice.map((p) => card(p)).join('\n')}
  </div>
  ${pager(base, n, total)}
</section>`;
    write(path, page({ path, title: n > 1 ? `${heading}, page ${n}` : heading, description, body, robots: n > 1 ? 'noindex, follow' : '' }));
  }
}

/* ── Articles ─────────────────────────────────────────────────────────── */

const byCat = new Map();
const byTag = new Map();
const byAuthor = new Map();
const byMonth = new Map();
for (const p of posts) {
  for (const c of p.c) (byCat.get(c) ?? byCat.set(c, []).get(c)).push(p);
  for (const g of p.g) (byTag.get(g) ?? byTag.set(g, []).get(g)).push(p);
  (byAuthor.get(p.a) ?? byAuthor.set(p.a, []).get(p.a)).push(p);
  const key = ym(p.d).join('/');
  (byMonth.get(key) ?? byMonth.set(key, []).get(key)).push(p);
}

// Position of each post inside its primary section, for "more from" links.
const catPos = new Map();
for (const [c, list] of byCat) list.forEach((p, i) => catPos.set(`${c}|${p.s}`, i));

function related(p) {
  const c = primaryCat(p);
  const list = byCat.get(c) ?? [];
  const i = catPos.get(`${c}|${p.s}`) ?? 0;
  const near = [list[i - 2], list[i - 1], list[i + 1], list[i + 2]].filter(Boolean);
  return near.slice(0, 4);
}

for (let i = 0; i < posts.length; i++) {
  const p = posts[i];
  const newer = posts[i - 1];
  const older = posts[i + 1];
  const [y, m] = ym(p.d);
  const pc = primaryCat(p);
  const desc = p.e || p.t;
  const year = y;
  const more = related(p);
  const rich = enrich(p.h, media);
  const ytFirst = rich.used.has('yt') ? rich.html.match(/data-yt="([\w-]{11})"/)?.[1] : null;
  const photo = photoOf(p.s) ?? commonsOf(p.s);
  const image = photo ? photo.src : ytFirst ? `https://i.ytimg.com/vi/${ytFirst}/hqdefault.jpg` : `${SITE}/og.png`;
  const lead = photo ? `<figure class="lead">
<img src="${photo.src}" alt="${esc(photo.alt || p.t)}" decoding="async" fetchpriority="high">
${photo.credit ? `<figcaption>${photo.credit}</figcaption>` : photo.caption ? `<figcaption>${esc(photo.caption)}</figcaption>` : ''}
</figure>` : '';
  const minutes = Math.max(1, Math.round(p.w / 220));
  // Sponsored cards: one mid-story (long stories only), one at the end.
  const [midAd, endAd] = adsFor(p.s);
  const withMid = p.h ? insertAfterParagraph(rich.html, adCard(midAd, 'archive_mid')) : null;
  // MGID in-article goes after the 7th paragraph of long stories (well after our own card).
  const bodyHtml = (withMid ? insertAfterParagraph(withMid, MG(2162974), 7) : null) ?? withMid ?? rich.html;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: p.t.slice(0, 110),
    datePublished: p.d,
    dateModified: p.m,
    mainEntityOfPage: `${SITE}/${p.s}/`,
    url: `${SITE}/${p.s}/`,
    image: [image],
    articleSection: p.c.map(catName),
    keywords: p.g.map(tagName).join(', '),
    author: { '@type': 'Person', name: authorName(p.a), url: `${SITE}/author/${p.a}/` },
    publisher: { '@type': 'Organization', name: 'TalkGlitz Media', url: MAIN, logo: { '@type': 'ImageObject', url: `${SITE}/logo.webp` } },
  };

  const body = `<article class="story wrap tv-${tone(p)}">
  <header class="story__head">
    <p class="story__kickers">${p.c.filter((c) => c !== 'uncategorized').map(catLink).join('')}</p>
    <h1 class="story__title">${esc(p.t)}</h1>
    <p class="story__byline">By <a href="/author/${esc(p.a)}/">${esc(authorName(p.a))}</a><span class="dot" aria-hidden="true"></span><time datetime="${p.d}">${longDate(p.d)}</time><span class="dot" aria-hidden="true"></span>${minutes} min read</p>
    <a class="gfav-chip" href="https://www.google.com/preferences/favorites?q=talkglitz.media" target="_blank" rel="noopener" data-gfav="archive_byline" aria-label="Add TalkGlitz to your favourite sources on Google"><img class="gfav__g" src="${MAIN}/news/media/google-g.svg" alt="" width="18" height="18" decoding="async"><span>Add <strong>TalkGlitz</strong> on Google</span><span class="gfav-chip__star" aria-hidden="true">★</span></a>
  </header>
  ${lead}
  ${p.h ? `<div class="story__body">
${bodyHtml}
  </div>` : ''}
  ${MG(1462723)}
  ${adCard(withMid ? endAd : midAd, 'archive_end')}
  ${p.g.length ? `<ul class="tags" aria-label="Tags">${p.g.slice(0, 14).map((g) => `<li><a href="/tag/${g}/">${esc(tagName(g))}</a></li>`).join('')}</ul>` : ''}
  <aside class="gfav" aria-label="Follow us on Google"><a class="gfav__link" href="https://www.google.com/preferences/favorites?q=talkglitz.media" target="_blank" rel="noopener" data-gfav="archive_end"><span class="gfav__badge" aria-hidden="true"><img class="gfav__g" src="${MAIN}/news/media/google-g.svg" alt="" width="36" height="36" decoding="async" loading="lazy"></span><span class="gfav__text"><span class="gfav__title">See TalkGlitz first on Google</span><span class="gfav__pitch">Add us to your favourite sources and our stories show up first in Top Stories and Search. One tap, free.</span></span><span class="gfav__cta"><span aria-hidden="true">★</span> Add to favourites</span></a></aside>
  <aside class="note">
    <p><strong>From the TalkGlitz archive.</strong> First published ${longDate(p.d)}. For today’s entertainment news, visit <a href="${MAIN}">talkglitz.media</a> or follow <a href="${IG}" rel="noopener" target="_blank">@talkglitz</a> on Instagram.</p>
  </aside>
</article>
<nav class="adjacent wrap" aria-label="Neighbouring stories">
  ${newer ? `<a class="adjacent__link" href="/${newer.s}/"><span class="adjacent__dir">Newer story</span><span class="adjacent__title">${esc(newer.t)}</span></a>` : '<span></span>'}
  ${older ? `<a class="adjacent__link adjacent__link--older" href="/${older.s}/"><span class="adjacent__dir">Older story</span><span class="adjacent__title">${esc(older.t)}</span></a>` : '<span></span>'}
</nav>
${more.length ? `<section class="wrap more" aria-labelledby="more-h">
  <h2 id="more-h" class="section-title">More from ${esc(catName(pc))}</h2>
  <div class="grid grid--4">${more.map((x) => card(x)).join('\n')}</div>
  <p class="more__all"><a href="/category/${catPath(pc)}/">All ${esc(catName(pc))} stories</a> <span class="dot" aria-hidden="true"></span> <a href="/${year}/${m}/">${MONTHS[Number(m) - 1]} ${year}</a></p>
</section>` : ''}
<section class="wrap mg-bottom" aria-label="Promoted content">${MG(2162975)}</section>${rich.used.size ? `\n${MEDIA_SCRIPT}` : ''}`;

  // Posts that were almost all pictures keep their address but stay out of search results.
  const thin = p.w < 15;
  write(`/${p.s}/`, page({ path: `/${p.s}/`, title: p.t, description: desc, body, jsonLd, ogType: 'article', bodyClass: 'is-story', image, robots: thin ? 'noindex, follow' : '' }));
}

/* ── Listings ─────────────────────────────────────────────────────────── */

// Home: the newest archived stories, with a lead.
{
  const total = Math.ceil(posts.length / PER_PAGE);
  const years = [...new Set(posts.map((p) => ym(p.d)[0]))].sort();
  const lead = posts[0];
  const home = `<section class="wrap intro">
  <h1 class="intro__title">Ten years of Naija gist, kept.</h1>
  <p class="intro__lede">${posts.length.toLocaleString('en')} stories published on TalkGlitz from ${years[0]} to ${years[years.length - 1]}: celebrities, music, Nollywood, politics, sport and everything Nigeria talked about. New stories now live on <a href="${MAIN}">talkglitz.media</a>.</p>
  <form class="search-box" action="/search/" role="search">
    <label class="sr-only" for="q">Search the archive</label>
    <input id="q" name="q" type="search" placeholder="Search ${posts.length.toLocaleString('en')} stories" autocomplete="off">
    <button class="btn btn--solid" type="submit">Search</button>
  </form>
  <ul class="years" aria-label="Browse by year">
    ${years.map((y) => `<li><a href="/${y}/">${y}</a></li>`).join('')}
  </ul>
</section>
<section class="wrap list">
  <h2 class="section-title">Latest in the archive</h2>
  <div class="grid">
${card(lead, { lead: true })}
${posts.slice(1, PER_PAGE).map((p) => card(p)).join('\n')}
  </div>
  ${pager('/', 1, total)}
</section>
<script>
// Old WordPress search links look like /?s=davido. Send them to the archive search.
(function(){var s=new URLSearchParams(location.search).get('s');if(s)location.replace('/search/?q='+encodeURIComponent(s));})();
</script>`;
  write('/', page({ path: '/', title: '', description: `The TalkGlitz archive: ${posts.length.toLocaleString('en')} stories on Nigerian entertainment and pop culture, 2015 to 2026.`, body: home }));
  for (let n = 2; n <= total; n++) {
    const slice = posts.slice((n - 1) * PER_PAGE, n * PER_PAGE);
    const path = `/page/${n}/`;
    const body = `<section class="wrap list">
  <header class="list__head"><h1 class="list__title">Latest in the archive</h1><p class="list__page">Page ${n} of ${total}</p></header>
  <div class="grid">${slice.map((p) => card(p)).join('\n')}</div>
  ${pager('/', n, total)}
</section>`;
    write(path, page({ path, title: `Latest in the archive, page ${n}`, description: 'Stories from the TalkGlitz archive.', body, robots: 'noindex, follow' }));
  }
}

for (const [c, list] of byCat) {
  const path = `/category/${catPath(c)}/`;
  listing({
    base: path,
    list,
    heading: catName(c),
    kicker: 'Section',
    intro: `${list.length.toLocaleString('en')} ${list.length === 1 ? 'story' : 'stories'} from ${ym(list[list.length - 1].d)[0]} to ${ym(list[0].d)[0]}.`,
    description: `${catName(c)} stories from the TalkGlitz archive.`,
    tone: colourOf.get(c),
  });
  // WordPress also answered /category/child/ for nested sections.
  if (catPath(c) !== c) {
    write(`/category/${c}/`, redirectPage(path));
  }
}

for (const [g, list] of byTag) {
  listing({
    base: `/tag/${g}/`,
    list,
    heading: tagName(g),
    kicker: 'Tag',
    intro: `${list.length.toLocaleString('en')} ${list.length === 1 ? 'story' : 'stories'} tagged ${esc(tagName(g))}.`,
    description: `Stories tagged ${tagName(g)} in the TalkGlitz archive.`,
  });
}

for (const [a, list] of byAuthor) {
  listing({
    base: `/author/${a}/`,
    list,
    heading: authorName(a),
    kicker: 'Writer',
    intro: `${list.length.toLocaleString('en')} ${list.length === 1 ? 'story' : 'stories'} for TalkGlitz, ${ym(list[list.length - 1].d)[0]}–${ym(list[0].d)[0]}.`,
    description: `Stories by ${authorName(a)} in the TalkGlitz archive.`,
  });
}

// Date archives: /2019/, /2019/05/.
const yearsMap = new Map();
for (const [key, list] of byMonth) {
  const [y, m] = key.split('/');
  (yearsMap.get(y) ?? yearsMap.set(y, []).get(y)).push(m);
  listing({
    base: `/${y}/${m}/`,
    list,
    heading: `${MONTHS[Number(m) - 1]} ${y}`,
    kicker: 'Month',
    intro: `${list.length.toLocaleString('en')} ${list.length === 1 ? 'story' : 'stories'} published in ${MONTHS[Number(m) - 1]} ${y}.`,
    description: `TalkGlitz stories from ${MONTHS[Number(m) - 1]} ${y}.`,
  });
}
for (const [y, months] of yearsMap) {
  const list = posts.filter((p) => ym(p.d)[0] === y);
  listing({
    base: `/${y}/`,
    list,
    heading: y,
    kicker: 'Year',
    intro: `${list.length.toLocaleString('en')} stories. By month: ${months.sort().map((m) => `<a href="/${y}/${m}/">${MONTHS[Number(m) - 1].slice(0, 3)}</a>`).join(' ')}`,
    description: `TalkGlitz stories from ${y}.`,
  });
}

// Year index.
{
  const rows = [...yearsMap.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([y, months]) => {
    const count = posts.filter((p) => ym(p.d)[0] === y).length;
    const ms = months.sort().map((m) => `<li><a href="/${y}/${m}/">${MONTHS[Number(m) - 1].slice(0, 3)} <span>${byMonth.get(`${y}/${m}`).length}</span></a></li>`).join('');
    return `<section class="year"><h2 class="year__n"><a href="/${y}/">${y}</a></h2><p class="year__count">${count.toLocaleString('en')} stories</p><ul class="year__months">${ms}</ul></section>`;
  });
  const sections = topCats.map(([s, n]) => `<li><a class="tv-${colourOf.get(s)}" href="/category/${catPath(s)}/">${esc(catName(s))} <span>${n.toLocaleString('en')}</span></a></li>`).join('');
  const writers = [...byAuthor.entries()].sort((a, b) => b[1].length - a[1].length).map(([a, l]) => `<li><a href="/author/${esc(a)}/">${esc(authorName(a))} <span>${l.length.toLocaleString('en')}</span></a></li>`).join('');
  write('/years/', page({
    path: '/years/',
    title: 'Browse the archive',
    description: 'Every year, month, section and writer in the TalkGlitz archive.',
    body: `<section class="wrap list"><header class="list__head"><h1 class="list__title">Browse the archive</h1></header>
<div class="browse">${rows.join('\n')}</div>
<h2 class="section-title">Sections</h2><ul class="chips">${sections}</ul>
<h2 class="section-title">Writers</h2><ul class="chips">${writers}</ul></section>`,
  }));
}

/* ── Search (runs in the browser over a small title index) ────────────── */

{
  const idx = posts.map((p) => [p.s, p.t, p.d.slice(0, 10), primaryCat(p) ?? '']);
  mkdirSync(join(OUT, 'search'), { recursive: true });
  writeFileSync(join(OUT, 'search', 'index.json'), JSON.stringify({ c: Object.fromEntries(topCats.map(([s]) => [s, [catName(s), colourOf.get(s)]])), p: idx }));
  write('/search/', page({
    path: '/search/',
    title: 'Search',
    description: 'Search every story in the TalkGlitz archive.',
    robots: 'noindex, follow',
    body: `<section class="wrap list">
  <header class="list__head"><h1 class="list__title">Search the archive</h1></header>
  <form class="search-box" role="search" onsubmit="event.preventDefault()">
    <label class="sr-only" for="q">Search the archive</label>
    <input id="q" name="q" type="search" placeholder="Try Davido, BBNaija or Ojude Oba" autocomplete="off" autofocus>
  </form>
  <p class="search-status" id="status" role="status">Loading ${posts.length.toLocaleString('en')} headlines…</p>
  <div class="grid" id="results"></div>
</section>
<script>
(function(){
  var M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var q=document.getElementById('q'), out=document.getElementById('results'), st=document.getElementById('status'), data=null;
  function e(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function norm(s){return s.toLowerCase().normalize('NFKD').replace(/[\\u0300-\\u036f]/g,'')}
  function run(){
    if(!data) return;
    var v=norm(q.value.trim());
    history.replaceState(null,'',v?'?q='+encodeURIComponent(q.value.trim()):location.pathname);
    if(v.length<2){out.innerHTML='';st.textContent='Type at least two letters.';return;}
    var words=v.split(/\\s+/), hits=[];
    for(var i=0;i<data.p.length&&hits.length<60;i++){var t=data.p[i][4]||(data.p[i][4]=norm(data.p[i][1]));if(words.every(function(w){return t.indexOf(w)>-1}))hits.push(data.p[i]);}
    st.textContent=hits.length?(hits.length===60?'Showing the 60 newest matches.':hits.length+(hits.length===1?' story':' stories')+' found.'):'No stories match that. Try fewer or different words.';
    out.innerHTML=hits.map(function(h){var c=data.c[h[3]]||['','red'];var d=h[2].split('-');return '<article class="card tv-'+c[1]+'">'+(c[0]?'<span class="kicker tv-'+c[1]+'">'+e(c[0])+'</span>':'')+'<h3 class="card__title"><a href="/'+h[0]+'/">'+e(h[1])+'</a></h3><p class="card__meta">'+(+d[2])+' '+M[+d[1]-1]+' '+d[0]+'</p></article>'}).join('');
  }
  fetch('/search/index.json').then(function(r){return r.json()}).then(function(j){data=j;var p=new URLSearchParams(location.search).get('q');if(p)q.value=p;st.textContent='';run();}).catch(function(){st.textContent='Search couldn’t load. Check your connection and reload the page.'});
  var t;q.addEventListener('input',function(){clearTimeout(t);t=setTimeout(run,120)});
})();
</script>`,
  }));
}

/* ── 404, redirects, sitemaps, robots ─────────────────────────────────── */

function redirectPage(to) {
  return `<!doctype html><meta charset="utf-8"><title>Moved</title><link rel="canonical" href="${SITE}${to}"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url=${to}"><a href="${to}">This page has moved.</a>`;
}

writeFileSync(join(OUT, '404.html'), page({
  path: '/404/',
  title: 'Story not found',
  description: 'This page is not in the TalkGlitz archive.',
  robots: 'noindex',
  body: `<section class="wrap empty">
  <h1 class="list__title">That story isn’t in the archive</h1>
  <p>The link may be mistyped, or the page was never part of TalkGlitz. Try searching for it, or browse by year.</p>
  <form class="search-box" action="/search/" role="search">
    <label class="sr-only" for="q">Search the archive</label>
    <input id="q" name="q" type="search" placeholder="Search the archive" autocomplete="off">
    <button class="btn btn--solid" type="submit">Search</button>
  </form>
  <p><a href="/years/">Browse by year</a> <span class="dot" aria-hidden="true"></span> <a href="${MAIN}">Today’s stories on talkglitz.media</a></p>
</section>`,
}));
files++;

const xmlEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const sitemaps = [];
function sitemap(name, urls) {
  writeFileSync(join(OUT, name), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, lm]) => `<url><loc>${xmlEsc(SITE + u)}</loc>${lm ? `<lastmod>${lm.slice(0, 10)}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
  sitemaps.push(name);
  files++;
}
for (const y of [...yearsMap.keys()].sort()) {
  sitemap(`sitemap-${y}.xml`, posts.filter((p) => ym(p.d)[0] === y && p.w >= 15).map((p) => [`/${p.s}/`, p.m]));
}
sitemap('sitemap-sections.xml', [
  ['/', posts[0].d],
  ['/years/'],
  ...[...byCat.keys()].map((c) => [`/category/${catPath(c)}/`, byCat.get(c)[0].d]),
  ...[...byAuthor.keys()].map((a) => [`/author/${a}/`, byAuthor.get(a)[0].d]),
  ...[...byTag.entries()].filter(([, l]) => l.length >= 3).map(([g, l]) => [`/tag/${g}/`, l[0].d]),
]);
writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemaps.map((s) => `<sitemap><loc>${SITE}/${s}</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`);
writeFileSync(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /search/\n\nSitemap: ${SITE}/sitemap.xml\n`);
files += 2;

cpSync('static', OUT, { recursive: true });
writeFileSync(join(OUT, CSS_FILE), CSS);

console.log(`Built ${posts.length.toLocaleString('en')} stories into ${files.toLocaleString('en')} files in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
