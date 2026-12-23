/**
 * archive.talkglitz.media, served from Cloudflare R2 instead of Vercel.
 *
 * Does exactly what archive/vercel.json did:
 *   - adds the trailing slash to page addresses (trailingSlash: true),
 *   - the 11 permanent redirects for old WordPress link shapes,
 *   - serves /path/ from "path/index.html" in the bucket, files as they are,
 *   - 404.html with a real 404 status for anything missing,
 *   - the same response headers.
 * Every answer is kept in Cloudflare's cache, so a page is read from R2
 * at most once a week per data centre.
 */

const CATS =
  'admission|arts-culture|audio|business|buzz|campus-stories|comedy-skits|crime|economy|editorials|education|entertainment|events-shows|fashion-and-style|featured|features|foreign|games|gossip|health|health-news|international|interviews|lifestyle|lyrics|mobile-gadgets|mobile-networks|movies-box-office|music-news|naija|naija-hip-hop|news|news-update|photos|politics|relationship-matters|short-film|social-media|sponsored|sport|tasued|tasued-gist|technology|trailers|video';

const MAIN_FEED = 'https://talkglitz.media/feed.xml';

/** [pattern, target]; target is a function of the match. Same order as vercel.json. */
const REDIRECTS = [
  [/^\/feed\/$/, () => MAIN_FEED],
  [/^\/.+\/feed\/$/, () => MAIN_FEED],
  [/^\/wp-admin(\/.*)?$/, () => '/'],
  [/^\/wp-login\.php$/, () => '/'],
  [/^\/[a-z0-9-]+\/\d{2}\/\d{4}\/([^/]+)\/$/, (m) => `/${m[1]}/`],
  [/^\/\d{4}\/\d{2}\/\d{2}\/([^/]+)\/$/, (m) => `/${m[1]}/`],
  [/^\/\d{4}\/\d{2}\/(?!page\/)([^/]+)\/$/, (m) => `/${m[1]}/`],
  [/^\/[a-z0-9-]+\/(?!page\/)([^/]+)\/\d+\/$/, (m) => `/${m[1]}/`],
  [new RegExp(`^/(${CATS})/page/(\\d+)/$`), (m) => `/category/${m[1]}/page/${m[2]}/`],
  [new RegExp(`^/(${CATS})/$`), (m) => `/category/${m[1]}/`],
  [new RegExp(`^/(?:${CATS})/(?!page/)([^/]+)/$`), (m) => `/${m[1]}/`],
];

const TYPES = {
  html: 'text/html; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  json: 'application/json; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  png: 'image/png',
  webp: 'image/webp',
  woff2: 'font/woff2',
};

const IMMUTABLE = 'public, max-age=31536000, immutable';

/** Where an address should go, or null to serve it. Exported for tests. */
export function redirectFor(path) {
  const last = path.slice(path.lastIndexOf('/') + 1);
  if (path !== '/' && !path.endsWith('/') && !last.includes('.')) {
    // Vercel's trailingSlash: true. Check the redirects against the slashed form,
    // so /feed and /2019/05/slug go straight to their final address in one hop.
    return redirectFor(`${path}/`) ?? `${path}/`;
  }
  for (const [re, to] of REDIRECTS) {
    const m = path.match(re);
    if (m) return to(m);
  }
  return null;
}

/** The R2 key for an address. Exported for tests. */
export function keyFor(path) {
  let p = path;
  try {
    p = decodeURIComponent(path);
  } catch {
    /* keep it raw */
  }
  p = p.replace(/^\/+/, '');
  return p === '' || p.endsWith('/') ? `${p}index.html` : p;
}

function headersFor(key, status) {
  const ext = key.slice(key.lastIndexOf('.') + 1).toLowerCase();
  const h = new Headers({
    'Content-Type': TYPES[ext] ?? 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'SAMEORIGIN',
  });
  if (/^style\..+\.css$/.test(key) || key.startsWith('fonts/')) h.set('Cache-Control', IMMUTABLE);
  else h.set('Cache-Control', status === 404 ? 'public, max-age=300' : 'public, max-age=3600');
  return h;
}


/* ── Latest stories strip ─────────────────────────────────────────────────
 * Every archive page gets the five newest talkglitz.media stories: under the
 * story text on old post pages, and at the top of <main> elsewhere. The list comes from the
 * main site's RSS feed, is kept for 5 minutes, and is added after the page
 * is read from cache, so the "x min ago" times are always current. If the
 * feed can't be read, pages are served exactly as before.
 */

