'use client';

import { useEffect, useRef } from 'react';

declare global {
  interface Window {
    _mgq?: unknown[];
  }
}

/**
 * An MGID widget container. The loader script (in the layout) fills it in;
 * pushing "_mgc.load" asks MGID to look for new containers, which also makes
 * widgets appear after in-site navigation, not just on a full page load.
 * Once MGID has drawn something (the slot grows taller), the slot is marked
 * data-filled so the dark-mode card only appears around a real ad.
 */
export function MgidWidget({ id, className }: { id: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window._mgq = window._mgq || [];
    window._mgq.push(['_mgc.load']);
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (el.offsetHeight > 40) el.dataset.filled = '1';
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [id]);
  return (
    <div ref={ref} className={`mg-slot${className ? ` ${className}` : ''}`}>
      <div data-type="_mgwidget" data-widget-id={String(id)} />
    </div>
  );
}
