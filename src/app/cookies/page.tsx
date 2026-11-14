import type { Metadata } from 'next';
import { pageMeta } from '@/lib/meta';
import Link from 'next/link';
import { DocPage } from '@/components/DocPage';
import { policyUpdated, site } from '@/lib/config';

export const metadata: Metadata = pageMeta({
  title: 'Cookie policy',
  description: `${site.legalName} sets no cookies on talkglitz.media. What that means, and what third parties may do.`,
  path: '/cookies',
});

export default function CookiesPage() {
  return (
    <DocPage
      title="Cookie policy"
      updated={policyUpdated}
      lede="We don’t set any cookies on talkglitz.media or archive.talkglitz.media. That is why you won’t see a cookie banner here."
    >
      <h2>What cookies are</h2>
      <p>
        Cookies are small text files a website stores in your browser to remember things about you, such as a login, your
        preferences, or which pages you have visited. Similar technologies include local storage and tracking pixels. In this
        policy, “cookies” covers all of them.
      </p>

      <h2>Cookies we use</h2>
      <p>None. The site does not set cookies or use similar storage, in any part of the site, for any purpose:</p>
      <ul>
        <li>no analytics or audience measurement;</li>
        <li>no advertising or retargeting;</li>
        <li>no social media tracking pixels;</li>
        <li>no accounts or logins that would need a session cookie.</li>
      </ul>
      <p>
        Features that might normally rely on cookies work without them. For example, the archive search runs entirely in your
        browser and doesn’t save what you type.
      </p>

      <h2>Third parties</h2>
      <p>
        Post images and videos are loaded from Instagram’s servers, run by Meta Platforms. Loading them is not designed to set
        cookies, but if your browser already holds Instagram or Facebook cookies, for example because you are logged in to
        Instagram, your browser may send them with those requests. That is controlled by Meta, not by us, and is covered by{' '}
        <a href="https://privacycenter.instagram.com/policy/cookies" target="_blank" rel="noopener noreferrer">
          Instagram’s cookie policy
        </a>
        .
      </p>
      <p>
        If you follow a link from our site, such as a share button or “View on Instagram”, the site you arrive at may set its
        own cookies under its own policy.
      </p>

      <h2>Managing cookies in your browser</h2>
      <p>
        You can see, block and delete cookies in your browser’s settings, and most browsers can block third-party cookies
        altogether. Doing so won’t affect how this site works. Your browser’s help pages explain how:{' '}
        <a href="https://support.google.com/chrome/answer/95647" target="_blank" rel="noopener noreferrer">Chrome</a>,{' '}
        <a href="https://support.apple.com/guide/safari/manage-cookies-sfri11471/mac" target="_blank" rel="noopener noreferrer">Safari</a>,{' '}
        <a href="https://support.mozilla.org/kb/enhanced-tracking-protection-firefox-desktop" target="_blank" rel="noopener noreferrer">Firefox</a>,{' '}
        <a href="https://support.microsoft.com/microsoft-edge/delete-cookies-in-microsoft-edge-63947406-40ac-c3b8-57b9-2a946a29ae09" target="_blank" rel="noopener noreferrer">Edge</a>.
      </p>

      <h2>If this changes</h2>
      <p>
        If we ever add cookies, for example for audience measurement, we will update this page first and, where the law
        requires it, ask for your consent before setting any that aren’t strictly necessary.
      </p>
      <p>
        Questions? See our <Link href="/privacy">privacy policy</Link> or <Link href="/contact">contact us</Link>.
      </p>
    </DocPage>
  );
}
