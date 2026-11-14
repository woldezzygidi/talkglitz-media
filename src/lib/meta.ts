import type { Metadata } from 'next';
import { site } from './config';

const LOGO_CARD = { url: '/og.png', width: 1200, height: 630, alt: `${site.name}: Nigerian entertainment and pop culture`, type: 'image/png' };

/**
 * Metadata for a page without a picture of its own. Next replaces (rather
 * than merges) the layout's openGraph/twitter blocks, so each page restates
 * them with its own title, description and address.
 */
export function pageMeta({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  const url = `${site.url}${path}`;
  const full = `${title} | ${site.name}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: 'website', siteName: site.name, locale: 'en_NG', url, title: full, description, images: [LOGO_CARD] },
    twitter: { card: 'summary_large_image', site: `@${site.handle}`, title: full, description, images: [LOGO_CARD] },
  };
}
