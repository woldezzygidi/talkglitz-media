/**
 * talkglitz.media on Cloudflare. The pages are plain files built from
 * Instagram by GitHub (.github/workflows/site-cloudflare.yml) and served by
 * Cloudflare directly; this Worker only runs for the two addresses that need
 * an answer worked out per request:
 *   /api/posts?offset=&tag=   the "Show more posts" button
 *   /api/media/{id}?i=&poster=1   a fresh Instagram link for a post's picture
 *   /api/apple-top10   Apple Music's Top 10 songs in Nigeria (the chart widget)
 * Both read api/site-index.json, written by the same build.
 */
const PAGE_SIZE = 12;

let cached = null; // { at, data }
async function siteIndex(env, origin) {
  if (cached && Date.now() - cached.at < 60_000) return cached.data;
  const res = await env.ASSETS.fetch(new Request(`${origin}/api/site-index.json`));
  if (!res.ok) throw new Error(`index ${res.status}`);
  cached = { at: Date.now(), data: await res.json() };
  return cached.data;
}

// Apple's public chart feed for Nigeria. Same trimming as src/lib/apple.ts.
const APPLE_TOP_FEED = 'https://rss.marketingtools.apple.com/api/v2/ng/music/most-played/10/songs.json';
let appleCached = null; // { at, body }
async function appleTop10() {
  if (appleCached && Date.now() - appleCached.at < 900_000) return appleCached.body;
  const res = await fetch(APPLE_TOP_FEED, { cf: { cacheTtl: 900, cacheEverything: true } });
  if (!res.ok) throw new Error(`apple ${res.status}`);
  const feed = (await res.json())?.feed;
  const songs = (Array.isArray(feed?.results) ? feed.results : [])
    .slice(0, 10)
    .filter((r) => r.name && r.artistName && String(r.url ?? '').startsWith('https://music.apple.com/'))
    .map((r, i) => ({
      rank: i + 1,
      name: String(r.name),
      artist: String(r.artistName),
      art: String(r.artworkUrl100 ?? '').replace(/\/100x100bb\.(jpg|png)$/, '/160x160bb.$1'),
      url: String(r.url),
      explicit: /^expli/i.test(r.contentAdvisoryRating ?? ''),
    }));
  if (songs.length < 5) throw new Error('apple: short list');
  const body = { updated: feed.updated ? new Date(feed.updated).toISOString() : new Date().toISOString(), songs };
  appleCached = { at: Date.now(), body };
  return body;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/apple-top10') {
      try {
        return Response.json(await appleTop10(), { headers: { 'Cache-Control': 'public, max-age=600' } });
      } catch {
        if (appleCached) return Response.json(appleCached.body, { headers: { 'Cache-Control': 'public, max-age=120' } });
        return Response.json({ error: 'Not available right now.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      }
    }
    if (url.pathname === '/api/posts') {
      try {
        const data = await siteIndex(env, url.origin);
        const offset = Math.max(0, Number.parseInt(url.searchParams.get('offset') ?? '0', 10) || 0);
        const tag = url.searchParams.get('tag')?.toLowerCase().slice(0, 100);
        const list = tag ? data.posts.filter((p) => p.tags.includes(tag)) : data.posts;
        const posts = list.slice(offset, offset + PAGE_SIZE).map(({ tags, ...summary }) => summary);
        return Response.json({ posts, total: list.length }, { headers: { 'Cache-Control': 'public, max-age=120' } });
      } catch {
        return Response.json({ error: 'Not available right now.' }, { status: 503 });
      }
    }

    const media = url.pathname.match(/^\/api\/media\/(\d{5,25})$/);
    if (media) {
      const data = await siteIndex(env, url.origin).catch(() => null);
      const item = data?.media?.[media[1]];
      const i = Math.min(20, Math.max(0, Number.parseInt(url.searchParams.get('i') ?? '0', 10) || 0));
      const list = url.searchParams.get('poster') === '1' ? item?.poster : item?.src;
      const target = list?.[i] ?? list?.[0] ?? item?.poster?.[0];
      if (!target) return new Response(null, { status: 404, headers: { 'Cache-Control': 'public, max-age=60' } });
      return new Response(null, { status: 302, headers: { Location: target, 'Cache-Control': 'public, max-age=300' } });
    }

    return env.ASSETS.fetch(request);
  },
};
