import Link from '@/components/Link';
import { getArticles } from '@/lib/articles';
import { site } from '@/lib/config';
import { formatDate } from '@/lib/format';

/**
 * Every article as plain links, 50 to a page. The home and topic pages load
 * older stories with a button, which search engines don't press, so these
 * pages are how crawlers (and readers) reach the whole back catalogue.
 */
const PER_PAGE = 50;
export const allStoriesPath = (n: number) => (n === 1 ? '/topic/all-stories' : `/topic/all-stories/${n}`);
export const allStoriesPages = () => Math.max(1, Math.ceil(getArticles().length / PER_PAGE));

export function AllStories({ page }: { page: number }) {
  const all = getArticles();
  const pages = allStoriesPages();
  const list = all.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${site.url}${allStoriesPath(page)}`,
    url: `${site.url}${allStoriesPath(page)}`,
    name: 'All stories',
    inLanguage: 'en-NG',
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: list.map((a, i) => ({ '@type': 'ListItem', position: i + 1, url: `${site.url}/news/${a.slug}`, name: a.title })),
    },
  };
  return (
    <section className="wrap latest latest--page" aria-labelledby="all-heading">
      <header className="page-head">
        <h1 id="all-heading" className="page-head__title">All stories</h1>
        <p className="page-head__note">
          {all.length} stories, newest first{page > 1 ? `. Page ${page} of ${pages}` : ''}
        </p>
      </header>
      <ul className="all-stories">
        {list.map((a) => (
          <li key={a.id}>
            <Link href={`/news/${a.slug}`}>{a.title}</Link>
            <span className="all-stories__meta">{a.category}, {formatDate(a.publishedAt)}</span>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <nav className="all-stories__pages" aria-label="Pages">
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <Link key={n} href={allStoriesPath(n)} aria-label={`Page ${n}`} aria-current={n === page ? 'page' : undefined}>{n}</Link>
          ))}
        </nav>
      )}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </section>
  );
}
