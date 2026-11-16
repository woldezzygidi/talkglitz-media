import NextLink from 'next/link';
import type { ComponentProps } from 'react';

/**
 * Next.js links with prefetching OFF by default.
 *
 * By default Next preloads every page a link points to as soon as the link is
 * on screen, so one homepage visit also fetched dozens of post pages nobody
 * opened. On Vercel's free plan every one of those counts as a request.
 * Pages now load when the reader actually clicks (still fast: they're cached).
 */
export default function Link({ prefetch = false, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...props} />;
}
