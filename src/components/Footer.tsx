import Link from '@/components/Link';
import { site } from '@/lib/config';
import { Wordmark } from './Masthead';
import { GOOGLE_FAVOURITE_URL } from './GoogleFavourite';

export function Footer({ bio }: { bio: string }) {
  return (
    <footer className="foot">
      <div className="foot__inner wrap">
        <div className="foot__brand">
          <Wordmark />
          <p>{bio || site.description}</p>
        </div>
        <nav className="foot__cols" aria-label="Footer">
          <ul className="foot__links">
            <li><Link href="/topic/all-stories">All stories</Link></li>
            <li><Link href="/about">About us</Link></li>
            <li><Link href="/contact">Contact us</Link></li>
            <li><Link href="/contact#tips">Send a tip</Link></li>
            <li><Link href="/contact#advertise">Advertise</Link></li>
            <li><a href={site.archiveUrl}>Archive</a></li>
          </ul>
          <ul className="foot__links">
            <li>
              <a href={site.instagramUrl} target="_blank" rel="noopener noreferrer">Instagram</a>
            </li>
            <li><a href={GOOGLE_FAVOURITE_URL} target="_blank" rel="noopener" data-gfav="footer">Add us on Google</a></li>
            <li><a href="/feed.xml">RSS feed</a></li>
            <li><Link href="/privacy">Privacy policy</Link></li>
            <li><Link href="/cookies">Cookie policy</Link></li>
            <li><a href="#cookie-settings" data-cookie-settings>Cookie settings</a></li>
          </ul>
        </nav>
        <p className="foot__fine">
          © {new Date().getFullYear()} {site.legalName}. Original Nigerian entertainment news since 2015. Follow us on Instagram, @{site.handle}.
        </p>
      </div>
    </footer>
  );
}
