/**
 * Apple Music's Top Songs chart for Nigeria, from Apple's public chart feed
 * (rss.marketingtools.apple.com, no key needed). The site fetches it once when
 * it is built, so the list is in the page from the start, and the reader's
 * browser then asks /api/apple-top10 (the Cloudflare Worker, cached for 15
 * minutes) for the latest order.
 */
export const APPLE_TOP_FEED = 'https://rss.marketingtools.apple.com/api/v2/ng/music/most-played/10/songs.json';

export type ChartSong = {
  rank: number;
  name: string;
  artist: string;
  art: string;
  url: string;
  explicit: boolean;
};

export type AppleChart = { updated: string; songs: ChartSong[] };

type FeedResult = {
  name?: string;
  artistName?: string;
  artworkUrl100?: string;
  url?: string;
  contentAdvisoryRating?: string;
};

/** Turns Apple's feed into the few fields the widget shows. Same logic as the Worker. */
export function toChart(json: unknown): AppleChart | null {
  const feed = (json as { feed?: { updated?: string; results?: FeedResult[] } })?.feed;
  const results = Array.isArray(feed?.results) ? feed.results : [];
  const songs = results
    .slice(0, 10)
    .filter((r) => r.name && r.artistName && r.url?.startsWith('https://music.apple.com/'))
    .map((r, i) => ({
      rank: i + 1,
      name: String(r.name),
      artist: String(r.artistName),
      art: (r.artworkUrl100 ?? '').replace(/\/100x100bb\.(jpg|png)$/, '/160x160bb.$1'),
      url: String(r.url),
      explicit: /^expli/i.test(r.contentAdvisoryRating ?? ''),
    }));
  if (songs.length < 5) return null;
  return { updated: feed?.updated ? new Date(feed.updated).toISOString() : new Date().toISOString(), songs };
}

/** Build-time snapshot. Returns null if Apple doesn't answer; the widget then loads it in the browser. */
export async function getAppleTop10(): Promise<AppleChart | null> {
  try {
    const res = await fetch(APPLE_TOP_FEED, { signal: AbortSignal.timeout(8000), next: { revalidate: 900 } });
    if (!res.ok) return null;
    return toChart(await res.json());
  } catch {
    return null;
  }
}
