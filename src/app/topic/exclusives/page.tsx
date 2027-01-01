import { ExclusiveGrid } from '@/components/Exclusives';
import { getExclusives, plainTitle } from '@/lib/articles';
import { site } from '@/lib/config';
import { pageMeta } from '@/lib/meta';

const description = 'talkGlitz Exclusives: our own ranked lists of the best Nigerian movies, songs, actors and new artists, and how we scored them.';

export const metadata = pageMeta({ title: 'talkGlitz Exclusives', description, path: '/topic/exclusives' });

export default function ExclusivesPage() {
  const items = getExclusives();
  const url = `${site.url}/topic/exclusives`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': url,
    url,
    name: 'talkGlitz Exclusives',
    description,
    inLanguage: 'en-NG',
    isPartOf: { '@type': 'WebSite', '@id': `${site.url}/#website`, name: site.name, url: site.url },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: items.length,
      itemListElement: items.map((a, i) => ({ '@type': 'ListItem', position: i + 1, url: `${site.url}/news/${a.slug}`, name: plainTitle(a) })),
    },
  };
  return (
    <>
      <section className="latest latest--page wrap" aria-labelledby="exclusives-heading">
        <header className="page-head">
          <h1 id="exclusives-heading" className="page-head__title">
            talkGlitz Exclusives
          </h1>
          <p className="page-head__note">Our own lists, ranked and explained.</p>
        </header>
        <ExclusiveGrid items={items} heading="h2" />
      </section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </>
  );
}
