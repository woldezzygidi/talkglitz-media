'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * The people's own posts that a story is about (Instagram, X, YouTube, TikTok),
 * played right here on the page with each platform's official embed player:
 * readers watch the video or read the post without leaving TalkGlitz.
 * Each player loads as it scrolls into view.
 */
type Kind = 'youtube' | 'instagram' | 'x' | 'tiktok';

function kindOf(url: string): { kind: Kind; id: string; handle?: string } | null {
  const yt = url.match(/[?&]v=([\w-]{11})|youtu\.be\/([\w-]{11})|youtube\.com\/(?:shorts|embed|live)\/([\w-]{11})/);
  if (yt) return { kind: 'youtube', id: yt[1] ?? yt[2] ?? yt[3] };
  const ig = url.match(/instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]{5,})/);
  if (ig) return { kind: 'instagram', id: ig[1] };
  const x = url.match(/(?:x|twitter)\.com\/(\w+)\/status\/(\d+)/);
  if (x) return { kind: 'x', id: x[2], handle: x[1] };
  const tt = url.match(/tiktok\.com\/@([\w.]+)\/video\/(\d+)/);
  if (tt) return { kind: 'tiktok', id: tt[2], handle: tt[1] };
  return null;
}

const NAME: Record<Kind, string> = { youtube: 'YouTube', instagram: 'Instagram', x: 'X', tiktok: 'TikTok' };
const START: Record<Kind, number> = { youtube: 0, instagram: 720, x: 560, tiktok: 740 };

function Embed({ url }: { url: string }) {
  const info = kindOf(url)!;
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(START[info.kind]);

  // Instagram and X tell the page how tall the post is; size the player to fit.
  useEffect(() => {
    if (info.kind !== 'instagram' && info.kind !== 'x') return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      let d: unknown = e.data;
      if (typeof d === 'string') {
        try {
          d = JSON.parse(d);
        } catch {
          return;
        }
      }
      const m = d as { type?: string; details?: { height?: number }; 'twttr.embed'?: { method?: string; params?: { height?: number }[] } };
      const h = m?.type === 'MEASURE' ? m.details?.height : m?.['twttr.embed']?.method === 'twttr.private.resize' ? m['twttr.embed'].params?.[0]?.height : undefined;
      if (h && h > 100 && h < 3000) setHeight(Math.ceil(h));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [info.kind]);

  const src =
    info.kind === 'youtube'
      ? `https://www.youtube-nocookie.com/embed/${info.id}?rel=0&playsinline=1`
      : info.kind === 'instagram'
        ? `https://www.instagram.com/p/${info.id}/embed/captioned/`
        : info.kind === 'x'
          ? `https://platform.twitter.com/embed/Tweet.html?id=${info.id}&dnt=true&theme=dark`
          : `https://www.tiktok.com/embed/v2/${info.id}`;

  return (
    <figure className={`embed embed--${info.kind}`}>
      <iframe
        ref={frame}
        src={src}
        title={`${NAME[info.kind]} post`}
        className="embed__frame"
        style={info.kind === 'youtube' ? undefined : { height }}
        loading="lazy"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
        allowFullScreen
        scrolling={info.kind === 'youtube' ? undefined : 'no'}
      />
      <figcaption className="credit">
        {info.handle ? `@${info.handle} on ${NAME[info.kind]}` : `From ${NAME[info.kind]}`}
      </figcaption>
    </figure>
  );
}

export function Embeds({ urls }: { urls: string[] }) {
  const list = urls.filter((u) => kindOf(u));
  if (!list.length) return null;
  return (
    <section className="embeds" aria-label="Posts in this story">
      {list.map((u) => (
        <Embed key={u} url={u} />
      ))}
    </section>
  );
}
