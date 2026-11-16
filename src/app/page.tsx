import Link from '@/components/Link';
import { Feed } from '@/components/Feed';
import { IgImage } from '@/components/IgImage';
import { Sticker } from '@/components/Sticker';
import { Stories } from '@/components/Stories';
import { TimeAgo } from '@/components/TimeAgo';
import { feed, site } from '@/lib/config';
import { getPosts, getProfile, getStories } from '@/lib/instagram';
import { toSummary } from '@/lib/transform';

// Re-read Instagram at most every five minutes (stories move fastest).
export const revalidate = 300;

export default async function HomePage() {
  const [posts, stories, profile] = await Promise.all([getPosts(), getStories(), getProfile()]);
  const [lead, ...rest] = posts;

  // Tells search engines who publishes the site and links it to the Instagram account.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'NewsMediaOrganization',
        '@id': `${site.url}/#org`,
        name: site.legalName,
        alternateName: site.name,
        url: site.url,
        logo: { '@type': 'ImageObject', url: `${site.url}/logo.webp` },
        sameAs: [site.instagramUrl, site.archiveUrl],
        ...(site.contactEmail ? { email: site.contactEmail } : {}),
      },
      {
        '@type': 'WebSite',
        '@id': `${site.url}/#website`,
        name: site.name,
        url: site.url,
        inLanguage: 'en-NG',
        description: site.description,
        publisher: { '@id': `${site.url}/#org` },
      },
    ],
  };

  return (
    <>
      <Stories stories={stories} handle={profile.username} avatar={profile.avatar} />

      {lead ? (
        <section className="lead wrap" aria-labelledby="lead-title">
          <div className="lead__head">
            <p className="lead__meta">
              <Sticker kind={lead.kind} slideCount={lead.slides.length} />
              <TimeAgo iso={lead.timestamp} />
            </p>
            <h1 id="lead-title" className="lead__title">
              <Link href={`/post/${lead.slug}`}>{lead.title}</Link>
            </h1>
          </div>
          <Link href={`/post/${lead.slug}`} className="lead__media" tabIndex={-1} aria-hidden="true">
            <IgImage src={lead.cover} fallback={lead.coverFallback} alt="" className="lead__img" eager />
          </Link>
          <div className="lead__tail">
            {lead.excerpt && <p className="lead__excerpt">{lead.excerpt}</p>}
            <Link href={`/post/${lead.slug}`} className="btn btn--solid" aria-label={`Read the full post: ${lead.title}`}>
              Read the full post
            </Link>
          </div>
        </section>
      ) : (
        <section className="empty wrap">
          <h1 className="empty__title">Nothing to show just yet</h1>
          <p>
            Instagram didn’t answer when this page was put together. It checks again every few minutes and fills in on its
            own.
          </p>
          <a className="btn btn--solid" href={site.instagramUrl} target="_blank" rel="noopener noreferrer">
            See @{site.handle} on Instagram
          </a>
        </section>
      )}

      {rest.length > 0 && (
        <section className="latest wrap" aria-labelledby="latest-heading">
          <h2 id="latest-heading" className="section-title">
            Latest gist
          </h2>
          <Feed initial={rest.slice(0, feed.pageSize).map(toSummary)} total={posts.length} startOffset={1} />
        </section>
      )}

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </>
  );
}
