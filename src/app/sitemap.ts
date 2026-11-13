import type { MetadataRoute } from 'next';
import { site } from '@/lib/config';
import { getPosts } from '@/lib/instagram';
import { topTags } from '@/lib/transform';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await getPosts().catch(() => []);
  const newest = posts[0]?.timestamp;

  return [
    { url: site.url, lastModified: newest, changeFrequency: 'hourly', priority: 1 },
    { url: `${site.url}/about`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${site.url}/contact`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${site.url}/privacy`, changeFrequency: 'yearly', priority: 0.1 },
    { url: `${site.url}/cookies`, changeFrequency: 'yearly', priority: 0.1 },
    ...posts.map((post) => ({
      url: `${site.url}/post/${post.slug}`,
      lastModified: post.timestamp,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
    ...topTags(posts, 40, 2).map((tag) => ({
      url: `${site.url}/topic/${encodeURIComponent(tag.slug)}`,
      changeFrequency: 'daily' as const,
      priority: 0.5,
    })),
  ];
}
