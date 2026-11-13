import type { NextRequest } from 'next/server';

/**
 * Placeholder artwork for demo mode: woven stripes in the spirit of aso-oke
 * cloth, different for every seed. Not used once a real token is set.
 */

const SIZES = { '4x5': [1080, 1350], '9x16': [1080, 1920], '1x1': [1080, 1080] } as const;

const PALETTES = [
  ['#3a0f52', '#c40f70', '#ffd60a', '#f39c6b'],
  ['#0f3b5c', '#1b998b', '#ffd60a', '#f4f1de'],
  ['#5c0f2e', '#f26430', '#ffd60a', '#2a1a4a'],
  ['#12355b', '#d72483', '#f6ae2d', '#e8e1ef'],
  ['#1f4d3a', '#e8b923', '#c8553d', '#f2e9dc'],
  ['#2d1e5f', '#7b2cbf', '#ff8fab', '#ffd60a'],
];

function random(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ seed: string }> }) {
  const seed = Number.parseInt((await params).seed, 10) || 1;
  const ratio = (request.nextUrl.searchParams.get('r') ?? '4x5') as keyof typeof SIZES;
  const [w, h] = SIZES[ratio] ?? SIZES['4x5'];
  const rand = random(seed * 7919);
  const palette = PALETTES[seed % PALETTES.length];

  const reach = Math.hypot(w, h);
  const stripes: string[] = [];
  let x = -reach / 2;
  let last = -1;
  while (x < reach * 1.5) {
    const width = 18 + Math.floor(rand() * rand() * 220);
    let pick = Math.floor(rand() * palette.length);
    if (pick === last) pick = (pick + 1) % palette.length;
    last = pick;
    stripes.push(`<rect x="${x}" y="${-reach / 2}" width="${width + 1}" height="${reach * 2}" fill="${palette[pick]}"/>`);
    if (rand() > 0.6) {
      stripes.push(`<rect x="${x + width - 5}" y="${-reach / 2}" width="5" height="${reach * 2}" fill="#fff" opacity=".45"/>`);
    }
    x += width;
  }

  const angle = Math.round(rand() * 50 - 25);
  const fx = Math.round(20 + rand() * 60);
  const fy = Math.round(15 + rand() * 45);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<defs>
<radialGradient id="f" cx="${fx}%" cy="${fy}%" r="65%"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#131313" stop-opacity="0"/><stop offset="1" stop-color="#131313" stop-opacity=".55"/></linearGradient>
</defs>
<rect width="${w}" height="${h}" fill="${palette[0]}"/>
<g transform="rotate(${angle} ${w / 2} ${h / 2})">${stripes.join('')}</g>
<rect width="${w}" height="${h}" fill="url(#f)"/>
<rect width="${w}" height="${h}" fill="url(#s)"/>
</svg>`;

  return new Response(svg, {
    headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=31536000, immutable' },
  });
}
