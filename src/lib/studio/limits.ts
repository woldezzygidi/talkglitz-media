/**
 * How many new drafts the hourly job may create, and when.
 *
 * - Paused until STUDIO_PAUSED_UNTIL (default Thu 19 Nov 2026, 00:00 UK time) so the
 *   backlog of scheduled posts can go out first. Posting continues while paused.
 * - Then at most DAILY_LIMIT drafts in any rolling 24 hours, whatever happens to
 *   them (approved, skipped or expired all count).
 * - Nothing new while scheduled posts are still waiting to go out, and never more
 *   than REVIEW_LIMIT drafts sitting in "To review".
 * - And at least MIN_GAP between new drafts, so the day's drafts arrive spread out
 *   (roughly one every three hours) instead of all at once.
 *
 * Enforced on the server (filter + ingest), so the job can't exceed it.
 * Change any value with the matching Vercel environment variable.
 */

import { listDrafts } from './store';

const HOUR = 3_600_000;

export const DAILY_LIMIT = Number(process.env.STUDIO_DAILY_LIMIT || 8);
export const REVIEW_LIMIT = Number(process.env.STUDIO_REVIEW_LIMIT || 8);
export const MIN_GAP_MS = Number(process.env.STUDIO_MIN_GAP_HOURS || 2.5) * HOUR;
export const PAUSED_UNTIL = Date.parse(process.env.STUDIO_PAUSED_UNTIL || '2026-11-19T00:00:00Z');

export interface Allowance {
  /** How many drafts may be created right now (0 = none). */
  allowed: number;
  /** Why it's 0, for the job's log. */
  reason?: string;
  usedLast24h: number;
}

export async function draftAllowance(now = Date.now()): Promise<Allowance> {
  if (Number.isFinite(PAUSED_UNTIL) && now < PAUSED_UNTIL) {
    return { allowed: 0, usedLast24h: 0, reason: `paused until ${new Date(PAUSED_UNTIL).toISOString()}` };
  }
  const all = await listDrafts(200);
  // Post the scheduled backlog first: no new drafts while anything is waiting to go out.
  const scheduled = all.filter((d) => d.status === 'scheduled').length;
  if (scheduled > 0) {
    return { allowed: 0, usedLast24h: 0, reason: `waiting for ${scheduled} scheduled post(s) to go out first` };
  }
  // Never more than REVIEW_LIMIT drafts waiting in "To review".
  const pending = all.filter((d) => d.status === 'pending').length;
  if (pending >= REVIEW_LIMIT) {
    return { allowed: 0, usedLast24h: 0, reason: `${pending} drafts already waiting in To review (max ${REVIEW_LIMIT})` };
  }
  const recent = all.filter((d) => now - d.createdAt < 24 * HOUR);
  const used = recent.length;
  if (used >= DAILY_LIMIT) {
    const oldest = Math.min(...recent.map((d) => d.createdAt));
    return { allowed: 0, usedLast24h: used, reason: `daily limit reached (${used}/${DAILY_LIMIT}); next slot ${new Date(oldest + 24 * HOUR).toISOString()}` };
  }
  const newest = recent.length ? Math.max(...recent.map((d) => d.createdAt)) : 0;
  if (newest && now - newest < MIN_GAP_MS) {
    return { allowed: 0, usedLast24h: used, reason: `spacing drafts out; next one after ${new Date(newest + MIN_GAP_MS).toISOString()}` };
  }
  return { allowed: Math.min(1, REVIEW_LIMIT - pending), usedLast24h: used };
}
