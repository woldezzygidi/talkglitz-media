import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Password for the Studio (where drafts are reviewed and posted).
 * Uses the browser's own sign-in prompt, so the public site still sets no cookies.
 * Username: studio. Password: the STUDIO_PASSWORD environment variable.
 */
export function proxy(req: NextRequest) {
  const expected = process.env.STUDIO_PASSWORD;
  const header = req.headers.get('authorization') ?? '';
  let ok = false;
  if (expected && header.startsWith('Basic ')) {
    const [user, ...rest] = atob(header.slice(6)).split(':');
    const pass = rest.join(':');
    ok = user === 'studio' && pass.length === expected.length && [...pass].every((c, i) => c === expected[i]);
  }
  if (ok) return NextResponse.next();
  return new NextResponse('Sign in to the TalkGlitz Studio.', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="TalkGlitz Studio", charset="UTF-8"', 'Cache-Control': 'no-store' },
  });
}

export const config = { matcher: ['/studio', '/studio/:path*', '/api/studio/action'] };
