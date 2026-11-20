import { audit } from '@/lib/studio/security';
import { machineAuthorized, unauthorized } from '@/lib/studio/auth';
import { publishToInstagram, StillProcessing } from '@/lib/studio/publish';
import { dueDrafts, purgeDiscarded, saveDraft } from '@/lib/studio/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Called by the hourly job: posts approved drafts whose time has come (at most 2 per run), then clears out old skipped drafts. */
export async function POST(req: Request) {
  if (!machineAuthorized(req)) {
    await audit('machine.auth_failed', req, { path: '/api/studio/publish-due' });
    return unauthorized();
  }
  const results = [];
  for (const d of (await dueDrafts()).slice(0, 2)) {
    try {
      const r = await publishToInstagram(d);
      Object.assign(d, { status: 'published', publishedAt: Date.now(), igMediaId: r.id, igPermalink: r.permalink, igContainerId: undefined, error: undefined });
      results.push({ id: d.id, ok: true });
    } catch (e) {
      if (e instanceof StillProcessing) {
        // A Reel Instagram is still preparing: keep it scheduled and finish it next run.
        d.igContainerId = e.containerId;
        d.updatedAt = Date.now();
        await saveDraft(d);
        results.push({ id: d.id, ok: true, processing: true });
        continue;
      }
      Object.assign(d, { status: 'failed', error: (e as Error).message });
      results.push({ id: d.id, ok: false, error: (e as Error).message });
    }
    d.updatedAt = Date.now();
    await saveDraft(d);
    await audit(d.status === 'published' ? 'draft.published' : 'draft.publish_failed', null, { draftId: d.id, igMediaId: d.igMediaId, via: 'schedule' });
  }
  // Skipped and expired drafts are deleted for good a day after they were set aside.
  let purged = 0;
  try {
    purged = await purgeDiscarded();
    if (purged) console.log(`[studio] deleted ${purged} skipped/expired draft(s)`);
  } catch (e) {
    console.error('[studio] clean-up failed', e);
  }
  return Response.json({ ok: true, results, purged });
}
