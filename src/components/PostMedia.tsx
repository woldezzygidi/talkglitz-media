'use client';

import { useCallback, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import type { MediaKind, Slide } from '@/lib/types';
import { Icon } from './Icon';
import { IgImage } from './IgImage';

interface Props {
  slides: Slide[];
  kind: MediaKind;
  title: string;
  permalink: string;
}

const MIN_RATIO = 9 / 16;
const MAX_RATIO = 1.91;

/**
 * The media on a post page: one photo, one video, or a swipeable gallery.
 * The frame starts at Instagram's usual shape and settles to the real one
 * once the first item reports its size, which keeps layout shift small.
 */
export function PostMedia({ slides, kind, title, permalink }: Props) {
  const [ratio, setRatio] = useState(kind === 'reel' ? 9 / 16 : 4 / 5);
  const [index, setIndex] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const sized = useRef(false);

  const settle = useCallback((width: number, height: number) => {
    if (sized.current || !width || !height) return;
    sized.current = true;
    setRatio(Math.min(MAX_RATIO, Math.max(MIN_RATIO, width / height)));
  }, []);

  const goTo = useCallback(
    (target: number) => {
      const track = trackRef.current;
      if (!track) return;
      const clamped = Math.max(0, Math.min(slides.length - 1, target));
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      track.scrollTo({ left: clamped * track.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
    },
    [slides.length],
  );

  function onScroll() {
    const track = trackRef.current;
    if (!track || !track.clientWidth) return;
    const current = Math.round(track.scrollLeft / track.clientWidth);
    if (current !== index) setIndex(current);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight') goTo(index + 1);
    if (event.key === 'ArrowLeft') goTo(index - 1);
  }

  const many = slides.length > 1;
  const frameStyle = { '--ratio': ratio } as CSSProperties;

  const render = (slide: Slide, i: number) =>
    slide.type === 'video' ? (
      <PostVideo slide={slide} title={title} permalink={permalink} onSize={i === 0 ? settle : undefined} />
    ) : (
      <IgImage
        src={slide.src}
        fallback={slide.fallback}
        alt={many ? `${title} (photo ${i + 1} of ${slides.length})` : title}
        className="media__asset"
        eager={i === 0}
        onNaturalSize={i === 0 ? settle : undefined}
      />
    );

  if (!many) {
    return (
      <div className="media" style={frameStyle}>
        {render(slides[0], 0)}
      </div>
    );
  }

  return (
    <div className="media media--gallery" style={frameStyle} role="group" aria-roledescription="carousel" aria-label={`${slides.length} photos`}>
      <div className="media__track" ref={trackRef} onScroll={onScroll} onKeyDown={onKeyDown} tabIndex={0}>
        {slides.map((slide, i) => (
          <div key={i} className="media__slide" role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}`}>
            {render(slide, i)}
          </div>
        ))}
      </div>

      <span className="media__count" aria-hidden="true">
        {index + 1} / {slides.length}
      </span>

      {index > 0 && (
        <button type="button" className="media__nav media__nav--prev" onClick={() => goTo(index - 1)} aria-label="Previous photo">
          <Icon name="left" />
        </button>
      )}
      {index < slides.length - 1 && (
        <button type="button" className="media__nav media__nav--next" onClick={() => goTo(index + 1)} aria-label="Next photo">
          <Icon name="right" />
        </button>
      )}

      <div className="media__dots" aria-hidden="true">
        {slides.map((_, i) => (
          <span key={i} className={i === index ? 'media__dot is-on' : 'media__dot'} />
        ))}
      </div>
    </div>
  );
}

function PostVideo({
  slide,
  title,
  permalink,
  onSize,
}: {
  slide: Slide;
  title: string;
  permalink: string;
  onSize?: (w: number, h: number) => void;
}) {
  const [src, setSrc] = useState(slide.src);
  const [failed, setFailed] = useState(false);

  // Instagram withholds the file for some videos (licensed music, mostly).
  if (!src || failed) {
    return (
      <div className="media__held">
        <IgImage src={slide.poster} fallback={slide.posterFallback} alt={title} className="media__asset" eager onNaturalSize={onSize} />
        <a className="btn btn--sticker media__watch" href={permalink} target="_blank" rel="noopener noreferrer">
          <Icon name="play" size={18} />
          Watch on Instagram
        </a>
      </div>
    );
  }

  return (
    <video
      className="media__asset"
      src={src}
      poster={slide.poster ?? slide.posterFallback}
      controls
      playsInline
      preload="none"
      aria-label={title}
      onLoadedMetadata={(e) => onSize?.(e.currentTarget.videoWidth, e.currentTarget.videoHeight)}
      onError={() => (src !== slide.fallback ? setSrc(slide.fallback) : setFailed(true))}
    />
  );
}
