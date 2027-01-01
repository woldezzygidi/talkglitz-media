import Link from '@/components/Link';
import { site } from '@/lib/config';
import type { Tag } from '@/lib/types';
import { Icon } from './Icon';

export function Wordmark() {
  return (
    <span className="wordmark">
      {/* Decorative: the name is spelled out beside it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.webp" alt="" width={56} height={56} className="wordmark__logo" />
      talkGlitz
    </span>
  );
}

export function Masthead({ topics, hasStories }: { topics: Tag[]; hasStories: boolean }) {
  return (
    <header className="mast">
      <div className="mast__bar wrap">
        <Link href="/" aria-label={`${site.name} home`} className="mast__home">
          <Wordmark />
        </Link>
        <a className="btn btn--solid" href={site.instagramUrl} target="_blank" rel="noopener noreferrer">
          <Icon name="instagram" size={18} />
          <span>
            Follow<span className="mast__handle"> @{site.handle}</span>
          </span>
        </a>
      </div>

      <nav className="mast__nav" aria-label="Sections and topics">
        <ul className="mast__list">
          <li>
            <Link href="/" className="mast__link">
              Latest
            </Link>
          </li>
          <li>
            <Link href="/topic/all-stories" className="mast__link">
              All stories
            </Link>
          </li>
          <li>
            <Link href="/topic/exclusives" className="mast__link">
              Exclusives
            </Link>
          </li>
          {hasStories && (
            <li>
              <Link href="/#stories" className="mast__link">
                Stories
              </Link>
            </li>
          )}
          <li>
            <Link href="/about" className="mast__link">
              About
            </Link>
          </li>
          {topics.length > 0 && <li className="mast__rule" aria-hidden="true" />}
          {topics.map((tag) => (
            <li key={tag.slug}>
              <Link href={`/topic/${encodeURIComponent(tag.slug)}`} className="mast__link mast__link--topic">
                #{tag.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
