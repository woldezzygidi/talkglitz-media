import type { MetadataRoute } from 'next';
import { site } from '@/lib/config';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: ['/', '/api/media/'], disallow: ['/api/', '/demo-media/'] }],
    sitemap: `${site.url}/sitemap.xml`,
  };
}
