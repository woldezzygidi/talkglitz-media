import type { Metadata } from 'next';
import Link from '@/components/Link';
import { notFound, permanentRedirect } from 'next/navigation';
import { AdCard } from '@/components/AdCard';
import { Icon } from '@/components/Icon';
import { PostCard } from '@/components/PostCard';
import { PostMedia } from '@/components/PostMedia';
import { RichCaption } from '@/components/RichCaption';
import { ShareBar } from '@/components/ShareBar';
import { GoogleFavourite } from '@/components/GoogleFavourite';
import { Sticker } from '@/components/Sticker';
import { TimeAgo } from '@/components/TimeAgo';
import { pickAd } from '@/lib/ads';
import { site } from '@/lib/config';
import { formatCount } from '@/lib/format';
import { getPost, getPosts, relatedPosts } from '@/lib/instagram';
import { articleSummary, getArticles, topicSlugs } from '@/lib/articles';
import { idFromSlug, toSummary } from '@/lib/transform';

export const revalidate = 86400; // Posts don't change once published. Saves Vercel ISR writes.
/** How old the feed a post page reads may be (see TAG_POSTS_SLOW). */
const AGE = 86400;

type Params = { params: Promise<{ slug: string }> };

/** Build the newest posts ahead of time; older ones are built on first visit, then cached. */
export async function generateStaticParams() {
  const posts = await getPosts(AGE).catch(() => []);
  // The Cloudflare build is plain files, so it builds every post page.
  return (process.env.STATIC_EXPORT === '1' ? posts : posts.slice(0, 24)).map((post) => ({ slug: post.slug }));
}

async function load(slug: string) {
  const id = idFromSlug(slug);
  return id ? getPost(id, AGE) : null;
}

/**
 * A post that was deleted and posted again (to fix a picture, say) gets a new
 * Instagram id, so its old address would go dead. If a current post has the
 * same headline, send old links and shares there instead of "not found".
 */
async function reposted(slug: string): Promise<string | null> {
  const base = slug.replace(/-?\d{5,}$/, '');
  if (base.length < 12) return null;
  const posts = await getPosts(AGE).catch(() => []);
  return posts.find((p) => p.slug.startsWith(`${base}-`) && p.slug !== slug)?.slug ?? null;
}

const shareImage = (id: string, alt: string) => ({ url: `${site.url}/api/share/${id}`, width: 1200, height: 630, alt, type: 'image/jpeg' });

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const slug = (await params).slug;
  const post = await load(slug);
  if (!post) {
    const moved = await reposted(slug);
    return moved ? { alternates: { canonical: `/post/${moved}` } } : { title: 'Post not found', robots: { index: false } };
  }

  const url = `${site.url}/post/${post.slug}`;
  const description = post.excerpt || `${post.title}. From @${site.handle} on Instagram.`;
  // Served from our own domain as a real 1200×630 JPEG, so every platform can show it.
  const image = shareImage(post.id, post.title);

  return {
    title: post.title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'article',
      siteName: site.name,
      locale: 'en_NG',
      title: post.title,
      description,
      url,
      publishedTime: post.timestamp,
      authors: [site.instagramUrl],
      tags: post.tags.map((t) => t.label),
      images: [image],
    },
    twitter: { card: 'summary_large_image', site: `@${site.handle}`, creator: `@${site.handle}`, title: post.title, description, images: [image] },
  };
}

