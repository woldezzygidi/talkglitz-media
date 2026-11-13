import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { PostCard } from '@/components/PostCard';
import { PostMedia } from '@/components/PostMedia';
import { RichCaption } from '@/components/RichCaption';
import { ShareBar } from '@/components/ShareBar';
import { Sticker } from '@/components/Sticker';
import { TimeAgo } from '@/components/TimeAgo';
import { site } from '@/lib/config';
import { formatCount } from '@/lib/format';
import { getPost, getPosts, relatedPosts } from '@/lib/instagram';
import { idFromSlug, toSummary } from '@/lib/transform';

export const revalidate = 600;

type Params = { params: Promise<{ slug: string }> };

/** Build the newest posts ahead of time; older ones are built on first visit, then cached. */
export async function generateStaticParams() {
  const posts = await getPosts().catch(() => []);
  return posts.slice(0, 24).map((post) => ({ slug: post.slug }));
}

async function load(slug: string) {
  const id = idFromSlug(slug);
  return id ? getPost(id) : null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const post = await load((await params).slug);
  if (!post) return { title: 'Post not found' };

  const url = `/post/${post.slug}`;
  const description = post.excerpt || `${post.title}. From @${site.handle} on Instagram.`;
  // The stable /api/media address always redirects to a live image, so shared links keep their preview.
  const image = `${site.url}${post.coverFallback}`;

  return {
    title: post.title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'article', title: post.title, description, url, publishedTime: post.timestamp, images: [image] },
    twitter: { card: 'summary_large_image', title: post.title, description, images: [image] },
  };
}

export default async function PostPage({ params }: Params) {
  const post = await load((await params).slug);
  if (!post) notFound();

  const posts = await getPosts().catch(() => []);
  const position = posts.findIndex((p) => p.id === post.id);
  const newer = position > 0 ? posts[position - 1] : null;
  const older = position >= 0 && position < posts.length - 1 ? posts[position + 1] : null;
  const related = relatedPosts(posts, post, 3);
  const url = `${site.url}/post/${post.slug}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SocialMediaPosting',
    headline: post.title,
    datePublished: post.timestamp,
    url,
    mainEntityOfPage: url,
    image: `${site.url}${post.coverFallback}`,
    sameAs: post.permalink,
    author: { '@type': 'Organization', name: `${site.name} Media`, url: site.url },
    publisher: {
      '@type': 'Organization',
      name: `${site.name} Media`,
      url: site.url,
      logo: { '@type': 'ImageObject', url: `${site.url}/logo.webp` },
    },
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

          <RichCaption text={post.body} className="post__body" />

          {post.tags.length > 0 && (
            <ul className="tags" aria-label="Topics">
              {post.tags.map((tag) => (
                <li key={tag.slug}>
                  <Link href={`/topic/${encodeURIComponent(tag.slug)}`} className="tag">
                    #{tag.label}
                  </Link>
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

          <ShareBar url={url} title={post.title} />
        </div>
      </article>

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
