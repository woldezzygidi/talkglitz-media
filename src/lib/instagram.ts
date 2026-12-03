/**
 * The only file that talks to Instagram. Server only.
 *
 * Two kinds of token work here, and the site tells them apart by prefix:
 *  - "EAA…"  a Facebook Graph token (what Meta's current "Unified Login" setup
 *             issues; it is a system-user token that never expires). Calls go
 *             to graph.facebook.com and need IG_USER_ID.
 *  - "IGAA…" an Instagram Login token. Calls go to graph.instagram.com, the
 *             account is reached as /me, and the token must be refreshed
 *             every 60 days (see token.ts).
 * Every read is cached by Next.js and re-checked on a timer, so visitors never
 * wait on Instagram and the account stays far inside its rate limits.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cache } from 'react';
import { feed, site } from './config';
import { demoMedia, demoProfile, demoStories } from './demo';
import { getAccessToken, graphOrigin, isDemoMode, isFacebookToken } from './token';
import { toPost, toStory } from './transform';
import type { IgMedia, IgPage, Post, Profile, Story } from './types';

/**
 * Since December 2026 the site publishes its own articles; the Instagram posts
 * were saved once (site/snapshot-instagram.mjs) to content/instagram/, with
 * their pictures and videos on img.talkglitz.media. When that snapshot exists
 * it is used instead of asking Instagram, and no token is needed.
 */
function readSnapshot<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(join(process.cwd(), 'content', 'instagram', file), 'utf8')) as T;
  } catch {
    return null;
  }
}
const SNAPSHOT = readSnapshot<IgMedia[]>('media.json');
const SNAPSHOT_PROFILE = readSnapshot<IgProfile>('profile.json');
/** True when the saved Instagram posts are used instead of the live feed. */
export const fromSnapshot = () => SNAPSHOT !== null;

const version = process.env.IG_API_VERSION?.trim();
const IG_USER_ID = process.env.IG_USER_ID?.trim() || '';

const CHILD_FIELDS = 'id,media_type,media_url,thumbnail_url';
const MEDIA_FIELDS = `id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,children{${CHILD_FIELDS}}`;
const STORY_FIELDS = 'id,media_type,media_url,thumbnail_url,permalink,timestamp';

/** Instagram trims large responses, so pages are kept modest. */
const API_PAGE_SIZE = 25;
const MAX_POSTS = Math.min(500, Math.max(API_PAGE_SIZE, Number(process.env.IG_MAX_POSTS) || 200));

export const TAG_POSTS = 'instagram';
export const TAG_STORIES = 'instagram-stories';
/**
 * Post and topic pages read the feed through this slower cache. A page's
 * refresh time is the shortest of the data it uses, so if they shared the
 * homepage's 10-minute feed every visited post page was rebuilt (and stored
 * again on Vercel) every 10 minutes. Publishing doesn't clear this one either:
 * a new post's own page is built fresh anyway.
 */
export const TAG_POSTS_SLOW = 'instagram-slow';

const BUILDING = process.env.NEXT_PHASE === 'phase-production-build';

/**
 * The last successful answers, held in memory by each running server.
 * If Instagram stops responding, pages are built from these instead of
 * failing, so most pages ride out an outage on their side.
 */
type Snapshot = { posts?: Post[]; stories?: Story[]; profile?: Profile };
// Kept on globalThis because the bundler may load this file more than once
// (pages and API routes can each get a copy); they must share one snapshot.
const store = globalThis as typeof globalThis & { __talkglitzLastGood?: Snapshot };
const lastGood: Snapshot = (store.__talkglitzLastGood ??= {});

export class InstagramError extends Error {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message);
    this.name = 'InstagramError';
  }
}

type CacheOptions = { revalidate: number; tags: string[] } | 'no-store';

/** `/me` is only valid with an Instagram Login token; a Graph token needs the account id. */
function accountPath(token: string): string {
  if (!isFacebookToken(token)) return '/me';
  if (!IG_USER_ID) throw new InstagramError('IG_USER_ID is required with a Facebook Graph ("EAA…") token.', 0);
  return `/${IG_USER_ID}`;
}

