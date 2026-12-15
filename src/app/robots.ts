import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';
import { site } from '@/lib/config';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: ['/', '/api/media/', '/api/share/'], disallow: ['/api/', '/demo-media/', '/studio'] }],
    sitemap: [`${site.url}/sitemap.xml`, `${site.url}/news-sitemap.xml`, `${site.url}/sitemap-legacy.xml`],
  };
}
