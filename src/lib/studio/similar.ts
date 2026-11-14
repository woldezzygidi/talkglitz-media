/**
 * Spots drafts about the same story, even when they come from different
 * outlets with different wording ("Rema announces new EP with Wizkid" vs
 * "Rema unveils seven-track E-Mortal Boy EP featuring Wizkid").
 */

const STOP = new Set(
  'the and for with from that this has have had his her its their they them she him are was were will been into over after about says said new just more than then what when who how why not but you your our out off all can one two three ago year years week day days time today talkglitz officially reportedly according announces announced reveals revealed shares shared'.split(
    ' ',
  ),
);

export function storyWords(...texts: (string | undefined)[]): Set<string> {
  const words = texts
    .join(' ')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']s\b/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => (w.length >= 3 || /^\d+$/.test(w)) && !STOP.has(w));
  return new Set(words);
}

/** The headline plus the caption's first paragraph: what the story is about. */
export const storyKey = (cardText: string, caption: string) => storyWords(cardText, caption.split(/\n\s*\n/)[0]);

/** True when two stories share most of their key words. */
export function sameStory(a: Set<string>, b: Set<string>): boolean {
  if (!a.size || !b.size) return false;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared += 1;
  return shared >= 3 && shared / Math.min(a.size, b.size) >= 0.5;
}
