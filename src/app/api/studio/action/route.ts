import { revalidateTag } from 'next/cache';
import { TAG_POSTS } from '@/lib/instagram';
import { publishToInstagram } from '@/lib/studio/publish';
import { loadPicture, normaliseLink } from '@/lib/studio/picture';
import { audit, type AuditEvent } from '@/lib/studio/security';
import { nextFreeSlot } from '@/lib/studio/slots';
import { getDraft, saveDraft, takenSlots } from '@/lib/studio/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Body = {
  id: string;
  action: 'save' | 'schedule' | 'now' | 'skip' | 'unschedule' | 'restore' | 'reuse';
  cardText?: string;
  caption?: string;
  hashtags?: string;
  category?: string;
  image?: string;
  imageCredit?: string;
  videoUrl?: string;
  sourceName?: string;
  sourceUrl?: string;
};

const ACTIONS: Body['action'][] = ['save', 'schedule', 'now', 'skip', 'unschedule', 'restore', 'reuse'];
const TEXT_FIELDS = ['cardText', 'caption', 'hashtags', 'category', 'image', 'imageCredit', 'videoUrl', 'sourceName', 'sourceUrl'] as const;

/** Reviewer actions from /studio. Protected by the studio password (see src/proxy.ts). */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body?.id || typeof body.id !== 'string') return Response.json({ ok: false, message: 'Missing draft.' }, { status: 400 });
  if (!ACTIONS.includes(body.action)) return Response.json({ ok: false, message: 'Unknown action.' }, { status: 400 });
  // Every text field must be a string (or absent) before anything below touches it.
  for (const f of TEXT_FIELDS) {
    if (body[f] !== undefined && typeof body[f] !== 'string') return Response.json({ ok: false, message: `Invalid ${f}.` }, { status: 400 });
  }
  const d = await getDraft(body.id);
  if (!d) return Response.json({ ok: false, message: 'That draft no longer exists.' }, { status: 404 });
  if (body.action === 'reuse') {
    // A posted draft goes back to review so it can be fixed and posted again.
    // (Delete the old post in the Instagram app first if it shouldn't stay up.)
    if (d.status !== 'published') return Response.json({ ok: false, message: 'Only posted drafts can be reused.' }, { status: 400 });
    Object.assign(d, { status: 'pending', createdAt: Date.now(), updatedAt: Date.now(), publishedAt: undefined, igMediaId: undefined, igPermalink: undefined, slot: undefined, error: undefined });
    await saveDraft(d);
    await audit('draft.reuse', req, { draftId: d.id });
    return Response.json({ ok: true, draft: d });
  }
  if (d.status === 'published') return Response.json({ ok: false, message: 'Already posted.' }, { status: 409 });

  // Edits come with every action, so what the reviewer sees is what gets posted.
  if (body.cardText !== undefined) d.cardText = body.cardText.trim().slice(0, 110);
  if (body.caption !== undefined) d.caption = body.caption.trim().slice(0, 1800);
  if (body.category !== undefined) d.category = body.category.trim().slice(0, 24);
  if (body.hashtags !== undefined) {
    d.hashtags = body.hashtags.split(/[\s,]+/).map((t) => t.replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean).slice(0, 12);
  }
  if (body.imageCredit !== undefined) d.imageCredit = body.imageCredit.trim().slice(0, 60) || undefined;
  if (body.videoUrl !== undefined) d.videoUrl = normaliseLink(body.videoUrl) ?? undefined;
  if (body.image !== undefined) d.image = body.image.trim() || undefined;
  if (body.sourceName !== undefined || body.sourceUrl !== undefined) {
    const name = (body.sourceName ?? d.sources[0]?.name ?? '').trim().slice(0, 60);
    const rawUrl = (body.sourceUrl ?? d.sources[0]?.url ?? '').trim();
    const url = rawUrl ? normaliseLink(rawUrl) : '';
    if (url === null) {
      return Response.json({ ok: false, message: 'The source link doesn’t look like a web address. Nothing was saved or posted.' }, { status: 422 });
    }
    // The first source is the one credited in the caption; any others stay as they were.
    d.sources = name || url ? [{ name: name || new URL(url as string).hostname.replace(/^www\./, ''), url: url as string }, ...d.sources.slice(1)] : d.sources.slice(1);
  }

  // Never post a text-only card by accident: if there's a picture link, it has
  // to load. A page link (article, Instagram post) is swapped for its picture.
  if (d.image && (body.action === 'save' || body.action === 'schedule' || body.action === 'now')) {
    const pic = await loadPicture(d.image);
    if ('error' in pic) {
      return Response.json({ ok: false, message: `Picture problem: ${pic.error} Nothing was saved or posted.` }, { status: 422 });
    }
    d.image = pic.url;
    if (!d.imageCredit && pic.site) d.imageCredit = pic.site.slice(0, 60);
  }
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
  await audit(`draft.${body.action}` as AuditEvent, req, { draftId: d.id, status: d.status, igMediaId: d.igMediaId });
  return Response.json({ ok: d.status !== 'failed', draft: d, message: d.error });
}
