'use client';

import { useEffect } from 'react';

declare global {
  interface Window {
    _mgq?: unknown[];
  }
}

/**
 * An MGID widget container. The loader script (in the layout) fills it in;
 * pushing "_mgc.load" asks MGID to look for new containers, which also makes
 * widgets appear after in-site navigation, not just on a full page load.
 */
export function MgidWidget({ id, className }: { id: number; className?: string }) {
  useEffect(() => {
    window._mgq = window._mgq || [];
    window._mgq.push(['_mgc.load']);
  }, [id]);
  return (
    <div className={`mg-slot${className ? ` ${className}` : ''}`}>
      <div data-type="_mgwidget" data-widget-id={String(id)} />
    </div>
  );
}
