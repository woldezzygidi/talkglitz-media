/**
 * talkGlitz's own articles, written by the newsroom (automation/newsroom.mjs)
 * and stored as content/articles/<id>.json. Read when the site is built.
 * Server only.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { bodyPlain } from '@/lib/bodyLinks';
import { join } from 'node:path';
import { cache } from 'react';
import type { PostSummary, Tag } from './types';

export interface ArticlePhoto {
  who: string;
  src: string;
  /** A 4:5 version for cards, for wide designed covers whose sides would be cut off (exclusives). */
  thumb?: string;
  width?: number;
  height?: number;
  /** instagram: the person's official account; commons: free licence; press: owner named by the outlet. */
  kind?: 'instagram' | 'x' | 'commons' | 'press' | 'library';
  /** The picture's owner, shown as the credit (never a link). */
  by: string;
  licence?: string;
  /** Where it came from, kept for our records only. */
  origin?: string;
  page?: string;
  licenceUrl?: string;
}

/** The credit line under a picture: the owner's name, no links. */
export function photoCredit(p: ArticlePhoto): string {
  // Name who is in the picture first ("Raheem Animashaun. Photo: Zuffa Boxing"), unless the credit already does.
  const who = p.who && !p.by.toLowerCase().includes(p.who.toLowerCase().split(/[ &]/)[0]) ? `${p.who}. ` : '';
  return who + creditLine(p);
}

function creditLine(p: ArticlePhoto): string {
  const kind = p.kind ?? 'commons';
  if (kind === 'commons') return `Photo: ${p.by} / Wikimedia Commons${p.licence ? ` (${p.licence})` : ''}`;
  return `Photo: ${p.by}`;
}

export interface RankBlock {
  /** The entry's name (also its heading). */
  h: string;
  /** Its place in a countdown list; a block with a rank is drawn as a card with its own picture. */
  rank: number;
  /** Index of its picture in the gallery. */
  pic?: number;
  score?: string;
  meta?: string;
}
export type ArticleBlock = string | { h: string } | RankBlock;
export const isRank = (b: ArticleBlock): b is RankBlock => typeof b !== 'string' && 'rank' in b;

export interface Article {
  id: string;
  slug: string;
  title: string;
  dek: string;
  body: ArticleBlock[];
  category: string;
  tags: Tag[];
  people: string[];
  sources: { name: string; url: string }[];
  photo: ArticlePhoto | null;
  embeds: string[];
  publishedAt: string;
  updatedAt?: string;
  /** More pictures, mostly from the people's own posts. */
  gallery?: ArticlePhoto[];
  /** Videos from the people's own posts (used for TikTok). */
  clips?: { src: string; poster?: string | null; by: string; origin: string }[];
  /** 1000×1500 Pinterest image (automation/pins.mjs). */
  pin?: string;
  words: number;
}

const DIR = join(process.cwd(), 'content', 'articles');

/** "Burna Boy" → {slug: "burnaboy", label: "BurnaBoy"}, matching Instagram hashtag topics. */
export function tagOf(name: string): Tag {
  const label = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
  return { slug: label.toLowerCase(), label };
}

/** talkGlitz Exclusives: our own ranked lists, named "Exclusive: …" in the headline. */
export const isExclusive = (a: Pick<Article, 'title'>) => /^exclusive:/i.test(a.title);
/** The headline without "Exclusive:", for places that already say so. */
export const plainTitle = (a: Pick<Article, 'title'>) => a.title.replace(/^exclusive:\s*/i, '');
export const getExclusives = () => getArticles().filter(isExclusive);

type Raw = Omit<Article, 'tags'> & { tags?: string[] };

/** Every published article, newest first. */
export const getArticles = cache((): Article[] => {
  let files: string[] = [];
  try {
    files = readdirSync(DIR).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  return files
    .map((f) => JSON.parse(readFileSync(join(DIR, f), 'utf8')) as Raw)
    .filter((a) => a.slug && a.title && Array.isArray(a.body) && !(a as { unpublished?: boolean }).unpublished)
    .map((a) => {
      const seen = new Set<string>();
      const tags = (a.tags ?? []).map(tagOf).filter((t) => t.slug.length > 1 && !seen.has(t.slug) && seen.add(t.slug));
      return { ...a, tags, embeds: a.embeds ?? [], sources: a.sources ?? [], people: a.people ?? [] };
    })
    .sort((x, y) => Date.parse(y.publishedAt) - Date.parse(x.publishedAt));
});

export function getArticle(slug: string): Article | null {
  return getArticles().find((a) => a.slug === slug) ?? null;
}

export const articleText = (a: Article) => {
  const titles = new Map(getArticles().map((x) => [x.slug, x.title]));
  return a.body.map((b) => (typeof b === 'string' ? bodyPlain(b, (s) => titles.get(s)) : isRank(b) ? `${b.rank}. ${b.h}` : b.h)).join('\n\n');
};

/** The card shape used by the homepage and topic lists. */
export function articleSummary(a: Article): PostSummary {
  return {
    id: a.id,
    slug: a.slug,
    href: `/news/${a.slug}`,
    label: isExclusive(a) ? 'Exclusive' : a.category,
    kind: 'photo',
    title: a.title,
    excerpt: a.dek,
    timestamp: a.publishedAt,
    cover: a.photo?.thumb ?? a.photo?.src ?? null,
    coverFallback: '/og.png',
    slideCount: 1,
  };
}

/** Articles sharing the most topics (or people) with this one, topped up with recent ones. */
export function relatedArticles(all: Article[], a: Article, count: number): Article[] {
  const mine = new Set([...a.tags.map((t) => t.slug), ...a.people.map((p) => tagOf(p).slug)]);
  return all
    .filter((x) => x.id !== a.id)
    .map((x, order) => ({ x, order, score: [...x.tags.map((t) => t.slug), ...x.people.map((p) => tagOf(p).slug)].filter((s) => mine.has(s)).length }))
    .sort((p, q) => q.score - p.score || p.order - q.order)
    .slice(0, count)
    .map((s) => s.x);
}

/**
 * Topics that have their own page: used by at least two stories or posts.
 * (One-off hashtags would otherwise add thousands of near-empty pages.)
 */
export function topicSlugs(items: { tags: Tag[] }[]): Set<string> {
  const counts = new Map<string, number>();
  for (const it of items) for (const t of it.tags) counts.set(t.slug, (counts.get(t.slug) ?? 0) + 1);
  return new Set([...counts].filter(([, n]) => n >= 2).map(([slug]) => slug));
}
