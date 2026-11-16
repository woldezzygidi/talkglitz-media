import Link from '@/components/Link';
import { Fragment } from 'react';
import type { ReactNode } from 'react';

const TOKEN = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"”’])|(#[\p{L}\p{N}_]+)|((?<![\p{L}\p{N}_.])@[A-Za-z0-9_](?:[A-Za-z0-9_.]*[A-Za-z0-9_])?)/gu;
const SPACER = /^[\s.·•_\-–—~*]*$/u;

function linkify(line: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let cursor = 0;
  for (const match of line.matchAll(TOKEN)) {
    const start = match.index ?? 0;
    if (start > cursor) out.push(line.slice(cursor, start));
    const [token, url, hashtag, mention] = match;
    const key = `${keyPrefix}-${start}`;
    if (url) {
      out.push(
        <a key={key} href={url} target="_blank" rel="noopener noreferrer nofollow">
          {url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
        </a>,
      );
    } else if (hashtag) {
      out.push(
        <Link key={key} href={`/topic/${encodeURIComponent(hashtag.slice(1).toLowerCase())}`}>
          {hashtag}
        </Link>,
      );
    } else if (mention) {
      out.push(
        <a key={key} href={`https://www.instagram.com/${mention.slice(1)}/`} target="_blank" rel="noopener noreferrer">
          {mention}
        </a>,
      );
    }
    cursor = start + token.length;
  }
  if (cursor < line.length) out.push(line.slice(cursor));
  return out;
}

/**
 * Caption text as article copy: blank lines become paragraphs, and hashtags,
 * @mentions and links become real links. Built from React nodes, never from
 * raw HTML, so nothing in a caption can inject markup.
 */
export function RichCaption({ text, className }: { text: string; className?: string }) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.split('\n').filter((line) => !SPACER.test(line)))
    .filter((lines) => lines.length > 0);

  if (paragraphs.length === 0) return null;

  return (
    <div className={className}>
      {paragraphs.map((lines, p) => (
        <p key={p}>
          {lines.map((line, l) => (
            <Fragment key={l}>
              {l > 0 && <br />}
              {linkify(line, `${p}-${l}`)}
            </Fragment>
          ))}
        </p>
      ))}
    </div>
  );
}
