import { createHash } from 'node:crypto';
import { Fragment } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from '@/components/Link';
import { AdCard } from '@/components/AdCard';
import { Embeds } from '@/components/Embeds';
import { MgidWidget } from '@/components/MgidWidget';
import { PhotoViewer } from '@/components/PhotoViewer';
import { PostCard } from '@/components/PostCard';
import { ShareBar } from '@/components/ShareBar';
import { GoogleFavourite } from '@/components/GoogleFavourite';
import { TimeAgo } from '@/components/TimeAgo';
import { articleSummary, articleText, getArticle, getArticles, relatedArticles, topicSlugs } from '@/lib/articles';
import { photoCredit } from '@/lib/articles';
import { otherAd, pickAd } from '@/lib/ads';
import { MGID_WIDGETS } from '@/lib/mgid';
import { site } from '@/lib/config';
import { formatFull } from '@/lib/format';

/** A picture's full address (stored ones start with /news/media/). */
const abs = (src: string) => (src.startsWith('http') ? src : `${site.url}${src}`);
import { getPosts } from '@/lib/instagram';

type Params = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return getArticles().map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const a = getArticle((await params).slug);
  if (!a) return { title: 'Story not found', robots: { index: false } };
  const url = `${site.url}/news/${a.slug}`;
  // ?v= changes whenever the story photo changes, so X, Facebook and LinkedIn
  // fetch the new picture instead of a copy they saved earlier.
  const v = createHash('sha1').update(`a3:${a.photo?.src ?? ''}`).digest('hex').slice(0, 8);
  const image = { url: `${site.url}/api/share/${a.id}?v=${v}`, width: 1200, height: 630, alt: a.title, type: 'image/jpeg' };
  return {
    title: a.title,
    description: a.dek,
    alternates: { canonical: url },
    openGraph: {
      type: 'article',
      siteName: site.name,
      locale: 'en_NG',
      title: a.title,
      description: a.dek,
      url,
      publishedTime: a.publishedAt,
      modifiedTime: a.updatedAt ?? a.publishedAt,
      section: a.category,
      tags: a.tags.map((t) => t.label),
      images: [image],
    },
    twitter: { card: 'summary_large_image', site: `@${site.handle}`, title: a.title, description: a.dek, images: [image] },
  };
}

