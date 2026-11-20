/**
 * Posting to Instagram through Meta's Content Publishing API:
 * create a media container from the card image + caption, wait for it, publish it.
 */
import type { Draft } from './types';
import { site } from '../config';

const GRAPH = 'https://graph.facebook.com/v22.0';

export function fullCaption(d: Draft): string {
  const lines: string[] = [];
  if (d.videoUrl) lines.push(`▶️ Watch: ${d.videoUrl}`);
  if (d.sources.length) lines.push(`📰 Source: ${d.sources.map((s) => s.name).join(', ')}`);
  if (d.image) lines.push(`📸 ${d.imageCredit || d.sources[0]?.name || 'Original source'}`);
  const credit = lines.length ? `\n\n${lines.join('\n')}` : '';
  const tags = d.hashtags.length ? `\n.\n.\n${d.hashtags.map((t) => `#${t.replace(/^#/, '')}`).join(' ')}` : '';
  return `${d.caption.trim()}${credit}${tags}`.slice(0, 2200);
}

export function cardUrl(d: Draft): string {
  return `${site.url}/api/studio/card/${d.id}?v=${d.updatedAt}`;
}

async function graph<T>(path: string, params: Record<string, string>, method: 'GET' | 'POST' = 'POST'): Promise<T> {
  const token = process.env.IG_ACCESS_TOKEN;
  const body = new URLSearchParams({ ...params, access_token: token ?? '' });
  const res = await fetch(method === 'GET' ? `${GRAPH}${path}?${body}` : `${GRAPH}${path}`, {
    method,
    body: method === 'POST' ? body : undefined,
    cache: 'no-store',
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok || json.error) throw new Error(json.error?.message ?? `Instagram responded with ${res.status}`);
  return json;
}

export function slideUrl(d: Draft, n: number): string {
  return `${site.url}/api/studio/slide/${d.id}/${n}?v=${d.updatedAt}`;
}

/** A Reel Instagram is still processing. The draft stays scheduled and is finished on the next run. */
export class StillProcessing extends Error {
  constructor(public containerId: string) {
    super('Instagram is still processing the video. It will be posted automatically on the next hourly run.');
  }
}

type Status = 'FINISHED' | 'IN_PROGRESS' | 'ERROR' | 'EXPIRED' | 'PUBLISHED' | undefined;

async function status(id: string): Promise<Status> {
  const s = await graph<{ status_code?: Status }>(`/${id}`, { fields: 'status_code' }, 'GET');
  return s.status_code;
}

/** Waits for a container to be ready. Returns false if it's still going when time runs out. */
async function waitReady(id: string, what: string, tries: number): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    const s = await status(id);
    if (s === 'FINISHED') return true;
    if (s === 'ERROR' || s === 'EXPIRED') throw new Error(`Instagram could not process the ${what} (${s}).`);
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}

async function publishContainer(ig: string, id: string): Promise<{ id: string; permalink: string }> {
  const post = await graph<{ id: string }>(`/${ig}/media_publish`, { creation_id: id });
  const info = await graph<{ permalink?: string }>(`/${post.id}`, { fields: 'permalink' }, 'GET').catch(() => ({ permalink: '' }));
  return { id: post.id, permalink: info.permalink ?? '' };
}

/**
 * Posts a draft. Picture card: one image. Carousel: the card, then the extra
 * pictures (up to 10 slides). Reel: the video with the card as its cover; if
 * Instagram hasn't finished processing within this call, StillProcessing is
 * thrown with the container id, and the next call finishes the job.
 */
export async function publishToInstagram(d: Draft): Promise<{ id: string; permalink: string }> {
  const ig = process.env.IG_USER_ID;
  if (!ig || !process.env.IG_ACCESS_TOKEN) throw new Error('Instagram is not connected.');
  const caption = fullCaption(d);
  const format = d.format ?? 'card';

  if (format === 'reel') {
    if (!d.reelVideo) throw new Error('This Reel has no video link. Add the video file’s address, or change the post type.');
    let id = d.igContainerId;
    if (id) {
      const s = await status(id).catch(() => undefined);
      if (s === 'ERROR' || s === 'EXPIRED' || s === undefined) id = undefined; // start again below
    }
    if (!id) {
      const c = await graph<{ id: string }>(`/${ig}/media`, {
        media_type: 'REELS',
        video_url: d.reelVideo,
        cover_url: cardUrl(d),
        caption,
        share_to_feed: 'true',
      });
      id = c.id;
    }
    // Video takes a while: wait up to ~40 seconds here, otherwise finish next run.
    if (!(await waitReady(id, 'video', 20))) throw new StillProcessing(id);
    return publishContainer(ig, id);
  }

  if (format === 'carousel' && d.slides?.length) {
    const images = [cardUrl(d), ...d.slides.slice(0, 9).map((_, i) => slideUrl(d, i))];
    const children: string[] = [];
    for (const image_url of images) {
      const c = await graph<{ id: string }>(`/${ig}/media`, { image_url, is_carousel_item: 'true' });
      children.push(c.id);
    }
    for (const c of children) await waitReady(c, 'carousel pictures', 10);
    const album = await graph<{ id: string }>(`/${ig}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption });
    await waitReady(album.id, 'carousel', 10);
    return publishContainer(ig, album.id);
  }

  const container = await graph<{ id: string }>(`/${ig}/media`, { image_url: cardUrl(d), caption });
  // Images are usually ready at once; give it up to ~20 seconds.
  await waitReady(container.id, 'image', 10);
  return publishContainer(ig, container.id);
}
