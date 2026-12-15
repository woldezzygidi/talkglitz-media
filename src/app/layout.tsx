import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import type { ReactNode } from 'react';
import '@fontsource-variable/bricolage-grotesque/wdth.css';
import './globals.css';
import { Footer } from '@/components/Footer';
import { Masthead } from '@/components/Masthead';
import { site } from '@/lib/config';
import { MGID_LOADER } from '@/lib/mgid';
import { getArticles } from '@/lib/articles';
import { fromSnapshot, getPosts, getProfile, getStories } from '@/lib/instagram';
import { isDemoMode } from '@/lib/token';
import { topTags } from '@/lib/transform';

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: `${site.name}: Nigerian entertainment and pop culture`, template: `%s | ${site.name}` },
  description: site.description,
  // Lets Google show large picture previews and full snippets (Discover, AI answers, News).
  robots: {
    index: true,
    follow: true,
    'max-image-preview': 'large',
    'max-snippet': -1,
    'max-video-preview': -1,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 },
  },
  alternates: { canonical: '/', types: { 'application/rss+xml': [{ url: '/feed.xml', title: `${site.name} latest stories` }] } },
  // Pages without a picture of their own (home, topics, About) share the logo card.
  openGraph: {
    type: 'website',
    siteName: site.name,
    locale: 'en_NG',
    url: site.url,
    images: [{ url: '/og.png', width: 1200, height: 630, alt: `${site.name}: Nigerian entertainment and pop culture`, type: 'image/png' }],
  },
  twitter: { card: 'summary_large_image', site: `@${site.handle}`, images: [{ url: '/og.png', width: 1200, height: 630, alt: site.name }] },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#131313' },
  ],
};

/** How old the masthead's topics, Stories link and footer bio may be: a day. */
const CHROME_AGE = 86400;

export default async function RootLayout({ children }: { children: ReactNode }) {
  // If Instagram is unreachable the chrome still renders; pages decide what to do about content.
  // Slow caches on purpose: every page inherits the shortest refresh time of the
  // data it uses, and this layout is on every page (see TAG_POSTS_SLOW).
  const [posts, stories, profile] = await Promise.all([getPosts(CHROME_AGE).catch(() => []), getStories(CHROME_AGE), getProfile(CHROME_AGE)]);
  // The newsroom's articles first (newest), then the saved Instagram posts.
  const items = [...getArticles(), ...posts];
  const topics = topTags(items, 10, items.length > 30 ? 2 : 1);

  return (
    <html lang="en-NG">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        {isDemoMode() && !fromSnapshot() && (
          <p className="demo-note">
            Demo mode. These are sample posts. Add your Instagram token to show @{site.handle}.
          </p>
        )}
        <Masthead topics={topics} hasStories={stories.length > 0} />
        <main id="main">{children}</main>
        <Footer bio={profile.bio} />
        {/* Google Analytics, loaded only after the reader accepts (see public/consent.js). */}
        <Script src="/consent.js" strategy="afterInteractive" />
        {/* MGID native ads (widgets are placed on story and post pages). */}
        <Script src={MGID_LOADER} strategy="afterInteractive" />
      </body>
    </html>
  );
}
