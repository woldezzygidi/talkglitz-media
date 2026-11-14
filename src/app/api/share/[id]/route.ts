import type { NextRequest } from 'next/server';
import sharp from 'sharp';
import { freshMediaUrl } from '@/lib/instagram';

export const runtime = 'nodejs';

const W = 1200;
const H = 630;

/**
 * The picture shown when a post is shared on X, Facebook, WhatsApp, LinkedIn…
 *
 * Link-preview crawlers are fussy: many won't follow a redirect to Instagram's
 * CDN, whose links are signed and expire. So this serves a real JPEG from our
 * own domain at the 1200×630 size every platform expects: the post's picture
 * whole and centred, over a blurred, darkened copy of itself.
 * GET /api/share/{post id}
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const fallback = () =>
    new Response(null, {
      status: 302,
      headers: { Location: new URL('/og.png', request.nextUrl.origin).toString(), 'Cache-Control': 'public, s-maxage=300' },
    });

  const target = await freshMediaUrl(id, 0, true).catch(() => null);
  if (!target) return fallback();

  try {
    const res = await fetch(new URL(target, request.nextUrl.origin), { signal: AbortSignal.timeout(8000), cache: 'no-store' });
    if (!res.ok) return fallback();
    const src = Buffer.from(await res.arrayBuffer());

    const background = await sharp(src).rotate().resize(W, H, { fit: 'cover' }).blur(28).modulate({ brightness: 0.45 }).toBuffer();
    const front = await sharp(src).rotate().resize(W, H, { fit: 'inside' }).toBuffer({ resolveWithObject: true });
    const jpeg = await sharp(background)
      .composite([{ input: front.data, left: Math.round((W - front.info.width) / 2), top: Math.round((H - front.info.height) / 2) }])
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer();

    return new Response(new Uint8Array(jpeg), {
      headers: {
        'Content-Type': 'image/jpeg',
        'Content-Length': String(jpeg.length),
        // A post's picture never changes, so previews can be cached for a long time.
        'Cache-Control': 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=604800',
      },
    });
  } catch {
    return fallback();
  }
}
