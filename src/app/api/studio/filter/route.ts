import { machineAuthorized, unauthorized } from '@/lib/studio/auth';
import { unseen } from '@/lib/studio/store';

export const dynamic = 'force-dynamic';

/** The hourly job asks which of its candidate links are new. */
export async function POST(req: Request) {
  if (!machineAuthorized(req)) return unauthorized();
  const { urls } = (await req.json().catch(() => ({}))) as { urls?: string[] };
  return Response.json({ unseen: await unseen(Array.isArray(urls) ? urls : []) });
}