export default async function ArticlePage({ params }: Params) {
  const a = getArticle((await params).slug);
  if (!a) notFound();
  const all = getArticles();
  const related = relatedArticles(all, a, 3);
  // Only topics with their own page are links (see topicSlugs).
  const topics = topicSlugs([...all, ...(await getPosts().catch(() => []))]);
  const url = `${site.url}/news/${a.slug}`;
  // The story's section, when it has a topic page of its own (for the breadcrumb).
  const sectionTopic = topics.has(a.category.toLowerCase()) ? a.category.toLowerCase() : null;
  const updated = a.updatedAt && Date.parse(a.updatedAt) - Date.parse(a.publishedAt) > 5 * 60_000 ? a.updatedAt : null;
  // Two ads per story: one mid-read (after the third block, when the reader is
  // committed), the other at the end. Which goes where alternates by story.
  const midAd = pickAd(a.id);
  const endAd = otherAd(midAd);
  // After a paragraph (never straight after a subheading), from the third block on.
  const midIdx = a.body.findIndex((b, i) => i >= 2 && typeof b === 'string' && typeof a.body[i + 1] !== 'string');
  const midAt = midIdx >= 0 ? midIdx : a.body.length - 1;
  // MGID in-article sits in the second half of longer stories, after a paragraph
  // and at least two blocks after our own mid-story card.
  const mgIdx = a.body.findIndex((b, i) => i >= Math.max(midAt + 2, Math.ceil(a.body.length / 2)) && typeof b === 'string' && typeof a.body[i + 1] !== 'string' && i < a.body.length - 1);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'NewsArticle',
        '@id': `${url}#article`,
        headline: a.title.length > 110 ? `${a.title.slice(0, 109)}…` : a.title,
        description: a.dek,
        articleBody: articleText(a),
        articleSection: a.category,
        wordCount: a.words,
        datePublished: a.publishedAt,
        dateModified: a.updatedAt ?? a.publishedAt,
        url,
        mainEntityOfPage: { '@type': 'WebPage', '@id': url },
        image: [
          { '@type': 'ImageObject', url: `${site.url}/api/share/${a.id}`, width: 1200, height: 630 },
          ...(a.photo ? [{ '@type': 'ImageObject', url: abs(a.photo.src), ...(a.photo.width && a.photo.height ? { width: a.photo.width, height: a.photo.height } : {}), caption: photoCredit(a.photo) }] : []),
        ],
        thumbnailUrl: `${site.url}/api/share/${a.id}`,
        // The parts a voice assistant or AI answer should read out first.
        speakable: { '@type': 'SpeakableSpecification', cssSelector: ['.article__title', '.article__dek'] },
        keywords: a.tags.map((t) => t.label).join(', ') || undefined,
        about: a.people.map((name) => ({ '@type': 'Thing', name })),
        citation: a.sources.map((s) => s.url),
        inLanguage: 'en-NG',
        isAccessibleForFree: true,
        author: { '@type': 'Organization', '@id': `${site.url}/#org`, name: `${site.name} Newsroom`, url: `${site.url}/about` },
        publisher: { '@id': `${site.url}/#org` },
        isPartOf: { '@id': `${site.url}/#website` },
      },
      {
        '@type': 'NewsMediaOrganization',
        '@id': `${site.url}/#org`,
        name: site.legalName,
        url: site.url,
        logo: { '@type': 'ImageObject', url: `${site.url}/logo.webp` },
        sameAs: [site.instagramUrl, ...site.profiles, site.archiveUrl],
      },
      { '@type': 'WebSite', '@id': `${site.url}/#website`, name: site.name, url: site.url, publisher: { '@id': `${site.url}/#org` } },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: site.url },
          ...(sectionTopic ? [{ '@type': 'ListItem', position: 2, name: a.category, item: `${site.url}/topic/${encodeURIComponent(sectionTopic)}` }] : []),
          { '@type': 'ListItem', position: sectionTopic ? 3 : 2, name: a.title, item: url },
        ],
      },
    ],
  };

  return (
    <>
      <article className="article wrap">
        <header className="article__head">
          <p className="post__meta">
            <span className="sticker">{a.category}</span>
            <TimeAgo iso={a.publishedAt} />
          </p>
          <h1 className="article__title">{a.title}</h1>
          {a.dek && <p className="article__dek">{a.dek}</p>}
          <p className="article__byline">
            By the <Link href="/about">{site.name} Newsroom</Link>
            {updated && (
              <>
                {' · Updated '}
                <time dateTime={updated}>{formatFull(updated)}</time>
              </>
            )}
          </p>
          <div className="article__tools">
            <ShareBar url={url} title={a.title} compact />
            <GoogleFavourite variant="chip" slot="article_byline" />
          </div>
        </header>

        {a.photo && (
          <figure className="article__photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.photo.src} alt={a.photo.who} width={a.photo.width} height={a.photo.height} decoding="async" fetchPriority="high" />
            <figcaption className="credit">{photoCredit(a.photo)}</figcaption>
          </figure>
        )}

        <div className="article__body">
          {a.body.map((b, i) => {
            // Extra pictures sit between paragraphs: after the 2nd, 4th and 6th.
            const extra = i > 0 && i % 2 === 0 ? a.gallery?.[i / 2 - 1] : undefined;
            return (
              <Fragment key={i}>
                {extra && (
                  <figure className="article__photo article__photo--inline">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={extra.src} alt={extra.who} width={extra.width} height={extra.height} loading="lazy" decoding="async" />
                    <figcaption className="credit">{photoCredit(extra)}</figcaption>
                  </figure>
                )}
                {typeof b === 'string' ? <p>{b}</p> : <h2>{b.h}</h2>}
                {i === midAt && <AdCard ad={midAd} slot="article_mid" layout="inline" />}
                {i === mgIdx && <MgidWidget id={MGID_WIDGETS.inArticle} className="mg-slot--inline" />}
              </Fragment>
            );
          })}
        </div>

        {/* Pictures beyond the ones placed between paragraphs: a grid after the story. */}
        {(() => {
          const more = a.gallery?.slice(Math.floor((a.body.length - 1) / 2)) ?? [];
          return more.length ? (
            <section className="article__more" aria-label="More pictures">
              {more.map((g) => (
                <figure key={g.src} className="article__photo article__photo--grid">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.src} alt={g.who} width={g.width} height={g.height} loading="lazy" decoding="async" />
                  <figcaption className="credit">{photoCredit(g)}</figcaption>
                </figure>
              ))}
            </section>
          ) : null;
        })()}

        <PhotoViewer />
        <Embeds urls={a.embeds} />

        {a.sources.length > 0 && (
          <section className="article__sources" aria-labelledby="sources-heading">
            <h2 id="sources-heading">Sources</h2>
            <ul>
              {a.sources.map((s) => (
                <li key={s.url}>
                  {s.url.startsWith(site.url) ? <a href={s.url}>{s.name}</a> : <a href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.name}</a>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <MgidWidget id={MGID_WIDGETS.underArticle} />

        {a.tags.length > 0 && (
          <ul className="tags" aria-label="Topics">
            {a.tags.map((t) => (
              <li key={t.slug}>
                {topics.has(t.slug) ? (
                  <Link href={`/topic/${encodeURIComponent(t.slug)}`} className="tag">
                    #{t.label}
                  </Link>
                ) : (
                  <span className="tag">#{t.label}</span>
                )}
              </li>
            ))}
          </ul>
        )}

        <GoogleFavourite slot="article_end" />

        <ShareBar url={url} title={a.title} />

        <AdCard ad={endAd} slot="article_end" layout="inline" />
      </article>

      {related.length > 0 && (
        <section className="latest wrap" aria-labelledby="related-heading">
          <h2 id="related-heading" className="section-title">
            More stories
          </h2>
          <ul className="feed feed--plain">
            {related.map((r) => (
              <li key={r.id} className="feed__item">
                <PostCard post={articleSummary(r)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="wrap mg-bottom" aria-label="Promoted content">
        <MgidWidget id={MGID_WIDGETS.smart} />
      </section>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </>
  );
}
