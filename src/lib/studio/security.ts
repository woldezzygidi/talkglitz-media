/**
 * Security controls for the Studio: login throttling and an audit trail.
 * Server only. Both live in the same Upstash Redis as the drafts.
 *
 *   studio:fail:{ip-hash}   failed sign-ins from one address (expires after the window)
 *   studio:audit            newest-first list of security events (last 2,000 kept)
 *
 * Nothing secret is ever stored or logged: no passwords, tokens or full IP
 * addresses. Addresses are kept as a salted hash, so repeat offenders can be
 * spotted without holding personal data (ISO 27001 A.8.15, UK GDPR).
 */

import { createHash, timingSafeEqual } from 'node:crypto';
import { pipeline } from './store';

const FAIL_LIMIT = 8; // wrong passwords allowed per address…
const FAIL_WINDOW_S = 15 * 60; // …within this many seconds
const AUDIT_KEEP = 2000;

/** Compares two strings in constant time, whatever their lengths. */
export function constantTimeEqual(given: string, expected: string): boolean {
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b) && given.length === expected.length;
}

/** The visitor's address as Vercel reports it. */
export function clientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for') ?? '';
  return fwd.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
}

/** A short, salted fingerprint of an address. Salt = STUDIO_SECRET, so it can't be reversed with a lookup table. */
export function ipFingerprint(ip: string): string {
  return createHash('sha256')
    .update(`${process.env.STUDIO_SECRET ?? 'talkglitz'}:${ip}`)
    .digest('hex')
    .slice(0, 16);
}

const failKey = (ip: string) => `studio:fail:${ipFingerprint(ip)}`;

/** Seconds until this address may try again, or 0 if it isn't locked out. Fails open if the database is down, so the owner is never locked out by an outage. */
export async function lockedOutFor(ip: string): Promise<number> {
  try {
    const [count, ttl] = (await pipeline([
      ['GET', failKey(ip)],
      ['TTL', failKey(ip)],
    ])) as [string | null, number];
    return Number(count ?? 0) >= FAIL_LIMIT ? Math.max(Number(ttl), 1) : 0;
  } catch {
    return 0;
  }
}

export async function recordFailedLogin(ip: string): Promise<void> {
  try {
    await pipeline([
      ['INCR', failKey(ip)],
      ['EXPIRE', failKey(ip), FAIL_WINDOW_S, 'NX'],
    ]);
  } catch {
    /* throttling is best-effort */
  }
}

export async function clearFailedLogins(ip: string): Promise<void> {
  try {
    await pipeline([['DEL', failKey(ip)]]);
  } catch {
    /* best-effort */
  }
}

export type AuditEvent =
  | 'login.failed'
  | 'login.locked_out'
  | 'request.cross_site_blocked'
  | 'draft.save'
  | 'draft.schedule'
  | 'draft.now'
  | 'draft.skip'
  | 'draft.unschedule'
  | 'draft.restore'
  | 'draft.reuse'
  | 'draft.published'
  | 'draft.publish_failed'
  | 'machine.auth_failed';

/**
 * Records a security-relevant event with a UTC timestamp. Written to Redis
 * (kept) and to the function log (searchable in Vercel). Callers must never
 * pass secrets or message bodies in `detail`.
 */
export async function audit(event: AuditEvent, req: Request | null, detail: Record<string, string | number | boolean | undefined> = {}): Promise<void> {
  const entry = {
    at: new Date().toISOString(),
    event,
    actor: event.startsWith('machine') ? 'hourly-job' : 'studio',
    ip: req ? ipFingerprint(clientIp(req)) : undefined,
    ua: req?.headers.get('user-agent')?.slice(0, 120) ?? undefined,
    ...detail,
  };
  console.info(`[audit] ${JSON.stringify(entry)}`);
  try {
    await pipeline([
      ['LPUSH', 'studio:audit', JSON.stringify(entry)],
      ['LTRIM', 'studio:audit', 0, AUDIT_KEEP - 1],
    ]);
  } catch {
    /* the console line above is still kept */
  }
}
