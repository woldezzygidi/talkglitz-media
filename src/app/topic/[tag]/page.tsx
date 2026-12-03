import type { Metadata } from 'next';
import { pageMeta } from '@/lib/meta';
import { notFound } from 'next/navigation';
import { Feed } from '@/components/Feed';
import { feed, site } from '@/lib/config';
import { getPosts, postsWithTag } from '@/lib/instagram';
import { topTags, toSummary } from '@/lib/transform';

export const revalidate = 86400;
/** How old the feed a topic page reads may be (see TAG_POSTS_SLOW). */
const AGE = 86400;

type Params = { params: Promise<{ tag: string }> };

export async function generateStaticParams() {
  const posts = await getPosts(AGE).catch(() => []);
  // The Cloudflare build is plain files, so it builds every topic page.
  return topTags(posts, process.env.STATIC_EXPORT === '1' ? 5000 : 20, 1).map((tag) => ({ tag: tag.slug }));
}

async function load(raw: string) {
  let slug = raw;
  try {
    slug = decodeURIComponent(raw);
  } catch {
    /* keep the raw value */
  }
  slug = slug.toLowerCase();
  const matches = postsWithTag(await getPosts(AGE), slug);
  const label = matches[0]?.tags.find((t) => t.slug === slug)?.label ?? slug;
  return { slug, label, matches };
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, label, matches } = await load((await params).tag);
  if (matches.length === 0) return { title: 'Topic not found' };
  return pageMeta({ title: `#${label}`, description: `Every ${site.name} post tagged #${label}.`, path: `/topic/${encodeURIComponent(slug)}` });
}

export default async function TopicPage({ params }: Params) {
  const { slug, label, matches } = await load((await params).tag);
  if (matches.length === 0) notFound();

  return (
    <section className="latest latest--page wrap" aria-labelledby="topic-heading">
      <header className="page-head">
        <h1 id="topic-heading" className="page-head__title">
          #{label}
        </h1>
        <p className="page-head__note">
          {matches.length} {matches.length === 1 ? 'post' : 'posts'} with this tag
        </p>
      </header>
      <Feed initial={matches.slice(0, feed.pageSize).map(toSummary)} total={matches.length} tag={slug} />
    </section>
  );
}
