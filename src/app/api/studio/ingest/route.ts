import { audit } from '@/lib/studio/security';
import { machineAuthorized, unauthorized } from '@/lib/studio/auth';
import { draftAllowance } from '@/lib/studio/limits';
import { sameStory, storyKey } from '@/lib/studio/similar';
import { addDrafts, listDrafts, markSeen } from '@/lib/studio/store';
import type { IncomingDraft } from '@/lib/studio/types';

export const dynamic = 'force-dynamic';

const clean = (s: unknown, max: number) =>
  String(s ?? '')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);

/** Shorten at a word boundary so a headline never ends mid-word. */
const headline = (s: unknown, max = 100) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return t.slice(0, max).replace(/\s+\S*$/, '').replace(/[\s,;:–—-]+$/, '');
};

/** The hourly job hands over new drafts, and every link it looked at. */
export async function POST(req: Request) {
  if (!machineAuthorized(req)) {
    await audit('machine.auth_failed', req, { path: '/api/studio/ingest' });
    return unauthorized();
  }
  const body = (await req.json().catch(() => ({}))) as { drafts?: IncomingDraft[]; seen?: string[] };

  const drafts: IncomingDraft[] = (body.drafts ?? [])
    .slice(0, 5)
    .map((d) => ({
      cardText: headline(d.cardText),
      caption: clean(d.caption, 1800),
      hashtags: (Array.isArray(d.hashtags) ? d.hashtags : []).map((t) => String(t).replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean).slice(0, 12),
      category: clean(d.category, 24),
      whyHot: clean(d.whyHot, 300),
      sources: (Array.isArray(d.sources) ? d.sources : [])
        .filter((s) => /^https?:\/\//.test(String(s?.url)))
        .slice(0, 3)
        .map((s) => ({ name: clean(s.name, 60), url: String(s.url).slice(0, 600) })),
      image: /^https:\/\//.test(String(d.image)) ? String(d.image).slice(0, 1000) : undefined,
      imageCredit: d.image ? clean(d.imageCredit, 60) || undefined : undefined,
      videoUrl: /^https:\/\//.test(String(d.videoUrl)) ? String(d.videoUrl).slice(0, 600) : undefined,
    }))
    .filter((d) => d.cardText && d.caption && d.sources.length);

  // Drop anything that is the same story as a draft from the last three days
  // (whatever its status, so a skipped story stays skipped), or as another draft in this batch.
  const recent = (await listDrafts(150).catch(() => []))
    .filter((d) => Date.now() - d.createdAt < 72 * 3600_000)
    .map((d) => storyKey(d.cardText, d.caption));
  const keep: IncomingDraft[] = [];
  let duplicates = 0;
  for (const d of drafts) {
    const k = storyKey(d.cardText, d.caption);
    if (recent.some((r) => sameStory(k, r))) {
      duplicates += 1;
      continue;
    }
    recent.push(k);
    keep.push(d);
  }

  // Daily limit, pause and spacing are enforced here too, whatever the job sends.
  const allowance = await draftAllowance();
  const overLimit = Math.max(0, keep.length - allowance.allowed);
  const saved = await addDrafts(keep.slice(0, allowance.allowed));
  await markSeen([...(body.seen ?? []), ...drafts.flatMap((d) => d.sources.map((s) => s.url))]);
  return Response.json({ ok: true, added: saved.length, duplicates, overLimit, limitReason: allowance.reason });
}
