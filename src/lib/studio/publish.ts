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

export async function publishToInstagram(d: Draft): Promise<{ id: string; permalink: string }> {
  const ig = process.env.IG_USER_ID;
  if (!ig || !process.env.IG_ACCESS_TOKEN) throw new Error('Instagram is not connected.');

  const container = await graph<{ id: string }>(`/${ig}/media`, { image_url: cardUrl(d), caption: fullCaption(d) });

  // Images are usually ready at once; give it up to ~20 seconds.
  for (let i = 0; i < 10; i++) {
    const s = await graph<{ status_code?: string }>(`/${container.id}`, { fields: 'status_code' }, 'GET');
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram could not process the image (${s.status_code}).`);
    await new Promise((r) => setTimeout(r, 2000));
  }

  const post = await graph<{ id: string }>(`/${ig}/media_publish`, { creation_id: container.id });
  const info = await graph<{ permalink?: string }>(`/${post.id}`, { fields: 'permalink' }, 'GET').catch(() => ({ permalink: '' }));
  return { id: post.id, permalink: info.permalink ?? '' };
}
