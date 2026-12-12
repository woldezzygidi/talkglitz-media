import type { Metadata } from 'next';
import { pageMeta } from '@/lib/meta';
import Link from '@/components/Link';
import { DocPage } from '@/components/DocPage';
import { policyUpdated, site } from '@/lib/config';

export const metadata: Metadata = pageMeta({
  title: 'Privacy policy',
  description: `What personal information ${site.legalName} collects when you read talkglitz.media, and your rights over it.`,
  path: '/privacy',
});

export default function PrivacyPage() {
  const contact = site.contactEmail ? (
    <a href={`mailto:${site.contactEmail}?subject=Privacy%20request`}>{site.contactEmail}</a>
  ) : (
    <Link href="/contact#privacy">our contact page</Link>
  );

  return (
    <DocPage
      title="Privacy policy"
      updated={policyUpdated}
      lede="The short version: you can read everything on this site without an account, we only use Google Analytics if you say yes, ads are served by MGID, and we never sell your information."
    >
      <h2>Who we are</h2>
      <p>
        This policy covers talkglitz.media and archive.talkglitz.media (together, “the site”), run by {site.legalName} (“we”,
        “us”). We decide how the personal information described here is used, which makes us its controller under the Nigeria
        Data Protection Act 2023 and, for readers in the UK and European Union, the UK GDPR and EU GDPR. You can reach us
        about anything in this policy at {contact}.
      </p>

      <h2>What we collect, and why</h2>
      <h3>When you read the site</h3>
      <p>
        We don’t ask you for any personal information to read the site. Ads on story and post pages are served by MGID, which may use its own cookies (see our cookie policy). Like
        every website, though, some technical information is processed so pages can reach you, and with your permission we
        measure how the site is used:
      </p>
      <ul>
        <li>
          <strong>Server logs.</strong> Our hosting provider, Vercel, receives your IP address, browser type, the page you
          asked for and the time, in order to deliver the page and protect the site from abuse. These logs are kept for a short
          period and are not used to build a profile of you. Our reason for this processing is our legitimate interest in
          running a secure website.
        </li>
        <li>
          <strong>Instagram images and videos.</strong> The photos and videos in our posts are loaded straight from
          Instagram’s servers, run by Meta Platforms. When your browser fetches them, Meta receives your IP address and
          browser information, as it would if you opened the post on Instagram. Meta’s use of that information is covered by{' '}
          <a href="https://privacycenter.instagram.com/policy" target="_blank" rel="noopener noreferrer">
            Instagram’s privacy policy
          </a>
          .
        </li>
        <li>
          <strong>Google Analytics, only if you accept.</strong> If you press Accept on the cookie notice, Google Analytics 4
          records the pages you view, how you arrived (for example from Instagram or a search engine), your approximate
          location (country and city, worked out from your IP address, which Google Analytics 4 does not store), and your
          device and browser type, linked to a random identifier in a cookie. We use these statistics only to understand our
          audience and decide what to cover. Our legal basis is your consent, which you can withdraw at any time from the{' '}
          <a href="#cookie-settings" data-cookie-settings>Cookie settings</a> link. Google’s advertising features are turned
          off. Google Analytics keeps detailed visit data for 2 months and data tied to the random identifier for up to 14
          months, after which it is deleted. See our <Link href="/cookies">cookie policy</Link>.
        </li>
      </ul>

      <h3>When you contact us</h3>
      <p>
        If you email us or message us on Instagram, we receive your name, contact details and whatever you choose to send. We
        use it only to reply and to deal with your request, for example a news tip, a press release or a correction. We
        keep this correspondence for as long as we need it for that purpose, and for up to three years afterwards in case of
        follow-up or a legal claim. We protect the identity of sources who ask to stay anonymous.
      </p>

      <h3>People who appear in our stories</h3>
      <p>
        As a news publisher we report on public figures and matters of public interest, which can involve personal
        information. We do this under the journalism provisions of data protection law and our legitimate interest in
        reporting the news. If you appear in a story and believe we have got something wrong, see{' '}
        <Link href="/contact#corrections">corrections</Link>.
      </p>

      <h2>What we don’t do</h2>
      <ul>
        <li>We don’t set analytics cookies without your consent. See our <Link href="/cookies">cookie policy</Link>.</li>
        <li>We don’t use tracking pixels or fingerprinting. Our ad network, MGID, is the only third party that may set advertising cookies.</li>
        <li>We don’t sell, rent or trade personal information.</li>
        <li>We don’t have user accounts, comments or a mailing list on the site.</li>
      </ul>
      <p>
        The share buttons on each post are ordinary links. Nothing is sent to WhatsApp or X unless you click one, and then
        that service’s own privacy policy applies.
      </p>

      <h2>Who else handles information</h2>
      <ul>
        <li>
          <strong>Vercel Inc.</strong> hosts the site and processes server logs on our behalf.
        </li>
        <li>
          <strong>Meta Platforms</strong> serves Instagram images and videos, and handles any Instagram messages you send us.
        </li>
        <li>
          <strong>DreamHost</strong> hosts our email.
        </li>
        <li>
          <strong>Google</strong> provides Google Analytics, if you accept it, and processes that data on our behalf.
        </li>
      </ul>
      <p>
        These providers may process information outside Nigeria, the UK or the EU, including in the United States. Where they
        do, they rely on recognised safeguards for international transfers, such as standard contractual clauses.
      </p>

      <h2>Your rights</h2>
      <p>Depending on where you live, you have the right to:</p>
      <ul>
        <li>ask whether we hold personal information about you, and get a copy of it;</li>
        <li>have inaccurate information corrected;</li>
        <li>have information deleted, or its use restricted;</li>
        <li>object to our use of it; and</li>
        <li>withdraw any consent you have given.</li>
      </ul>
      <p>
        To use any of these rights, contact us at {contact}. We will reply within one month. You also have the right to
        complain to a data protection authority: in Nigeria the{' '}
        <a href="https://ndpc.gov.ng" target="_blank" rel="noopener noreferrer">
          Nigeria Data Protection Commission
        </a>
        , in the UK the{' '}
        <a href="https://ico.org.uk" target="_blank" rel="noopener noreferrer">
          Information Commissioner’s Office
        </a>
        , or in the EU your local supervisory authority. We would appreciate the chance to put things right first.
      </p>

      <h2>Children</h2>
      <p>
        The site is meant for a general adult audience. We don’t knowingly collect personal information from children under
        13. If you believe a child has sent us personal information, contact us and we will delete it.
      </p>

      <h2>Security</h2>
      <p>
        The site is served only over encrypted connections (HTTPS), runs no logins or forms that store data, and is hosted on
        infrastructure with industry-standard security. Access to our email and accounts is limited to our team.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        If we change how we handle personal information, we will update this page and the date at the top before the change
        takes effect.
      </p>
    </DocPage>
  );
}
