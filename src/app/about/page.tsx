import type { Metadata } from 'next';
import Link from 'next/link';
import { DocPage } from '@/components/DocPage';
import { Icon } from '@/components/Icon';
import { site } from '@/lib/config';
import { formatCount } from '@/lib/format';
import { getProfile } from '@/lib/instagram';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'About us',
  description: `${site.legalName} covers Nigerian celebrities, music, film, style and pop culture. Who we are and how we work.`,
  alternates: { canonical: '/about' },
};

export default async function AboutPage() {
  const profile = await getProfile();

  return (
    <DocPage
      title="About TalkGlitz"
      lede="Nigerian entertainment and pop culture, told quickly, told fairly, and told the way Nigerians actually talk about it."
    >
      <p>
        {site.legalName} has covered Nigeria’s entertainment scene since 2015: celebrity news, Afrobeats and the wider music
        industry, Nollywood and the box office, fashion and owambe culture, reality TV, sport, and the conversations that take
        over the timeline. Over ten years our writers have published more than 23,000 stories.
      </p>

      <h2>How we publish today</h2>
      <p>
        Our newsroom now publishes first on Instagram at{' '}
        <a href={site.instagramUrl} target="_blank" rel="noopener noreferrer">
          @{site.handle}
        </a>
        , because that is where most of our readers are. This website is the same feed laid out for reading: every post gets
        its own page, hashtags become topics you can follow, and the day’s stories sit at the top until they expire. New posts
        appear here within minutes of going up on Instagram.
      </p>
      <p>
        Everything we published between 2015 and 2026 is kept in the{' '}
        <a href={site.archiveUrl}>TalkGlitz Archive</a>, searchable and at the same addresses it always had.
      </p>

      <h2>What we stand for</h2>
      <ul>
        <li>
          <strong>Accuracy before speed.</strong> We would rather be second and right. When a story is still developing, we say
          so.
        </li>
        <li>
          <strong>Fairness.</strong> People we write about get a fair hearing, and we give them the chance to respond.
        </li>
        <li>
          <strong>Corrections in the open.</strong> If we get something wrong, we fix it and say what changed. See{' '}
          <Link href="/contact#corrections">how to ask for a correction</Link>.
        </li>
        <li>
          <strong>Clear labels.</strong> Paid or sponsored content is always marked as such, and never dressed up as news.
        </li>
      </ul>

      {(profile.followers !== null || profile.mediaCount !== null) && (
        <dl className="doc__facts">
          {profile.followers !== null && (
            <div>
              <dt>Instagram followers</dt>
              <dd>{formatCount(profile.followers)}</dd>
            </div>
          )}
          {profile.mediaCount !== null && (
            <div>
              <dt>Instagram posts</dt>
              <dd>{formatCount(profile.mediaCount)}</dd>
            </div>
          )}
          <div>
            <dt>Stories in the archive</dt>
            <dd>23K+</dd>
          </div>
        </dl>
      )}

      <h2>Work with us</h2>
      <p>
        For news tips, advertising and partnerships, press enquiries or anything else, see our{' '}
        <Link href="/contact">contact page</Link>.
      </p>

      <div className="doc__actions">
        <a className="btn btn--solid" href={site.instagramUrl} target="_blank" rel="noopener noreferrer">
          <Icon name="instagram" size={18} />
          Follow @{site.handle}
        </a>
        <Link className="btn btn--line" href="/contact">
          Contact us
        </Link>
      </div>
    </DocPage>
  );
}
