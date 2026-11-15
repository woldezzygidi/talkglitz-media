import type { NextConfig } from 'next';

/**
 * talkglitz.media used to be a WordPress site. Its 23,000+ articles now live
 * on archive.talkglitz.media at exactly the same paths. Any address that isn't
 * a page of this site is sent there with a permanent (301) redirect, so old
 * links, bookmarks and search rankings carry across.
 */
const ARCHIVE = 'https://archive.talkglitz.media';

// Paths that belong to this site. Everything else is an old WordPress address.
// Each is anchored, because real article slugs start with words like "about" and "iconic".
const OURS = [
  'post/', 'topic/', 'api/', '_next/', 'demo-media/',
  'about/?$', 'studio/?$', 'contact/?$', 'privacy/?$', 'cookies/?$', 'feed\\.xml$', 'sitemap\\.xml$', 'sitemap_index\\.xml$', 'sitemap-legacy\\.xml$', 'robots\\.txt$',
  'icon\\.png$', 'apple-icon\\.png$', 'consent\\.js$', 'favicon\\.ico$', 'logo\\.webp$', 'og\\.png$',
].join('|');

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Old WordPress URLs end in "/". Without this, Next would first strip the
  // slash with a redirect of its own, making a three-hop chain.
  skipTrailingSlashRedirect: true,
  async redirects() {
    return [
      // WordPress's RSS feed: subscribers get today's stories instead.
      { source: '/feed', destination: '/feed.xml', statusCode: 301 },
      { source: '/feed/', destination: '/feed.xml', statusCode: 301 },
      // WordPress's About page.
      { source: '/about-us', destination: '/about', statusCode: 301 },
      { source: '/about-us/', destination: '/about', statusCode: 301 },
      // Other WordPress-era page addresses.
      ...['contact-us', 'contact', 'advertise', 'advertise-with-us'].map((p) => ({ source: `/${p}/`, destination: '/contact', statusCode: 301 as const })),
      ...['privacy-policy', 'privacy'].map((p) => ({ source: `/${p}/`, destination: '/privacy', statusCode: 301 as const })),
      ...['cookie-policy', 'cookies'].map((p) => ({ source: `/${p}/`, destination: '/cookies', statusCode: 301 as const })),
      // WordPress (Yoast) per-section sitemaps that Google still has on file: point them at the
      // list of old addresses, so every old URL gets re-checked and its redirect followed.
      {
        source: '/:file((?:post|page|category|post_tag|tag|author|attachment|web-story|news)-sitemap\\d*\\.xml)',
        destination: '/sitemap-legacy.xml',
        statusCode: 301,
      },
      // WordPress search (/?s=davido) goes to the archive's search.
      { source: '/', has: [{ type: 'query', key: 's' }], destination: `${ARCHIVE}/`, statusCode: 301 },
      // Every other old address, same path on the archive.
      { source: `/:path((?!(?:${OURS})).+)`, destination: `${ARCHIVE}/:path`, statusCode: 301 },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default config;
