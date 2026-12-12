'use client';

import { useState } from 'react';
import type React from 'react';
import type { PostSummary } from '@/lib/types';
import { ads } from '@/lib/ads';
import { AdCard } from './AdCard';
import { PostCard } from './PostCard';

interface Props {
  initial: PostSummary[];
  /** How many posts exist in total for this list, including ones not loaded yet. */
  total: number;
  /** Position of `initial[0]` in the full list (the home page keeps post 0 for the lead). */
  startOffset?: number;
  tag?: string;
  /** Names the page in the ad links' UTM tags, e.g. "home" or "topic". */
  adContext?: string;
}

// Ads take grid positions 5, 13 and 21: on wide screens each sits beside a
// two-column feature card (positions 4, 12 and 20), the most-viewed spots in
// the grid, and none ever lands on a feature position itself.
const AD_SLOTS = [
  { at: 5, ad: ads.seogidi },
  { at: 13, ad: ads.serpgidi },
  { at: 21, ad: ads.getshortlisted },
];

export function Feed({ initial, total, startOffset = 0, tag, adContext = 'feed' }: Props) {
  const [posts, setPosts] = useState(initial);
  const [offset, setOffset] = useState(startOffset + initial.length);
  const [count, setCount] = useState(total);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const remaining = count - offset;

  async function showMore() {
    setState('loading');
    try {
      const params = new URLSearchParams({ offset: String(offset) });
      if (tag) params.set('tag', tag);
      const res = await fetch(`/api/posts?${params}`);
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { posts: PostSummary[]; total: number };
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...data.posts.filter((p) => !seen.has(p.id))];
      });
      const next = offset + data.posts.length;
      setOffset(next);
      // An empty page means the list ended early (posts were deleted), so stop offering more.
      setCount(data.posts.length ? data.total : next);
      setState('idle');
    } catch {
      setState('error');
    }
  }

  return (
    <>
      <ul className="feed">
        {(() => {
          const items: React.ReactNode[] = [];
          let slot = 0;
          for (const post of posts) {
            while (slot < AD_SLOTS.length && items.length + 1 === AD_SLOTS[slot].at) {
              const s = AD_SLOTS[slot];
              items.push(
                <li key={`partner-${s.ad.id}`} className="feed__item feed__item--partner">
                  <AdCard ad={s.ad} slot={`${adContext}_feed_${slot + 1}`} />
                </li>,
              );
              slot++;
            }
            items.push(
              <li key={post.id} className="feed__item">
                <PostCard post={post} />
              </li>,
            );
          }
          return items;
        })()}
      </ul>

      {remaining > 0 && (
        <div className="feed__more">
          <button type="button" className="btn btn--line" onClick={showMore} disabled={state === 'loading'}>
            {state === 'loading' ? 'Loading posts' : 'Show more posts'}
          </button>
          <p className="feed__status" role="status">
            {state === 'error' ? 'Those posts didn’t load. Check your connection and try again.' : ''}
          </p>
        </div>
      )}
    </>
  );
}
