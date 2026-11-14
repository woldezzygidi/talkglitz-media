import { machineAuthorized, unauthorized } from '@/lib/studio/auth';
import { addDrafts, markSeen } from '@/lib/studio/store';
import type { IncomingDraft } from '@/lib/studio/types';

export const dynamic = 'force-dynamic';

const clean = (s: unknown, max: number) => String(s ?? '').replace(/\s+\n/g, '\n').trim().slice(0, max);

/** Shorten at a word boundary so a headline never ends mid-word. */
const headline = (s: unknown, max = 100) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return t.slice(0, max).replace(/\s+\S*$/, '').replace(/[\s,;:–—-]+$/, '');
};

/** The hourly job hands over new drafts, and every link it looked at. */
export async function POST(req: Request) {
  if (!machineAuthorized(req)) return unauthorized();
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

  const saved = await addDrafts(drafts);
  await markSeen([...(body.seen ?? []), ...drafts.flatMap((d) => d.sources.map((s) => s.url))]);
  return Response.json({ ok: true, added: saved.length });
}
