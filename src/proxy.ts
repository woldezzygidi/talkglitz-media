import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { audit, clearFailedLogins, clientIp, constantTimeEqual, lockedOutFor, recordFailedLogin } from '@/lib/studio/security';

/**
 * Gate for the Studio (where drafts are reviewed and posted to Instagram).
 *
 * - Sign-in: the browser's own prompt (HTTP Basic over HTTPS), so the public
 *   site still sets no cookies. Username "studio", password STUDIO_PASSWORD.
 * - Password compared in constant time.
 * - Brute force: after 8 wrong passwords in 15 minutes an address is locked
 *   out until the window ends (ISO 27001 A.8.5).
 * - CSRF: browsers re-send saved Basic credentials automatically, so any
 *   request that changes something must come from the Studio page itself
 *   (same-origin, JSON). Another site can't make your browser post.
 */

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function deny(status: 401 | 403 | 429, message: string, extra: Record<string, string> = {}) {
  return new NextResponse(message, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      ...(status === 401 ? { 'WWW-Authenticate': 'Basic realm="TalkGlitz Studio", charset="UTF-8"' } : {}),
      ...extra,
    },
  });
}

function credentials(header: string): { user: string; pass: string } | null {
  if (!header.startsWith('Basic ')) return null;
  try {
    const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
    const i = decoded.indexOf(':');
    return i < 0 ? null : { user: decoded.slice(0, i), pass: decoded.slice(i + 1) };
  } catch {
    return null;
  }
}

/** True when the request was made by a page on this same site (or typed into the address bar). */
function sameOrigin(req: NextRequest): boolean {
  const site = req.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin' || site === 'none';
  const origin = req.headers.get('origin');
  // Older browsers without Fetch Metadata: fall back to the Origin header.
  return !origin || origin === req.nextUrl.origin;
}

export async function proxy(req: NextRequest) {
  const expected = process.env.STUDIO_PASSWORD;
  if (!expected) return deny(401, 'The Studio is not configured.');

  // Cross-site request forgery: refuse state-changing requests from other sites,
  // and insist on JSON so a plain HTML form can't post either.
  if (!SAFE_METHODS.has(req.method)) {
    const json = (req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json');
    if (!sameOrigin(req) || !json) {
      await audit('request.cross_site_blocked', req, { path: req.nextUrl.pathname, method: req.method });
      return deny(403, 'This request must come from the Studio page.');
    }
  }

  const ip = clientIp(req);
  const wait = await lockedOutFor(ip);
  if (wait > 0) {
    await audit('login.locked_out', req, { retryAfterS: wait });
    return deny(429, `Too many wrong passwords. Try again in ${Math.ceil(wait / 60)} minutes.`, { 'Retry-After': String(wait) });
  }

  const header = req.headers.get('authorization') ?? '';
  const given = credentials(header);
  const ok = Boolean(given) && constantTimeEqual(given!.user, 'studio') && constantTimeEqual(given!.pass, expected);

  if (ok) {
    // A correct sign-in wipes earlier mistakes. Done on the Studio page itself, which
    // loads rarely, rather than on every action.
    if (req.nextUrl.pathname === '/studio') await clearFailedLogins(ip);
    const res = NextResponse.next();
    res.headers.set('Cache-Control', 'no-store');
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return res;
  }

  // A header that was sent but wrong is a failed attempt; no header is just the first visit.
  if (header) {
    await recordFailedLogin(ip);
    await audit('login.failed', req, { path: req.nextUrl.pathname, reason: given ? 'wrong-password' : 'malformed' });
  }
  return deny(401, 'Sign in to the TalkGlitz Studio.');
}

export const config = { matcher: ['/studio', '/studio/:path*', '/api/studio/action'] };
