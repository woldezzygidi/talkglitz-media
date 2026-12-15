import type { Metadata } from 'next';
import { pageMeta } from '@/lib/meta';
import { notFound } from 'next/navigation';
import { Feed } from '@/components/Feed';
import { feed, site } from '@/lib/config';
import { getPosts, postsWithTag } from '@/lib/instagram';
import { articleSummary, getArticles, tagOf } from '@/lib/articles';
import { topTags, toSummary } from '@/lib/transform';
import type { PostSummary } from '@/lib/types';

export const revalidate = 86400;
/** How old the feed a topic page reads may be (see TAG_POSTS_SLOW). */
const AGE = 86400;

type Params = { params: Promise<{ tag: string }> };

export async function generateStaticParams() {
  const posts = await getPosts(AGE).catch(() => []);
  // The Cloudflare build is plain files, so it builds every topic page.
  return topTags([...getArticles(), ...posts], process.env.STATIC_EXPORT === '1' ? 5000 : 20, process.env.STATIC_EXPORT === '1' ? 2 : 1).map((tag) => ({ tag: tag.slug }));
}

async function load(raw: string) {
  let slug = raw;
  try {
    slug = decodeURIComponent(raw);
  } catch {
    /* keep the raw value */
  }
  slug = slug.toLowerCase();
  const posts = postsWithTag(await getPosts(AGE), slug);
  const articles = getArticles().filter((a) => a.tags.some((t) => t.slug === slug));
  // Articles and saved Instagram posts together, newest first (same order as /api/posts?tag=).
  const matches: PostSummary[] = [...articles.map(articleSummary), ...posts.map(toSummary)].sort(
    (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp),
  );
  const label = articles[0]?.tags.find((t) => t.slug === slug)?.label ?? posts[0]?.tags.find((t) => t.slug === slug)?.label ?? slug;
  // A readable name for titles: the person's name as written ("Burna Boy"), else the hashtag with its words split.
  const person = articles.flatMap((a) => a.people).find((n) => tagOf(n).slug === slug);
  const name = person ?? label.replace(/([a-z])([A-Z])/g, '$1 $2');
  return { slug, label, name, matches };
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, name, matches } = await load((await params).tag);
  if (matches.length === 0) return { title: 'Topic not found', robots: { index: false } };
  return pageMeta({
    title: `${name}: latest news and stories`,
    description: `The latest ${name} news, pictures and updates from ${site.name}: ${matches.length} ${matches.length === 1 ? 'story' : 'stories'}, newest first.`,
    path: `/topic/${encodeURIComponent(slug)}`,
  });
}

export default async function TopicPage({ params }: Params) {
  const { slug, label, name, matches } = await load((await params).tag);
  if (matches.length === 0) notFound();

  const url = `${site.url}/topic/${encodeURIComponent(slug)}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': url,
        url,
        name: `${name}: latest news and stories`,
        inLanguage: 'en-NG',
        isPartOf: { '@type': 'WebSite', '@id': `${site.url}/#website`, name: site.name, url: site.url },
        about: { '@type': 'Thing', name },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: matches.length,
          itemListElement: matches.slice(0, 20).map((m, i) => ({ '@type': 'ListItem', position: i + 1, url: `${site.url}${m.href ?? `/post/${m.slug}`}`, name: m.title })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: site.url },
          { '@type': 'ListItem', position: 2, name, item: url },
        ],
      },
    ],
  };

  return (
    <>
    <section className="latest latest--page wrap" aria-labelledby="topic-heading">
      <header className="page-head">
        <h1 id="topic-heading" className="page-head__title">
          #{label}
        </h1>
        <p className="page-head__note">
          {matches.length} {matches.length === 1 ? 'story' : 'stories'} on this topic
        </p>
      </header>
      <Feed initial={matches.slice(0, feed.pageSize)} total={matches.length} tag={slug} adContext="topic" />
    </section>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </>
  );
}
