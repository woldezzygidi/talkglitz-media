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
    return request.method === 'HEAD' ? new Response(null, res) : res;
  },
};
