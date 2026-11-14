import { revalidateTag } from 'next/cache';
import { TAG_POSTS } from '@/lib/instagram';
import { publishToInstagram } from '@/lib/studio/publish';
import { nextFreeSlot } from '@/lib/studio/slots';
import { getDraft, saveDraft, takenSlots } from '@/lib/studio/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Body = {
  id: string;
  action: 'save' | 'schedule' | 'now' | 'skip' | 'unschedule' | 'restore';
  cardText?: string;
  caption?: string;
  hashtags?: string;
  category?: string;
  image?: string;
  imageCredit?: string;
  videoUrl?: string;
};

/** Reviewer actions from /studio. Protected by the studio password (see src/proxy.ts). */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body?.id) return Response.json({ ok: false, message: 'Missing draft.' }, { status: 400 });
  const d = await getDraft(body.id);
  if (!d) return Response.json({ ok: false, message: 'That draft no longer exists.' }, { status: 404 });
  if (d.status === 'published') return Response.json({ ok: false, message: 'Already posted.' }, { status: 409 });

  // Edits come with every action, so what the reviewer sees is what gets posted.
  if (body.cardText !== undefined) d.cardText = body.cardText.trim().slice(0, 110);
  if (body.caption !== undefined) d.caption = body.caption.trim().slice(0, 1800);
  if (body.category !== undefined) d.category = body.category.trim().slice(0, 24);
  if (body.hashtags !== undefined) {
    d.hashtags = body.hashtags.split(/[\s,]+/).map((t) => t.replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean).slice(0, 12);
  }
  if (body.image !== undefined) d.image = /^https:\/\//.test(body.image.trim()) ? body.image.trim() : undefined;
  if (body.imageCredit !== undefined) d.imageCredit = body.imageCredit.trim().slice(0, 60) || undefined;
  if (body.videoUrl !== undefined) d.videoUrl = /^https:\/\//.test(body.videoUrl.trim()) ? body.videoUrl.trim() : undefined;
  d.updatedAt = Date.now();

  switch (body.action) {
    case 'schedule':
      d.status = 'scheduled';
      d.slot = nextFreeSlot(await takenSlots());
      d.error = undefined;
      break;
    case 'unschedule':
    case 'restore':
      d.status = 'pending';
      d.slot = undefined;
      d.createdAt = body.action === 'restore' ? Date.now() : d.createdAt;
      break;
    case 'skip':
      d.status = 'skipped';
      d.slot = undefined;
      break;
    case 'now':
      try {
        const r = await publishToInstagram(d);
        Object.assign(d, { status: 'published', publishedAt: Date.now(), slot: undefined, igMediaId: r.id, igPermalink: r.permalink, error: undefined });
        revalidateTag(TAG_POSTS, 'max');
      } catch (e) {
        d.status = 'failed';
        d.error = (e as Error).message;
      }
      break;
  }
  await saveDraft(d);
  return Response.json({ ok: d.status !== 'failed', draft: d, message: d.error });
}
