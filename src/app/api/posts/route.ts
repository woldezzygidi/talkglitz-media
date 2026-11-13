import type { NextRequest } from 'next/server';
import { feed } from '@/lib/config';
import { getPosts, postsWithTag } from '@/lib/instagram';
import { toSummary } from '@/lib/transform';

/** Feeds the "Show more posts" button. GET /api/posts?offset=13&tag=owambe */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const offset = Math.max(0, Number.parseInt(query.get('offset') ?? '0', 10) || 0);
  const tag = query.get('tag')?.toLowerCase().slice(0, 100);

  try {
    const all = await getPosts();
    const list = tag ? postsWithTag(all, tag) : all;
    return Response.json(
      { posts: list.slice(offset, offset + feed.pageSize).map(toSummary), total: list.length },
      { headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600' } },
    );
  } catch {
    return Response.json({ error: 'Instagram is not answering right now.' }, { status: 503 });
  }
}
