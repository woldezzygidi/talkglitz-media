/**
 * Turns whatever a reviewer pastes into the "Picture link" box into a picture
 * we can actually draw. Server only.
 *
 * Accepts a direct image address, an http:// address, an address without
 * "https://", or the link to an article / Instagram post / tweet. For a page,
 * the page's own share picture (og:image or twitter:image) is used.
 */

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const MAX_BYTES = 15 * 1024 * 1024;

export interface Picture {
  /** The direct image address that worked. */
  url: string;
  bytes: Buffer;
  /** The site's own name, when the link was a page. Handy as a photo credit. */
  site?: string;
}

/** "www.x.com/a.jpg" → "https://www.x.com/a.jpg". Returns null for anything that isn't a web address. */
export function normaliseLink(raw: string | undefined): string | null {
  let s = (raw ?? '').trim().replace(/^<|>$/g, '');
  if (!s) return null;
  if (s.startsWith('//')) s = `https:${s}`;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!u.hostname.includes('.')) return null;
    // Public sites only: no local or private-network addresses.
    if (/^(localhost|.*\.local|.*\.internal)$/i.test(u.hostname)) return null;
    if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname) || u.hostname.startsWith('[')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** True for addresses that aren't on the public internet (loopback, private, link-local, cloud metadata, CGNAT, multicast…). */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
      (a === 169 && b === 254) || // link-local, incl. cloud metadata 169.254.169.254
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0)) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7)); // IPv4-mapped
  return v6 === '::' || v6 === '::1' || /^(fc|fd|fe[89ab]|ff)/.test(v6);
}

/** Resolves the host and refuses it unless every address it points to is public. */
async function assertPublicHost(hostname: string): Promise<void> {
  const host = hostname.replace(/^\[|\]$/g, '');
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new Error('blocked-address');
}

/**
 * Fetches a public URL. Redirects are followed by hand (at most 4), and every
 * hop is re-checked, so a link can't bounce the server into a private network
 * (SSRF, ISO 27001 A.8.28).
 */
async function fetchLink(url: string, accept: string, extra: Record<string, string> = {}): Promise<Response> {
  let current = url;
  for (let hop = 0; hop <= 4; hop++) {
    const checked = normaliseLink(current);
    if (!checked) throw new Error('blocked-address');
    const u = new URL(checked);
    await assertPublicHost(u.hostname);
    const res = await fetch(u, {
      headers: { 'User-Agent': BROWSER_UA, Accept: accept, 'Accept-Language': 'en', Referer: `${u.protocol}//${u.host}/`, ...extra },
      redirect: 'manual',
      signal: AbortSignal.timeout(9000),
      cache: 'no-store',
    });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!next) return res;
    current = new URL(next, u).toString();
  }
  throw new Error('too-many-redirects');
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&#x2F;/gi, '/').replace(/&#47;/g, '/').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function metaContent(html: string, prop: string): string | undefined {
  const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']+)["']`, 'i'))?.[1];
  const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${prop}["']`, 'i'))?.[1];
  const v = a || b;
  return v ? decode(v) : undefined;
}

/** True when the bytes look like an image sharp can read (JPEG, PNG, GIF, WebP, AVIF/HEIC, TIFF, SVG). */
function looksLikeImage(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  const hex = buf.subarray(0, 4).toString('hex');
  if (hex.startsWith('ffd8ff') || hex === '89504e47' || hex === '47494638' || hex.startsWith('49492a') || hex.startsWith('4d4d002a')) return true;
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return true;
  if (buf.subarray(4, 8).toString() === 'ftyp') return true;
  return /^\s*(<\?xml[^>]*>\s*)?<svg/i.test(buf.subarray(0, 256).toString());
}

async function readCapped(res: Response): Promise<Buffer | null> {
  const len = Number(res.headers.get('content-length') ?? 0);
  if (len > MAX_BYTES) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  return buf.length > MAX_BYTES ? null : buf;
}

