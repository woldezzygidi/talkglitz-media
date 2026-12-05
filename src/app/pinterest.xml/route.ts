import { site } from '@/lib/config';
import { getArticles, photoCredit } from '@/lib/articles';

/**
 * TalkGlitz's own articles only, each with its picture, for Pinterest's
 * "auto-publish Pins from RSS" (Pinterest checks it about once a day and
 * pins new items to the chosen board).
 */
export const dynamic = 'force-static';

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export async function GET() {
  const items = getArticles()
    .slice(0, 50)
    .map((a) => {
      const url = `${site.url}/news/${a.slug}`;
      const image = a.pin ?? a.photo?.src ?? `${site.url}/api/share/${a.id}`;
      const credit = a.photo ? ` ${photoCredit(a.photo)}.` : '';
      return `    <item>
      <title>${escape(a.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(a.publishedAt).toUTCString()}</pubDate>
      <description>${escape(`${a.dek || a.title}${credit}`)}</description>
      <category>${escape(a.category)}</category>
      <enclosure url="${escape(image)}" type="${!a.pin && a.photo ? 'image/webp' : 'image/jpeg'}" length="0" />
      <media:content url="${escape(image)}" medium="image" />
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${escape(site.name)} News</title>
    <link>${site.url}</link>
    <description>${escape(site.description)}</description>
    <language>en-NG</language>
    <atom:link href="${site.url}/pinterest.xml" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