export default async function PostPage({ params }: Params) {
  const slug = (await params).slug;
  const post = await load(slug);
  if (!post) {
    const moved = await reposted(slug);
    if (moved) permanentRedirect(`/post/${moved}`);
    notFound();
  }

  const posts = await getPosts(AGE).catch(() => []);
  const position = posts.findIndex((p) => p.id === post.id);
  const newer = position > 0 ? posts[position - 1] : null;
  const older = position >= 0 && position < posts.length - 1 ? posts[position + 1] : null;
  const related = relatedPosts(posts, post, 3);
  // Only topics with their own page are links (see topicSlugs).
  const topics = topicSlugs([...getArticles(), ...posts]);
  // The five newest news stories, so old Instagram posts show the site is live and updated.
  const latest = getArticles().slice(0, 5);
  const url = `${site.url}/post/${post.slug}`;

  const org = { '@type': 'NewsMediaOrganization', '@id': `${site.url}/#org`, name: site.legalName, url: site.url, logo: { '@type': 'ImageObject', url: `${site.url}/logo.webp` }, sameAs: [site.instagramUrl] };
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'NewsArticle',
        '@id': `${url}#article`,
        headline: post.title.length > 110 ? `${post.title.slice(0, 109)}…` : post.title,
        description: post.excerpt || undefined,
        articleBody: post.body || undefined,
        datePublished: post.timestamp,
        dateModified: post.timestamp,
        url,
        mainEntityOfPage: { '@type': 'WebPage', '@id': url },
        image: [{ '@type': 'ImageObject', url: `${site.url}/api/share/${post.id}`, width: 1200, height: 630 }, `${site.url}${post.coverFallback}`],
        keywords: post.tags.map((t) => t.label).join(', ') || undefined,
        inLanguage: 'en-NG',
        isAccessibleForFree: true,
        sameAs: post.permalink,
        author: { '@id': `${site.url}/#org` },
        publisher: { '@id': `${site.url}/#org` },
        ...(post.likes !== null || post.comments !== null
          ? {
              interactionStatistic: [
                ...(post.likes !== null ? [{ '@type': 'InteractionCounter', interactionType: 'https://schema.org/LikeAction', userInteractionCount: post.likes }] : []),
                ...(post.comments !== null ? [{ '@type': 'InteractionCounter', interactionType: 'https://schema.org/CommentAction', userInteractionCount: post.comments }] : []),
              ],
            }
          : {}),
      },
      org,
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: site.url },
          ...(post.tags[0] ? [{ '@type': 'ListItem', position: 2, name: `#${post.tags[0].label}`, item: `${site.url}/topic/${encodeURIComponent(post.tags[0].slug)}` }] : []),
          { '@type': 'ListItem', position: post.tags[0] ? 3 : 2, name: post.title },
        ],
      },
    ],
  };

  return (
    <>
      <article className="post wrap">
        <div className="post__media">
          <PostMedia slides={post.slides} kind={post.kind} title={post.title} permalink={post.permalink} />
        </div>

        <div className="post__text">
          <p className="post__meta">
            <Sticker kind={post.kind} slideCount={post.slides.length} />
            <TimeAgo iso={post.timestamp} />
          </p>
          <h1 className="post__title">{post.title}</h1>
          <ShareBar url={url} title={post.title} compact />

          <RichCaption text={post.body} className="post__body" />

          {post.tags.length > 0 && (
            <ul className="tags" aria-label="Topics">
              {post.tags.map((tag) => (
                <li key={tag.slug}>
                  {topics.has(tag.slug) ? (
                    <Link href={`/topic/${encodeURIComponent(tag.slug)}`} className="tag">
                      #{tag.label}
                    </Link>
                  ) : (
                    <span className="tag">#{tag.label}</span>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="post__actions">
            <a className="btn btn--solid" href={post.permalink} target="_blank" rel="noopener noreferrer">
              <Icon name="instagram" size={18} />
              View on Instagram
            </a>
            {(post.likes !== null || post.comments !== null) && (
              <ul className="post__stats">
                {post.likes !== null && (
                  <li>
                    <Icon name="heart" size={18} />
                    {formatCount(post.likes)}
                    <span className="sr-only"> likes</span>
                  </li>
                )}
                {post.comments !== null && (
                  <li>
                    <Icon name="comment" size={18} />
                    {formatCount(post.comments)}
                    <span className="sr-only"> comments</span>
                  </li>
                )}
              </ul>
            )}
          </div>

          <GoogleFavourite slot="post_end" />


          <ShareBar url={url} title={post.title} />

          <AdCard ad={pickAd(post.id)} slot="post_end" layout="inline" />
        </div>
      </article>

      {latest.length > 0 && (
        <section className="latest wrap" aria-labelledby="latest-news-heading">
          <h2 id="latest-news-heading" className="section-title">
            Latest on TalkGlitz
          </h2>
          <ul className="feed feed--plain">
            {latest.map((a) => (
              <li key={a.id} className="feed__item">
                <PostCard post={articleSummary(a)} />
              </li>
            ))}
          </ul>
          <p className="latest__more">
            <Link href="/" className="btn">
              See all the latest stories
            </Link>
          </p>
        </section>
      )}

      {(newer || older) && (
        <nav className="pager wrap" aria-label="More posts">
          {newer ? (
            <Link href={`/post/${newer.slug}`} className="pager__link">
              <span className="pager__dir">Newer</span>
              <span className="pager__title">{newer.title}</span>
            </Link>
          ) : (
            <span />
          )}
          {older ? (
            <Link href={`/post/${older.slug}`} className="pager__link pager__link--older">
              <span className="pager__dir">Older</span>
              <span className="pager__title">{older.title}</span>
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}

      {related.length > 0 && (
        <section className="latest wrap" aria-labelledby="related-heading">
          <h2 id="related-heading" className="section-title">
            More gist
          </h2>
          <ul className="feed feed--plain">
            {related.map((p) => (
              <li key={p.id} className="feed__item">
                <PostCard post={toSummary(p)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </>
  );
}