/**
 * Loads a picture from a link. Returns null, with a reason, when nothing
 * usable can be found, so the caller can tell the reviewer instead of
 * quietly posting a text-only card.
 */
export async function loadPicture(raw: string | undefined): Promise<Picture | { error: string }> {
  const url = normaliseLink(raw);
  if (!url) return { error: 'That doesn’t look like a web link. Paste the picture’s address, or the link to the article or post it’s from.' };

  let res: Response;
  try {
    res = await fetchLink(url, 'image/avif,image/webp,image/*,text/html;q=0.9,*/*;q=0.8');
  } catch {
    return { error: 'Couldn’t reach that link (it timed out or the site refused). Try a different picture link.' };
  }
  if (!res.ok) return { error: `That site answered “${res.status}” for the link. Try opening it in a new tab, then copy the picture’s own address.` };

  const type = (res.headers.get('content-type') ?? '').toLowerCase();
  if (type.includes('text/html') || type.includes('application/xhtml')) {
    // A page, not a picture: use the picture the page itself shares.
    const html = (await res.text()).slice(0, 600_000);
    const found = metaContent(html, 'og:image:secure_url') || metaContent(html, 'og:image') || metaContent(html, 'og:image:url') || metaContent(html, 'twitter:image') || metaContent(html, 'twitter:image:src');
    const site = metaContent(html, 'og:site_name');
    if (!found) return { error: 'That page has no share picture we can use. Open the picture itself, copy its address (right-click → Copy image address), and paste that.' };
    const imgUrl = normaliseLink(new URL(found, res.url || url).toString());
    if (!imgUrl) return { error: 'That page’s picture link is broken. Copy the picture’s own address instead.' };
    try {
      const imgRes = await fetchLink(imgUrl, 'image/avif,image/webp,image/*,*/*;q=0.8');
      const bytes = imgRes.ok ? await readCapped(imgRes) : null;
      if (bytes && looksLikeImage(bytes)) return { url: imgUrl, bytes, site };
    } catch {}
    return { error: 'Found the page’s picture but couldn’t download it. Copy the picture’s own address instead.' };
  }

  const bytes = await readCapped(res);
  if (!bytes) return { error: 'That picture is too large (over 15 MB). Use a smaller version.' };
  if (!looksLikeImage(bytes)) return { error: 'That link doesn’t lead to a picture. Copy the picture’s own address (right-click → Copy image address).' };
  return { url: res.url && res.url.startsWith('http') ? res.url : url, bytes };
}

/**
 * Checks a Reel video link: it must lead straight to a video file that
 * Instagram can download (MP4 or MOV). Only the first bytes are read.
 * Returns the final address (after redirects) or a reason it won't work.
 */
export async function checkVideo(raw: string | undefined): Promise<{ url: string } | { error: string }> {
  const url = normaliseLink(raw);
  if (!url) return { error: 'That doesn’t look like a web link. Paste the address of the video file itself (ending in .mp4 or .mov).' };
  let res: Response;
  try {
    res = await fetchLink(url, 'video/mp4,video/quicktime,video/*;q=0.9,*/*;q=0.5', { Range: 'bytes=0-1023' });
  } catch {
    return { error: 'Couldn’t reach that video link (it timed out or the site refused).' };
  }
  if (!res.ok) return { error: `That site answered “${res.status}” for the video link.` };
  const type = (res.headers.get('content-type') ?? '').toLowerCase();
  const head = Buffer.from(await res.arrayBuffer().catch(() => new ArrayBuffer(0))).subarray(0, 16);
  const isVideo = type.startsWith('video/') || head.subarray(4, 8).toString() === 'ftyp';
  if (!isVideo) {
    return {
      error:
        'That link is a web page, not a video file. Instagram needs the file itself: open the video, copy the video’s own address (ending in .mp4 or .mov), and paste that. YouTube, TikTok and Instagram page links won’t work.',
    };
  }
  return { url: res.url && res.url.startsWith('http') ? res.url : url };
}
