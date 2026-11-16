/**
 * Maps any old WordPress address of talkglitz.media to its home on the archive.
 *
 * WordPress used many URL shapes over the years, for example:
 *   /story/                                  /category/sub/MM/YYYY/story/feed/
 *   /category/MM/YYYY/story/                 /category/story/185428/
 *   /category/sub/story/                     /story/photo-attachment-name/
 * Rather than guess from the shape, look for a path segment that is the name
 * of a real archived story (all 23,380 are known) and go straight there in one
 * redirect. Anything else keeps its path on the archive, which has the same
 * category, tag, author and date pages WordPress had.
 */

import categoryList from './categories.json';
import slugList from './slugs.json';

export const ARCHIVE = 'https://archive.talkglitz.media';

const SLUGS = new Set<string>(slugList as string[]);
const CATEGORIES = new Set<string>(categoryList as string[]);
// Paths the archive serves as they are.
const ARCHIVE_SECTIONS = new Set(['category', 'tag', 'author', 'page', 'search', 'years']);

const isNumber = (s: string) => /^\d+$/.test(s);

export function resolveLegacy(pathname: string): string {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    /* keep it raw */
  }
  const parts = decoded.split('/').filter(Boolean).map((p) => p.toLowerCase());
  if (!parts.length) return `${ARCHIVE}/`;

  // Archive sections and year/month pages keep their path.
  if (ARCHIVE_SECTIONS.has(parts[0]) || (/^\d{4}$/.test(parts[0]) && (parts.length === 1 || /^\d{2}$/.test(parts[1])))) {
    return `${ARCHIVE}/${parts.join('/')}/`;
  }

  // A real story anywhere in the path. Prefer a worded name over a bare number,
  // and the longest if there are several (attachments are short image names).
  const stories = parts.filter((p) => SLUGS.has(p));
  const worded = stories.filter((p) => !isNumber(p));
  const pick = (worded.length ? worded : parts.length === 1 ? stories : []).sort((a, b) => b.length - a.length)[0];
  if (pick) return `${ARCHIVE}/${encodeURIComponent(pick)}/`;

  // A category written without /category/ in front: /entertainment/ or /entertainment/page/3/.
  if (CATEGORIES.has(parts[0])) {
    const pageAt = parts.indexOf('page');
    const n = pageAt >= 0 && isNumber(parts[pageAt + 1] ?? '') ? `page/${parts[pageAt + 1]}/` : '';
    // Use the deepest category named in the path (/music-news/audio/ → audio, if the archive has it).
    const deepest = [...parts].reverse().find((p) => CATEGORIES.has(p)) ?? parts[0];
    return `${ARCHIVE}/category/${deepest}/${n}`;
  }

  // Unknown: same path on the archive (its own redirects and 404 page take over).
  const isFile = /\.[a-z0-9]{2,5}$/i.test(pathname);
  return `${ARCHIVE}${pathname.endsWith('/') || isFile ? pathname : `${pathname}/`}`;
}
