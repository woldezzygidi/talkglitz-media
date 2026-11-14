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

function headlineSize(text: string, withImage: boolean): number {
  const n = text.length;
  const scale = withImage ? 0.78 : 1;
  const base = n <= 32 ? 132 : n <= 50 ? 112 : n <= 70 ? 96 : n <= 95 ? 84 : 72;
  return Math.round(base * scale);
}

const PHOTO_W = 920;
const PHOTO_H = 640;

/** Fetch the story's picture and crop it to the panel. Any failure means "no picture". */
async function photo(url?: string): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TalkGlitzStudio/1.0; +https://talkglitz.media/about)', Accept: 'image/*' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const out = await sharp(buf).resize(PHOTO_W, PHOTO_H, { fit: 'cover', position: 'attention' }).jpeg({ quality: 88 }).toBuffer();
    return `data:image/jpeg;base64,${out.toString('base64')}`;
  } catch {
    return null;
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const draft = await getDraft((await params).id);
  if (!draft) return new Response('Not found', { status: 404 });
  const [{ bold, regular, logo }, pic] = await Promise.all([load(), photo(draft.image)]);
  const source = draft.sources[0]?.name;
  const credit = draft.imageCredit || source;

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
          {pic && (
            <div style={{ display: 'flex', position: 'relative', marginTop: 48, width: PHOTO_W, height: PHOTO_H, borderRadius: 18, overflow: 'hidden' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pic} width={PHOTO_W} height={PHOTO_H} alt="" style={{ objectFit: 'cover' }} />
              {draft.videoUrl && (
                <div style={{ position: 'absolute', left: 0, top: 0, width: PHOTO_W, height: PHOTO_H, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 150, height: 150, borderRadius: 999, background: 'rgba(19,19,19,0.72)', border: '6px solid #f4f4f4' }}>
                    <svg width="56" height="66" viewBox="0 0 12 14" style={{ marginLeft: 12 }}>
                      <path d="M0 0 L12 7 L0 14 Z" fill="#f4f4f4" />
                    </svg>
                  </div>
                </div>
              )}
              {credit && (
                <div style={{ position: 'absolute', right: 16, bottom: 16, display: 'flex', background: 'rgba(19,19,19,0.78)', color: '#f4f4f4', fontSize: 24, padding: '6px 14px', borderRadius: 8 }}>
                  Photo: {credit}
                </div>
              )}
            </div>
          )}
          <div style={{ display: 'flex', flex: 1, alignItems: pic ? 'center' : 'flex-end', paddingBottom: pic ? 16 : 56, paddingTop: pic ? 24 : 0 }}>
            <div style={{ display: 'flex', fontFamily: 'Bold', fontSize: headlineSize(draft.cardText, Boolean(pic)), lineHeight: 1.02, letterSpacing: -1.5 }}>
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
