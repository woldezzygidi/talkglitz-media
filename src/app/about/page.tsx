import type { Metadata } from 'next';
import { pageMeta } from '@/lib/meta';
import Link from '@/components/Link';
import { DocPage } from '@/components/DocPage';
import { Icon } from '@/components/Icon';
import { site } from '@/lib/config';
import { formatCount } from '@/lib/format';
import { getProfile } from '@/lib/instagram';

export const revalidate = 3600;

export const metadata: Metadata = pageMeta({
  title: 'About us',
  description: `${site.legalName} covers Nigerian celebrities, music, film, style and pop culture. Who we are and how we work.`,
  path: '/about',
});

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

      <h2 id="how-we-report">How we report</h2>
      <p>
        Since December 2026, TalkGlitz publishes its own stories. Every hour our newsroom reads Nigeria’s entertainment
        outlets and Google News, looks at what Nigerians are searching for, and picks the few stories most worth telling.
        Each one is reported across every outlet covering it, researched for backstory, and written as an original
        TalkGlitz article.
      </p>
      <p>
        We use AI tools (Google Gemini) to help draft these articles, under strict rules, and nothing is published unless it
        passes our checks:
      </p>
      <ul>
        <li>
          <strong>Verified before it’s published.</strong> A story needs at least two independent reports. Facts we state
          are confirmed by two or more of them, by the people involved in their own words, or by established background
          records. A separate check maps every claim to its evidence and stops anything that isn’t supported.
        </li>
        <li>
          <strong>Open about our checks.</strong> Every article lists the reporting it was verified against, under “How we
          checked this”.
        </li>
        <li>
          <strong>Our own words.</strong> Articles are checked against the sources so that none copies their writing.
        </li>
        <li>
          <strong>Care with people.</strong> We don’t cover crimes or allegations involving private people, deaths of private
          people, children, or health claims, and allegations stay allegations.
        </li>
        <li>
          <strong>Real photos, credited.</strong> Every picture is checked to show the people or event in the story, with no
          watermarks, logos or AI-made images, and is credited to its owner: usually the person’s own official Instagram, or a
          freely licensed photo credited to its photographer. Their videos and posts play right here on the page.
        </li>
      </ul>
      <p>
        Spotted a mistake? <Link href="/contact#corrections">Tell us</Link> and we will correct it in the open.
      </p>
      <p>
        You can still follow us on Instagram at{' '}
        <a href={site.instagramUrl} target="_blank" rel="noopener noreferrer">
          @{site.handle}
        </a>
        . Our earlier Instagram posts stay on this site at the same addresses.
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

      <h2>Get in touch</h2>
      <p>
        For news tips, press releases, corrections or anything else, see our{' '}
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
