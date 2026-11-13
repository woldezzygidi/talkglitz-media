import { timingSafeEqual } from 'node:crypto';
import { revalidateTag } from 'next/cache';
import type { NextRequest } from 'next/server';
import { TAG_POSTS, TAG_STORIES } from '@/lib/instagram';

function matches(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Makes the site re-read Instagram now instead of waiting for the timer.
 * Handy right after posting something big.
 *
 *   curl -X POST "https://talkglitz.media/api/revalidate" -H "Authorization: Bearer $REVALIDATE_SECRET"
 */
async function handle(request: NextRequest) {
  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const given = bearer ?? request.nextUrl.searchParams.get('secret');
  if (!matches(given, process.env.REVALIDATE_SECRET)) {
    return Response.json({ ok: false, message: 'Wrong or missing secret.' }, { status: 401 });
  }

  // "max" keeps the current pages up while fresh ones are built in the
  // background. If Instagram is down at that moment, visitors keep what they had.
  revalidateTag(TAG_POSTS, 'max');
  revalidateTag(TAG_STORIES, 'max');
  return Response.json({
    ok: true,
    message: 'Done. The next visit starts a refresh in the background; the visit after that shows the new posts.',
  });
}

export { handle as GET, handle as POST };
