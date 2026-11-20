/**
 * Draft storage in Upstash Redis (the free database connected in Vercel).
 *
 *   studio:d:{id}     one draft, as JSON
 *   studio:all        sorted set of every draft id, by creation time
 *   studio:sched      sorted set of scheduled draft ids, by posting time
 *   studio:seen:{h}   a source URL the job has already considered (kept 7 days)
 */

import { createHash, randomBytes } from 'node:crypto';
import type { Draft, IncomingDraft } from './types';

const DRAFT_TTL_MS = 24 * 3600_000; // unreviewed gist goes stale after a day
const SEEN_TTL_S = 7 * 86_400;
const DISCARD_AFTER_MS = 24 * 3600_000; // skipped / expired drafts are deleted for good a day later

function conn() {
  const url = process.env.KV_REST_API_URL?.replace(/\/+$/, '');
  const token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error('The studio database is not connected (KV_REST_API_URL / KV_REST_API_TOKEN).');
  return { url, token };
}

type Cmd = (string | number)[];

export async function pipeline(cmds: Cmd[]): Promise<unknown[]> {
  if (cmds.length === 0) return [];
  const { url, token } = conn();
  const res = await fetch(`${url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds.map((c) => c.map(String))),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Database error ${res.status}`);
  const out = (await res.json()) as { result?: unknown; error?: string }[];
  const err = out.find((r) => r.error);
  if (err) throw new Error(`Database error: ${err.error}`);
  return out.map((r) => r.result);
}

const key = (id: string) => `studio:d:${id}`;
const urlHash = (u: string) => createHash('sha256').update(u.trim().toLowerCase()).digest('hex').slice(0, 24);

export async function getDraft(id: string): Promise<Draft | null> {
  if (!/^[a-z0-9]{8,32}$/.test(id)) return null;
  const [raw] = await pipeline([['GET', key(id)]]);
  return raw ? (JSON.parse(raw as string) as Draft) : null;
}

export async function saveDraft(d: Draft): Promise<void> {
  const cmds: Cmd[] = [['SET', key(d.id), JSON.stringify(d)]];
  if (d.status === 'scheduled' && d.slot) cmds.push(['ZADD', 'studio:sched', d.slot, d.id]);
  else cmds.push(['ZREM', 'studio:sched', d.id]);
  await pipeline(cmds);
}

/** Newest first. Pending drafts older than a day are marked expired on the way out. */
export async function listDrafts(limit = 120): Promise<Draft[]> {
  const [ids] = (await pipeline([['ZREVRANGE', 'studio:all', 0, limit - 1]])) as [string[]];
  if (!ids?.length) return [];
  const raws = await pipeline(ids.map((id) => ['GET', key(id)]));
  const drafts = raws.filter(Boolean).map((r) => JSON.parse(r as string) as Draft);
  const now = Date.now();
  const stale = drafts.filter((d) => d.status === 'pending' && now - d.createdAt > DRAFT_TTL_MS);
  for (const d of stale) {
    d.status = 'expired';
    d.updatedAt = now;
  }
  if (stale.length) await pipeline(stale.map((d) => ['SET', key(d.id), JSON.stringify(d)]));
  return drafts;
}

/** Of these source links, which has the job not looked at yet? */
export async function unseen(urls: string[]): Promise<string[]> {
  const list = [...new Set(urls.filter((u) => /^https?:\/\//.test(u)))].slice(0, 300);
  const exists = (await pipeline(list.map((u) => ['EXISTS', `studio:seen:${urlHash(u)}`]))) as number[];
  return list.filter((_, i) => !exists[i]);
}

export async function markSeen(urls: string[]): Promise<void> {
  await pipeline([...new Set(urls)].slice(0, 300).map((u) => ['SET', `studio:seen:${urlHash(u)}`, '1', 'EX', SEEN_TTL_S]));
}

export async function addDrafts(incoming: IncomingDraft[]): Promise<Draft[]> {
  const now = Date.now();
  const drafts: Draft[] = incoming.map((x, i) => ({
    ...x,
    id: randomBytes(8).toString('hex'),
    createdAt: now + i,
    updatedAt: now + i,
    status: 'pending',
  }));
  const cmds: Cmd[] = [];
  for (const d of drafts) {
    cmds.push(['SET', key(d.id), JSON.stringify(d)]);
    cmds.push(['ZADD', 'studio:all', d.createdAt, d.id]);
  }
  await pipeline(cmds);
  return drafts;
}

/** Scheduled drafts whose time has come, oldest first. */
export async function dueDrafts(now = Date.now()): Promise<Draft[]> {
  const [ids] = (await pipeline([['ZRANGEBYSCORE', 'studio:sched', 0, now]])) as [string[]];
  const out: Draft[] = [];
  for (const id of ids ?? []) {
    const d = await getDraft(id);
    if (d?.status === 'scheduled') out.push(d);
  }
  return out;
}

/** Posting times already taken from now on. */
export async function takenSlots(now = Date.now()): Promise<number[]> {
  const [res] = (await pipeline([['ZRANGEBYSCORE', 'studio:sched', now, '+inf', 'WITHSCORES']])) as [string[]];
  return (res ?? []).filter((_, i) => i % 2 === 1).map(Number);
}

/**
 * Permanently deletes drafts that were set aside more than a day ago:
 * skipped or expired ones (a day after that happened) and drafts nobody
 * reviewed at all (two days after they arrived: a day to review, a day
 * in Skipped). Published, scheduled and failed drafts are never touched.
 * Run by the hourly job. Returns how many were deleted.
 */
export async function purgeDiscarded(now = Date.now()): Promise<number> {
  const [ids] = (await pipeline([['ZRANGE', 'studio:all', 0, -1]])) as [string[]];
  if (!ids?.length) return 0;
  let removed = 0;
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const raws = await pipeline(chunk.map((id) => ['GET', key(id)]));
    const cmds: Cmd[] = [];
    raws.forEach((raw, j) => {
      const id = chunk[j];
      if (!raw) {
        cmds.push(['ZREM', 'studio:all', id], ['ZREM', 'studio:sched', id]); // already gone
        return;
      }
      const d = JSON.parse(raw as string) as Draft;
      const setAside = (d.status === 'skipped' || d.status === 'expired') && now - (d.updatedAt || d.createdAt) > DISCARD_AFTER_MS;
      const neverReviewed = d.status === 'pending' && now - d.createdAt > DRAFT_TTL_MS + DISCARD_AFTER_MS;
      if (setAside || neverReviewed) {
        cmds.push(['DEL', key(id)], ['ZREM', 'studio:all', id], ['ZREM', 'studio:sched', id]);
        removed++;
      }
    });
    await pipeline(cmds);
  }
  return removed;
}
