import { site } from '@/lib/config';
import { getPosts } from '@/lib/instagram';

export const revalidate = 600;

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export async function GET() {
  const posts = (await getPosts().catch(() => [])).slice(0, 40);

  const items = posts
    .map((post) => {
      const url = `${site.url}/post/${post.slug}`;
      return `    <item>
      <title>${escape(post.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="false">instagram-${post.id}</guid>
      <pubDate>${new Date(post.timestamp).toUTCString()}</pubDate>
      <description>${escape(post.excerpt || post.title)}</description>
${post.tags.map((t) => `      <category>${escape(t.label)}</category>`).join('\n')}
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escape(site.name)}</title>
    <link>${site.url}</link>
    <description>${escape(site.description)}</description>
    <language>en-NG</language>
    <atom:link href="${site.url}/feed.xml" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;

  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
