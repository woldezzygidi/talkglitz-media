import type { NextRequest } from 'next/server';
import { freshMediaUrl } from '@/lib/instagram';

/**
 * A permanent address for a post's image or video.
 *
 * Instagram's own media links expire. This route looks up the current link
 * and redirects to it, so cached pages, shared previews and old bookmarks
 * keep working. GET /api/media/{post id}?i={slide}&poster=1
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const query = request.nextUrl.searchParams;
  const index = Math.min(20, Math.max(0, Number.parseInt(query.get('i') ?? '0', 10) || 0));
  const poster = query.get('poster') === '1';

  const target = await freshMediaUrl(id, index, poster);
  if (!target) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'public, s-maxage=60' } });
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: new URL(target, request.nextUrl.origin).toString(),
      'Cache-Control': 'public, max-age=300, s-maxage=300',
    },
  });
}
