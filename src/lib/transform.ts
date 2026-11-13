/**
 * Turns raw Instagram media into blog-shaped posts.
 *
 * Instagram gives us a caption and some media. A blog needs a headline, a
 * standfirst, body copy, topics and a readable URL. Everything in this file
 * is about deriving those from the caption without losing what was written.
 */

import { site } from './config';
import { formatDate } from './format';
import type { IgChild, IgMedia, MediaKind, Post, PostSummary, Slide, Story, Tag } from './types';

const HASHTAG = /#([\p{L}\p{N}_]+)/gu;
const ONLY_HASHTAGS = /^(?:\s*#[\p{L}\p{N}_]+)+\s*$/u;
const SPACER_LINE = /^[\s.·•_\-–—~*]*$/u;
const TRAILING_TAG_CLUSTER = /(?:\s+#[\p{L}\p{N}_]+){3,}\s*$/u;

const TITLE_MAX = 110;
const EXCERPT_MAX = 170;

export const KIND_LABEL: Record<MediaKind, string> = {
  photo: 'Photo',
  video: 'Video',
  reel: 'Reel',
  gallery: 'Gallery',
};

/* ── Tags ─────────────────────────────────────────────────────────────── */

export function extractTags(caption: string): Tag[] {
  const seen = new Map<string, Tag>();
  for (const match of caption.matchAll(HASHTAG)) {
    const slug = match[1].toLowerCase();
    if (!seen.has(slug)) seen.set(slug, { slug, label: match[1] });
  }
  return [...seen.values()];
}

/** Most-used hashtags across a set of posts, newest spelling wins. */
export function topTags(posts: Pick<Post, 'tags'>[], limit: number, minCount = 1): Tag[] {
  const counts = new Map<string, { tag: Tag; n: number }>();
  for (const post of posts) {
    for (const tag of post.tags) {
      const entry = counts.get(tag.slug);
      if (entry) entry.n += 1;
      else counts.set(tag.slug, { tag, n: 1 });
    }
  }
  return [...counts.values()]
    .filter((e) => e.n >= minCount)
    .sort((a, b) => b.n - a.n)
    .slice(0, limit)
    .map((e) => e.tag);
}

/* ── Caption surgery ──────────────────────────────────────────────────── */

/**
 * Removes the hashtag block people park at the end of a caption (often after
 * a column of dots). Those tags become topic links instead.
 */
export function stripTrailingTags(caption: string): string {
  const lines = caption.replace(/\r\n?/g, '\n').split('\n');
  while (lines.length) {
    const last = lines[lines.length - 1];
    if (SPACER_LINE.test(last) || ONLY_HASHTAGS.test(last)) lines.pop();
    else break;
  }
  return lines.join('\n').replace(TRAILING_TAG_CLUSTER, '').trim();
}

const dehash = (s: string) => s.replace(HASHTAG, '$1');
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const wordChars = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').length;

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.!?–—-]+$/u, '')}…`;
}

interface Headline {
  title: string;
  body: string;
}

/**
 * Headline rules, in order:
 *  1. The first line that contains real words, if it is short enough.
 *  2. Otherwise its first sentence.
 *  3. Otherwise a clean cut with an ellipsis (and the body keeps the full text).
 */
export function splitHeadline(text: string, fallbackTitle: string): Headline {
  const lines = text.split('\n');
  const lineIndex = lines.findIndex((l) => wordChars(dehash(l)) >= 3);
  if (lineIndex === -1) return { title: fallbackTitle, body: text.trim() };

  const line = lines[lineIndex].trim();
  const before = lines.slice(0, lineIndex);
  const after = lines.slice(lineIndex + 1);
  const rejoin = (middle: string) =>
    [...before, middle, ...after]
      .join('\n')
      .replace(/^\s*\n/, '')
      .trim();

  if (line.length <= TITLE_MAX) {
    return { title: squash(dehash(line)), body: rejoin('') };
  }

  // Look for a sentence end that leaves a headline of sensible length.
  const sentenceEnd = /[.!?…]+["'”’)]*(?=\s|$)/gu;
  for (const match of line.matchAll(sentenceEnd)) {
    const end = (match.index ?? 0) + match[0].length;
    if (end < 24) continue;
    if (end > TITLE_MAX) break;
    return { title: squash(dehash(line.slice(0, end))), body: rejoin(line.slice(end).trim()) };
  }

  return { title: truncate(squash(dehash(line)), 96), body: text.trim() };
}

export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/, '');
}

/** `/post/owambe-season-is-open-17901234567890123` → `17901234567890123` */
export function idFromSlug(slug: string): string | null {
  return slug.match(/(?:^|-)(\d{5,})$/)?.[1] ?? null;
}

/* ── Media ────────────────────────────────────────────────────────────── */

export function mediaFallback(id: string, index = 0, poster = false): string {
  const params = new URLSearchParams();
  if (index) params.set('i', String(index));
  if (poster) params.set('poster', '1');
  const qs = params.toString();
  return `/api/media/${id}${qs ? `?${qs}` : ''}`;
}

function toSlide(parentId: string, index: number, item: IgChild | IgMedia): Slide {
  const isVideo = item.media_type === 'VIDEO';
  return {
    type: isVideo ? 'video' : 'image',
    src: item.media_url ?? null,
    poster: isVideo ? (item.thumbnail_url ?? null) : (item.media_url ?? null),
    fallback: mediaFallback(parentId, index),
    posterFallback: mediaFallback(parentId, index, true),
  };
}

function kindOf(media: IgMedia): MediaKind {
  if (media.media_type === 'CAROUSEL_ALBUM') return 'gallery';
  if (media.media_type === 'VIDEO') return media.media_product_type === 'REELS' ? 'reel' : 'video';
  return 'photo';
}

/**
 * Instagram writes offsets as "+0000". Safari refuses to parse that, so every
 * timestamp is normalised to strict ISO-8601 before it leaves the server.
 */
export function normaliseTimestamp(raw: string): string {
  const date = new Date(raw.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString();
}

/* ── Public mappers ───────────────────────────────────────────────────── */

export function toPost(media: IgMedia): Post {
  const kind = kindOf(media);
  const timestamp = normaliseTimestamp(media.timestamp);
  const caption = (media.caption ?? '').trim();
  const cleaned = stripTrailingTags(caption);
  const fallbackTitle = `${KIND_LABEL[kind]} from ${formatDate(timestamp)}`;
  const { title, body } = splitHeadline(cleaned, fallbackTitle);

  const children = media.children?.data ?? [];
  const slides =
    kind === 'gallery' && children.length
      ? children.map((child, i) => toSlide(media.id, i, child))
      : [toSlide(media.id, 0, media)];

  const slugBase = slugify(title);

  return {
    id: media.id,
    slug: slugBase ? `${slugBase}-${media.id}` : media.id,
    kind,
    title,
    excerpt: truncate(squash(dehash(body)), EXCERPT_MAX),
    body,
    tags: extractTags(caption),
    permalink: media.permalink ?? site.instagramUrl,
    timestamp,
    cover: slides[0]?.poster ?? media.thumbnail_url ?? media.media_url ?? null,
    coverFallback: mediaFallback(media.id, 0, true),
    slides,
    likes: typeof media.like_count === 'number' ? media.like_count : null,
    comments: typeof media.comments_count === 'number' ? media.comments_count : null,
  };
}

export function toSummary(post: Post): PostSummary {
  return {
    id: post.id,
    slug: post.slug,
    kind: post.kind,
    title: post.title,
    excerpt: post.excerpt,
    timestamp: post.timestamp,
    cover: post.cover,
    coverFallback: post.coverFallback,
    slideCount: post.slides.length,
  };
}

const STORY_LIFETIME_MS = 24 * 60 * 60 * 1000;

export function toStory(media: IgMedia): Story {
  const isVideo = media.media_type === 'VIDEO';
  const timestamp = normaliseTimestamp(media.timestamp);
  return {
    id: media.id,
    type: isVideo ? 'video' : 'image',
    src: media.media_url ?? null,
    poster: isVideo ? (media.thumbnail_url ?? null) : (media.media_url ?? null),
    fallback: mediaFallback(media.id, 0),
    posterFallback: mediaFallback(media.id, 0, true),
    permalink: media.permalink ?? null,
    timestamp,
    expiresAt: new Date(new Date(timestamp).getTime() + STORY_LIFETIME_MS).toISOString(),
  };
}
