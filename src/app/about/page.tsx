import type { Metadata } from 'next';
import { Icon } from '@/components/Icon';
import { site } from '@/lib/config';
import { formatCount } from '@/lib/format';
import { getProfile } from '@/lib/instagram';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'About',
  description: `What ${site.name} is and where these posts come from.`,
  alternates: { canonical: '/about' },
};

export default async function AboutPage() {
  const profile = await getProfile();

  return (
    <section className="about wrap">
      <h1 className="page-head__title">About {site.name}</h1>

      <div className="about__body">
        <p className="about__lede">{profile.bio || site.description}</p>
        <p>
          {site.name} covers Nigerian celebrities, music, film, style and the conversations around them. We publish on
          Instagram first, and this site is that same feed laid out for reading: every post gets its own page, hashtags
          become topics, and today’s stories sit at the top until they expire.
        </p>
        <p>
          Posts appear here within a few minutes of going up on Instagram. To comment, like or message us, open any post
          on Instagram.
        </p>

        {(profile.followers !== null || profile.mediaCount !== null) && (
          <dl className="about__facts">
            {profile.followers !== null && (
              <div>
                <dt>Instagram followers</dt>
                <dd>{formatCount(profile.followers)}</dd>
              </div>
            )}
            {profile.mediaCount !== null && (
              <div>
                <dt>Posts so far</dt>
                <dd>{formatCount(profile.mediaCount)}</dd>
              </div>
            )}
          </dl>
        )}

        <div className="about__actions">
          <a className="btn btn--solid" href={site.instagramUrl} target="_blank" rel="noopener noreferrer">
            <Icon name="instagram" size={18} />
            Follow @{profile.username}
          </a>
          {site.contactEmail && (
            <a className="btn btn--line" href={`mailto:${site.contactEmail}`}>
              Email us about adverts and tips
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
