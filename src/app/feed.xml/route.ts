import { site } from '@/lib/config';
import { getArticles } from '@/lib/articles';
import { bodyHtml } from '@/lib/bodyLinks';
import { getPosts } from '@/lib/instagram';

export const revalidate = 600;

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export async function GET() {
  const posts = (await getPosts().catch(() => [])).slice(0, 40);

  const all = getArticles();
  const titles = new Map(all.map((x) => [x.slug, x.title]));
  const stories = all
    .slice(0, 40)
    .map((a) => ({
      at: a.publishedAt,
      xml: `    <item>
      <title>${escape(a.title)}</title>
      <link>${site.url}/news/${a.slug}</link>
      <guid isPermaLink="true">${site.url}/news/${a.slug}</guid>
      <pubDate>${new Date(a.publishedAt).toUTCString()}</pubDate>
      <description>${escape(a.dek || a.title)}</description>
      <category>${escape(a.category)}</category>
      <dc:creator>${escape(site.name)} Newsroom</dc:creator>
      <content:encoded><![CDATA[${a.body.map((b) => (typeof b === 'string' ? `<p>${bodyHtml(b, (s) => titles.get(s), site.url, escape)}</p>` : `<h2>${escape('rank' in b ? `${b.rank}. ${b.h}` : b.h)}</h2>`)).join('').replace(/]]>/g, ']]&gt;')}]]></content:encoded>
      <media:content url="${site.url}/api/share/${a.id}" medium="image" type="image/jpeg" width="1200" height="630" />
${a.tags.map((t) => `      <category>${escape(t.label)}</category>`).join('\n')}
    </item>`,
    }));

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
    .map((xml, i) => ({ at: posts[i].timestamp, xml }))
    .concat(stories)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 40)
    .map((x) => x.xml)
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/">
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
