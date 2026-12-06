'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Tap or click any picture in a story to see it full size, with its caption.
 * Arrow keys (or swipe) move between the story's pictures; Esc or a tap outside closes it.
 */
export function PhotoViewer() {
  const [list, setList] = useState<{ src: string; alt: string; caption: string }[]>([]);
  const [index, setIndex] = useState<number | null>(null);
  const startX = useRef(0);

  useEffect(() => {
    const imgs = () => [...document.querySelectorAll<HTMLImageElement>('.article .article__photo img')];
    const onClick = (e: MouseEvent) => {
      const img = (e.target as HTMLElement).closest<HTMLImageElement>('.article .article__photo img');
      if (!img) return;
      const all = imgs();
      setList(all.map((i) => ({ src: i.currentSrc || i.src, alt: i.alt, caption: i.closest('figure')?.querySelector('figcaption')?.textContent ?? '' })));
      setIndex(all.indexOf(img));
    };
    document.addEventListener('click', onClick);
    for (const i of imgs()) i.style.cursor = 'zoom-in';
    return () => document.removeEventListener('click', onClick);
  }, []);

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIndex(null);
      if (e.key === 'ArrowRight') setIndex((i) => (i === null ? i : (i + 1) % list.length));
      if (e.key === 'ArrowLeft') setIndex((i) => (i === null ? i : (i - 1 + list.length) % list.length));
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [index, list.length]);

  if (index === null || !list[index]) return null;
  const p = list[index];
  // Rendered straight into <body>, so no styling on the article can hide or clip it.
  return createPortal(
    <div
      className="photoview"
      role="dialog"
      aria-modal="true"
      aria-label={p.alt}
      onClick={(e) => e.target === e.currentTarget && setIndex(null)}
      onTouchStart={(e) => (startX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - startX.current;
        if (Math.abs(dx) > 50) setIndex((i) => (i === null ? i : (i + (dx < 0 ? 1 : -1) + list.length) % list.length));
      }}
    >
      <button className="photoview__close" aria-label="Close" onClick={() => setIndex(null)}>×</button>
      {list.length > 1 && (
        <>
          <button className="photoview__nav photoview__nav--prev" aria-label="Previous picture" onClick={() => setIndex((index - 1 + list.length) % list.length)}>‹</button>
          <button className="photoview__nav photoview__nav--next" aria-label="Next picture" onClick={() => setIndex((index + 1) % list.length)}>›</button>
        </>
      )}
      <figure className="photoview__figure">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.src} alt={p.alt} />
        <figcaption>
          {p.caption}
          {list.length > 1 && <span className="photoview__count"> · {index + 1} of {list.length}</span>}
        </figcaption>
      </figure>
    </div>,
    document.body,
  );
}
