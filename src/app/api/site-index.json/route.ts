import { articleSummary, getArticles } from '@/lib/articles';
import { getPosts, getStories } from '@/lib/instagram';
import { toSummary } from '@/lib/transform';

/**
 * Written once per build for the Cloudflare Worker (site/worker/index.js),
 * which answers /api/posts ("Show more posts") and /api/media/{id} (fresh
 * Instagram links) from it, since the site is plain files there.
 * `posts` is in the same order as the homepage: articles and saved Instagram
 * posts together, newest first.
 */
export const dynamic = 'force-static';

export async function GET() {
  const [posts, stories] = await Promise.all([getPosts(), getStories().catch(() => [])]);
  const media: Record<string, { src: (string | null)[]; poster: (string | null)[] }> = {};
  for (const p of posts) media[p.id] = { src: p.slides.map((s) => s.src), poster: p.slides.map((s) => s.poster) };
  for (const s of stories) media[s.id] = { src: [s.src], poster: [s.poster] };
  const list = [
    ...getArticles().map((a) => ({ ...articleSummary(a), tags: a.tags.map((t) => t.slug) })),
    ...posts.map((p) => ({ ...toSummary(p), tags: p.tags.map((t) => t.slug) })),
  ].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  return Response.json({ built: new Date().toISOString(), posts: list, media });
}
