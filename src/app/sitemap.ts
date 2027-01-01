import type { MetadataRoute } from 'next';
import { site } from '@/lib/config';
import { getArticles } from '@/lib/articles';
import { getPosts } from '@/lib/instagram';
import { topTags } from '@/lib/transform';

export const revalidate = 3600;

// Next writes picture links into the sitemap as they are. A raw "&" (X picture links
// have them) makes the file invalid, and Google then ignores every story in it.
const xml = (s: string) => s.replace(/&(?!amp;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await getPosts().catch(() => []);
  const articles = getArticles();
  const newest = [articles[0]?.publishedAt, posts[0]?.timestamp].filter(Boolean).sort().pop();

  return [
    { url: site.url, lastModified: newest, changeFrequency: 'hourly', priority: 1 },
    { url: `${site.url}/topic/all-stories`, lastModified: newest, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${site.url}/topic/exclusives`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${site.url}/about`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${site.url}/contact`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${site.url}/privacy`, changeFrequency: 'yearly', priority: 0.1 },
    { url: `${site.url}/cookies`, changeFrequency: 'yearly', priority: 0.1 },
    ...articles.map((a) => ({
      url: `${site.url}/news/${a.slug}`,
      lastModified: a.updatedAt ?? a.publishedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
      ...(a.photo ? { images: [xml(a.photo.src.startsWith('http') ? a.photo.src : `${site.url}${a.photo.src}`)] } : {}),
    })),
    ...posts.map((post) => ({
      url: `${site.url}/post/${post.slug}`,
      lastModified: post.timestamp,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
    ...topTags([...articles, ...posts], 60, 2).map((tag) => ({
      url: `${site.url}/topic/${encodeURIComponent(tag.slug)}`,
      changeFrequency: 'daily' as const,
      priority: 0.5,
    })),
  ];
}
