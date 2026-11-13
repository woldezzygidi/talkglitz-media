'use client';

import { useEffect, useState } from 'react';
import { formatDate, formatFull, formatRelative } from '@/lib/format';

/**
 * Renders a plain date on the server, then switches to "12 min ago" in the
 * browser. Cached pages therefore never show a stale relative time.
 */
export function TimeAgo({ iso, className }: { iso: string; className?: string }) {
  const [label, setLabel] = useState(() => formatDate(iso));

  useEffect(() => {
    const update = () => setLabel(formatRelative(iso));
    update();
    const timer = setInterval(update, 60_000);
    return () => clearInterval(timer);
  }, [iso]);

  return (
    <time dateTime={iso} title={formatFull(iso)} className={className} suppressHydrationWarning>
      {label}
    </time>
  );
}
