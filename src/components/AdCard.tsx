import { adHref, type Ad } from '@/lib/ads';

/**
 * A sponsored card. Two layouts:
 * - "feed": sits in the story grid like any other card (square banner, headline, pitch, button).
 * - "inline": sits inside an article between paragraphs, banner beside the pitch on wide screens.
 *
 * The whole card is one link (rel="sponsored") and is always labelled as an ad.
 */
export function AdCard({ ad, slot, layout = 'feed' }: { ad: Ad; slot: string; layout?: 'feed' | 'inline' }) {
  const href = adHref(ad, slot);
  return (
    <aside className={`ad ad--${layout}`} aria-label={`Sponsored: ${ad.brand}`}>
      <a className="ad__link" href={href} target="_blank" rel="sponsored noopener" data-ad={ad.id} data-slot={slot}>
        <span className="ad__media">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="ad__img"
            src={ad.image.src}
            alt={ad.image.alt}
            width={ad.image.width}
            height={ad.image.height}
            loading="lazy"
            decoding="async"
          />
          <span className="sticker ad__sticker">Sponsored</span>
        </span>
        <span className="ad__text">
          <span className="ad__brand">{ad.brand}</span>
          <span className="ad__headline">{ad.headline}</span>
          <span className="ad__pitch">{ad.pitch}</span>
          <span className="btn btn--solid ad__cta">
            {ad.cta}
            <span aria-hidden="true"> →</span>
          </span>
        </span>
      </a>
    </aside>
  );
}
