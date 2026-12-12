import type { Metadata } from 'next';
import { pageMeta } from '@/lib/meta';
import Link from '@/components/Link';
import { DocPage } from '@/components/DocPage';
import { policyUpdated, site } from '@/lib/config';

export const metadata: Metadata = pageMeta({
  title: 'Cookie policy',
  description: `The cookies ${site.legalName} uses on talkglitz.media, only with your consent, and how to change your choice.`,
  path: '/cookies',
});

export default function CookiesPage() {
  return (
    <DocPage
      title="Cookie policy"
      updated={policyUpdated}
      lede="We use one kind of cookie: Google Analytics, to count visits and see which stories people read. It is only set if you press Accept, and you can change your mind at any time."
    >
      <h2>What cookies are</h2>
      <p>
        Cookies are small text files a website stores in your browser to remember things about you, such as a login, your
        preferences, or which pages you have visited. Similar technologies include local storage and tracking pixels. In this
        policy, “cookies” covers all of them.
      </p>

      <h2>Cookies we use</h2>
      <p>
        <strong>Audience measurement (Google Analytics), only if you accept.</strong> When you first visit talkglitz.media or
        archive.talkglitz.media we ask whether you are happy for us to use Google Analytics. If you press Accept, Google
        Analytics 4, a service of Google, sets these first-party cookies:
      </p>
      <ul>
        <li>
          <code>_ga</code>: tells visits from the same browser apart, using a random number. Kept for up to 2 years.
        </li>
        <li>
          <code>_ga_XSXWYJPL6J</code>: keeps track of the current visit. Kept for up to 2 years.
        </li>
      </ul>
      <p>
        We use this only to see how many people visit, which stories and topics they read, roughly where they are (country and
        city, from the IP address, which Google Analytics 4 does not store) and which device and browser they use. It helps us
        decide what to cover. We have switched off Google’s advertising features: no Google signals, no ad personalisation and
        no remarketing, and we never combine this information with anything that identifies you. If you press Decline, or do
        nothing, Google Analytics is not loaded at all and no analytics cookies are set.
      </p>
      <p>
        <strong>Remembering your choice (strictly necessary).</strong> We store your Accept or Decline answer in your
        browser’s local storage under the name <code>tg-consent</code>, so we don’t ask again on every page. It holds only
        your answer and the date, and expires after 12 months, when we ask again.
      </p>
      <p>
        <strong>Advertising (MGID).</strong> Story and post pages on talkglitz.media and archive.talkglitz.media show native
        ads served by MGID. MGID and its advertising partners may set or read their own cookies and similar identifiers to
        show, measure and limit how often you see ads; how they use that information is set out in{' '}
        <a href="https://www.mgid.com/privacy-policy" target="_blank" rel="noopener noreferrer">
          MGID’s privacy policy
        </a>
        . You can clear or block these cookies in your browser settings. Our own sponsored cards (marked “Sponsored”) are plain
        links and set no cookies.
      </p>
      <p>We don’t use social media tracking pixels or logins.</p>

      <h2>Changing your mind</h2>
      <p>
        You can change your choice at any time with the <a href="#cookie-settings" data-cookie-settings>Cookie settings</a>{' '}
        link at the bottom of every page. If you switch from Accept to Decline we delete the Google Analytics cookies we can
        reach and stop loading it. You can also use Google’s{' '}
        <a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noopener noreferrer">
          Analytics opt-out browser add-on
        </a>
        .
      </p>

      <h2>Third parties</h2>
      <p>
        Google’s use of the information it collects through Google Analytics is described in{' '}
        <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">
          how Google uses information from sites that use its services
        </a>
        .
      </p>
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
        You can also see, block and delete cookies in your browser’s settings. Blocking them won’t affect how this site works.
        Your browser’s help pages explain how:{' '}
        <a href="https://support.google.com/chrome/answer/95647" target="_blank" rel="noopener noreferrer">Chrome</a>,{' '}
        <a href="https://support.apple.com/guide/safari/manage-cookies-sfri11471/mac" target="_blank" rel="noopener noreferrer">Safari</a>,{' '}
        <a href="https://support.mozilla.org/kb/enhanced-tracking-protection-firefox-desktop" target="_blank" rel="noopener noreferrer">Firefox</a>,{' '}
        <a href="https://support.microsoft.com/microsoft-edge/delete-cookies-in-microsoft-edge-63947406-40ac-c3b8-57b9-2a946a29ae09" target="_blank" rel="noopener noreferrer">Edge</a>.
      </p>

      <h2>If this changes</h2>
      <p>
        If we add or change cookies, we will update this page and the date at the top first, and ask for your consent again
        where the law requires it.
      </p>
      <p>
        Questions? See our <Link href="/privacy">privacy policy</Link> or <Link href="/contact">contact us</Link>.
      </p>
    </DocPage>
  );
}