const decode = (s) =>
  s
    .replace(/^<!\[CDATA\[|\]\]>$/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

const htmlEsc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** The newest news stories in the main feed (Instagram items have no picture, so they're left out). Exported for tests. */
export function parseFeed(xml, count = 5) {
  const out = [];
  for (const chunk of xml.split('<item>').slice(1)) {
    const tag = (name) => {
      const m = chunk.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
      return m ? decode(m[1].trim()) : '';
    };
    const link = tag('link');
    if (!/^https:\/\/talkglitz\.media\/news\//.test(link)) continue;
    const img = (chunk.match(/<media:content url="([^"]+)"/) || [])[1] || '';
    const at = Date.parse(tag('pubDate'));
    out.push({ title: tag('title'), link, category: tag('category'), image: decode(img), at: Number.isFinite(at) ? at : 0 });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, count);
}

// Kept in the isolate's memory, not the Cache API: the zone's cache rules
// stretched the Cache API copy for days (the strip read "Updated 2 d ago").
let latestMemo = null; // { at, items }
const LATEST_MEMO_MS = 5 * 60 * 1000;

async function latestStories(env, ctx) {
  if (latestMemo && Date.now() - latestMemo.at < LATEST_MEMO_MS) return latestMemo.items;
  let items = [];
  try {
    // A fresh address every 5 minutes so no layer can hand back an old feed.
    const bucket = Math.floor(Date.now() / LATEST_MEMO_MS);
    const req = new Request(`${MAIN_FEED}?v=${bucket}`, { headers: { 'User-Agent': 'TalkGlitz-Archive/1.0', 'Cache-Control': 'no-cache' } });
    // Through the service binding when there is one: a plain fetch() to another Worker on the same zone doesn't reach it.
    const res = env && env.SITE ? await env.SITE.fetch(req) : await fetch(req, { cf: { cacheTtl: 0 } });
    if (res.ok) items = parseFeed(await res.text());
  } catch {
    items = [];
  }
  if (items.length) latestMemo = { at: Date.now(), items };
  else if (latestMemo) return latestMemo.items; // keep the last good list if the feed hiccups
  return items;
}

/** "5 min ago", "3 h ago", "2 d ago". Exported for tests. */
export function ago(at, now = Date.now()) {
  const m = Math.max(0, Math.round((now - at) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

const LATEST_CSS = `.tg-latest{margin-top:1.25rem;margin-bottom:.5rem;padding:1rem 1.1rem 1.1rem;border:1px solid var(--line);border-top:4px solid var(--ink);border-radius:10px;background:var(--wash)}
.tg-latest__head{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .9rem;margin-bottom:.8rem}
.tg-latest__title{font-size:1.15rem;font-weight:800;font-stretch:80%;letter-spacing:-.01em}
.tg-latest__live{display:inline-flex;align-items:center;gap:.4rem;font-size:.8rem;font-weight:700;color:var(--muted)}
.tg-latest__live::before{content:"";width:.55rem;height:.55rem;border-radius:50%;background:var(--tv-green);box-shadow:0 0 0 3px color-mix(in srgb,var(--tv-green) 25%,transparent)}
.tg-latest__all{margin-left:auto;font-size:.875rem;font-weight:700;text-decoration:none;color:var(--accent)}
.tg-latest__all:hover{text-decoration:underline}
.tg-latest__list{display:grid;gap:.75rem;margin:0;padding:0;list-style:none;grid-template-columns:1fr}
.tg-latest__item a{display:grid;grid-template-columns:5.5rem 1fr;gap:.65rem;align-items:start;text-decoration:none;color:inherit}
.tg-latest__item img{width:5.5rem;height:auto;aspect-ratio:1200/630;object-fit:cover;border-radius:6px;background:var(--line)}
.tg-latest__item .t{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;font-size:.9rem;font-weight:700;line-height:1.3}
.tg-latest__item a:hover .t{text-decoration:underline}
.tg-latest__item .m{display:block;margin-top:.2rem;font-size:.75rem;color:var(--muted)}
@media (min-width:40rem){.tg-latest__list{grid-template-columns:repeat(2,1fr)}}
@media (min-width:60rem){.tg-latest__list{grid-template-columns:repeat(5,1fr);gap:1rem}.tg-latest__item a{display:block}.tg-latest__item img{display:block;width:100%;margin-bottom:.5rem}}`;

/** The strip's HTML, or '' when there's nothing to show. Exported for tests. */
export function latestHtml(items, now = Date.now(), heading = 'Latest on talkglitz.media') {
  if (!items || !items.length) return '';
  const li = items
    .map(
      (x) =>
        `<li class="tg-latest__item"><a href="${htmlEsc(x.link + (x.link.includes('?') ? '&' : '?') + 'utm_source=archive&utm_medium=latest_strip')}" data-tg-latest="story">${x.image ? `<img src="${htmlEsc(x.image)}" alt="" width="88" height="46" loading="lazy" decoding="async">` : '<span></span>'}<span><span class="t">${htmlEsc(x.title)}</span><span class="m">${htmlEsc(x.category ? `${x.category} · ` : '')}${ago(x.at, now)}</span></span></a></li>`,
    )
    .join('');
  return `<section class="tg-latest wrap" aria-labelledby="tg-latest-h"><style>${LATEST_CSS}</style><div class="tg-latest__head"><h2 class="tg-latest__title" id="tg-latest-h">${htmlEsc(heading)}</h2><span class="tg-latest__live">Updated ${ago(items[0].at, now)}</span><a class="tg-latest__all" href="https://talkglitz.media/?utm_source=archive&amp;utm_medium=latest_strip" data-tg-latest="all">See all stories &rarr;</a></div><ol class="tg-latest__list">${li}</ol></section>`;
}

const NOT_STORY = new Set(['page', 'author', 'category', 'tag', 'search', 'by-year', 'year', 'feed']);

/** True for an old post's page (/some-slug/), where the strip goes under the story. Exported for tests. */
export function isStoryPath(pathname) {
  const parts = pathname.split('/').filter(Boolean);
  return parts.length === 1 && !NOT_STORY.has(parts[0]) && !/\./.test(parts[0]) && !/^\d{4}$/.test(parts[0]);
}

async function withLatest(res, env, ctx, pathname = '/') {
  if (res.status !== 200 || !(res.headers.get('Content-Type') || '').startsWith('text/html')) return res;
  const items = await latestStories(env, ctx).catch(() => []);
  const story = isStoryPath(pathname);
  const strip = latestHtml(items, Date.now(), story ? 'Read next on talkglitz.media' : 'Latest on talkglitz.media');
  if (!strip) return res;
  if (story) {
    // On a story: right under the story text, where readers finish and look for what to read next.
    let placed = false;
    return new HTMLRewriter()
      .on('article.story div.story__body', {
        element(el) {
          el.after(strip, { html: true });
          placed = true;
        },
      })
      .on('article.story', {
        element(el) {
          el.onEndTag((end) => {
            if (!placed) end.before(strip, { html: true });
          });
        },
      })
      .transform(res);
  }
  // Home, section and tag pages: at the top of the page.
  return new HTMLRewriter()
    .on('main#main', {
      element(el) {
        el.prepend(strip, { html: true });
      },
    })
    .transform(res);
}

async function build(request, env) {
  const url = new URL(request.url);
  const to = redirectFor(url.pathname);
  if (to) {
    const location = to.startsWith('http') ? to : `${url.origin}${to}${url.search}`;
    return new Response(null, { status: 301, headers: { Location: location, 'Cache-Control': 'public, max-age=86400' } });
  }

  const key = keyFor(url.pathname);
  let obj = await env.ARCHIVE.get(key);
  let status = 200;
  let servedKey = key;
  if (!obj) {
    obj = await env.ARCHIVE.get('404.html');
    status = 404;
    servedKey = '404.html';
  }
  if (!obj) return new Response('Not found', { status: 404 });
  return new Response(obj.body, { status, headers: headersFor(servedKey, status) });
}

export default {
  async fetch(request, env, ctx) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    // One cache entry per address; the query string doesn't change a static page.
    const url = new URL(request.url);
    // BUILD changes on every publish, so a publish never serves pages cached before it.
    const cacheKey = new Request(`${url.origin}${url.pathname}?v=${env.BUILD ?? '0'}`, { method: 'GET' });
    const cache = caches.default;

    let res = await cache.match(cacheKey);
    if (!res) {
      res = await build(new Request(`${url.origin}${url.pathname}`, request), env);
      // Keep it at the edge for a week; browsers get the shorter time set above.
      const stored = new Response(res.clone().body, res);
      // A missing file may appear on the next publish, so only remember a 404 briefly.
      stored.headers.set('Cache-Control', res.status === 404 ? 'public, max-age=120' : 'public, max-age=604800');
      stored.headers.set('X-Browser-Cache-Control', res.headers.get('Cache-Control') ?? '');
      ctx.waitUntil(cache.put(cacheKey, stored));
    } else {
      res = new Response(res.body, res);
      const browser = res.headers.get('X-Browser-Cache-Control');
      if (browser) res.headers.set('Cache-Control', browser);
      res.headers.delete('X-Browser-Cache-Control');
    }
    // Redirects keep their own query string handling; pages ignore it.
    if (res.status === 301 && url.search && !res.headers.get('Location').includes('?')) {
      const loc = res.headers.get('Location');
      if (!loc.startsWith(MAIN_FEED)) {
        res = new Response(null, res);
        res.headers.set('Location', loc + url.search);
      }
    }
    if (request.method === 'HEAD') return new Response(null, res);
    return withLatest(res, env, ctx, url.pathname);
  },
};
