import Link from 'next/link';
import { site } from '@/lib/config';
import { Wordmark } from './Masthead';

export function Footer({ bio }: { bio: string }) {
  return (
    <footer className="foot">
      <div className="foot__inner wrap">
        <div className="foot__brand">
          <Wordmark />
          <p>{bio || site.description}</p>
        </div>
        <ul className="foot__links">
          <li>
            <a href={site.instagramUrl} target="_blank" rel="noopener noreferrer">
              Instagram
            </a>
          </li>
          <li>
            <Link href="/about">About</Link>
          </li>
          <li>
            <a href="/feed.xml">RSS feed</a>
          </li>
          {site.contactEmail && (
            <li>
              <a href={`mailto:${site.contactEmail}`}>Contact</a>
            </li>
          )}
        </ul>
        <p className="foot__fine">
          Every post on this site is published first on our Instagram, @{site.handle}. © {new Date().getFullYear()} {site.name} Media.
        </p>
      </div>
    </footer>
  );
}
