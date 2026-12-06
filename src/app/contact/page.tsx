import type { Metadata } from 'next';
import { pageMeta } from '@/lib/meta';
import { DocPage } from '@/components/DocPage';
import { Icon } from '@/components/Icon';
import { site } from '@/lib/config';

export const metadata: Metadata = pageMeta({
  title: 'Contact us',
  description: `How to reach ${site.legalName}: news tips, press releases, advertising, promotions, corrections and privacy requests.`,
  path: '/contact',
});

const email = site.contactEmail;
const mail = (subject: string) => `mailto:${email}?subject=${encodeURIComponent(subject)}`;

function Reach({ subject, label }: { subject: string; label: string }) {
  return email ? (
    <a className="btn btn--line" href={mail(subject)}>
      {label}
    </a>
  ) : (
    <a className="btn btn--line" href={`https://ig.me/m/${site.handle}`} target="_blank" rel="noopener noreferrer">
      Message us on Instagram
    </a>
  );
}

export default function ContactPage() {
  return (
    <DocPage
      title="Contact us"
      lede={
        <>
          The quickest way to reach the newsroom is a direct message to{' '}
          <a href={site.instagramUrl} target="_blank" rel="noopener noreferrer">
            @{site.handle}
          </a>{' '}
          on Instagram{email ? <> or an email to <a href={`mailto:${email}`}>{email}</a></> : null}. We read everything and
          usually reply within two working days.
        </>
      }
    >
      <div className="doc__actions">
        <a className="btn btn--solid" href={`https://ig.me/m/${site.handle}`} target="_blank" rel="noopener noreferrer">
          <Icon name="instagram" size={18} />
          Message @{site.handle}
        </a>
        {email && (
          <a className="btn btn--line" href={`mailto:${email}`}>
            Email {email}
          </a>
        )}
      </div>

      <section className="doc__block" id="tips">
        <h2>News tips and stories</h2>
        <p>
          Seen something we should cover? Send us what you know, how you know it, and any photos, videos or links. Tell us if
          you want to stay anonymous and we will protect your identity. Please don’t send anything you don’t have the right to
          share.
        </p>
        <Reach subject="News tip" label="Send a tip" />
      </section>

      <section className="doc__block" id="press">
        <h2>Press releases and publicity</h2>
        <p>
          Publicists and artist teams: send press releases, new music and event information with the release date, any
          embargo, and approved photos. We can’t promise to cover everything we receive.
        </p>
        <Reach subject="Press release" label="Send a press release" />
      </section>

      <section className="doc__block" id="advertise">
        <h2>Advertising and promotions</h2>
        <p>
          To advertise with us or have promotional content considered, email the brief, the dates and any material you want us
          to review. Every promotional piece is reviewed before it runs, and anything paid for is clearly labelled as such.
        </p>
        <Reach subject="Advertising and promotions" label="Talk to us about ads" />
      </section>

      <section className="doc__block" id="corrections">
        <h2>Corrections and complaints</h2>
        <p>
          If something we published is wrong or unfair, tell us which post (a link is best), what is incorrect, and what the
          correct information is. If you are the subject of a story and want to respond, we will hear you out. We review every
          request and update posts where we got it wrong.
        </p>
        <Reach subject="Correction request" label="Request a correction" />
      </section>

      <section className="doc__block" id="copyright">
        <h2>Copyright</h2>
        <p>
          If you believe a post uses your photo, video or other work without permission, send a link to the post, a link to or
          description of your original work, and confirmation that you own it or act for the owner. We will review it promptly
          and remove or credit the material where appropriate.
        </p>
        <Reach subject="Copyright notice" label="Report a copyright issue" />
      </section>

      <section className="doc__block" id="privacy">
        <h2>Privacy requests</h2>
        <p>
          To ask what personal information we hold about you, or to have it corrected or deleted, see our{' '}
          <a href="/privacy">privacy policy</a> and contact us using the subject “Privacy request”.
        </p>
        <Reach subject="Privacy request" label="Make a privacy request" />
      </section>
    </DocPage>
  );
}
