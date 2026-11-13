import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { refreshAccessToken } from '@/lib/token';

export const dynamic = 'force-dynamic';

/**
 * Extends the Instagram token by another 60 days. Vercel Cron calls this
 * weekly (see vercel.json) and sends CRON_SECRET as a bearer token.
 */
export async function GET(request: NextRequest) {
  const expected = process.env.CRON_SECRET;
  const given = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(expected ?? '');
  if (!expected || a.length !== b.length || !timingSafeEqual(a, b)) {
    return Response.json({ ok: false, message: 'Wrong or missing secret.' }, { status: 401 });
  }

  const result = await refreshAccessToken();
  return Response.json(result, { status: result.ok ? 200 : 500 });
}
