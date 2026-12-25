/**
 * Links inside story paragraphs.
 *
 * Paragraphs are plain strings. Two kinds of link are recognised:
 *   1. Inline links written as [anchor text](/news/slug) or [text](https://…).
 *   2. Older "Full story: https://talkglitz.media/news/<slug>" lines (and any bare
 *      talkglitz.media/news address), which become "Read more: <headline>" links
 *      so readers never see a raw web address.
 */
export type Piece = { text: string } | { text: string; href: string; external: boolean };

const OWN = /^https?:\/\/(?:www\.)?talkglitz\.media(\/[^\s)]*)?/i;
// [text](url) | "Full story:"/"Read more:" + own URL | bare own URL | other bare URL
const TOKEN =
  /\[([^\]]+)\]\(([^)\s]+)\)|(?:(Full story|Read more|Read the full story):\s*)(https?:\/\/(?:www\.)?talkglitz\.media\/news\/[\w-]+)\/?|(https?:\/\/(?:www\.)?talkglitz\.media\/news\/[\w-]+)\/?|(https?:\/\/[^\s)]+)/gi;

/** Turns an address into a site path when it points at talkglitz.media. */
function toHref(url: string): { href: string; external: boolean } {
  const own = url.match(OWN);
  if (own) return { href: own[1] || '/', external: false };
  if (url.startsWith('/')) return { href: url, external: false };
  return { href: url, external: true };
}

const slugOf = (path: string) => path.replace(/^\/news\//, '').replace(/[/?#].*$/, '');

/**
 * Splits a paragraph into text and link pieces.
 * `titleFor` gives a story's headline from its slug (for "Read more" links).
 */
export function bodyPieces(text: string, titleFor: (slug: string) => string | undefined): Piece[] {
  const out: Piece[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at) });
    if (m[1] && m[2]) {
      out.push({ text: m[1], ...toHref(m[2]) });
    } else if (m[4] || m[5]) {
      const { href } = toHref((m[4] || m[5]) as string);
      const title = titleFor(slugOf(href));
      if (m[3]) out.push({ text: 'Read more: ' });
      out.push({ text: title ?? 'the full story', href, external: false });
    } else if (m[6]) {
      // Keep a trailing full stop or comma outside the link.
      const raw = m[6];
      const url = raw.replace(/[.,;:!?]+$/, '');
      out.push({ text: url.replace(/^https?:\/\/(www\.)?/, ''), href: url, external: true });
      if (url.length < raw.length) out.push({ text: raw.slice(url.length) });
    }
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/** The paragraph as plain text (for search, word counts and structured data). */
export function bodyPlain(text: string, titleFor: (slug: string) => string | undefined): string {
  return bodyPieces(text, titleFor)
    .map((p) => p.text)
    .join('');
}

/** The paragraph as HTML (for the RSS feed). */
export function bodyHtml(text: string, titleFor: (slug: string) => string | undefined, base: string, esc: (s: string) => string): string {
  return bodyPieces(text, titleFor)
    .map((p) => ('href' in p ? `<a href="${esc(p.href.startsWith('/') ? base + p.href : p.href)}">${esc(p.text)}</a>` : esc(p.text)))
    .join('');
}
