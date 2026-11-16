import { audit } from '@/lib/studio/security';
import { machineAuthorized, unauthorized } from '@/lib/studio/auth';
import { draftAllowance } from '@/lib/studio/limits';
import { listDrafts, unseen } from '@/lib/studio/store';

export const dynamic = 'force-dynamic';

const RECENT_MS = 48 * 60 * 60 * 1000;

/**
 * The hourly job asks which of its candidate links are new, and which stories
 * already have a draft (from any outlet) so it doesn't pick them again.
 */
export async function POST(req: Request) {
  if (!machineAuthorized(req)) {
    await audit('machine.auth_failed', req, { path: '/api/studio/filter' });
    return unauthorized();
  }
  const { urls } = (await req.json().catch(() => ({}))) as { urls?: string[] };
  const [fresh, drafts] = await Promise.all([unseen(Array.isArray(urls) ? urls : []), listDrafts(80).catch(() => [])]);
  const covered = drafts
    .filter((d) => Date.now() - d.createdAt < RECENT_MS && d.status !== 'skipped' && d.status !== 'expired')
    .map((d) => d.cardText)
    .slice(0, 40);
  const allowance = await draftAllowance();
  return Response.json({ unseen: fresh, covered, allowance });
}
