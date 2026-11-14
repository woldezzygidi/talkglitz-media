import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import { getDraft } from '@/lib/studio/store';

export const runtime = 'nodejs';

const W = 1080;
const H = 1350;
const DIR = join(process.cwd(), 'src/lib/studio/fonts');

let assets: Promise<{ bold: Buffer; regular: Buffer; logo: string }> | null = null;
function load() {
  assets ??= Promise.all([
    readFile(join(DIR, 'bricolage-condensed-800.ttf')),
    readFile(join(DIR, 'bricolage-600.ttf')),
    readFile(join(DIR, 'logo.png')),
  ]).then(([bold, regular, logo]) => ({ bold, regular, logo: `data:image/png;base64,${logo.toString('base64')}` }));
  return assets;
}

function headlineSize(text: string): number {
  const n = text.length;
  if (n <= 32) return 132;
  if (n <= 50) return 112;
  if (n <= 70) return 96;
  if (n <= 95) return 84;
  return 72;
}

/**
 * The branded image Instagram posts: black card, the logo's four TV colours,
 * a big condensed headline. JPEG, because that is what Instagram accepts.
 * Public on purpose: Instagram has to fetch it.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const draft = await getDraft((await params).id);
  if (!draft) return new Response('Not found', { status: 404 });
  const { bold, regular, logo } = await load();
  const source = draft.sources[0]?.name;

  const png = new ImageResponse(
    (
      <div style={{ width: W, height: H, display: 'flex', flexDirection: 'column', background: '#131313', color: '#f4f4f4', fontFamily: 'Regular' }}>
        <div style={{ display: 'flex', height: 18 }}>
          {['#1aa72c', '#efc41c', '#c22020', '#08b0d0'].map((c) => (
            <div key={c} style={{ flex: 1, background: c }} />
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '64px 80px 72px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logo} width={104} height={104} alt="" />
              <span style={{ fontFamily: 'Bold', fontSize: 58, letterSpacing: -1 }}>TalkGlitz</span>
            </div>
            {draft.category && (
              <span style={{ display: 'flex', background: '#efc41c', color: '#131313', padding: '10px 24px', borderRadius: 999, fontSize: 32 }}>
                {draft.category}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', flex: 1, alignItems: 'flex-end', paddingBottom: 56 }}>
            <div style={{ display: 'flex', fontFamily: 'Bold', fontSize: headlineSize(draft.cardText), lineHeight: 1.02, letterSpacing: -1.5 }}>
              {draft.cardText}
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '2px solid #333', paddingTop: 32, fontSize: 32, color: '#a6a6a6' }}>
            <span>talkglitz.media</span>
            {source && <span>Source: {source}</span>}
          </div>
        </div>
      </div>
    ),
    {
      width: W,
      height: H,
      fonts: [
        { name: 'Bold', data: bold, weight: 800, style: 'normal' },
        { name: 'Regular', data: regular, weight: 600, style: 'normal' },
      ],
    },
  );

  const jpeg = await sharp(Buffer.from(await png.arrayBuffer())).jpeg({ quality: 90, progressive: false, chromaSubsampling: '4:4:4' }).toBuffer();
  return new Response(new Uint8Array(jpeg), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400, immutable' },
  });
}
