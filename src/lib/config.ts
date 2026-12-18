/**
 * Site-wide settings. Safe to import from both server and client components:
 * nothing secret lives here.
 */

const handle = (process.env.NEXT_PUBLIC_IG_HANDLE || 'talkglitz').replace(/^@/, '');

export const site = {
  name: 'TalkGlitz',
  handle,
  url: (process.env.NEXT_PUBLIC_SITE_URL || 'https://talkglitz.media').replace(/\/+$/, ''),
  instagramUrl: `https://www.instagram.com/${handle}/`,
  description:
    'Nigerian celebrity news, music, Nollywood and pop culture: original reporting from TalkGlitz.',
  locale: 'en-NG',
  timeZone: 'Africa/Lagos',
  /** Tips, press releases, advertising and promotional content for review. */
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'media@talkglitz.media',
  /** The business behind the site, as named in the legal pages. */
  legalName: 'TalkGlitz Media',
  archiveUrl: 'https://archive.talkglitz.media',
  /** Our other official profiles (used in the structured data search engines read). */
  profiles: ['https://x.com/talkglitz', 'https://www.linkedin.com/company/10484396'],
} as const;

/** Date the privacy and cookie policies last changed. Update it whenever they do. */
export const policyUpdated = '18 December 2026';

export const feed = {
  /** Seconds before the site asks Instagram for posts again. */
  postsRevalidate: 600,
  /** Stories move faster, so they are checked more often. */
  storiesRevalidate: 300,
  /** Posts shown per "Show more" click. */
  pageSize: 12,
} as const;
