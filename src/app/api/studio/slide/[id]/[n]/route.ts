import sharp from 'sharp';
import { loadPicture } from '@/lib/studio/picture';
import { getDraft } from '@/lib/studio/store';

export const runtime = 'nodejs';

/**
 * One extra carousel picture, as a clean 1080×1350 JPEG (the same 4:5 shape
 * as the headline card, which Instagram requires for every slide).
 * GET /api/studio/slide/{draft id}/{0-8}
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await params;
  if (!/^\d$/.test(n)) return new Response('Not found', { status: 404 });
  const draft = await getDraft(id);
  const link = draft?.slides?.[Number(n)];
  if (!link) return new Response('Not found', { status: 404 });
  const pic = await loadPicture(link);
  if ('error' in pic) return new Response(pic.error, { status: 422 });
  const jpg = await sharp(pic.bytes, { animated: false })
    .rotate()
    .resize(1080, 1350, { fit: 'cover', position: 'attention' })
    .flatten({ background: '#131313' })
    .jpeg({ quality: 88 })
    .toBuffer();
  return new Response(new Uint8Array(jpg), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400, immutable' },
  });
}
