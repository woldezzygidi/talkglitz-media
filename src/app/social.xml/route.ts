import { site } from '@/lib/config';
import { getArticles } from '@/lib/articles';

/**
 * TalkGlitz's own stories with a ready-to-post caption in <description>, for
 * RSS auto-posters (LinkedIn, Buffer, dlvr.it, Zapier and the like). The caption
 * is the story's hand-written LinkedIn copy when there is one, otherwise the
 * headline plus the dek's first sentence, then one call to action and up to three
 * hashtags. The link card comes from <link>, so the URL is not repeated.
 */
export const dynamic = 'force-static';

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const EMOJI: Record<string, string> = { Music: '🎶', Nollywood: '🎬', Celebrity: '✨', Sport: '⚽', Style: '👗', Business: '💼', Culture: '🌍', 'Reality TV': '📺', Movies: '🎬' };

function hashtags(tags: { label: string }[], max = 3) {
  return tags
    .map((t) => t.label.split(/[^\p{L}\p{N}]+/u).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(''))
    .filter((t) => t && t.length <= 24)
    .slice(0, max)
    .map((t) => `#${t}`);
}

function caption(a: ReturnType<typeof getArticles>[number]) {
  const social = (a as { social?: Record<string, string> }).social || {};
  let body = (social.linkedin || '').trim();
  if (!body) {
    const tease = (/^(.+?[.!?])(\s|$)/.exec((a.dek || '').trim())?.[1] || a.dek || '').trim();
    body = `${EMOJI[a.category] || '🔥'} ${a.title}${tease ? `\n\n${tease}` : ''}`;
  }
  const cta = /👇|👉|↓|full story|read more/i.test(body) ? '' : '\n\nRead the full story ↓';
  const tags = hashtags(a.tags || []).join(' ');
  return `${body}${cta}${tags ? `\n\n${tags}` : ''}`;
}

export async function GET() {
  const items = getArticles()
    .filter((a) => !(a as { noSocial?: boolean }).noSocial)
    .slice(0, 30)
    .map((a) => {
      const url = `${site.url}/news/${a.slug}`;
      return `    <item>
      <title>${escape(a.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(a.publishedAt).toUTCString()}</pubDate>
      <description>${escape(caption(a))}</description>
      <category>${escape(a.category)}</category>
      <media:content url="${site.url}/api/share/${a.id}" medium="image" type="image/jpeg" width="1200" height="630" />
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${escape(site.name)} Social</title>
    <link>${site.url}</link>
    <description>${escape(site.description)}</description>
    <language>en-NG</language>
    <atom:link href="${site.url}/social.xml" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
