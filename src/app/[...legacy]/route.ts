import type { NextRequest } from 'next/server';
import { resolveLegacy } from '@/lib/legacy/resolve';

/**
 * Every address that isn't a page of this site is an old WordPress link.
 * Send it, permanently, to the right page on archive.talkglitz.media.
 * Pages of this site (/, /post/…, /topic/…, /about…) are matched first by
 * their own routes, so they never reach this handler.
 */
function redirect(request: NextRequest) {
  return new Response(null, {
    status: 301,
    headers: {
      Location: resolveLegacy(request.nextUrl.pathname),
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
    },
  });
}

export { redirect as GET, redirect as HEAD };
