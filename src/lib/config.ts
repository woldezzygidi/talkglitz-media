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
    'Nigerian celebrity gist, music, film and pop culture from TalkGlitz, the moment it lands on our Instagram.',
  locale: 'en-NG',
  timeZone: 'Africa/Lagos',
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || '',
} as const;

export const feed = {
  /** Seconds before the site asks Instagram for posts again. */
  postsRevalidate: 600,
  /** Stories move faster, so they are checked more often. */
  storiesRevalidate: 300,
  /** Posts shown per "Show more" click. */
  pageSize: 12,
} as const;
