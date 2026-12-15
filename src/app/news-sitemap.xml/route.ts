import { site } from '@/lib/config';
import { getArticles } from '@/lib/articles';

/**
 * Google News sitemap: only the newsroom's own stories from the last two days
 * (Google ignores older ones here; they stay in sitemap.xml). Rebuilt with the
 * site every time a story is published.
 */
export const dynamic = 'force-static';

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export async function GET() {
  const cutoff = Date.now() - 48 * 3_600_000;
  const urls = getArticles()
    .filter((a) => Date.parse(a.publishedAt) >= cutoff)
    .slice(0, 1000)
    .map((a) => {
      const image = a.photo ? (a.photo.src.startsWith('http') ? a.photo.src : `${site.url}${a.photo.src}`) : null;
      return `  <url>
    <loc>${site.url}/news/${a.slug}</loc>
    <lastmod>${a.updatedAt ?? a.publishedAt}</lastmod>
    <news:news>
      <news:publication>
        <news:name>${escape(site.name)}</news:name>
        <news:language>en</news:language>
      </news:publication>
      <news:publication_date>${a.publishedAt}</news:publication_date>
      <news:title>${escape(a.title)}</news:title>
    </news:news>${image ? `\n    <image:image><image:loc>${escape(image)}</image:loc></image:image>` : ''}
  </url>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
