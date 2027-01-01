import Link from '@/components/Link';
import { Feed } from '@/components/Feed';
import { AppleTop10 } from '@/components/AppleTop10';
import { getAppleTop10 } from '@/lib/apple';
import { GoogleFavourite } from '@/components/GoogleFavourite';
import { IgImage } from '@/components/IgImage';
import { Sticker } from '@/components/Sticker';
import { Stories } from '@/components/Stories';
import { TimeAgo } from '@/components/TimeAgo';
import { feed, site } from '@/lib/config';
import { getPosts, getProfile, getStories } from '@/lib/instagram';
import { articleSummary, getArticles, getExclusives, isExclusive } from '@/lib/articles';
import { Exclusives } from '@/components/Exclusives';
import { photoCredit } from '@/lib/articles';
import { toSummary } from '@/lib/transform';
import type { PostSummary } from '@/lib/types';

// Re-read Instagram at most every five minutes (stories move fastest).
export const revalidate = 300;

export default async function HomePage() {
  const [posts, stories, profile, chart] = await Promise.all([getPosts(), getStories(), getProfile(), getAppleTop10()]);
  const articles = getArticles();
  // Newest first: the newsroom's articles, then the saved Instagram posts.
  const all: PostSummary[] = [...articles.map(articleSummary), ...posts.map(toSummary)].sort(
    (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp),
  );
  const leadArticle = articles[0] && all[0]?.id === articles[0].id ? articles[0] : null;
  const lead = leadArticle ? null : posts.find((p) => p.id === all[0]?.id) ?? null;
  const rest = all.slice(1);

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
        sameAs: [site.instagramUrl, ...site.profiles, site.archiveUrl],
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

      {leadArticle ? (
        <section className="lead wrap" aria-labelledby="lead-title">
          <div className="lead__head">
            <p className="lead__meta">
              <span className="sticker">{isExclusive(leadArticle) ? 'Exclusive' : leadArticle.category}</span>
              <TimeAgo iso={leadArticle.publishedAt} />
            </p>
            <h1 id="lead-title" className="lead__title">
              <Link href={`/news/${leadArticle.slug}`}>{leadArticle.title}</Link>
            </h1>
          </div>
          {leadArticle.photo && (
            <figure className="lead__media lead__media--photo">
              <Link href={`/news/${leadArticle.slug}`} tabIndex={-1} aria-hidden="true">
                <IgImage src={leadArticle.photo.thumb ?? leadArticle.photo.src} fallback="/og.png" alt="" className="lead__img" eager />
              </Link>
              <figcaption className="credit">
                {photoCredit(leadArticle.photo)}
              </figcaption>
            </figure>
          )}
          <div className="lead__tail">
            {leadArticle.dek && <p className="lead__excerpt">{leadArticle.dek}</p>}
            <Link href={`/news/${leadArticle.slug}`} className="btn btn--solid" aria-label={`Read the story: ${leadArticle.title}`}>
              Read the story
            </Link>
          </div>
        </section>
      ) : lead ? (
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

      <Exclusives items={getExclusives().filter((a) => a.id !== leadArticle?.id).slice(0, 4)} />

      <div className="wrap">
        <GoogleFavourite variant="strip" slot="home_strip" />
        <AppleTop10 initial={chart} slot="home" />
      </div>

      {rest.length > 0 && (
        <section className="latest wrap" aria-labelledby="latest-heading">
          <h2 id="latest-heading" className="section-title">
            Latest gist
          </h2>
          <Feed initial={rest.slice(0, feed.pageSize)} total={all.length} startOffset={1} adContext="home" />
        </section>
      )}

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </>
  );
}
