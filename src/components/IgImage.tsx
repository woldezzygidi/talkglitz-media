'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

interface Props {
  src: string | null;
  /** Stable address on this site that redirects to a fresh Instagram link. */
  fallback?: string;
  alt: string;
  className?: string;
  /** Load straight away instead of lazily. Use for the first image on a page. */
  eager?: boolean;
  onNaturalSize?: (width: number, height: number) => void;
}

/**
 * An <img> that survives Instagram's expiring CDN links. If the direct link
 * has died it retries once through `fallback`, then shows a quiet placeholder.
 */
export function IgImage({ src, fallback, alt, className, eager, onNaturalSize }: Props) {
  const ref = useRef<HTMLImageElement>(null);
  const [current, setCurrent] = useState(src ?? fallback ?? null);
  const [dead, setDead] = useState(false);

  const handleError = useCallback(() => {
    if (fallback && current !== fallback) setCurrent(fallback);
    else setDead(true);
  }, [current, fallback]);

  const handleLoad = useCallback(() => {
    const img = ref.current;
    if (img?.naturalWidth) onNaturalSize?.(img.naturalWidth, img.naturalHeight);
  }, [onNaturalSize]);

  // The image may have finished (or failed) before React attached handlers.
  useEffect(() => {
    const img = ref.current;
    if (!img?.complete) return;
    if (img.naturalWidth === 0) handleError();
    else handleLoad();
    // Run once per source.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  if (!current || dead) {
    return (
      <span className={`ig-missing ${className ?? ''}`} role="img" aria-label={alt}>
        <Icon name="sparkle" size={28} />
      </span>
    );
  }

  return (
    // Instagram's CDN is the image host here, so next/image is intentionally not used.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={current}
      alt={alt}
      className={className}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={handleError}
      onLoad={handleLoad}
    />
  );
}
