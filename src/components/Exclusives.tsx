import Link from '@/components/Link';
import { plainTitle, type Article } from '@/lib/articles';
import { IgImage } from './IgImage';

/** Cards for talkGlitz Exclusives, each with its own 4:5 cover. */
export function ExclusiveGrid({ items, heading = 'h3' }: { items: Article[]; heading?: 'h2' | 'h3' }) {
  const H = heading;
  return (
    <ul className="excl__grid">
      {items.map((a) => (
        <li key={a.id} className="excl__item">
          <Link href={`/news/${a.slug}`} className="card__link">
            <span className="card__media">
              <IgImage src={a.photo?.thumb ?? a.photo?.src ?? null} fallback="/og.png" alt="" className="card__img" />
            </span>
            <H className="card__title excl__name">{plainTitle(a)}</H>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The homepage section. Hidden until there is at least one exclusive to show. */
export function Exclusives({ items }: { items: Article[] }) {
  if (items.length === 0) return null;
  return (
    <section className="excl wrap" aria-labelledby="excl-heading">
      <div className="excl__head">
        <h2 id="excl-heading" className="section-title">
          talkGlitz Exclusives
        </h2>
        <Link href="/topic/exclusives" className="excl__all">
          See all
        </Link>
      </div>
      <ExclusiveGrid items={items} />
    </section>
  );
}