async function ig<T>(path: string, params: Record<string, string>, caching: CacheOptions): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new InstagramError('IG_ACCESS_TOKEN is not set.', 0);

  const base = `${graphOrigin(token)}${version ? `/${version}` : ''}`;
  const url = new URL(`${base}${path.replace(/^\/me(?=\/|$)/, accountPath(token))}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set('access_token', token);

  let res: Response;
  try {
    res = await fetch(url, {
      ...(caching === 'no-store' ? { cache: 'no-store' as const } : { next: caching }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // Deliberately not rethrowing the original error: its message can contain the URL, and the URL contains the token.
    throw new InstagramError('Could not reach Instagram.', -1);
  }

  const json = (await res.json().catch(() => null)) as (T & { error?: { message?: string; code?: number } }) | null;
  if (!res.ok || !json || json.error) {
    throw new InstagramError(json?.error?.message ?? `Instagram responded with ${res.status}.`, json?.error?.code ?? res.status);
  }
  return json;
}

/* ── Posts ────────────────────────────────────────────────────────────── */

/**
 * The newest posts, newest first, up to IG_MAX_POSTS.
 *
 * When Instagram can't be reached:
 *  - if this server has loaded posts before, it reuses them;
 *  - otherwise it throws on purpose. Next.js then keeps serving the last
 *    good copy of the page rather than replacing it with an empty one;
 *  - during a build it returns what it has, so a blip can't fail a deploy.
 */
export const getPosts = cache(async (maxAge?: number): Promise<Post[]> => {
  const caching = maxAge ? { revalidate: maxAge, tags: [TAG_POSTS_SLOW] } : { revalidate: feed.postsRevalidate, tags: [TAG_POSTS] };
  if (SNAPSHOT) return SNAPSHOT.filter((m) => m.media_product_type !== 'STORY').map(toPost);
  if (isDemoMode()) return demoMedia().map(toPost);

  const media: IgMedia[] = [];
  let after: string | undefined;
  let complete = true;

  while (media.length < MAX_POSTS) {
    let page: IgPage<IgMedia>;
    try {
      page = await ig<IgPage<IgMedia>>(
        '/me/media',
        { fields: MEDIA_FIELDS, limit: String(API_PAGE_SIZE), ...(after ? { after } : {}) },
        caching,
      );
    } catch (error) {
      console.error('[talkglitz] Instagram posts request failed:', (error as Error).message);
      complete = false;
      if (media.length > 0 || BUILDING) break;
      if (lastGood.posts) return lastGood.posts;
      throw error;
    }
    media.push(...page.data);
    after = page.paging?.next ? page.paging.cursors?.after : undefined;
    if (!after || page.data.length === 0) break;
  }

  const posts = media.slice(0, MAX_POSTS).map(toPost);
  if (complete && posts.length > 0 && !maxAge) lastGood.posts = posts;
  return posts;
});

/** One post. Falls back to a direct lookup for posts older than the cached window. */
export const getPost = cache(async (id: string, maxAge?: number): Promise<Post | null> => {
  if (!/^\d+$/.test(id)) return null;
  const posts = await getPosts(maxAge);
  const found = posts.find((p) => p.id === id);
  if (found || isDemoMode() || SNAPSHOT) return found ?? null;

  try {
    const media = await ig<IgMedia>(`/${id}`, { fields: MEDIA_FIELDS }, maxAge ? { revalidate: maxAge, tags: [TAG_POSTS_SLOW] } : { revalidate: feed.postsRevalidate, tags: [TAG_POSTS] });
    return media.media_product_type === 'STORY' ? null : toPost(media);
  } catch (error) {
    // Code 100: Instagram has no such post (deleted, or not ours). Anything
    // else is an outage, and must not be cached as "page not found".
    if (error instanceof InstagramError && error.code === 100) return null;
    throw error;
  }
});

export function postsWithTag(posts: Post[], slug: string): Post[] {
  return posts.filter((p) => p.tags.some((t) => t.slug === slug));
}

/** Posts that share the most topics with this one, topped up with recent ones. */
export function relatedPosts(posts: Post[], post: Post, count: number): Post[] {
  const mine = new Set(post.tags.map((t) => t.slug));
  const others = posts.filter((p) => p.id !== post.id);
  const scored = others
    .map((p, order) => ({ p, order, score: p.tags.reduce((n, t) => n + (mine.has(t.slug) ? 1 : 0), 0) }))
    .sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, count).map((s) => s.p);
}

/* ── Stories ──────────────────────────────────────────────────────────── */

/**
 * Stories that are live right now. Instagram only exposes them for 24 hours.
 * A failure here never takes the page down: the strip just doesn't render.
 */
export const getStories = cache(async (maxAge?: number): Promise<Story[]> => {
  if (SNAPSHOT) return [];
  const now = Date.now();
  const stillLive = (s: Story) => new Date(s.expiresAt).getTime() > now;
  let media: IgMedia[];

  if (isDemoMode()) {
    media = demoStories(now);
  } else {
    try {
      const page = await ig<IgPage<IgMedia>>(
        '/me/stories',
        { fields: STORY_FIELDS },
        maxAge ? { revalidate: maxAge, tags: [TAG_POSTS_SLOW] } : { revalidate: feed.storiesRevalidate, tags: [TAG_STORIES] },
      );
      media = page.data;
    } catch (error) {
      console.error('[talkglitz] Instagram stories request failed:', (error as Error).message);
      return (lastGood.stories ?? []).filter(stillLive);
    }
  }

  const stories = media.map(toStory).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  if (!isDemoMode() && !maxAge) lastGood.stories = stories;
  return stories.filter(stillLive);
});

/* ── Profile ──────────────────────────────────────────────────────────── */

interface IgProfile {
  username?: string;
  name?: string;
  biography?: string;
  profile_picture_url?: string;
  followers_count?: number;
  media_count?: number;
}

/** Some account types don't offer `biography`. Once Instagram says so, stop asking. */
let bioAvailable = true;

export const getProfile = cache(async (maxAge?: number): Promise<Profile> => {
  if (SNAPSHOT) {
    const d = SNAPSHOT_PROFILE ?? {};
    return {
      username: d.username ?? site.handle,
      name: d.name ?? site.name,
      bio: d.biography ?? '',
      avatar: d.profile_picture_url ?? null,
      followers: d.followers_count ?? null,
      mediaCount: d.media_count ?? null,
    };
  }
  if (isDemoMode()) return demoProfile;

  const caching = maxAge ? { revalidate: maxAge, tags: [TAG_POSTS_SLOW] } : { revalidate: 3600, tags: [TAG_POSTS] };
  // Graph ("EAA…") tokens call the account `id`; Instagram Login tokens call it `user_id`.
  const base = `${process.env.IG_ACCESS_TOKEN?.trim().startsWith('EAA') ? 'id' : 'user_id'},username,name,profile_picture_url,followers_count,media_count`;
  let data: IgProfile = {};
  try {
    if (bioAvailable) {
      try {
        data = await ig<IgProfile>('/me', { fields: `${base},biography` }, caching);
      } catch (error) {
        // Code 100 means "no such field"; anything else is a real failure.
        if (!(error instanceof InstagramError) || error.code !== 100) throw error;
        bioAvailable = false;
      }
    }
    if (!bioAvailable) data = await ig<IgProfile>('/me', { fields: base }, caching);
  } catch (error) {
    console.error('[talkglitz] Instagram profile request failed:', (error as Error).message);
    if (lastGood.profile) return lastGood.profile;
  }

  const profile: Profile = {
    username: data.username ?? site.handle,
    name: data.name ?? site.name,
    bio: data.biography ?? '',
    avatar: data.profile_picture_url ?? null,
    followers: data.followers_count ?? null,
    mediaCount: data.media_count ?? null,
  };
  if (data.username) lastGood.profile = profile;
  return profile;
});

/* ── Fresh media URLs ─────────────────────────────────────────────────── */

/**
 * Instagram's CDN links expire. When a cached page holds a dead one, the
 * browser falls back to /api/media/[id], which lands here for a new link.
 * Only ids this site already knows about are looked up.
 */
export async function freshMediaUrl(id: string, index: number, poster: boolean): Promise<string | null> {
  if (!/^\d+$/.test(id)) return null;

  const [posts, stories] = await Promise.all([getPosts().catch(() => [] as Post[]), getStories()]);
  const known = posts.some((p) => p.id === id) || stories.some((s) => s.id === id);
  if (!known) return null;
  if (SNAPSHOT) {
    const post = posts.find((p) => p.id === id);
    const slide = post?.slides[index] ?? post?.slides[0];
    return (poster ? slide?.poster : slide?.src) ?? slide?.poster ?? null;
  }

  if (isDemoMode()) {
    const post = posts.find((p) => p.id === id);
    const slide = post?.slides[index] ?? post?.slides[0];
    const story = stories.find((s) => s.id === id);
    return (poster ? slide?.poster : slide?.src) ?? slide?.poster ?? story?.src ?? null;
  }

  try {
    const media = await ig<IgMedia>(
      `/${id}`,
      { fields: `id,media_type,media_url,thumbnail_url,children{${CHILD_FIELDS}}` },
      'no-store',
    );
    const item = media.children?.data[index] ?? media;
    const isVideo = item.media_type === 'VIDEO';
    if (poster) return (isVideo ? item.thumbnail_url : item.media_url) ?? media.thumbnail_url ?? media.media_url ?? null;
    return item.media_url ?? null;
  } catch {
    return null;
  }
}
