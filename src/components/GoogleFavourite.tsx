import { site } from '@/lib/config';

/**
 * "Add TalkGlitz on Google": Google's favourite-sources deep link (formerly
 * "preferred sources"). Once added, readers see more of our stories in Top
 * Stories and Search. Google asks for "Add to favorites" wording on the button.
 */
const host = new URL(site.url).host.replace(/^www\./, '');
export const GOOGLE_FAVOURITE_URL = `https://www.google.com/preferences/favorites?q=${encodeURIComponent(host)}`;

function GoogleG({ size = 24 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/news/media/google-g.svg" alt="" width={size} height={size} className="gfav__g" decoding="async" />;
}

export function GoogleFavourite({ variant = 'card', slot }: { variant?: 'card' | 'chip' | 'strip'; slot: string }) {
  const common = {
    href: GOOGLE_FAVOURITE_URL,
    target: '_blank',
    rel: 'noopener',
    'data-gfav': slot,
  } as const;

  if (variant === 'chip') {
    return (
      <a {...common} className="gfav-chip" aria-label={`Add ${site.name} to your favourite sources on Google`}>
        <GoogleG size={18} />
        <span>
          Add <strong>{site.name}</strong> on Google
        </span>
        <span className="gfav-chip__star" aria-hidden="true">★</span>
      </a>
    );
  }

  return (
    <aside className={`gfav gfav--${variant}`} aria-label="Follow us on Google">
      <a {...common} className="gfav__link">
        <span className="gfav__badge" aria-hidden="true">
          <GoogleG size={variant === 'strip' ? 30 : 36} />
        </span>
        <span className="gfav__text">
          <span className="gfav__title">See {site.name} first on Google</span>
          <span className="gfav__pitch">
            Add us to your favourite sources and our stories show up first in Top Stories and Search. One tap, free.
          </span>
        </span>
        <span className="gfav__cta">
          <span aria-hidden="true">★</span> Add to favourites
        </span>
      </a>
    </aside>
  );
}
